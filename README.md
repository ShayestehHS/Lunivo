# Lunivo

Lunivo is an offline-first Chrome new-tab extension with a clock, date, web search, bookmark shortcuts, and locally stored wallpapers.

## Install the GitHub beta

1. Download `lunivo.zip` from [GitHub Releases](https://github.com/ShayestehHS/Lunivo/releases) and extract it. For a local build, use `releases/latest/unpacked/` instead.
2. In Chrome, open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the directory containing `manifest.json`.
4. Open a new tab. Use **Settings** to preview accents, rearrange widgets, or manage dashboard backups. **Apply** saves changes to all Lunivo tabs; **Cancel** or **Close settings** restores the latest saved dashboard.

Chrome permits only one active new-tab override. If another extension wins, disable that extension’s override before testing Lunivo. Remove Lunivo in `chrome://extensions` to restore Chrome’s new tab.

Open **Wallpapers** to import JPEG, PNG, or WebP images. Set an image immediately, or rotate through the library, favorites, or collections. Use **Wallpaper backup** to export or restore the library with its originals and collection membership. Imported images never leave Chrome.

The bundled default wallpaper is a cropped WebP of [Sunset from Going-to-the-Sun Road](https://commons.wikimedia.org/wiki/File:Sunset_from_Going-to-the-Sun_Road_(43211200684).jpg), a public-domain photograph by Glacier National Park / U.S. National Park Service. It loads from the extension, not from Wikimedia.

## Develop and verify

Use Node.js 22+ and Chrome for Testing. Python 3 is needed only for packaging.

```sh
npm ci
npx playwright install chromium
npm run check
npm test
npm run package
```

Set `LUNIVO_CHROME` to an existing Chrome for Testing binary instead of downloading Chromium. `npm run dev` builds and opens an isolated, headed browser; close it to discard its temporary profile. `npm run build` alone writes `dist/unpacked/` for manual loading. `npm run test:browser` uses an existing build and writes screenshots under `test-results/`. Each test makes its own temporary Chrome profile.

`npm run package` verifies the build before replacing `releases/latest/`. `build-info.json` records the browser and whether build inputs differed from the recorded Git commit. Verify the archive and unpacked files with `(cd releases/latest && sha256sum -c SHA256SUMS)`. This is a local test build, not a Web Store release.

Lunivo stores the dashboard and wallpaper library in the current Chrome profile. It requests no host access, performs no startup network requests, and has no telemetry or background worker. Searches go to Google when submitted. **Import from Chrome** asks for bookmark access and copies shortcuts without changing Chrome’s bookmarks.

See the [Phase 2 design and acceptance plan](docs/superpowers/plans/2026-12-02-phase-2.md) and [Phase 1 notes](docs/roadmap/phase-1.md) for startup markers and remaining gates.

## Publish a beta

GitHub Actions verifies pull requests and pushes to `master`. To publish a verified GitHub prerelease, tag a commit on `master` with `v<package.json version>-beta.<positive number>` and push the tag. Use a new number for each beta. For example:

```sh
git tag v0.3.0-beta.1
git push origin refs/tags/v0.3.0-beta.1
```

The tag run verifies the build and publishes the ZIP, SHA-256 checksums, build provenance, and changelog. It does not publish to the Chrome Web Store.
