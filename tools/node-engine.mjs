// the player's engine in node, with the images decoded by tools/mkraw.py (build/raw)
import { Engine } from '../docs/js/engine.js'; import { nodeAssets, loadTimeline } from './render.mjs';
const assets = await nodeAssets();
export const loadEngine = () => new Engine(assets, assets.text('script.unr'), loadTimeline());
