import wasmUrl from './pkg/ballistics_core_bg.wasm?url';
import { initBallisticsCore } from './engine.js';

export function initBrowserCore(): Promise<void> {
  return initBallisticsCore(wasmUrl);
}
