# Lunivo

- Product scope and phase boundaries: `docs/superpowers/specs/lunivo.md`, §25. Keep experiments in `benchmarks/` out of the extension in `src/`.
- Startup: render local assets before any async dependency resolves. Keep initial CSS under 15,000 bytes and JS under 30,000 bytes, uncompressed. Keep settings and provider code off the eager path. Do not equate asset sizes or a CI smoke with qualified timings.
- Preferences: `chrome.storage.local` is the canonical profile store. Read through the versioned decoder; serialize writes through the preference module. Preserve unsupported or damaged data on read failure.
- Verification: `npm run check`, then `npm test` for Phase 1. Browser tests use a private profile and the Chrome sandbox. See `README.md` for the Chrome executable override and local packaging.
- Performance calibration or public distribution: read the open gates in `docs/roadmap/phase-0.md` before running comparative measurements or making release claims.
