# ADR 006: Glass must settle and degrade independently

**Status:** accepted lifecycle and fallback constraints; production quality thresholds and default provisional.

[Aligned screenshots](../../../benchmarks/reports/phase0-functional/glass/) cover off, CSS translucency, backdrop, SVG, precomputed blur, Canvas and shared WebGL across HD/4K and 1/8 surfaces. Their optical quality differs: the shared WebGL path samples the wallpaper rather than arbitrary DOM, while precomputed effects cannot reflect live content. The [functional browser test](../../../benchmarks/tests/rendering.spec.ts) exercises CSS capability fallback and WebGL loss/restoration, a single shared canvas, static frame/draw counters, simulated visibility and reduced motion. The synthetic reveal shows CSS, Canvas and shader progress steps; it is not the missing reference video or proof of an animated upload.

The fixture's software backend and equally placed but optically unequal effects do not establish comparable performance. The browser test is not a hardware GPU or accessibility audit. Treat off and CSS as independent fallback candidates; do not make a graphics context or an animation loop necessary for a readable new tab. Prefer separately loaded advanced code in production; this fixture preloads both wallpapers and is not evidence that it already does that.

**Rejected:** one WebGL context per widget; a continuous static render loop; selecting a default using Android performance or host screenshot times. Revisit after quality-matched presentation traces, frame percentiles, CPU/heap/overall-memory deltas and real visibility toggles under both a software baseline and a supported hardware backend.
