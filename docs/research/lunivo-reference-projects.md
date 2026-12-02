# Lunivo reference projects and provider constraints

Research date: 2026-12-01. Facts below are observed in the linked first-party repositories or provider documentation. No startup, memory, CPU, bundle, or rendering benchmarks were run; performance statements are therefore qualitative or unavailable.

## Reference projects

### nightTab

**Observed facts.** The pinned upstream snapshot (see [source index](source-index.json)) describes a configurable new-tab page for layout, style, backgrounds, and bookmarks. At this snapshot its MV3 manifest overrides `newtab` with `index.html` and declares no permissions. The package manifest lists Webpack 5 build tooling, TypeScript/CSS tooling, SortableJS, Moment, and Web Font Loader; these are declarations, not proof that every package is shipped. It declares GPL-3. The README documents local image/video backgrounds and versioned example setups.

**Lunivo relevance.** Strong reference for bookmark/group customization and responsive layout controls. GPL-3 is a copyleft constraint: use behavior as inspiration, not copied implementation, unless Lunivo's distribution and source obligations are intentionally compatible. The manifest's permissionless shape supports a local-first baseline. The repository does not provide reproducible performance measurements; do not claim its speed beyond its own “neutral”/feature descriptions.

### Bonjourr

**Observed facts.** At the pinned revision in the [source index](source-index.json), the official README describes a customizable browser home page with search, clock, weather, quick links, Pomodoro, dark mode, custom CSS/fonts, translations, and dynamic backgrounds. It identifies plain TypeScript/CSS and no framework. The build is Deno-task based (`deno.json` / `deno.lock`), not a root npm `package.json`; the lock includes runtime, build, and test/tool packages, which must not be conflated with extension-shipped bytes. The Chrome manifest is MV3, requires `storage`, and lists `bookmarks`, `topSites`, and `search` as optional permissions. The changelog records local images/video, background controls, preloading/resolution changes, and a local-file migration from IndexedDB to CacheStorage.

**Lunivo relevance.** Best visual/UX reference for an immersive, calm new-tab surface while retaining broad customization. The IndexedDB-to-CacheStorage migration is evidence that image persistence has operational tradeoffs; Lunivo should make storage/cache failure and quota behavior explicit. GPL-3 requires avoiding direct code reuse unless compatible. No independently reproducible performance numbers were found.

### glass-reflection-android

**Observed facts.** The pinned upstream snapshot in the [source index](source-index.json) describes an Android cloth-physics image carousel with glass buttons reflecting/refracting content. Its local glass module requires a development build, is Android-only, and does not run in Expo Go; the README suggests a normal glass effect on iOS. `package.json` declares Expo SDK 58, React Native 0.88, Expo Router, Reanimated, Skia and related packages. The root `LICENSE` file is MIT text naming Expo copyright; that alone does not establish licensing for all source contributions, fonts, or media.

**Lunivo relevance.** Useful visual evidence for bounded reflection/refractive highlights, shared provider state, and configurable quality knobs. It is not a web implementation: Android native module assumptions, cloth physics, and Skia/React Native dependencies cannot be transplanted into a browser extension. Treat CSS backdrop-filter/SVG/canvas/WebGL as separate web options and benchmark them. The root MIT text is not enough to conclude every contribution or asset is reusable; do not copy code or assets without checking their individual terms.

### Tabliss

**Observed facts.** The pinned upstream snapshot in the [source index](source-index.json) describes a customizable Firefox/Chrome new-tab page. Its Chromium MV3 manifest overrides `newtab` and declares `storage`. `package.json` separates runtime dependencies (React 18, date-fns, react-intl, webextension-polyfill, Sentry and others) from build/test tooling (Webpack, TypeScript, Sass, Jest); this declaration is not a shipped-byte inventory. The changelog records movable/repeatable widgets, background rotation, image-quality selection, storage engine changes, import/export, error UI, and crash/failure fixes. The package declares GPL-3.0.

**Lunivo relevance.** Strong reference for widgetized composition, i18n, background rotation, cache persistence, and defensive handling of individual widget failures. Its package declares a broader dependency set than the plain-TypeScript reference above; do not equate declarations with bytes at startup. Consider lazy loading only after measuring Lunivo's own bundle and load path. GPL-3.0 again argues for independent implementation.

