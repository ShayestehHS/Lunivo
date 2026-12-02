# Lunivo — Product Design & Implementation

## 1. Product Vision

Build **Lunivo**, a beautiful, extremely lightweight, offline-first, and deeply customizable browser new tab extension intended for public release.

**Product name:** Lunivo

**Tagline:** Beautiful. Lightweight. Yours.

**Product description:** Your personal new tab.

Lunivo should combine the visual elegance of Bonjourr, the customization capabilities of nightTab, and modern glass-inspired interfaces without sacrificing browser performance.

This must be a production-quality, maintainable product, not a proof of concept or a generic dashboard template.

## 2. Reference Projects

Research the following projects before making architectural and design decisions:

- https://github.com/zombieFox/nightTab
- https://github.com/victrme/Bonjourr
- https://github.com/rit3zh/glass-reflection-android
- https://github.com/joelshepherd/tabliss
- https://github.com/renewedtab/renewedtab

Study their:

- Architecture and technology stack
- Performance characteristics
- Customization systems
- Wallpaper management
- Layout systems
- Storage strategies
- UI/UX patterns
- Dependency footprint
- Licensing constraints
- Known limitations

Use these projects as references, not as codebases to blindly copy.

Prefer an independent implementation. Do not copy incompatible licensed code.

## 3. Non-Negotiable Engineering Principles

The following principles must influence every architectural decision:

- Performance first
- Offline first
- Local first
- Privacy first
- Minimum dependencies
- Native browser APIs first
- Progressive enhancement
- Lazy loading
- Modularity
- Accessibility
- Maintainability
- No unnecessary network requests
- No unnecessary background execution
- No unnecessary browser permissions
- No telemetry by default
- No unnecessary abstraction or overengineering

Opening a new tab must feel as fast and lightweight as possible.

Visual sophistication must never justify unacceptable resource consumption.

## 4. Benchmark-Driven Technology Selection

Do not blindly select React, Svelte, SolidJS, or any other framework.

Before implementing the main architecture, create small, equivalent, reproducible prototypes and benchmark the following candidates where practical:

- Vanilla TypeScript
- Svelte
- SolidJS
- Preact
- Lit
- React as a comparison baseline

Evaluate:

- Cold startup time
- Warm startup time
- JavaScript bundle size
- JavaScript parsing and execution time
- First Contentful Paint
- Time to usable dashboard
- DOM rendering cost
- Memory consumption
- CPU usage
- Multiple-tab scalability
- Implementation complexity
- Long-term maintainability

Prefer Vanilla TypeScript unless another solution demonstrates a meaningful overall advantage.

Consider Vite, native CSS, Manifest V3, IndexedDB, and native browser APIs as initial candidates, not mandatory decisions.

Document benchmark results and architectural decisions.

Do not fabricate measurements. Clearly distinguish measured results from estimates and proposed targets.

## 5. Design Direction

The visual identity should be inspired by Bonjourr and modern glass interfaces.

The product should feel:

- Minimal
- Elegant
- Calm
- Premium
- Modern
- Lightweight
- Highly polished
- Visually immersive

Avoid generic SaaS dashboards, excessive cards, unnecessary borders, and visual clutter.

The wallpaper should be a central part of the visual experience.

Design the interface around:

- Glass-inspired surfaces
- Translucency
- Subtle gradients
- Reflections
- Carefully controlled blur
- Smooth transitions
- High-quality typography
- Consistent spacing
- Context-aware contrast

Research the visual techniques used in glass-reflection-android.

Do not assume its Android rendering implementation can be directly reused on the web.

Create a reusable design system with configurable design tokens.

The settings interface must be as visually polished as the main dashboard.

## 6. Glass Rendering Engine

Investigate and benchmark different approaches to glass rendering:

1. Native CSS translucency, gradients, borders, and shadows.
2. CSS backdrop-filter.
3. SVG filters and displacement maps.
4. Precomputed wallpaper effects.
5. Canvas-based rendering.
6. WebGL-based refraction and optical effects.

Provide multiple configurable quality levels:

