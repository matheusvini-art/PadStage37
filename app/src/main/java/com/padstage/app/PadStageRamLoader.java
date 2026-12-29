package com.padstage.app;

import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;

/** USB Mass Storage Bulk-Only transport for the SMK-37 Pro MaskROM UBOOT RAM loader. */
final class PadStageRamLoader {
    interface ProgressListener {
        void onProgress(int writtenBytes, int totalBytes);
    }

    private static final int USB_TIMEOUT_MS = 5000;
    private static final int JUMP_TIMEOUT_MS = 1200;
    private static final int INQUIRY_LENGTH = 36;
    // Must remain false until a separate test unit and recovery process are validated.
    private static final boolean RAM_UPLOAD_ENABLED = false;

    private PadStageRamLoader() {}

    static boolean isRamUploadEnabled() {
        return RAM_UPLOAD_ENABLED;
    }

    static boolean hasMassStorageInterface(UsbDevice device) {
        if (device == null) return false;
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface intf = device.getInterface(i);
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_MASS_STORAGE &&
                    intf.getInterfaceSubclass() == 0x06 &&
                    (intf.getInterfaceProtocol() == 0x50 || intf.getInterfaceProtocol() == 0x00)) {
                return true;
            }
        }
        return false;
    }

    static boolean hasUbootDescriptorHint(UsbDevice device) {
        if (device == null) return false;
        String manufacturer = safeDescriptor(device, true).toUpperCase(Locale.US);
        String product = safeDescriptor(device, false).toUpperCase(Locale.US);
        return manufacturer.contains("JIELI") ||
                product.startsWith("UBOOT") || product.startsWith("UDISK") ||
                product.startsWith("DEVICE");
    }

    private static String safeDescriptor(UsbDevice device, boolean manufacturer) {
        try {
            String value = manufacturer ? device.getManufacturerName() : device.getProductName();
            return value == null ? "" : value;
        } catch (RuntimeException ignored) {
            return "";
        }
    }

    static void upload(UsbManager manager, UsbDevice device, byte[] image,
                       ProgressListener listener) throws IOException {
        if (!RAM_UPLOAD_ENABLED) {
            throw new IOException("Carregamento RAM desativado por segurança; nenhum dispositivo USB foi aberto e nenhum bloco SCSI foi enviado.");
        }
        PadStageRamProtocol.validateImage(image);
        if (!manager.hasPermission(device)) {
            throw new IOException("O Android ainda não concedeu permissão USB ao dispositivo UBOOT.");
        }

        UsbDeviceConnection connection = manager.openDevice(device);
        if (connection == null) throw new IOException("Não foi possível abrir o dispositivo USB UBOOT.");

        UsbInterface intf = null;
        boolean claimed = false;
        try {
            intf = findMassStorageInterface(device);
            if (intf == null) throw new IOException("A interface USB Mass Storage do UBOOT não foi encontrada.");
            UsbEndpoint bulkOut = null;
            UsbEndpoint bulkIn = null;
            for (int i = 0; i < intf.getEndpointCount(); i++) {
                UsbEndpoint endpoint = intf.getEndpoint(i);
                if (endpoint.getType() != UsbConstants.USB_ENDPOINT_XFER_BULK) continue;
                if (endpoint.getDirection() == UsbConstants.USB_DIR_OUT) bulkOut = endpoint;
                if (endpoint.getDirection() == UsbConstants.USB_DIR_IN) bulkIn = endpoint;
            }
            if (bulkOut == null || bulkIn == null) {
                throw new IOException("Endpoints Bulk IN/OUT não encontrados na interface UBOOT.");
            }
            claimed = connection.claimInterface(intf, true);
            if (!claimed) throw new IOException("Não foi possível reservar a interface USB do teclado.");

            int tag = 1;
            byte[] inquiry = execute(connection, bulkOut, bulkIn, tag++,
                    PadStageRamProtocol.inquiryCdb(), null, INQUIRY_LENGTH, USB_TIMEOUT_MS);
            verifyUbootInquiry(inquiry);

            byte[] padded = PadStageRamProtocol.padImage(image);
            int total = padded.length;
            int written = 0;
            for (int offset = 0; offset < total; offset += PadStageRamProtocol.BLOCK_SIZE) {
                if (Thread.currentThread().isInterrupted()) {
                    throw new IOException("Transferência RAM interrompida antes do próximo bloco.");
                }
                byte[] block = Arrays.copyOfRange(padded, offset, offset + PadStageRamProtocol.BLOCK_SIZE);
                PadStageRamProtocol.encryptBlock(block);
                int crc = PadStageRamProtocol.crc16(block, 0);
                int address = PadStageRamProtocol.RAM_START + offset;
                byte[] cdb = PadStageRamProtocol.writeMemoryCdb(
                        address, PadStageRamProtocol.BLOCK_SIZE, crc);
                execute(connection, bulkOut, bulkIn, tag++, cdb, block, 0, USB_TIMEOUT_MS);
                written += block.length;
                if (listener != null && (written == total || (written % (32 * PadStageRamProtocol.BLOCK_SIZE)) == 0)) {
                    listener.onProgress(written, total);
                }
            }

            if (listener != null) listener.onProgress(total, total);
            jumpToRam(connection, bulkOut, bulkIn, tag,
                    PadStageRamProtocol.jumpToMemoryCdb(
                            PadStageRamProtocol.RAM_START, PadStageRamProtocol.RAM_ARGUMENT));
        } finally {
            if (claimed && intf != null) {
                try { connection.releaseInterface(intf); } catch (RuntimeException ignored) {}
            }
            connection.close();
        }
    }

    private static UsbInterface findMassStorageInterface(UsbDevice device) {
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface intf = device.getInterface(i);
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_MASS_STORAGE &&
                    intf.getInterfaceSubclass() == 0x06 &&
                    (intf.getInterfaceProtocol() == 0x50 || intf.getInterfaceProtocol() == 0x00)) {
                return intf;
            }
        }
        return null;
    }

    private static void verifyUbootInquiry(byte[] inquiry) throws IOException {
        if (inquiry == null || inquiry.length < INQUIRY_LENGTH) {
            throw new IOException("Resposta SCSI INQUIRY incompleta.");
        }
        String vendor = new String(inquiry, 8, 8, StandardCharsets.US_ASCII).trim().toUpperCase(Locale.US);
        String product = new String(inquiry, 16, 16, StandardCharsets.US_ASCII).trim().toUpperCase(Locale.US);
        /* UDISK/DEVICE alone are generic names and can describe an ordinary
         * USB drive. Only accept the JieLi vendor or an explicit UBOOT product.
         * Fail closed before sending the first WRITE_MEMORY command. */
        if (!(vendor.contains("JIELI") || product.startsWith("UBOOT"))) {
            throw new IOException("O dispositivo USB não se identificou como JieLi UBOOT (vendor=" +
                    vendor + ", product=" + product + "). Nenhum bloco foi gravado.");
        }
    }

    private static byte[] execute(UsbDeviceConnection connection,
                                  UsbEndpoint out, UsbEndpoint in, int tag,
                                  byte[] cdb, byte[] dataOut, int dataInLength,
                                  int timeoutMs) throws IOException {
        boolean dataIn = dataInLength > 0;
        int transferLength = dataOut != null ? dataOut.length : dataInLength;
        byte[] cbw = PadStageRamProtocol.commandBlockWrapper(tag, transferLength, dataIn, cdb);
        writeFully(connection, out, cbw, timeoutMs);
        if (dataOut != null && dataOut.length > 0) {
            writeFully(connection, out, dataOut, timeoutMs);
        }
        byte[] result = dataInLength > 0 ? readFully(connection, in, dataInLength, timeoutMs) : new byte[0];
        byte[] csw = readFully(connection, in, 13, timeoutMs);
        if (!PadStageRamProtocol.validCommandStatusWrapper(csw, tag)) {
            throw new IOException("SCSI CSW inválido ou comando rejeitado (tag " + tag + ").");
        }
        return result;
    }

    private static void jumpToRam(UsbDeviceConnection connection, UsbEndpoint out,
                                  UsbEndpoint in, int tag, byte[] cdb) throws IOException {
        byte[] cbw = PadStageRamProtocol.commandBlockWrapper(tag, 16, true, cdb);
        writeFully(connection, out, cbw, USB_TIMEOUT_MS);

        /* The boot ROM may disconnect UBOOT as soon as it branches to SRAM.
         * Treat a missing data/CSW stage as the expected transition, but never
         * swallow an explicit failed CSW returned by a still-connected device. */
        byte[] csw;
        try {
            readFully(connection, in, 16, JUMP_TIMEOUT_MS);
            csw = readFully(connection, in, 13, JUMP_TIMEOUT_MS);
        } catch (IOException disconnectedDuringJump) {
            return;
        }
        if (!PadStageRamProtocol.validCommandStatusWrapper(csw, tag)) {
            throw new IOException("O UBOOT devolveu um CSW inválido ao executar o salto para SRAM.");
        }
    }

    private static void writeFully(UsbDeviceConnection connection, UsbEndpoint endpoint,
                                   byte[] data, int timeoutMs) throws IOException {
        int offset = 0;
        while (offset < data.length) {
            int count = connection.bulkTransfer(endpoint, data, offset, data.length - offset, timeoutMs);
            if (count <= 0) throw new IOException("Falha na transferência USB Bulk OUT.");
            offset += count;
        }
    }

    private static byte[] readFully(UsbDeviceConnection connection, UsbEndpoint endpoint,
                                   int length, int timeoutMs) throws IOException {
        byte[] result = new byte[length];
        int offset = 0;
        while (offset < length) {
            int count = connection.bulkTransfer(endpoint, result, offset, length - offset, timeoutMs);
            if (count <= 0) throw new IOException("Falha ou desconexão durante USB Bulk IN.");
            offset += count;
        }
        return result;
    }
}
