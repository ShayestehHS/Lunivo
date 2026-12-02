# Phase 0 exit report

**Phase 0 is not cleared.** This report describes the experimental work and its open gates. Production foundation work was separately authorized; see [Phase 1](phase-1.md). The approved [plan](../superpowers/plans/2026-12-01-phase-0.md) and [specification](../superpowers/specs/lunivo.md) remain the authority for Phase 0. See the [execution ledger](phase-0-ledger.md) for model routing, verification and usage.

| Plan task | Disposition | Evidence and remaining gate |
|---|---|---|
| T1: Reference projects | Pass for source audit | [Primary-source matrix](../research/lunivo-reference-matrix.md) and [source index](../research/source-index.json) cover five projects. Renewed Tab's publisher points at GitLab. The specified upload video was not available. No competitor speed claims. |
| T2: Provider rights | Explicit offline path evidenced; broad Discover unresolved | [Eligibility matrix](../research/provider-eligibility.md), [Commons and Cleveland fixtures](../../benchmarks/fixtures/licenses.json) and [Cleveland offline replay](../../benchmarks/reports/phase0-functional/provider-offline.json). Verified Commons individual-file reuse and Cleveland's documented paginated API → CC0 JPEG → offline browser decode with provenance. Unsplash API excluded. Art Institute image request returned 403. No art-only release decision. |
| T3: Harness qualification | Blocked | [Environment, refusal and topology tests](../../benchmarks/reports/phase0-preflight/), [ADR 002](../decisions/phase-0/002-benchmark-qualification.md). The host driver and a disposable Debian process were in separate cgroups; the latter read 2 CPU-equivalents, 2 GiB and zero swap. That process was not Chrome. Pinned Stable archive returned 403; shared Docker storage is low and unrelated loads were observed. Qualification and paired calibration did not pass. |
| T4: Framework/layout decision | Inconclusive performance; parity evidenced | [Builds, parity, screenshots and layout smoke](../../benchmarks/reports/phase0-functional/). Six stacks exercised; five layout modes exercised at two widths. React exceeds the initial eager-JS budget in this fixture. No framework selected. |
| T5: MV3 boundaries | Functional evidence; recovery and timing open | [Permission matrix](../research/mv3-boundaries.md), [six-case event record](../../benchmarks/reports/phase0-functional/mv3-record.json). Tested no-grant offline startup with the worker stopped, actual consent and revocation, conflict-safe drafts, strict CSP, interrupted jobs and explicit Resume. Automatic browser-start resume and timing still unproven. |
| T6: Glass decision | Inconclusive performance; visual smoke evidenced | [HD and 4K screenshots](../../benchmarks/reports/phase0-functional/glass/) and [focused spec](../../benchmarks/tests/rendering.spec.ts). Seven modes; fallback, static settlement and generated reveal steps. Software renderer only, no quality-matched timings or presentation traces. |
| T7: Storage decision | Inconclusive performance; functional cases evidenced | [Storage record](../../benchmarks/reports/phase0-functional/storage/record.json). Four storage strategies, restart, duplicate and eviction protection, fault injections and image format probing. No real quota exhaustion or hard-kill recovery; 10,000 rows, image-quality comparator and matched timings outstanding. |
| T8: Decisions and handoff | No release recommendation | [ADRs](../decisions/phase-0/) distinguish accepted invariants from provisional choices. Official comparator packages opened offline in cached Chrome only; matched competitor, warm/cold, 100-tab, 50-resident and 30-minute idle records not collected. Do not select defaults based on smoke duration. |

## Benchmark results available

Exact eager JS asset sizes live in [bundle samples](../../benchmarks/reports/phase0-functional/bundle-samples.json). The common eager CSS is 954 bytes. Browser smoke saw no required external startup requests in the Lunivo fixtures, and the MV3 manifest declares no content scripts. Fixture behavior does not certify production behavior or whole-session memory use.

No qualifying numbers for cold/warm startup, wallpaper paint, input readiness, parse/execute, CLS, per-tab heap, cgroup idle/peak RAM, CPU or presented frames. No confidence intervals or regression limits. [Budget targets](../../benchmarks/budgets.json) remain hypotheses. The test condition is not an estimate of consumption. No quiet-host or hardware-GPU claims.

## Phase 0 exit gates

| Gate | Status | What must change |
|---|---|---|
| Scope and reference research | Pass | Keep prototypes separate and retain source provenance. |
| Distribution and privacy | Blocked | Verify provider conditions for the actual Discover traffic model and offline persistence path. Browser no-grant behavior was checked separately. |
| Measurement integrity | Blocked | Use a quiet dedicated host, pinned Chrome binary and sufficient image storage. Confirm browser/display cgroup excludes the orchestration driver. Calibrate all three controls before comparison. |
| Runtime and architecture | Inconclusive | Startup/multi-tab data and automatic worker restart still missing. |
| Visual and storage safety | Inconclusive | Static/fault smoke is not bounded-memory, real quota, hard-kill or render-cost proof. |
| Budget disposition | Blocked | Only asset sizes and selected functional invariants have evidence; collect missing metrics on qualified infrastructure. |
| Approval boundary | Held | Complete unresolved Phase 0 work; Phase 1 requires separate explicit approval. |

Do not silently remove Discover, ship a backend, use a real user's browser profile, clean other people's images or stop shared workloads to clear a gate. Continue later release work (name check, license/asset review, packaging, physical-GPU testing and competitor comparability) only within its authorized phase.

## Targeted recovery

- **Browser:** [CfT 157 checksum and sandbox](../../benchmarks/reports/phase0-recovery/browser.json), [stock/minimal controls](../../benchmarks/reports/phase0-recovery/chrome157-controls.json). These are compatible sandboxed host smokes, not qualified 2 vCPU/2 GiB measurements. Disk is no longer the observed blocker. No matching 158 archive/private source was provided in this pass; 46 other containers were running at the check. [ADR 002](../decisions/phase-0/002-benchmark-qualification.md) records the local archive and checksum build path; current preflight refuses. No retiming or framework selection.
- **Photo Discover:** [Updated source-by-source matrix](../research/provider-recovery.md). The [live replay](../../benchmarks/reports/phase0-recovery/openverse-offline.json) found a landscape using anonymous Openverse search, verified the Commons origin license and revision, explicitly fetched one 2430×1620 JPEG, and decoded those exact bytes with license and creator metadata after Chrome restarted offline. Cleveland is an art supplement, not the only catalog. General rollout remains open: reviewed scope, provider disclosures, actual extension permissions and regional connectivity, load/availability, and backup round-trip still need proof. Opening Discover is not consent for prefetch.
- **Release delivery:** No Phase 0 prototype was published into `releases/latest/`. The [Phase 1 test build](phase-1.md) uses that path for the verified extension.