- Disabled
- Lightweight glass
- Frosted glass
- Advanced liquid glass

Choose a lightweight default based on benchmark results.

Advanced effects must be optional and loaded on demand.

Avoid continuous animation loops for static content.

Where possible, recompute expensive effects only when the wallpaper, element geometry, or relevant configuration changes.

Do not create a separate WebGL context for every widget.

Provide graceful fallbacks for low-performance devices and reduced-motion preferences.

## 7. Customization Engine

Customization must be a foundational architectural capability, not a collection of unrelated settings.

Every major dashboard element should be independently configurable.

Support:

- Adding and removing widgets
- Showing and hiding widgets
- Drag and drop
- Resizing
- Widget alignment
- Spacing and padding
- Individual widget appearance
- Global themes
- Custom color palettes
- Custom typography
- Border radius
- Opacity
- Shadows
- Glass effects
- Custom CSS
- Tab-local settings previews with Apply and Cancel
- Undo and redo for layout changes
- Import and export
- Reset to defaults

Support hierarchical configuration inheritance:

Global Theme → Group Style → Widget Style

Avoid duplicating inherited configuration values unnecessarily.

Use versioned, validated configuration schemas with migrations.

Design configuration to be serializable, portable, and easy for external tools or AI agents to modify.

## 8. Layout Engine

Investigate and benchmark suitable layout architectures:

- Native CSS Grid
- Flexbox
- Resizable widget grids
- Free-positioned canvas layouts
- Hybrid approaches

Support flexible widget placement without introducing unnecessary runtime overhead.

The layout system should support:

- Responsive layouts
- Drag and drop
- Resizing
- Alignment guides
- Snap to grid
- Configurable spacing
- Layout persistence
- Layout locking
- Different display resolutions

Separate normal viewing mode from editing mode.

Drag-and-drop and layout-editing dependencies must not be loaded during normal new tab startup unless required.

Prefer a lightweight grid-based initial implementation while keeping the architecture extensible toward free-positioned layouts.

## 9. Widget Architecture

Treat all major dashboard elements as widgets, including:

- Clock
- Date
- Greeting
- Search bar
- Bookmarks
- Bookmark groups
- Quick links
- Notes
- Weather
- Custom text
- Image
- Spacer
- Custom API-backed widgets

Each widget should have:

- Stable identifier
- Type
- Versioned configuration
- Layout metadata
- Appearance overrides
- Lifecycle management
- Optional capabilities
- Lazy-loading support

Support multiple instances of the same widget type.

Do not load inactive widgets or their dependencies.

Design a widget registry that supports adding new widget types without modifying unrelated modules.

External or custom widgets must not execute arbitrary remote JavaScript in privileged extension contexts.

Any future plugin architecture must comply with Manifest V3 and Chrome Web Store security requirements.

## 10. Bookmark Management

Provide a powerful bookmark management experience inspired by nightTab.

Support:

- Custom bookmark titles
- URLs
- Favicons
- Custom icons
- Custom uploaded icons
- Nested groups
- Drag-and-drop ordering
- Individual bookmark styling
- Group styling
- Configurable icon sizes
- Grid and list layouts
- Collapsible groups
- Search and filtering
- Import and export

Offer read-only integration with Chrome bookmarks. Show a compact set of starter shortcuts on first use; choose the count during layout design. When integration is enabled, prefer browser bookmarks and fill any remaining starter slots from defaults bundled with Lunivo. Skip duplicate URLs. Without permission, use bundled defaults only. Once the user removes shortcuts or hides the widget, respect that choice rather than refilling it. Editing or removing a Lunivo shortcut must never modify the browser's bookmarks.

Do not request bookmark permissions unless the user enables that integration.

Cache icons locally where permitted.

The dashboard must not fetch bookmark icons from remote services every time a new tab is opened.

## 11. One Dashboard per Browser Profile

Each browser profile has one customizable dashboard. All open Lunivo tabs read the same committed configuration, including layout, widgets, bookmarks, theme, wallpaper collections, and rotation preferences.

