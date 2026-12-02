# Replaying the functional evidence

These runs were host-side correctness checks, not constrained timing trials. No FCP, CPU, frame-rate or RAM comparison is inferred from their duration. Chrome for Testing 149.0.7827.55 and a sandboxed, clean persistent profile were used for each extension. All four competitors used first-run defaults offline; their setups are not a matched performance workload.

From the repository root, set `LUNIVO_CHROME` to that browser's executable. To reproduce the framework checks with space for dependencies in a temporary directory:

```sh
export LUNIVO_CHROME=/path/to/chrome
scratch=$(mktemp -d)
export TMPDIR="$scratch" npm_config_cache="$scratch/npm-cache" LUNIVO_FW_OUT="$scratch/dist"
npm install --prefix "$scratch" --ignore-scripts --no-audit --no-fund @playwright/test@1.58.2 playwright-core@1.58.2
export NODE_PATH="$scratch/node_modules"
(cd benchmarks/frameworks && npm ci && npm run build)
(cd benchmarks && "$scratch/node_modules/.bin/playwright" test tests/parity.spec.ts --output="$scratch/parity" --workers=1)
wc -c "$LUNIVO_FW_OUT"/*/assets/*
python3 benchmarks/fixtures/generate_scene.py --out "$scratch/images"
```

On the low-disk host the framework dependencies were also installed on tmpfs with the scoped lockfile; `benchmarks/frameworks/node_modules` temporarily pointed there. Pixel comparisons are of actual PNGs, not reconstructed pages; the live clock can differ across screenshots. Layout observations record widget rectangles at each width/mode and keyboard reorder/reload, not animation timings.

For comparator packages use only the publisher's official Chrome builds. Bonjourr [22.3.0 release](https://github.com/victrme/Bonjourr/releases/tag/22.3.0) `bonjourr-chrome-22.3.0.zip` SHA-256 `233ced61032996b5c82438994729dda187ad2dcbc5f376e60850cc7a2fccedc8`. The [store package hashes](competitor-packages.json) correspond to nightTab `hdpcadigjkbcpnlcpbcohpafiaefanki`, Tabliss `hipekcciheckooncpjeljhnekcoolahp`, Renewed Tab `laljofodhebajcajogbolahbjdcnfgkf`. The official Chrome update endpoint may later return newer builds: reject mismatched hashes for replication. Third-party archives are not redistributed here. After unpacking:

```sh
node benchmarks/competitors/smoke.cjs "$scratch/competitors" Bonjourr=/path/to/bonjourr nightTab=/path/to/nighttab Tabliss=/path/to/tabliss RenewedTab=/path/to/renewedtab
```

The result `opened` means Chrome selected the actual packaged new-tab override, not that every feature worked offline. All comparisons used isolated profiles, not an attached user tab.

Replay the authorized Cleveland Museum of Art image fixture independently of any provider credentials:

```sh
curl -fsSL 'https://openaccess-cdn.clevelandart.org/1972.47/1972.47_print.jpg' -o "$scratch/cma.jpg"
node benchmarks/fixtures/provider-offline.cjs "$scratch/cma.jpg"
```

The script checks the exact JPEG hash against the license fixture, seeds the experimental extension's IndexedDB, closes Chrome, then verifies the image and identical provenance offline in the reopened profile. It does not test a user-facing provider adapter or backup.
