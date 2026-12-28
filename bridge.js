/* Stable Web MIDI bridge: one input per native device output port. */
if (window.Android) {
  const inputs = new Map();
  const access = { inputs, onstatechange: null };
  const keyOf = (deviceId, portIndex) => String(deviceId) + ':' + String(portIndex);

  navigator.requestMIDIAccess = async () => {
    window.setTimeout(() => Android.scan(), 0);
    return access;
  };

  window.__devices = devices => {
    const previous = new Map(inputs);
    const current = Array.isArray(devices) ? devices : [];
    const nextIds = new Set();
    for (const device of current) {
      const ports = Math.max(0, Number(device.outputPorts) || 0);
      for (let port = 0; port < ports; port++) nextIds.add(keyOf(device.id, port));
    }
    // Release only notes owned by an input that disappeared. A second
    // controller being attached must not interrupt notes from the first.
    for (const [id, input] of previous) {
      if (!nextIds.has(id)) window.__midiInputRemoved?.(input);
    }
    inputs.clear();
    for (const device of current) {
      const ports = Math.max(0, Number(device.outputPorts) || 0);
      for (let port = 0; port < ports; port++) {
        const id = keyOf(device.id, port);
        const old = previous.get(id);
        const input = old || { id, name: device.name || 'Dispositivo MIDI', manufacturer: 'M-VAVE', state: 'connected', connection: 'open', onmidimessage: null };
        input.name = ports > 1 ? (device.name || 'Dispositivo MIDI') + ' · Porta ' + (port + 1) : (device.name || 'Dispositivo MIDI');
        input.state = 'connected';
        input.connection = 'open';
        input.manufacturer = device.manufacturer || 'M-VAVE';
        input.version = device.version || '';
        inputs.set(id, input);
      }
    }
    access.onstatechange?.({ port: null });
  };

  window.__midi = (deviceId, portIndex, data) => {
    const input = inputs.get(keyOf(deviceId, portIndex));
    if (!input || !Array.isArray(data)) return;
    input.onmidimessage?.({ data: Uint8Array.from(data), receivedTime: performance.now(), target: input });
  };

  window.__midiDiagnostic = diagnostic => {
    const status = document.getElementById('status');
    if (!status || !diagnostic) return;
    const devices = Number(diagnostic.devices || 0);
    const opened = Number(diagnostic.opened || 0);
    const events = Number(diagnostic.events || 0);
    status.textContent = events
      ? 'MIDI ativo · ' + events + ' mensagens recebidas'
      : opened
        ? 'SMK-37 conectado · aguardando teclas'
        : devices
          ? 'MIDI detectado · verificando portas'
          : 'Áudio pronto · conecte o SMK-37';
    status.title = diagnostic.summary || '';
  };
}