Preview settings changes only in the editing tab. Apply commits the changes and propagates them to all open Lunivo tabs without reloading. Cancel discards the local draft and shows the latest committed settings.
Apply only the fields changed by the editor. Preserve unrelated changes from other tabs. If a changed field has also been edited elsewhere, resolve that conflict rather than silently overwriting the saved value.

## 12. Wallpaper System

The wallpaper system is a core product feature.

It must be modular, offline-first, performant, and visually polished.

Provide three primary sections:

### Discover

An infinite online wallpaper discovery experience.

Users should be able to:

- Browse an effectively unlimited stream of wallpapers
- Navigate through wallpapers individually
- Preview wallpapers
- Search and filter
- Select a wallpaper
- Save wallpapers locally
- Add wallpapers to collections
- Favorite wallpapers
- View download progress

Use a visually immersive carousel inspired by modern glass interfaces.

Support keyboard, mouse, and trackpad navigation.

Investigate the interaction and animation techniques demonstrated in glass-reflection-android.

Use pagination, bounded prefetching, and virtualization.

Do not load an unlimited number of images into memory.

Abstract wallpaper sources behind a provider interface.

Research suitable providers and their API restrictions, attribution requirements, rate limits, licensing terms, and offline caching policies.

Do not select a provider that prohibits the intended offline behavior.

Avoid embedding private API credentials in the distributed extension.

### My Library

A local library containing:

- User-uploaded images
- Explicitly downloaded wallpapers
- Automatically prefetched wallpapers
- Favorites
- Cached wallpapers

All explicitly saved wallpapers must remain usable without internet access.

Provide search, filtering, sorting, deletion, and storage management.

### Collections

Allow users to create custom wallpaper collections.

Allow the dashboard rotation schedule to draw from one or more collections.

A wallpaper may belong to multiple collections without duplicating its binary data.

## 13. Wallpaper Upload Experience

Create a polished local image-import experience.

Support:

- Drag and drop
- File picker
- Multiple files
- Clipboard image import
- Folder import where supported
- Image previews
- Resolution and file-size information
- Progress indicators
- Cancellation
- Error handling
- Duplicate detection

The preferred animation is a dotted or halftone-style image reveal during processing, inspired by the provided upload reference video.

Reference asset: `1000017391.mp4`, if available in the repository or supplied separately.

Inspect the actual reference video before implementing its visual behavior.

If the video is unavailable, document that limitation rather than claiming to reproduce it exactly.

The animation should communicate real processing progress whenever possible.

Images should be imported into local storage, not uploaded to an external server.

Avoid expensive animation or image processing on the main thread.

Benchmark CSS, Canvas, and shader-based implementations of the reveal animation.

## 14. Wallpaper Rotation Engine

Support the following rotation modes:

- Manual
- Every new tab
- Every browser startup
- Every minute
- Custom time interval
- Daily
- Weekly

Allow users to select wallpaper sources:

- Local library
- Online discovery
- Favorites
- Selected collections
- Multiple collections
- Combined local and online sources

Support playback strategies:

- Sequential
- Random
- Shuffle without repetition until the collection is exhausted

Allow users to configure whether wallpaper changes affect existing open dashboard tabs or only newly opened tabs.

Support configurable transitions:

- None
- Crossfade
- Blur reveal
- Dither reveal
- Advanced liquid transition

Advanced transitions must be optional and lazy-loaded.

When offline, continue rotating locally available wallpapers.

Never block new tab rendering while downloading an image.

Persist rotation state, timestamps, and shuffle history.

Use event-driven scheduling instead of continuous background polling.

When no dashboard is visible, prefer timestamp-based reconciliation instead of unnecessary periodic wakeups.

## 15. Background Downloads and Prefetching

Implement a persistent, event-driven wallpaper download queue.

Support:

- Explicit downloads
- Automatic prefetching
- Configurable cache size
- Configurable prefetch limits
- Concurrency limits
- Download progress
- Retry policies
- Exponential backoff
- Cancellation
- Deduplication
- Recovery after service worker termination
- Recovery after browser restart
- Graceful offline behavior

Allow users to choose between:

- Download only explicitly selected wallpapers
- Automatically download wallpapers matching their preferences
- Disable automatic downloads entirely

