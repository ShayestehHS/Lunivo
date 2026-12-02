# ADR 003: Runtime selection remains open

**Status: provisional; no production framework selected.**

Six production-mode experimental extension bundles passed [browser parity](../../../benchmarks/reports/phase0-functional/parity.log) in cached Chrome for Testing 149. Tests exercised the actual new-tab override, startup without external HTTP(S) requests, lazy settings, an intercepted shortcut destination, preview isolation, Cancel, cross-tab Apply, and 500 stored links. The [build lock](../../../benchmarks/frameworks/package-lock.json), [final build log](../../../benchmarks/reports/phase0-functional/framework-build.log) and [raw asset sizes](../../../benchmarks/reports/phase0-functional/framework-bytes.txt) belong to those experiments, not a production Lunivo bundle.

| Candidate | Eager JS (uncompressed bytes) |
|---|---:|
| Vanilla TypeScript | 3,007 |
| Svelte | 6,886 |
| Solid | 11,934 |
| Preact | 15,614 |
| Lit | 18,220 |
| React | 195,498 |

Every candidate has the same 954-byte CSS asset, 283-byte SVG wallpaper, and 812-byte deferred settings chunk. Under the proposed 30,000-byte eager JS target, the tested React build misses; the other five fit this small fixture. These are exact file sizes, not estimates of transferred bytes, CPU, heap or total memory. Tests did not model an entire settings application or prove equivalent maintenance effort.

**Rejected:** choosing vanilla on size alone, or choosing a framework on qualitative competitor claims. Revisit after a qualified runner supplies cold/warm paired measurements, multi-tab memory and CPU, layout costs, and maintenance comparisons. No Phase 1 decision follows from this ADR.
