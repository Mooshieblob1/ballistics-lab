# Ballistics Lab

Interactive firearm ballistics, suppressor gas dynamics, mechanical X-ray cutaway, and RPM simulator powered by a strongly typed Rust-to-WASM core (`wasm-bindgen` + `ts-rs`) and a SvelteKit 2 / Svelte 5 runes / strict TypeScript frontend on Cloudflare Workers.

Live site: https://ballistics.mooshieblob.com

## Features

- 40 weapons across 9 groups with 35 dedicated mechanical X-ray action cutaways (tilting barrel, roller-delayed, lever-delayed, toggle-lock, pulley hyperburst, rotary caseless, long-recoil, straight-pull, forward gas-seal revolver, and more).
- Real-time procedural Web Audio API sound synthesis with voice-stealing protection and a WaveShaper soft-limiter so high RPM rates never clip.
- Dynamic hyperburst vs full-auto cadence switching (AN-94 600 RPM auto / 1800 RPM 2-rd hyperburst, HK G11 460 RPM auto / 2100 RPM 3-rd hyperburst).
- Suppressor simulation with baffle chamber diffusion, dry/wet ablative wipes, First-Round Pop oxygen depletion, bullet-profile wipe wear, two-way JHP/wipe lockout, Nielsen booster movement, and Schlieren optics.
- Distance-integrated aerodynamic drag and gravity ballistics telemetry across 5m, 50m, and 300m range scales and 1x down to 0.002x slow-motion time scales.

## Architecture

- `crates/ballistics-core/`: Rust simulation core (`fluid.rs` 2D Navier-Stokes + 9-point isotropic acoustic wave + Schlieren shadowgraph + flat linear-memory particle solver, `physics.rs`, `types.rs`, `weapons.rs`, `weapons_data.json`), `wasm-bindgen` exports, and `ts-rs` TypeScript binding generation (`src/lib/generated/`).
- `src/lib/wasm/`: Compiled WASM package (`pkg/`), zero-copy WebAssembly memory fluid wrapper (`fluidField.ts`), and typed TS facade (`engine.ts`, `browser.ts`).
- `src/lib/state/`, `src/lib/audio/`, `src/lib/render/`, `src/lib/components/`: Strict TypeScript controller, Web Audio DSP synthesizer, HTML5 Canvas 2D visualizers, and Svelte 5 rune UI.
- `src/hooks.server.ts` & `svelte.config.js`: Nonce-based strict Content Security Policy (`wasm-unsafe-eval`, no `unsafe-inline` / `unsafe-eval`) deployed via `@sveltejs/adapter-cloudflare`.

## Development

Prerequisites: Rust (`cargo` + `wasm32-unknown-unknown` target + `wasm-bindgen-cli`), Node 24+, and `pnpm`.

```bash
pnpm install
pnpm wasm:build
pnpm dev
```

Verify types, build, and run the parity suite + deploy dry-run:

```bash
pnpm check
pnpm build
pnpm verify
pnpm deploy:dry
pnpm deploy
```
