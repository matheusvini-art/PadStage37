/* Opt-in raw MIDI capture for SMK-37 protocol discovery. Never runs unless the user starts a capture. */
window.PadStageMidiMonitor = (() => {
  const MAX_EVENTS = 4096;
  let active = false;
  let startedAt = 0;
  let startedWallClock = 0;
  let currentLabel = "Sem rótulo";
  let droppedEvents = 0;
  const events = [];

  const clock = () => (typeof performance !== "undefined" && performance.now)
    ? performance.now() : Date.now();

  function describe(bytes) {
    const status = bytes[0] ?? 0;
    const type = status & 0xf0;
    const channel = status < 0xf0 ? (status & 0x0f) + 1 : null;
    let kind = "System / desconhecido";
    if (type === 0x80) kind = "Note Off";
    else if (type === 0x90) kind = (bytes[2] ?? 0) === 0 ? "Note On (velocity 0)" : "Note On";
    else if (type === 0xa0) kind = "Poly Aftertouch";
    else if (type === 0xb0) kind = "Control Change";
    else if (type === 0xc0) kind = "Program Change";
    else if (type === 0xd0) kind = "Channel Pressure";
    else if (type === 0xe0) kind = "Pitch Bend";
    else if (status === 0xf8) kind = "MIDI Clock";
    else if (status === 0xfa) kind = "Start";
    else if (status === 0xfb) kind = "Continue";
    else if (status === 0xfc) kind = "Stop";
    else if (status === 0xfe) kind = "Active Sensing";
    else if (status === 0xff) kind = "System Reset";
    return { kind, channel };
  }

  function start(label) {
    events.length = 0;
    droppedEvents = 0;
    active = true;
    startedAt = clock();
    startedWallClock = Date.now();
    currentLabel = String(label || "Sem rótulo").slice(0, 80);
    return status();
  }

  function stop() {
    active = false;
    return status();
  }

  function clear() {
    active = false;
    events.length = 0;
    droppedEvents = 0;
    startedAt = 0;
    startedWallClock = 0;
    return status();
  }

  function setLabel(label) {
    currentLabel = String(label || "Sem rótulo").slice(0, 80);
  }

  function record(event) {
    if (!active || !event || !event.data) return;
    const bytes = Array.from(event.data).map(value => Number(value) & 0xff);
    if (!bytes.length) return;
    const decoded = describe(bytes);
    const target = event.target || {};
    const receivedAt = Number.isFinite(Number(event.receivedTime)) ? Number(event.receivedTime) : clock();
    if (events.length >= MAX_EVENTS) {
      events.shift();
      droppedEvents++;
    }
    events.push({
      elapsedMs: Math.max(0, Math.round((receivedAt - startedAt) * 10) / 10),
      captureLabel: currentLabel,
      sourceName: String(target.name || target.id || "Origem MIDI desconhecida"),
      sourceId: String(target.id || ""),
      manufacturer: String(target.manufacturer || ""),
      firmware: String(target.version || ""),
      kind: decoded.kind,
      channel: decoded.channel,
      bytes
    });
  }

  function status() {
    return {
      active,
      count: events.length,
      droppedEvents,
      label: currentLabel,
      durationMs: active ? Math.max(0, Math.round(clock() - startedAt)) : (events.length ? events[events.length - 1].elapsedMs : 0)
    };
  }

  function snapshot() {
    return {
      schema: "padstage-smk37-midi-capture/v1",
      target: "M-VAVE SMK-37 Pro",
      startedAt: startedWallClock ? new Date(startedWallClock).toISOString() : null,
      durationMs: status().durationMs,
      droppedEvents,
      eventCount: events.length,
      note: "Eventos MIDI brutos capturados sob ação explícita do usuário. O rótulo indica o controle que estava sendo testado; não é uma interpretação do firmware.",
      events: events.slice()
    };
  }

  return { start, stop, clear, setLabel, record, status, snapshot, maxEvents: MAX_EVENTS };
})();

/* Stable Web MIDI bridge: one input per native device output port. */
if (window.Android) {
  const inputs = new Map();
  const access = { inputs, onstatechange: null };
  const keyOf = (deviceId, portIndex) => String(deviceId) + ':' + String(portIndex);

  let initialScanRequested = false;
  const scanNative = () => {
    if (initialScanRequested) return;
    try { Android.scan(); initialScanRequested = true; }
    catch (_) { initialScanRequested = false; }
  };
  navigator.requestMIDIAccess = async () => {
    scanNative();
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
    window.__padStageLcdDevices?.(current);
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

  // Detect already-connected SMK hardware as soon as the app page loads.
  // MidiManager's DeviceCallback handles later USB attach/detach events.
  scanNative();
}
