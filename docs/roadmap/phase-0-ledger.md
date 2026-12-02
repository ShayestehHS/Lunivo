# SDD ledger — plan: docs/superpowers/plans/2026-12-01-phase-0.md

Requested controller: `openai-codex/gpt-6.2-astra`. Resumed harness reports `openai-codex/gpt-6.2-sol` and the default role now resolves to Sol; no silent model change was requested by this agent. Final architecture and qualification reviews were explicitly dispatched to GPT-6.2 Astra. Exact provider selectors for every worker; maximum three concurrent; no recursion. Catalog and bootstrap logs: `.superpowers/sdd/phase-0/`. Prices are estimates from catalog, not invoices. Worker task files, stdout JSON events and stderr use the same T-number stem.

|Task/interface|Preflight and routing|
|---|---|
|T1 → T2,T8|Existing research reused. Luna source extraction; provider conclusions belong to T2.|
|T2 → T8|Luna collects evidence, Astra evaluates license conclusions; unknown rights fail closed.|
|T3 → T4–8|Terra builds common runner; controller alone starts timed runs after harness qualification. Browser cgroup excludes driver.|
|T4 → T8|Six equivalent builds; ordinary implementation Terra. No stack decision without parity and measurement.|
|T5 → T8|Disposable extension, no required remote calls. Terra prototype, Astra permissions/concurrency review.|
|T6 → T8|Terra rendering prototypes. Software rendering cannot certify hardware performance.|
|T7 → T8|Terra storage candidates; Astra reviews data-loss and interleavings.|
|T8|Astra rules on evidence. Qualifying results only. Phase 1 not authorized.|

Ruling: working directory is not a Git checkout; SDD workspace script rejected it. Do not initialize a history for somebody else's files. Use file-scoped briefs and isolated `benchmarks/`, preserve original docs and record paths instead of invented commits.

Ruling: Docker daemon is shared (67 running containers at initial inspection). Never stop unrelated services; no comparative measurements unless a quiet isolated window is verified. Request for suspension is not authorization to disrupt unknown workloads.

|Task|Worker(s), count / retry|Verification disposition|Evidence|
|---|---|---|---|
|T1|GPT-6 Luna, 1 / 0|Five primary-source records reviewed, canonical Renewed Tab GitLab resolved, JSON parsed.|`docs/research/lunivo-reference-matrix.md`, `docs/research/source-index.json`|
|T2|GPT-6 Luna, 1 / 0; Astra controller reviewed|Accepted individual-file path, rejected blanket service eligibility. Metadata and actual original SHA-256 verified.|`docs/research/provider-eligibility.md`, `benchmarks/fixtures/licenses.json`, ADR 001|
|T3|GPT-6.1 Terra then GPT-6.2 Sol, 2 / 1|First worker delivered fixture, budgets and report test but not a runner. Assigned integration to Sol; controller independently proved cgroup limits and cached offline browser override. Record gate not passed.|`benchmarks/harness/`, `benchmarks/reports/phase0-preflight/`, ADR 002|
|T4|GPT-6.1 Terra, 1 / 0; Astra integrated|Built six prototypes; sandboxed browser parity passed six tests including 500 links and tab-local preview. Five layouts exercised at two widths. No comparative timings.|`benchmarks/reports/phase0-functional/`, ADR 003|
|T5|GPT-6.2 Sol, 1 / 0|Concurrent state/worker integration; permission research by controller.|`docs/research/mv3-boundaries.md`|
|T6|GPT-6.1 Terra, 1 / 0|Independent visual experiment; synthetic HD/4K/8K fixture sizes and hashes verified by controller.|`benchmarks/fixtures/generate_scene.py`, `benchmarks/reports/phase0-functional/image-fixtures.json`|

Ruling: use cached Chrome for Testing 149 for functional checks only. Stable archive returned 403. No substitution for the constrained Stable comparisons. Worker token totals include cache reads; prices are runtime estimates. Per-dispatch event/usage extracts in `.superpowers/sdd/phase-0/`.

Ruling: do not restrict Discover to an art museum as a reversible engineering default. Cleveland's CC0 path is demonstrated, but a general-release catalog limited to museum works would change product scope.

- T5: independent controller replay, five cases passed. Residual: explicit Resume is not automatic startup recovery. Reviewed by GPT-6.2 Astra in the combined final pass.
- T6: independent controller replay, two cases passed on cached Chrome and software renderer; screenshots inspected. No frame-rate results.
- T7: GPT-6.1 Terra, one implementation dispatch; used real backends and deterministic failure injection. Independent controller replay passed one test across all four modes. Astra review found an untested cache-to-save race; combined fix wave uses GPT-6.2 Sol.
- T8: GPT-6.2 Astra independent review. Per-file provider eligibility, runtime comparison, measurement validity, storage safety and gate verdicts reviewed together without restarting experiments.

- Final fix wave: GPT-6.2 Sol (one dispatch), followed by an independent scoped GPT-6.2 Astra re-review (one dispatch). Both findings addressed: protect cached bytes on promotion into saved/collection data, and keep a failed experimental mirror from misreporting canonical Apply. Controller replay passed six MV3 cases and one storage case across all four backends. Runtime budget measurements remain unavailable.
- T3 report finding: controller patched metric-specific denominators and retained failed-trial reasons. Regression failed before the patch; the final focused report suite passed both cases.

- T3 isolation follow-up: GPT-6.2 Sol (third T3 implementation dispatch, second retry). Reassessed the task after the second worker’s interrupted output and narrowed it to driver separation. Fourteen controller harness tests passed, including a real separately capped Debian process. Pinned Chrome preflight refused; no browser timing ran. No image pulls, unrelated stop, cleanup or production code.
- [Worker usage by dispatch](../../benchmarks/reports/phase0-preflight/worker-usage.json): 12 launches; 1,186,363 input, 187,976 output, 22,814,336 cache-read tokens observed; $5.4243 catalog-based estimate. The interrupted stream may undercount, controller usage is not task-attributable here, and actual billed cost is unavailable.
- T8 ruling: hand off a blocked Phase 0, not a purported architecture winner. Only functional observations and static file sizes feed the ADRs. Missing timing leaves a risk of selecting excessive resource use without evidence; defer selection rather than substitute smoke data.

## Targeted recovery pass

- Research: two GPT-6 Luna dispatches, no retries; controller independently checked the Pexels background-feature exception and Microsoft Bing/MSN clause. Implementation/debugging: inline GPT-6.2 Sol; no new dependencies. Architecture/rights review: one GPT-6.2 Astra dispatch, no retries; fixed origin authorization, both Commons curation paths, and offline visible attribution, and added a meaningful local ranking check.
- Verification: eight Discover checks, two sandboxed offline asset replays, host stock/minimal smoke, namespace/seccomp status, Dockerfile static validation and expected pinned-image preflight refusal. [Recovery artifacts](../../benchmarks/reports/phase0-recovery/).
- [Incremental worker usage](../../benchmarks/reports/phase0-recovery/worker-usage.json): three launches, about $0.56 catalog estimate; controller and actual billing unavailable.
- Ruling: Chrome 157 satisfies the host smoke, not the predeclared Chrome 158 timing baseline. Use a digest-verified local archive and preserve sandboxing and the quiet gate; changing either could invalidate comparisons. No private source was received, used or persisted.
- Ruling: use Openverse to find an independently checked original before a manual save, not as the rights authority or a blanket catalog permission. Restrict proof to reviewed revisions to avoid relying on unverified maturity/licensing labels. No rollout or Phase 1.
