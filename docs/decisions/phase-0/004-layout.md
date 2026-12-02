# ADR 004: Keep the edit path separate; layout selection provisional

**Status:** accepted separation of view/edit; no measured performance winner.

Five [fixture modes](../../../benchmarks/layout/) were exercised in a sandboxed browser at 390px and 1280px widths. [Observed widget rectangles](../../../benchmarks/reports/phase0-functional/layout-smoke.json) show no horizontal page overflow for this three-widget scene. The controller opened each layout without a request for `edit.js`, invoked Edit with Enter, reordered a widget by keyboard, and verified order and selected mode after reload. This proves an edit module can be kept off the normal view path. It does not show that the full layout editor works or that CSS grid is fastest. The positioned fixture uses absolute placement, not an unrestricted freeform editor.

Grid remains a candidate for the responsive viewing surface. Flex, resizable grid, positioned and hybrid are not rejected on performance grounds. Before acceptance, measure interaction frame times, reflow, resize persistence and dense layouts on the qualified runner. A need for arbitrary overlapping placements would change the product behavior rather than just the rendering mechanism.
