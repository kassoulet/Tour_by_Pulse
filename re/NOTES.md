# Working log (one entry per session; the facts per subject are in the other `re/*.md`)

## Session 1, 2026-12-27: why the pictures were close but not equal

New tools: `re/event_dump.py OUT K,..` (output buffer of every event of the original), `tools/cmp-events.mjs OUT K,..` (each event of the port against it, on the original's input),
`re/scene_dump.py` + `tools/cmp-scene.mjs` (time, camera, corners), `re/buffer_dump.py` + `tools/test-jpeg.mjs` (decoded pictures).

### JPEG pictures
Cause: the demo's JPEG library uses the fast integer inverse DCT (jidctfst) and repeats the colour pixels (no smoothing); browsers and Pillow use the slow DCT and smooth. Fix: own baseline decoder `docs/js/jpeg.js`.
`python3 re/buffer_dump.py OUT; node tools/test-jpeg.mjs OUT`: 0 pixels differ in 10 of 10 pictures (before: mean 2.2 to 3.4 levels, largest 42). Blits and blends at pictures 10 to 6200: 0 differ.

### 3D scenes
Compared stage by stage (`tools/cmp-scene.mjs`) at pictures 3120 to 7900. Causes found, all read in the code:

| cause | address | effect before |
|---|---|---|
| fillers: gradients, edge walk and 16.16 steps were done in floating point | 0x16156c, 0x15df9c, 0x16a510 (plane set-up), 0x16d240, 0x162aac (along the left edge) | one texel off inside the triangles |
| three equal v: 1 is taken off in the corner itself | 0x123535, 0x1239b9 | same |
| tables of tentacle, camel8 and hires were fitted or embedded | 0x108f88, 0x1570c0, 0x11e44d | up to 3 levels (tentacle), 55 in some camel8 entries |
| environment matrix without the object's size, normal not brought back to length 1 | 0x1524de, 0x181d5c | hires: other texels everywhere |
| `.exp` tracks have an end key at frame 65534 | 0x120588 | camera of box3 up to 2.1 units off |
| rotation end key of tentacle.exp = old memory (0, 3.3125, 0, 0), was fitted as an angle | 0x120588, value read at `[obj+0x220]+0x80` | 0.05 units |
| bubble map: `u*255` runs to 765 and is added to the row | 0x118a62 | 208 of 1106 corners one map texel off at picture 3660 |
| normals of moved meshes: lengths from a table (1 % off) | 0x14cee6, table 0x1b7414 | 0.005 |
| light: table 1/sqrt and one Newton step | 0x1821f9 | small |
| first picture of a LightWave scene shows no object: a new object's stored time is 0, so at time 0 its matrix is not computed and the view test drops it | 0x12059b, 0x158bb4 | picture 3119: 11.1 / 255 |

Then the float32 steps of the original were copied where they mattered: scene time (`* 0.01f`), key interpolation (0x12197b-0x121ace: the fraction unrounded in the square and cube, both stored, weights of y and z stored),
spacing factors of the tangents, camera axes (0x121ae5-0x121d84), matrix product (0x12788c, every partial sum stored). Camera and object matrix are then bit-equal to the original's in 8 of 10 (camera) `.exp` pictures checked; the LightWave camera is still up to 5e-7 off.

Measured after (`tools/cmp-events.mjs`, the scene event alone, 26 pictures from 3140 to 8900): 0 to 15 pixels of 307,200 differ. Before, the scene event alone was off by a mean of 0.3 to 6.5 levels at pictures 3140 to 5310 except 4573 and 4600.
Not proven: the likely reason for the rest is that the x87 keeps 64 bit mantissas between two stores and the port 53; the light and the quick normals were not followed to the last bit.
Table check: 0 of 65,536 entries differ in the tentacle, camel8 and hires tables (dumped at pictures 3870, 7870, 6700).

### The reference was wrong in one colour
`re/state.bin` was made with the emulator's FPU at 24 bit precision (FPCW 0), which gave `cellrd`'s colour B=31 A=0 the value 0xffccff. Running 0x14f2c4 at the precision a DOS program starts with (0x37f) gives 0xffcbff, as the port has. `golden.py` now builds that table again.
Other values computed before the snapshot were not checked for the same fault.

### Recording
`golden_rate.py` now also draws the picture before each script group and leaves out nothing from 18:0 to 25:0 (looping scenes and `cellrd` depend on it).

### Whole pictures (`tools/cmp-rate.mjs`, table in the README)
Windows of the README: 0 to 44 pixels differ except in `echo5` (order 8: up to 315, by 36 at most; its angles add up differences of Frame, and the reference leaps between windows: not followed further).
Pictures not used while correcting (8 every 4 s, 2 to 102 s): 122 of 176 exact, at most 28 pixels differ.
Changed pictures against 8bf147b: 0-5836 and 6394-9131; 5837-6393 are the same. `tools/seektest.mjs`: 0 differing.
