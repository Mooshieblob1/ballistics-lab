# Ballistics Lab

Interactive firearm ballistics, suppressor gas dynamics, mechanical X-ray cutaway, and RPM simulator running completely client-side with Web Audio DSP synthesis and HTML5 Canvas rendering.

Live site: https://ballistics.mooshieblob.com

## Features

- 40 weapons across 9 groups with 35 dedicated mechanical X-ray action cutaways (tilting barrel, roller-delayed, lever-delayed, toggle-lock, pulley hyperburst, rotary caseless, long-recoil, straight-pull, forward gas-seal revolver, and more).
- Real-time procedural Web Audio API sound synthesis with voice-stealing protection and a WaveShaper soft-limiter so high RPM rates never clip.
- Dynamic hyperburst vs full-auto cadence switching (AN-94 600 RPM auto / 1800 RPM 2-rd hyperburst, HK G11 460 RPM auto / 2100 RPM 3-rd hyperburst).
- Suppressor simulation with baffle chamber diffusion, dry/wet ablative wipes, First-Round Pop oxygen depletion, Nielsen booster movement, and Schlieren optics.
- Distance-integrated aerodynamic drag and gravity ballistics telemetry across 5m, 50m, and 300m range scales and 1x down to 0.002x slow-motion time scales.

## Development

```bash
pnpm install
pnpm dev
```

Build, verify, and deploy to Cloudflare Workers Static Assets:

```bash
pnpm build
pnpm verify
pnpm deploy:dry
pnpm deploy
```