Never perform unbounded background downloads.

Use Manifest V3 service workers correctly.

Do not implement artificial keep-alive mechanisms.

Persist jobs and reconcile unfinished work when the service worker restarts.

Respect provider policies and network restrictions.

## 16. Image Processing and Storage

Investigate and benchmark:

- IndexedDB
- OPFS
- Cache Storage
- Native IndexedDB APIs versus lightweight wrappers
- WebP
- AVIF
- JPEG
- Browser-native image decoding
- ImageBitmap
- OffscreenCanvas
- Web Workers

Choose storage strategies based on real measurements, reliability, and browser compatibility.

Recommended initial direction:

- Store image binaries as blobs.
- Store metadata separately.
- Generate lightweight thumbnails.
- Generate display-optimized image variants.
- Preserve originals according to user preferences.
- Use content hashing for deduplication.
- Avoid Base64 image storage.
- Avoid unnecessary binary copies.
- Revoke unused object URLs.
- Limit concurrent image decoding.
- Release unused image resources.

Account for screen resolution and device pixel ratio.

Do not decode 4K or 8K images unnecessarily on smaller displays.

Benchmark image quality, decoding performance, disk consumption, and memory usage.

## 17. Storage Management

Provide a storage management interface showing:

- User-uploaded images
- Explicit downloads
- Automatically cached wallpapers
- Thumbnails
- Other extension data
- Total storage consumption

Support configurable storage limits.

Automatically evict only eligible temporary cached assets.

Never automatically delete user-uploaded images, favorites, explicitly saved wallpapers, or images added to collections. Adding an image to a collection counts as an explicit save.

Implement a suitable eviction policy, such as LRU, for temporary assets.

If evicting temporary assets cannot free enough space, pause the download, notify the user, and let them choose which images to delete.
Library file deletion requires its own confirmation and takes effect immediately; it is not part of a settings draft.

Support complete local backup and restore, including an optional archive containing wallpaper binaries.

## 18. Wallpaper Appearance Customization

Provide live configuration of:

- Brightness
- Contrast
- Saturation
- Blur
- Opacity
- Dark or light overlays
- Gradient overlays
- Vignette
- Zoom
- Image position
- Crop and fit modes
- Automatic color palette extraction

Allow themes and widget appearance to adapt to wallpaper colors.

Ensure text remains readable across different wallpaper types.

Prefer efficient CSS-based effects where appropriate.

Avoid repeatedly processing unchanged wallpaper data.

## 19. Critical Rendering Path

Design the application around three execution layers:

### Layer 1 — Critical New Tab Runtime

Contains only what is required to display the dashboard:

- Minimal HTML
- Critical CSS
- Minimal JavaScript
- Essential configuration
- Current wallpaper
- Active widgets

The dashboard should render without waiting for a network request or background service worker initialization.

### Layer 2 — On-Demand Features

Load only when explicitly required:

- Settings
- Wallpaper discovery
- Image import
- Layout editor
- Advanced effects
- Theme editor
- Storage management

### Layer 3 — Background Services

Event-driven modules responsible for:

- Downloads
- Persistent job management
- Scheduling
- Cache maintenance
- Background image processing

Keep this layer inactive when no work is required.

## 20. Performance Budgets

Create machine-readable performance budgets.

Use the following initial targets as hypotheses to validate:

| Metric | Initial target |
|---|---|
| Warm FCP | Under 50 ms |
| Cold FCP | Under 100 ms |
| Warm local wallpaper presentation | Under 150 ms |
| Initial uncompressed JavaScript | Under 30 KB |
| Initial CSS | Under 15 KB |
| Idle JavaScript heap | Under 5 MB |
| Idle CPU usage | As close to zero as possible |
| Required startup network requests | Zero |
| Continuous background execution | Zero |
| Unnecessary content scripts | Zero |
| Animation frame rate | 60 FPS on supported hardware |
| Layout shift | Zero |

Document the test environment and exact metric definitions.

Measure JavaScript heap, renderer memory, image memory, and GPU resource usage separately where possible.