### Renewed Tab

**Observed facts.** The supplied GitHub URL was a dead-end, not the publisher's source. The publisher's official [Renewed Tab website](https://renewedtab.com/en/) links the official source at `gitlab.com/renewedtab/renewedtab`; the [Firefox Add-ons listing](https://addons.mozilla.org/en-US/firefox/addon/renewed-tab/) names rubenwardy as publisher and reports version 1.27.0 on retrieval date 2026-12-01. The pinned source revision and first-party evidence are in the [source index](source-index.json). It is a React/TypeScript, Webpack-built new-tab with draggable/resizable widgets, browser-local settings, curated background rotation and configurable sources. The GitLab package declares GPLv3+; Mozilla lists GPL-3.0-only. Preserve this distinction and review individual asset/dependency terms. Do not infer the package's shipped dependency bytes from its manifest.

## Wallpaper and provider constraints

### Unsplash

Unsplash's official API requires attribution and has API guidelines, rate limits, hotlinking requirements, and restrictions on downloading/redistributing API images; consult the current [Image API documentation](https://unsplash.com/developers) and [API guidelines](https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines). The API documentation is the source of truth for endpoint behavior and access keys. Do not bundle Unsplash images into the extension or proxy them casually. A provider adapter should preserve required source/photographer attribution, use documented URLs, cache only within the provider's terms, and handle rate-limit/offline states. Exact quota values are intentionally not repeated here because they can change.

### Wikimedia Commons

Commons provides a MediaWiki API ([API docs](https://commons.wikimedia.org/wiki/Commons:API)) and publishes reuse guidance ([licensing policy](https://commons.wikimedia.org/wiki/Commons:Licensing/en), [technical reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia/technical/en)). Licensing is per file and may require attribution, license notice, and share-alike terms; Commons itself warns that it does not warrant the correctness of every file's copyright status. Lunivo must retain per-asset metadata (source URL, author, license, required attribution), show attribution where required, and avoid treating Commons as a single blanket license.

### Local/user-supplied wallpapers

User uploads avoid provider API/rate-limit dependencies but still require storage/quota and decode safeguards. Bonjourr's official changelog demonstrates that local-image persistence may move between IndexedDB and CacheStorage ([changelog](https://github.com/victrme/Bonjourr/blob/master/CHANGELOG.md)); Tabliss documents cache/storage error handling ([changelog](https://github.com/joelshepherd/tabliss/blob/main/CHANGELOG.md)). Lunivo should keep a local original or object URL strategy with quota/error UI, revoke object URLs, and avoid assuming persistent storage is granted.

## Browser architecture constraints

Chrome's official new-tab override documentation limits an extension to one overridden page and documents `chrome_url_overrides` ([override pages](https://developer.chrome.com/docs/extensions/develop/ui/override-chrome-pages)). The official storage API requires the `storage` permission and supports storing/retrieving user data ([storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)). These support a Manifest V3, single-entry new-tab shell with explicit local persistence and the minimum permissions. Provider/network features should be optional and isolated from the offline baseline.

## Recommendations vs unavailable measurements

**Recommendations (derived from the observed facts):** start with a permission-minimal MV3 shell; keep the core dashboard local/offline; model widgets and wallpaper providers behind independent adapters; persist versioned serializable configuration; lazy-load editing, advanced glass, and network providers; retain wallpaper attribution metadata; provide cache/quota/offline fallbacks; and implement web glass effects independently rather than porting Android native code.

**Unavailable measurements:** none of the repositories supplies a comparable cold/warm startup, FCP, parse/execute, memory, CPU, multi-tab, or rendering benchmark in the inspected primary materials. Lunivo must measure these with its own reproducible prototypes rather than borrowing qualitative claims such as “fast” or “lightweight.”
## Phase 0 T1 artifacts

The [feature matrix](lunivo-reference-matrix.md) records evidence and justified unknowns for the requested comparison dimensions. [source-index.json](source-index.json) records each source URL, pinned revision or retrieval date, claim, and scope. No performance rankings or measurements are inferred from README language.

