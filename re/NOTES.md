# Working log (one entry per session; the facts per subject are in the other `re/*.md`)

## Session 1, 2026-12-27: why the pictures were close but not equal

New tools: `re/event_dump.py OUT K,..` (output buffer of every event of the original), `tools/cmp-events.mjs OUT K,..` (each event of the port against it, on the original's input),
`re/scene_dump.py` + `tools/cmp-scene.mjs` (time, camera, corners), `re/buffer_dump.py` + `tools/test-jpeg.mjs` (decoded pictures).

### JPEG pictures
Cause: the demo's JPEG library uses the fast integer inverse DCT (jidctfst) and repeats the colour pixels (no smoothing); browsers and Pillow use the slow DCT and smooth. Fix: own baseline decoder `docs/js/jpeg.js`.
`python3 re/buffer_dump.py OUT; node tools/test-jpeg.mjs OUT`: 0 pixels differ in 10 of 10 pictures (before: mean 2.2 to 3.4 levels, largest 42). Blits and blends at pictures 10 to 6200: 0 differ.
