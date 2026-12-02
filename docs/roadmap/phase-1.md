# Phase 1: Core foundation

The new-tab override lives in `src/`, separate from the Phase 0 experiments. `npm run package` produces a verified local test build in `releases/latest/`.

Design read: a calm, minimal new tab for desktop Chrome; energy 1, rhythm 1, motion 1.

## Implementation decisions

- Use Vanilla TypeScript and native CSS, as preferred by the [specification](../superpowers/specs/lunivo.md#4-benchmark-driven-technology-selection). The small dependency-free runtime is reversible; this is not a winner selected from qualified benchmark measurements.
- The extension page is the only runtime. Chrome grants `storage` for profile-local settings. No host permission, content script, or background worker is needed. The system theme paints without a storage response.
- One `preferences` document holds `{ version, revision, theme }`. Decode the unversioned theme-only representation in memory and write v1 on the next change. Damaged and newer documents are never rewritten as defaults. The profile-origin Web Lock spans read, revision comparison, and write; `storage.onChanged` applies the committed appearance in open tabs. This storage is for settings, not images.
- Appearance is calm and static. The horizon gradient gives the empty new tab depth without an image request. The serif title is the focal point; system text keeps the Theme control legible. The footer separates that control from the center, and the same restrained green carries into keyboard focus. There are no new logo or image assets.

## Startup marks

Inspect `performance.getEntriesByName()` in the extension DevTools. `lunivo:startup` records the start of the new-tab module body (not navigation or dependency evaluation). `lunivo:ready` records completion of the initial settings read and render, including the fallback if settings cannot be read. `lunivo:startup-to-ready` measures the interval between those marks. Chrome’s `first-contentful-paint` is a distinct metric and can precede preference readiness. There is no reporting endpoint.

## Scope and evidence

The packaging gate runs TypeScript, unit tests, and sandboxed Chrome for Testing checks. The browser cases exercise offline startup, the theme interaction, a full browser restart, concurrent writes and rejection of damaged or future settings. The test build reports Chrome’s version and exact artifact sizes in `build-info.json`; the test output retains desktop and narrow screenshots.

Phase 2 is the dashboard: widget registry, layout, bookmarks, and the on-demand editor with tab-local drafts. No wallpaper storage backend or Discover rollout follows from this foundation. The [Phase 0 performance and distribution gates](phase-0.md) remain open.
