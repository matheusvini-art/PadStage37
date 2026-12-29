package com.padstage.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.media.midi.MidiInputPort;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/** Orchestrates DFU entry, Android USB permission, SCSI SRAM transfer and RAM jump. */
final class PadStageRamController {
    interface Listener {
        void onStatus(String message, int percent, boolean finished, boolean success);
    }

    private static final String ACTION_USB_PERMISSION = "com.padstage.app.PADSTAGE_USB_PERMISSION";
    private static final long DEVICE_WAIT_MS = 45000L;
    private static final long PERMISSION_WAIT_MS = 25000L;
    private static final long RAM_READY_WAIT_MS = 15000L;

    private final Activity activity;
    private final UsbManager usbManager;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean running = new AtomicBoolean(false);
    private volatile boolean closed;
    private final Object permissionLock = new Object();

    private CountDownLatch permissionLatch;
    private int permissionDeviceId = -1;
    private boolean permissionGranted;
    private volatile CountDownLatch readyLatch;
    private volatile boolean awaitingReady;
    private boolean receiverRegistered;
    private final BroadcastReceiver permissionReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!ACTION_USB_PERMISSION.equals(intent.getAction())) return;
            UsbDevice device;
            if (Build.VERSION.SDK_INT >= 33) {
                device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice.class);
            } else {
                device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
            }
            boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
            synchronized (permissionLock) {
                if (device != null && device.getDeviceId() == permissionDeviceId && permissionLatch != null) {
                    permissionGranted = granted;
                    permissionLatch.countDown();
                }
            }
        }
    };

    PadStageRamController(Activity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        this.usbManager = (UsbManager) activity.getSystemService(Context.USB_SERVICE);
        IntentFilter filter = new IntentFilter(ACTION_USB_PERMISSION);
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(permissionReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            activity.registerReceiver(permissionReceiver, filter);
        }
        receiverRegistered = true;
    }

    boolean isRunning() {
        return running.get();
    }

    /** Called only after the re-enumerated RAM firmware sends a valid READY SysEx. */
    void onRamReady() {
        CountDownLatch latch = readyLatch;
        if (awaitingReady && latch != null) latch.countDown();
    }

    boolean start(byte[] image, MidiInputPort keyboardInput) {
        if (!PadStageRamLoader.isRamUploadEnabled()) {
            publish("Bloqueado por segurança: nenhuma solicitação de bootloader foi enviada ao SMK-37.", 0, true, false);
            return false;
        }
        if (closed) return false;
        if (keyboardInput == null) {
            publish("Conecte o SMK-37 Pro por USB MIDI antes de carregar o firmware.", 0, true, false);
            return false;
        }
        try {
            PadStageRamProtocol.validateImage(image);
        } catch (IllegalArgumentException e) {
            publish(e.getMessage(), 0, true, false);
            return false;
        }
        if (!running.compareAndSet(false, true)) {
            publish("Já existe uma transferência RAM em andamento.", 0, false, false);
            return false;
        }

        readyLatch = new CountDownLatch(1);
        awaitingReady = false;
        try {
            byte[] dfu = PadStageRamProtocol.enterDfuSysex();
            keyboardInput.send(dfu, 0, dfu.length);
        } catch (IOException e) {
            readyLatch = null;
            running.set(false);
            publish("Não foi possível enviar o comando USB MIDI de entrada no UBOOT: " + e.getMessage(),
                    0, true, false);
            return false;
        }

        publish("Solicitando modo RAM ao SMK-37 Pro…", 0, false, false);
        worker.execute(() -> runTransfer(image));
        return true;
    }

    private void runTransfer(byte[] image) {
        try {
            publish("Aguardando o dispositivo JieLi UBOOT aparecer no USB…", 0, false, false);
            UsbDevice device = waitForUbootDevice();
            awaitUsbPermission(device);
            publish("Validando identidade SCSI do UBOOT…", 0, false, false);

            PadStageRamLoader.upload(usbManager, device, image, (written, total) -> {
                int percent = total <= 0 ? 0 : (int) ((written * 100L) / total);
                /* The loader reports the final block immediately before JUMP_TO_MEMORY.
                 * Arm the latch here so the first READY frame cannot race past us. */
                if (total > 0 && written >= total) awaitingReady = true;
                publish("Enviando para SRAM: " + written + " / " + total + " bytes", percent, false, false);
            });

            publish("Salto solicitado. Aguardando confirmação RAM_READY do teclado…",
                    100, false, false);
            CountDownLatch latch = readyLatch;
            boolean ramReady = latch != null && latch.await(RAM_READY_WAIT_MS, TimeUnit.MILLISECONDS);
            if (ramReady) {
                publish("Firmware RAM iniciado: confirmação RAM_READY recebida do SMK-37 Pro.",
                        100, true, true);
            } else {
                publish("O salto foi solicitado, mas não recebi RAM_READY. Não considere o carregamento concluído; desligue e ligue o teclado para retornar ao V016.",
                        100, true, false);
            }
        } catch (Exception e) {
            String message = e.getMessage();
            publish("Falha no carregador RAM: " + (message == null ? e.getClass().getSimpleName() : message),
                    0, true, false);
        } finally {
            awaitingReady = false;
            readyLatch = null;
            running.set(false);
        }
    }

    private UsbDevice waitForUbootDevice() throws IOException, InterruptedException {
        long deadline = SystemClock.elapsedRealtime() + DEVICE_WAIT_MS;
        while (SystemClock.elapsedRealtime() < deadline) {
            HashMap<String, UsbDevice> devices = usbManager.getDeviceList();
            ArrayList<UsbDevice> storage = new ArrayList<>();
            ArrayList<UsbDevice> hinted = new ArrayList<>();
            for (UsbDevice device : devices.values()) {
                if (!PadStageRamLoader.hasMassStorageInterface(device)) continue;
                storage.add(device);
                if (PadStageRamLoader.hasUbootDescriptorHint(device)) hinted.add(device);
            }
            if (hinted.size() == 1) return hinted.get(0);
            if (hinted.size() > 1) {
                throw new IOException("Mais de um dispositivo JieLi/UBOOT foi encontrado. Desconecte outras unidades USB.");
            }
            if (storage.size() == 1) return storage.get(0);
            if (storage.size() > 1) {
                throw new IOException("Há várias unidades USB Mass Storage conectadas. Deixe apenas o SMK-37 Pro.");
            }
            Thread.sleep(300L);
        }
        throw new IOException("O dispositivo UBOOT não apareceu em 45 segundos. Confira o cabo OTG e a permissão USB.");
    }

    private void awaitUsbPermission(UsbDevice device) throws IOException, InterruptedException {
        if (usbManager.hasPermission(device)) return;

        CountDownLatch latch = new CountDownLatch(1);
        synchronized (permissionLock) {
            permissionDeviceId = device.getDeviceId();
            permissionGranted = false;
            permissionLatch = latch;
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
        Intent permissionIntent = new Intent(ACTION_USB_PERMISSION).setPackage(activity.getPackageName());
        PendingIntent pending = PendingIntent.getBroadcast(
                activity, device.getDeviceId(), permissionIntent, flags);
        main.post(() -> {
            try {
                usbManager.requestPermission(device, pending);
            } catch (RuntimeException e) {
                synchronized (permissionLock) {
                    permissionGranted = false;
                    latch.countDown();
                }
            }
        });

        boolean completed = latch.await(PERMISSION_WAIT_MS, TimeUnit.MILLISECONDS);
        synchronized (permissionLock) {
            permissionLatch = null;
            permissionDeviceId = -1;
            if (!completed) throw new IOException("Tempo esgotado aguardando a permissão USB do Android.");
            if (!permissionGranted || !usbManager.hasPermission(device)) {
                throw new IOException("A permissão USB para o dispositivo UBOOT foi negada.");
            }
        }
    }

    private void publish(String message, int percent, boolean finished, boolean success) {
        if (closed) return;
        main.post(() -> {
            if (!closed && listener != null) listener.onStatus(message, percent, finished, success);
        });
    }

    void close() {
        closed = true;
        if (receiverRegistered) {
            try { activity.unregisterReceiver(permissionReceiver); } catch (RuntimeException ignored) {}
            receiverRegistered = false;
        }
        /* Let an active SRAM transaction finish and issue its jump. Interrupting
         * halfway through would strand the keyboard in UBOOT with a partial image. */
        worker.shutdown();
    }
}