These are initial targets, not permission to manipulate benchmarks.

If a target is unrealistic, report the measured results, explain the bottleneck, and propose a justified revision.

## 21. Performance Benchmark Suite

Create a dedicated benchmark subsystem inside the repository.

Compare Lunivo against:

- Chrome default new tab
- Bonjourr
- nightTab
- Tabliss
- Renewed Tab

Use equivalent configurations whenever possible.

Include:

- Cold browser startup
- Warm new tab startup
- Opening 100 tabs sequentially
- Keeping 50 tabs open
- Multiple visible and hidden tabs sharing one dashboard
- Offline startup
- Full HD and 4K wallpapers
- Dashboard with 500 bookmarks
- Gallery containing 10,000 wallpaper records
- Rapid gallery navigation
- Importing 100 images
- Background downloading during new tab startup
- Wallpaper transitions
- Different glass rendering techniques
- Thirty-minute idle CPU measurement
- Memory leak detection
- Service worker termination and recovery
- Storage performance
- Constrained-container baseline (2 vCPUs, 2 GiB RAM): compare stock Chrome and Chrome with Lunivo under identical limits and fixtures. Report startup latency, idle and peak container memory, CPU time, dashboard JS heap, and the graphics backend. Distinguish measured differences from estimates.

Use appropriate tools:

- Playwright
- Chrome DevTools Protocol
- Chrome Tracing
- Performance API
- Resource and memory instrumentation

Collect p50, p95, and p99 measurements.

Use pinned browser versions, consistent datasets, repeatable fixtures, and documented hardware conditions.

Separate functional correctness from performance measurements.

Generate machine-readable JSON reports and human-readable Markdown reports.

Create CI performance regression checks with statistically appropriate thresholds.

Do not treat noisy shared CI measurements as reliable absolute hardware benchmarks.

## 22. Public Release Requirements

Lunivo is intended for public distribution.

Implement according to Chrome Web Store and Manifest V3 requirements.

Include:

- Minimal permissions
- Optional permissions for optional functionality
- Strict Content Security Policy
- No remotely executed code
- Secure handling of external data
- Input sanitization
- Safe URL handling
- Privacy documentation
- Third-party attribution
- License compatibility review
- Reproducible production builds
- Accessibility
- Internationalization-ready architecture
- Responsive interfaces
- Automated testing

Do not add analytics, telemetry, mandatory accounts, or a backend service without explicit justification and approval.

The core extension must work independently of external services.

Do not assume the Lunivo name is legally or commercially available. Document any necessary pre-release name and trademark checks.

Once an installable Lunivo product build exists, maintain a permanent test-build delivery directory at `/opt/lunivo/releases/latest/`:

- `lunivo.zip`: directly installable unpacked extension structure at the archive root.
- `unpacked/`: loadable extension directory with `manifest.json` at its root.
- `build-info.json`: build version, Git commit, build date, phase, verification status, and known limitations.
- `CHANGELOG.md`: changes in the delivered build.
- `SHA256SUMS`: checksums for the delivery artifacts.

Exclude development dependencies, private URLs, credentials, benchmark data, and unnecessary source artifacts. These paths are for verified product builds, not Phase 0 experiments.

## 23. Repository Organization

Start with a modular architecture similar to:

```text
lunivo/
├── src/
│   ├── core/
│   ├── newtab/
│   ├── widgets/
│   ├── bookmarks/
│   ├── layout/
│   ├── settings/
│   ├── themes/
│   ├── wallpapers/
│   │   ├── providers/
│   │   ├── discovery/
│   │   ├── library/
│   │   ├── collections/
│   │   ├── processing/
│   │   ├── downloads/
│   │   └── rotation/
│   ├── effects/
│   ├── storage/
│   ├── background/
│   └── shared/
├── benchmarks/
│   ├── frameworks/
│   ├── competitors/
│   ├── startup/
│   ├── rendering/
│   ├── memory/
│   ├── storage/
│   ├── fixtures/
│   ├── reports/
│   └── budgets.json
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── docs/
│   ├── architecture/
│   ├── research/
│   ├── decisions/
│   ├── performance/
│   ├── design/
│   └── roadmap/
├── AGENTS.md
└── README.md
```

