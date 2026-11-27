# Architecture Brief — MaiaCoelho Portfolio

## Route Map
| Route | Primary Files |
| :--- | :--- |
| `/` | `src/app/page.tsx`, `src/app/layout.tsx`, `src/components/sites/maiacoelho/*` |

## Visual & Design Tokens
- **Palette**:
  - `--ink`: `#0f0f0e` (field background, text on light tiles)
  - `--ink-2`: `#1b1a18` (dark tiles, translucent HUD pills)
  - `--paper`: `#ebe8e1` (light tiles, slide-out sheet, text on dark)
  - `--muted`: `#8a877f` (secondary text on dark)
  - `--signal`: `#ff4f1a` (brand accent)
  - Derived: `--muted-paper: #6f6c65`, `--ink-soft: #4b4943`, `--paper-soft: #c9c6be`, `--hot: #ffffff`
- **Typography** (self-hosted WOFF2 in `public/sites/maiacoelho/fonts/`):
  - Sans: `Space Grotesk` (`300..700` variable)
  - Serif: `Fraunces` (`400 italic`)
  - Mono: `Space Mono` (`400`, `700`)

## Spatial Architecture & Interactions
1. **Endless Wrapped WebGL Tile Field (`Three.js` + `ShaderMaterial`)**:
   - 7-column packed world (`colWidth: 420`, `gap: 36`) wrapping seamlessly in both X and Y axes around the camera.
   - Velocity-driven barrel distortion (`1 - 2*uBend*r²/(1+r²)`) in the vertex shader, chromatic RGB split (`uShift`), SDF rounded tile corners (`radius: 10`), and hover zoom/cross-fade in the fragment shader.
   - Input drivers: pointer drag & fling with friction (`0.925`), mouse wheel/trackpad pan, held arrow keys (`1500 px/s`), idle wandering drift (`22 px/s`), and Enter/Space keyboard aim under center crosshair.
2. **HUD & Navigation Flights**:
   - Top HUD: MaiaCoelho mark (`hero`), `Services` (top-aligned 2-column services block), `Work 01/03` (cycles portfolio showcases with golden-angle turn preference), `Contact` (flies to contact tile and opens sheet at 70% flight), `Sound` pill with 4 dancing equalizer bars.
   - Bottom HUD: orbiting accent indicator + pointer/touch hint, live `BRT` (`America/Sao_Paulo`) clock, and live `X`/`Y` coordinates.
   - Mobile (`<= 640px`): wordmark collapses to the MaiaCoelho symbol, work counter & sound label & X/Y coordinates hide, sheet slides from bottom (`max-height: 86svh`).
3. **Slide-Out Detail Sheet**:
   - GSAP `CustomEase` (`maiacoelho`: `0.2,0.8,0.1,1`) panel entrance + `SplitText` masked line reveal on heading.
   - Project sheet: autoplay video/poster (`16:9`), index kicker, title, description, Role/Year/Live metadata list, external CTA.
   - Contact sheet: large `mailto:` link with accent underline hover + `Copy address` button with left-to-right ink wipe & Web Audio chime.
4. **Procedural Web Audio Synthesizer (`sound.ts`)**:
   - Generated entirely with Web Audio API (`ambient` detuned saw pad + tape wow, `air` room noise, speed-reactive `whoosh`, `tick`, G-major pentatonic `tap`, `swoosh`, `chime`, `sweep`, convolver reverb + compressor + limiter).
