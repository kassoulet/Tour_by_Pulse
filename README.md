# Tour — JavaScript port

<!-- screenshots -->
<p align="center">
<a href="https://kassoulet.github.io/Tour_by_Pulse/"><img src="figures/screenshots/1.webp" width="24%" alt="Screenshot 1"></a>
<a href="https://kassoulet.github.io/Tour_by_Pulse/"><img src="figures/screenshots/2.webp" width="24%" alt="Screenshot 2"></a>
<a href="https://kassoulet.github.io/Tour_by_Pulse/"><img src="figures/screenshots/3.webp" width="24%" alt="Screenshot 3"></a>
<a href="https://kassoulet.github.io/Tour_by_Pulse/"><img src="figures/screenshots/4.webp" width="24%" alt="Screenshot 4"></a>
</p>

Pictures of the web port. [Play it in the browser](https://kassoulet.github.io/Tour_by_Pulse/).
<!-- /screenshots -->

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
- **Whole-demo check**: the original engine is run headlessly under Unicorn (`re/golden.py`) and its frames are compared with the port's:
  most pictures without 3D objects are identical, in the others single pixels differ (table below).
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
3737 shown, 0 differing; and with every second picture skipped, both ways round: 9132 shown, 0 differing. Skipped pictures are not drawn, only their state is brought forward. Mean 24 ms, slowest 67 ms in node. `cellrd` has to be simulated from its start: a worker (`js/fx/cellrd-worker.js`) does it once after loading and hands the player a state every 24 pictures; it took 2.9 s in Firefox.
A jump into that scene before it is done simulates the rest itself (at most 2.7 s in node).

**Against the original**, run in the emulator on the same picture grid (`re/golden_rate.py`, then `tools/cmp-rate.mjs`). Order 18 to 25 was run picture by picture, and one picture in nine compared:

```sh
cd re && python3 golden_rate.py ~/tmp/claude/tour 59.94047619 r8.0:366 r16.30:558 r18.0:1455:9     # order.row (or seconds):pictures[:one in n]
FROM=22 python3 golden_rate.py ~/tmp/claude/tour 59.94047619 r22.0:1091:9 r25.0:20 150.0:130      # leaves out most of 18:0 to 22:0
node tools/cmp-rate.mjs ~/tmp/claude/tour/r8.0 ~/tmp/claude/tour/r16.30 ~/tmp/claude/tour/r18.0
```

| window (order.row) | first picture | pictures compared | exact | most pixels differing in a picture (of 307,200) | largest difference | mean error /255 | mean error before 2026-12-27 |
|---|---|---|---|---|---|---|---|
| 0.0 | 0 | 30 | 30 | 0 | 0 | 0.0000 | 1.025 |
| 5.0 | 1661 | 20 | 20 | 0 | 0 | 0.0000 | 1.302 |
| 8.0 | 2753 | 366 | 365 | 8 | 4 | 0.0000 | 0.548 (8.0), 0.509 (8.40) |
| 9.0 | 3117 | 60 | 31 | 128 | 56 | 0.0000 | 0.994 |
| 10.30 | 3651 | 30 | 0 | 5 | 31 | 0.0000 | 2.340 |
| 11.0 | 3845 | 50 | 3 | 20 | 255 | 0.0001 | 1.264 |
| 12.34 | 4402 | 60 | 0 | 28 | 244 | 0.0003 | 4.357 |
| 13.0 | 4573 | 60 | 59 | 1 | 18 | 0.0000 | 1.263 |
| 15.0 | 5301 | 30 | 23 | 7 | 24 | 0.0000 | 1.659 |
| 16.30 | 5835 | 558 | 556 | 4 | 16 | 0.0000 | 0.077 (16.30), 0.000 (17.30) |
| 18.0 | 6392 | 162 | 104 | 28 | 87 | 0.0000 | 1.261 |
| 22.0 (*) | 7848 | 122 | 75 | 117056 | 255 | 0.1714 | 1.770 |
| 25.0 | 8940 | 20 | 19 | 1 | 1 | 0.0000 | 4.500 |
| 150 s | 8990 | 130 | 130 | 0 | 0 | 0.0000 | - |

(*) Its first picture (7848) still belongs to the scene before, which this run left out, so it is wrong in the reference; without it at most 13 pixels differ, by 49 at most.

**Check on pictures not used while correcting**: 8 pictures every 4 s from 2 s to 102 s, away from the windows used while correcting (22 places, 176 pictures): 128 exact, at most 28 pixels differ, by 122 at most. (The 28 are at 102 s, in `reebok`, where this recording had left out pictures before the window; see below.)

A second such check on the final code: 6 pictures every 4 s from 3.7 to 147.7 s, the whole demo except 131.7 s (36 places, 216 pictures): 152 exact, at most 28 pixels differ, by 174 at most. Record at exactly 59.94047619: at 59.94 `echo5`, which adds up small steps, differs in up to 867 pixels.

`golden_rate.py` needs unicorn (`pip install unicorn`) and `re/state.bin`; capstone only for the disassembly tools.

So the port is close to pixel exact, but **not** exact: in the scenes with 3D objects single pixels differ. The likely reason is the last bits of the x87 registers, which JavaScript does not have, and the explosion (12.34) and the light, whose steps were not followed to the last bit; this was not proven pixel by pixel.
`echo5` (order 8) and `reebok` (16.30 on) add up small steps from picture to picture, so they can only be compared with a recording that leaves nothing out: 365 of 366 and 556 of 558 pictures are then exact. Recordings that jump to a window show up to 315 other pixels there; the first two pictures of the 9.0 window (3117, 3118) are such a case and are exact in the long recording.
What was corrected on 2026-12-27 (JPEG decoding, triangle fillers, colour tables, camera and key frames, first picture of 9.0) is listed with its addresses in `re/NOTES.md`.

**Read from memory, not derived**: the rotation of the tentacle's last key, (0, 3.3125, 0, 0). The original never sets it and uses what the memory held; on another machine it may have been another. The random state at the explosion (12.35) also comes from an emulated run, at 30 pictures/s.
**The reference had one fault of its own**: the snapshot `re/state.bin` was made with the emulator's FPU at 24 bit precision, which changed one of the 1024 colours of `cellrd`. `golden.py` now computes that table again.

**In Firefox** with the present player (2026-12-27, evening, `node tools/fftest.mjs`, load 2 to 5): at 60 Hz, 15 places from 3 to 143 s, 59.9 to 60.3 new pictures/s; on a simulated 144 Hz screen, 6 places from 6 to 141 s, 59.9 to 60.3.
Pause + jump gives the same picture as playing at all of them, slowest jump 64 ms, worst single picture 33 ms, page errors 0. The paragraph below was measured with the player before that.

**In Firefox** (headless, muted, on this machine with a load of 1 to 2; `node tools/fftest.mjs 60 $(seq -s, 1 5 147)`, the same with `144`), tested every 5 s, 30 places: 60.0 to 60.3 new pictures/s at 60 Hz,
59.8 to 60.3 on a simulated 144 Hz screen. The 60 Hz run was repeated on 2026-12-27 after the corrections (the 144 Hz one was not): 60.0 to 60.4 new pictures/s, 1 to 7.4 ms per picture, worst single picture 19 ms, slowest jump 59 ms, page errors 0 (30 places, then 17 again after the last corrections). The music's position and the player's clock stay within 12 ms of each other as the player reports it (the audio output delay is not included, see below); a picture may be drawn up to 0.3 picture (5 ms) early to keep the motion even.
Not checked: Chrome, full screen, the sound (never listened to).

## Music and picture

libopenmpt goes to the next row when it is sent to a time; the player then let the picture run up to 10 % faster or slower until both agreed. Now the picture's time comes from the audio clock without its steps (`docs/js/playclock.js`), and the module starts at the picture's time to the sample (`setPosAt`, added to `docs/vendor/chiptune3/chiptune3.worklet.js`).

| music minus picture, ms (Firefox, 48 kHz, 2026-12-27) | before | now, two runs |
|---|---|---|
| played from the start | -6.4 | -2.7, +1.1 |
| after 8 jumps, from 0.4 s after each on | -12.9 to +26.1 | -4.1 to -0.8, -3.9 to +2.0 |
| after a pause | -12.7 | +1.3, -3.2 |
| after 20 s of playing | -11.6 | -2.7, -2.3 |
| played again from the end | -7.9 | -0.9, +5.6 |

`node tools/musictest.mjs` (headless, muted) records the samples the player really puts out, finds them again in an uninterrupted rendering of the module and compares them with the picture's time at every refresh; the old player was run once; the new runs had a load of 10 and 6 from other programs. It fails on the old player (`WEB=DIR` serves another copy).
Right after a jump (0.25 s recorded at once, with a load above 10 from other programs): before -25.5 to +33.6 ms, now -22.8 to -1.1 (three of eight beyond 8 ms); repeated with a load of 5 to 7: before -11.5 to +78.3 ms, now -5.7 to +2.8 ms.
The table of row times (`docs/assets/xm_times.json`) agrees with the module as played in all 1593 rows (within the 2.7 ms this can resolve).
The pictures at the 8 jump times are the same as before (`--pictures`). Not checked: the delay of the sound card and the screen, 44.1 kHz, Chrome, the sound by ear.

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