Adjust this structure based on actual architectural needs.

Avoid creating unnecessary packages, services, abstractions, or empty modules.

Use English for all source code, comments, documentation, commit messages, and identifiers.

## 24. Agent-Friendly Development Environment

Create an excellent development harness for coding agents.

Provide documented commands for:

- Installing dependencies
- Starting development
- Building the extension
- Loading the unpacked extension
- Running unit tests
- Running integration tests
- Running browser tests
- Capturing screenshots
- Running benchmarks
- Generating benchmark reports
- Checking bundle sizes
- Inspecting storage fixtures
- Resetting test data
- Packaging a production release

Use Playwright to enable agents to interact with the real extension UI.

Provide deterministic fixtures for wallpapers, widgets, bookmarks, and shared dashboard settings.

Automate visual regression testing where practical.

Agents must be able to validate implementation results without requiring continuous human interaction.

Maintain AGENTS.md with architectural rules, performance requirements, available commands, and testing procedures.

## 25. Implementation Roadmap

### Phase 0 — Research and Architecture

- Inspect the existing repository.
- Research reference projects.
- Review licensing.
- Research wallpaper providers.
- Build framework benchmark prototypes.
- Benchmark glass rendering approaches.
- Benchmark storage and image processing approaches.
- Select the initial technology stack.
- Document architectural decisions.
- Establish performance budgets.

### Phase 1 — Core Foundation

- Manifest V3 extension.
- Minimal new tab runtime.
- Configuration schemas.
- Storage abstraction.
- Design system.
- Theme engine.
- Basic performance instrumentation.
- Automated development and testing harness.

### Phase 2 — Core Dashboard

- Widget registry.
- Clock and date.
- Search widget.
- Bookmark widgets.
- Layout engine.
- Shared dashboard configuration with tab-local preview, Apply propagation, and Cancel.
- Appearance customization.
- On-demand settings interface.

### Phase 3 — Wallpaper Foundation

- Local image imports.
- Wallpaper library.
- Image optimization.
- Thumbnail generation.
- Collections.
- Offline rendering.
- Rotation engine.
- Storage management.

### Phase 4 — Online Wallpaper Discovery

- Provider abstraction.
- Infinite discovery carousel.
- Persistent background download queue.
- Prefetching.
- Favorites.
- Offline fallback.
- Provider attribution.

### Phase 5 — Advanced Visual Experience

- Polished glass effects.
- Optional advanced refraction.
- Wallpaper upload reveal animation.
- Wallpaper transitions.
- Theme extraction.
- Advanced customization.
- Visual regression tests.

### Phase 6 — Optimization and Public Release

- Full competitor benchmarks.
- Performance profiling.
- Memory leak investigation.
- Accessibility review.
- Security review.
- Cross-resolution testing.
- Production packaging.
- Privacy policy.
- Release documentation.

## 26. Execution Instructions

Do not stop after producing a plan.

Start by inspecting the repository and existing files. Preserve unrelated existing work.

Then perform the research, build runnable benchmark prototypes, record results, make evidence-based decisions, and proceed with implementation.

Implement incrementally in independently testable phases.

After every significant phase:

- Run relevant tests.
- Run relevant benchmarks.
- Inspect actual UI screenshots.
- Verify offline behavior where applicable.
- Check bundle size and resource consumption.
- Document completed work.
- Record unresolved issues.
- Update the implementation roadmap.

Make reasonable engineering decisions autonomously when they are reversible.

Request clarification only for genuinely blocking product decisions, legal constraints, or irreversible architectural choices.

If an external resource, benchmark environment, or reference asset is unavailable, document the limitation and continue with the best verifiable alternative.

Do not fabricate completed work, benchmark results, or test outcomes.

Do not introduce a dependency without evaluating its necessity and performance impact.

The final product must prioritize the quality of the actual user experience, not merely the number of implemented features.

**Build Lunivo as a beautiful, highly customizable new tab experience that feels almost as lightweight as a native browser feature.**