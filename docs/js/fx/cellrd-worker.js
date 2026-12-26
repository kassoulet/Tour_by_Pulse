// cellrd-worker.js - runs the reaction-diffusion simulation of `cellrd` once in the background (about 24 s of pictures) and hands
// the state after every 24th picture to the player, so that a jump into that scene continues from the nearest one.
import { ahead } from './cellrd.js';
onmessage = (e) => { ahead.compute(e.data.seed, e.data.pictures, (n, state) => postMessage({ n, state }, [state.A.buffer, state.B.buffer])); postMessage({ done: true }); };
