# ADR 002: Do not promote host smoke tests to comparative measurements

**Status:** accepted measurement rule; performance gates blocked pending qualification.

The controller started a disposable container with `--cpus=2 --memory=2g --memory-swap=2g --shm-size=512m`. Inside it [cgroup v2 reported](../../../benchmarks/reports/phase0-preflight/cgroup-probe.txt) a 200000/100000 CPU quota, 2147483648-byte memory limit and zero swap allowance. This proves limits can be applied; the probe contained no browser. It says nothing about dashboard memory use or startup time.

The [environment record](../../../benchmarks/reports/phase0-preflight/environment.json) shows about 153 MB free on the filesystem shared by the workspace and Docker. The official cached-channel alternative examined (Selenium’s amd64 Chrome for Testing image) was 1,147,690,018 compressed bytes. The stable [version metadata](../../../benchmarks/reports/phase0-preflight/chrome-channel.json) was accessible but its official browser archive returned HTTP 403. The [shared-load sample](../../../benchmarks/reports/phase0-preflight/shared-load.txt) found 129.71% aggregate CPU in unrelated containers; neither their shutdown nor their cleanup is part of this experiment. A quota limits consumption but does not reserve CPU time or eliminate interference.

**Alternative exercised:** sandboxed Chrome for Testing 149.0.7827.55 from the existing Playwright cache, launched headlessly with a fresh profile and no sandbox overrides, successfully loaded the offline known-event MV3 override. Use it for functional tests, not as the stable-channel constrained baseline. Do not mix host functional test duration, archive size or cgroup limits with browser performance samples.

**Reconsider when:** an isolated runner has room for a pinned browser image; the stock, minimal override, and known-delay controls pass inside the browser cgroup; unrelated loads are absent; cold/warm conditions and traces are recorded; a paired repeat characterizes noise. Until then keep the performance budgets as hypotheses, do not rank frameworks by startup speed and do not estimate memory or CPU from the quotas.

**Implementation finding and correction:** the first experimental worker co-located the CDP controller and Chrome. The [replacement](../../../benchmarks/harness/isolation.mjs) now drives Chrome from the host over Docker stdio, rejects shared/unknown cgroups and checks for unrelated containers and host load. [Fourteen focused harness tests](../../../benchmarks/reports/phase0-preflight/harness-tests.log) passed, including a real disposable Debian process with the requested limits and a driver outside its cgroup. The pinned browser [still failed preflight](../../../benchmarks/reports/phase0-preflight/harness-refusal.txt); no live Chrome topology, sandbox attestation, control calibration, quiet run or repeat has been proven. Only the baseline suite is wired to this driver. Docker exec dispatch cannot stand in for the browser-process launch timestamp.

The recovery pass verified that the newly available CfT **157.0.8103.78** reports a working namespace and seccomp-BPF sandbox without disabling either, and opened [stock and minimal controls](../../../benchmarks/reports/phase0-recovery/chrome157-controls.json). The [executable SHA-256 and environment record](../../../benchmarks/reports/phase0-recovery/browser.json) apply to the installed executable, not an archive or independent publisher attestation. This smoke check still does not match the **158.0.8127.88** timing pin. Disk has recovered to about 40.7 GB free, but unrelated containers remain active and no pinned image is present.

On the isolated host, stage `chrome-linux64.zip` in a private directory outside the repository. Obtain the expected archive SHA-256 through a trusted channel and compare it before building. Do not copy the download URL into this repository, process arguments, Docker metadata or logs. Give Docker only the local archive and expected digest:

```sh
docker buildx build --load --build-context cft="$CFT_DIR" \
  --build-arg CFT_ZIP_SHA256="$CFT_ZIP_SHA256" -f benchmarks/Dockerfile -t lunivo-phase0 .
node benchmarks/harness/verify.mjs --preflight
node benchmarks/harness/run.mjs --suite baseline --mode smoke --out benchmarks/reports/<run-id>
```

Inspect the version/revision and sandbox controls, calibration, traces and quiet-host gate before any record run. The build [static check passed](../../../benchmarks/reports/phase0-recovery/dockerfile-check.log); an image build with the actual archive and comparative framework runs were not run. The stock/minimal host smoke is not a substitute.
