# Tour — JavaScript port

A study port of **"Tour"** (Pulse / Pygmy Projects / Virtual Dreams, Assembly '98, 3rd place with 752 points), a DOS demo,
re-implemented in plain JavaScript for the browser and Node 22, with the reverse-engineering notes, tools and write-up.
It is the predecessor of the engine of *73 million seconds* (see the sister project `73-Million-Seconds-by-Pulse`).

**CRT option** (player checkbox / key `C`, off by default, remembered): display-only scanline overlay whose period is a whole number of device pixels per source row (480 rows), so no moire; unavailable when the window gives < 2 device pixels per row.

**Site (GitHub Pages):** `docs/` — player (`demo.html`), engine notes (`index.html`), the best asm tricks (`writeup.html`).

## What is here
- **Faithful port**: the original `script.unr` drives the demo (buffers + events run every frame in creation order, timed by the XM module position).
  Effects: `basic2d` (palette, doubleimage, blend, fade, mapimage, blit), `feedback` (echo5, reebok), `cellrd` (Gray-Scott reaction-diffusion),
  `scene3d` (software 3D: .exp/.lwe scenes, unrdisp, bomb, displace247), `volumes` (metaballs, plasma, marching cubes). 3D, 2D, volume and feedback effects were
  verified against the original executable running in a CPU emulator (most of them bit-exact, see `re/*.md`).
- **Whole-demo check**: the original engine is run headlessly under Unicorn (`re/golden.py`) and its frames are compared with the port's (`tools/replay.mjs`, `tools/cmp-all.py`):
  at 30 pictures/s, mean error **1.2 / 255 per channel**, 93.6 % of pixels within 8 levels over the 152 s of the demo.
- **Reverse-engineering**: `re/unpack_pmodew.py` runs the PMODE/W loader (real mode → protected mode) in Unicorn to unpack `TOUR.EXE`; `re/boot.py` boots the unpacked original to its main loop;
  `re/harness.py` calls any original function with custom buffers; `tools/extract.py` decodes `TOUR.98` (dlz LZ, byte RLE, adaptive-Huffman LZ, BWT+MTF+Huffman).

## Picture rate, and what is exact / what is not

**One rate: 59.94 pictures/s.** The original has no frame limiter: in 12 turns of its main loop it makes no port access and no video BIOS call, so it waits neither for the retrace nor
for a timer. Its video mode is VBE 640x480, whose standard timing is 25.175 MHz / (800 x 525) = 59.94 Hz. That refresh is an assumption (nothing in the program sets it). The port draws
picture `k` at `k / 59.94` s; what a picture shows depends on `k` only, not on the screen. Before 2026-12-26 the player drew one picture per screen refresh, so on a 144 Hz
screen the reaction-diffusion ran 2.4 times too fast; on a 60 Hz screen nothing visible changes.

**What goes per picture in the original**, and so follows the 59.94 Hz rate here: `cellrd` (`0x11480c`) makes 2 simulation steps and moves its 8 blobs by a fixed amount in every picture;
a scene restarts at its first picture past the end; a deformed mesh is shown one picture late. Everything else is a function of time. No speed is held by choice.

**Jumps show the same picture as playing**: `node tools/seektest.mjs` plays all 9132 pictures, then jumps to 378 of them: 0 differing; and an irregular screen (1 to 6 pictures per refresh):
3737 shown, 0 differing; and with every second picture skipped, both ways round: 9132 shown, 0 differing. Skipped pictures are not drawn, only their state is brought forward. Mean 22 ms, slowest 63 ms in node. `cellrd` has to be simulated from its start: a worker (`js/fx/cellrd-worker.js`) does it once after loading and hands the player a state every 24 pictures; it took 2.9 s in Firefox.
A jump into that scene before it is done simulates the rest itself (at most 2.7 s in node).

**Against the original**, run in the emulator on the same picture grid (`re/golden_rate.py`, then `tools/cmp-rate.mjs`). Order 18 to 22 was run picture by picture from its start, and one picture in nine compared:

```sh
cd re && python3 golden_rate.py ~/tmp/claude/tour 59.94047619 r8.0:60 r16.30:60 r18.0:1457:9     # order.row:pictures[:one in n]
node tools/cmp-rate.mjs ~/tmp/claude/tour/r8.0 ~/tmp/claude/tour/r16.30 ~/tmp/claude/tour/r18.0
```

| window (order.row) | first picture | pictures compared | exact | mean error /255 | worst picture | pixels within 8 levels |
|---|---|---|---|---|---|---|
| 0.0 | 0 | 30 | 0 | 1.025 | 1.025 | 94.15 % |
| 5.0 | 1661 | 20 | 0 | 1.302 | 1.389 | 91.46 % |
| 8.0 | 2753 | 60 | 0 | 0.548 | 1.335 | 99.67 % |
| 8.40 | 2980 | 30 | 0 | 0.509 | 0.514 | 100.00 % |
| 9.0 | 3117 | 60 | 0 | 0.994 | 11.733 | 95.82 % |
| 10.30 | 3651 | 30 | 0 | 2.340 | 3.085 | 92.18 % |
| 11.0 | 3845 | 50 | 0 | 1.264 | 2.061 | 93.38 % |
| 12.34 | 4402 | 60 | 0 | 4.357 | 5.889 | 85.13 % |
| 13.0 | 4573 | 60 | 0 | 1.263 | 1.264 | 91.35 % |
| 15.0 | 5301 | 30 | 0 | 1.659 | 1.929 | 88.56 % |
| 16.30 | 5835 | 60 | 58 | 0.077 | 2.311 | 99.48 % |
| 17.30 | 6199 | 30 | 2 | 0.000 | 0.001 | 100.00 % |
| 18.0 | 6392 | 162 | 0 | 1.261 | 1.609 | 92.65 % |
| 22.0 | 7848 | 122 | 0 | 1.770 | 21.746 | 95.06 % |
| 25.0 | 8940 | 20 | 0 | 4.500 | 35.759 | 91.71 % |

`golden_rate.py` needs unicorn (`pip install unicorn`) and `re/state.bin`; capstone only for the disassembly tools. A window depends on the windows recorded before it: between windows the emulated clock takes 0.5 s steps whose place depends on them, and state kept from picture to picture carries that over.

So the port is close but **not** pixel exact (the table was measured before the JPEG decoder was replaced on 2026-12-27; the decoded pictures are now identical, `tools/test-jpeg.mjs`). Known differences: at 9.0 the original's first picture does not show the 3D object yet, the port's does (11.7); the exploding tentacle (12.34).
The first pictures of 22.0 and 25.0 are the emulator's fault: it took 0.5 s steps before those windows, which changes the state of the scene before. No window has a higher mean error than with the old engine (before / after compared for 0.0 to 22.0);
16.30 went from 22 to 58 exact pictures of 60. The older check at 30 pictures/s (`tools/replay.mjs`, `tools/cmp-all.py`) gives 1.22 / 255 and 93.6 % before and after.

**In Firefox** (headless, muted, on this machine with a load of 1 to 2; `node tools/fftest.mjs 60 $(seq -s, 1 5 147)`, the same with `144`), tested every 5 s, 30 places: 60.0 to 60.3 new pictures/s at 60 Hz,
59.8 to 60.3 on a simulated 144 Hz screen. 1 to 7.5 ms per picture, worst single picture 14 ms, slowest jump 61 ms. The music's position and the player's clock stay within 12 ms of each other as the player reports it (the audio output delay is not included, see below); a picture may be drawn up to 0.3 picture (5 ms) early to keep the motion even.
Not checked: Chrome, full screen, the sound (never listened to).

## Layout
```
docs/               GitHub Pages site: index.html, demo.html, writeup.html, js/ (core, engine, assets, archive, fx/*), notes/*.html, assets/
re/                 reverse-engineering notes (*.md), unpacker, emulator core (emucore.py), harness, golden-frame runner, differential tests (dt_*/)
tools/              extractor, renderers, comparison and test scripts
ENGINE.md           the port's engine contract (was the brief for the parallel work)
TOUR.EXE TOUR.98    original demo files (unmodified)
```

## Running
```sh
cd docs && python3 -m http.server      # http://localhost:8000/
python3 tools/mkraw.py                 # once (Pillow): build/raw for the node renderer
node tools/render.mjs 75 out.ppm       # render the port at t = 75 s
node tools/test-engine.mjs; node tools/test-volumes.mjs; node tools/test-basic2d.mjs   # self-checks
```
Reference (needs `pip install unicorn pillow numpy`; capstone for the disassembly tools):
```sh
cd re && python3 boot.py                        # ~40 s, makes state.bin
python3 golden.py 0 153 0.033333 golden/full    # the original's frames (EVERY=15 to keep one in 15; ~25 min)
cd .. && node tools/replay.mjs re/golden/full ~/tmp/claude/replay && python3 tools/cmp-all.py re/golden/full ~/tmp/claude/replay
```
Music clock: the player follows libopenmpt, so `docs/assets/xm_times.json` (made by `tools/openmpt_times.py`) gives the exact start time of every (order,row).

**Firefox: picture slightly early.** Reading the browser's `AudioContext.outputLatency` can freeze the page for good in Firefox (seen on other demos with the same kind of player, cause unknown), so since 2026-12-24 the player does not read it there and the picture runs ahead of the sound by the output delay, which is not measured. Headless Firefox, load + Play + seek: 0 of 16 loads froze with the read, 0 of 15 without it.

## Credits
Demo, music and assets © Pulse, Pygmy Projects, Virtual Dreams (1998): camel, silver eagle, unreal, fndr, visualize, falcon. Music played with
[chiptune3](https://github.com/DrSnuggles/chiptune) / libopenmpt. This port and the notes are non-commercial, for study.
