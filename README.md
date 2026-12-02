# Lunivo

Lunivo is a Chrome new-tab extension. The Phase 1 test build opens offline and saves your theme choice in the current Chrome profile. The dashboard widgets and wallpaper library are not in this build.

## Install the GitHub beta

1. Download `lunivo.zip` from [GitHub Releases](https://github.com/ShayestehHS/Lunivo/releases) and extract it. For a local build, use `releases/latest/unpacked/` instead.
2. In Chrome, open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the directory containing `manifest.json`.
4. Open a new tab. Use **Theme** to select System, Light, or Dark. Open tabs update together.

Chrome permits only one active new-tab override. If another extension wins, disable that extension’s override before testing Lunivo. Remove Lunivo in `chrome://extensions` to restore Chrome’s new tab.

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

The extension stores its theme selection and configuration revision locally. It requests no host access, performs no startup network requests, and has no telemetry or background worker.

See the [Phase 1 notes](docs/roadmap/phase-1.md) for the architecture, startup markers, and remaining gates.

## Publish a beta

GitHub Actions verifies pull requests and pushes to `master`. To publish a verified GitHub prerelease, tag a commit on `master` with `v<package.json version>-beta.<positive number>` and push the tag. Use a new number for each beta. For example:

```sh
git tag v0.1.0-beta.1
git push origin refs/tags/v0.1.0-beta.1
```

The tag run verifies the build and publishes the ZIP, SHA-256 checksums, build provenance, and changelog. It does not publish to the Chrome Web Store.
