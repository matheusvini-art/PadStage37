# PadStage 37 — Commercial Readiness Baseline

**Status:** engineering baseline / not release-ready  
**Branch:** `fix/tablet-audio-midi-knobs-v17`  
**Related:** PR #8 · Issues #9, #10 and #11

## Executive decision

Do not publish an APK or describe this build as commercially certified yet. The current CI validates useful static behavior, but it does not prove reliable operation with a physical M‑Vave SMK37, low-latency performance, stable USB audio routing, or sustained playback on target devices.

## Verified build facts

The latest source artifact produced by CI contains the Android implementation that was actually packaged:

- `MainActivity.java`: 642 lines.
- `PadAudioEngine.java`: 691 lines.
- Native audio output uses `AudioTrack` at 48 kHz with 192-frame render blocks (nominally 4 ms per block).
- The audio engine has a 64-voice internal limit.
- The MIDI path opens Android MIDI devices and forwards parsed events to the WebView bridge.

These are implementation parameters, not measured end-to-end latency or proof of stable 64-voice playback. No physical-device certification is implied.

## Critical maintainability issue

The current workflow reconstructs the Android project from a split, Base64-encoded legacy package, then overlays selected repository files and applies a long sequence of inline patches. As a result, the normal repository tree is not yet a complete, authoritative representation of the code that CI compiles.

This is a release blocker because reviewers cannot reliably audit the exact native implementation from the checked-in source tree alone.

## Release gates

### Gate 1 — Reproducible source of truth
- Check in the exact native Java sources and all packaged WebView assets.
- Build directly from the checked-in Android project.
- Remove the legacy package reconstruction and duplicate patching pipeline only after parity is verified.
- Make CI fail if a hidden package or generated patch is required to build.
- Keep APK generation disabled on ordinary pushes and pull requests.

### Gate 2 — MIDI and controller correctness
- Verify note-on/note-off, sustain, pitch bend, modulation, channel pressure and supported CC messages.
- K1–K8 Learn must capture a real incoming CC number/value and show the captured mapping.
- Ignore unrelated MIDI messages while a CC Learn operation is active; never interpret a knob movement as an audible high-pitched note.
- Verify repeated Learn, cancel, timeout, disconnect and reconnect behavior.
- Test physical SMK37 hardware, not only synthetic MIDI messages.

### Gate 3 — Audio reliability and performance
- Measure end-to-end input-to-audio latency on supported phones and tablets.
- Record P50/P95/P99 latency, render-time distribution, AudioTrack underruns, route changes and voice stealing.
- Test 1, 8, 16, 32 and 64 simultaneous voices with representative patches.
- Test repeated sound changes, screen lock/unlock, incoming notifications, other media playback, USB attach/detach and long sessions.
- Verify speaker, wired headset and SMK37 USB/P2 paths separately; do not infer one route from another.

### Gate 4 — Product UX and accessibility
- Validate phone portrait, tablet portrait/landscape, split-screen and large font settings.
- Verify keyboard geometry, touch targets, focus/pressed states, alignment and safe areas.
- Ensure performance-critical controls are reachable quickly and have consistent visual states.
- Check screen-reader labels, contrast and reduced-motion behavior.

### Gate 5 — Commercial release
- Audit ownership/licensing of every sample, sound, icon, font and third-party dependency.
- Replace privacy-policy placeholders with accurate disclosures and support/contact information.
- Define supported Android versions/devices, known limitations, update policy and support process.
- Require a signed release build, reproducible build record and completed hardware test report.

## Current decision

**Not approved for commercial release.** Continue with source migration and automated checks first. A passing CI run is necessary, but not sufficient, for release approval.
