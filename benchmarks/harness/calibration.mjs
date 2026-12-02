import { DELAY_MS, REFRESH_HZ } from './config.mjs';

const MAX_CONTROL_DRIFT_MS = 60;
const MARKER_TOLERANCE_MS = 80;

export function qualifyCalibration(plain, delayed, repeat, traceProofs) {
  for (const sample of [plain, delayed, repeat]) {
    if (![sample.fcp_ms, sample.wallpaper_ms, sample.usable_ms].every(Number.isFinite) ||
        !(sample.fcp_ms > 0 && sample.fcp_ms < sample.wallpaper_ms && sample.wallpaper_ms < sample.usable_ms)) {
      throw new Error('calibration marker missing or out of order');
    }
    if (!Number.isFinite(sample.frame_median_ms) || Math.abs(sample.frame_median_ms - 1000 / REFRESH_HZ) > 2) {
      throw new Error(`calibration refresh target ${REFRESH_HZ} Hz not observed: ${sample.frame_median_ms} ms/frame`);
    }
  }
  if (traceProofs.length !== 2 || !traceProofs.every(Boolean)) throw new Error('calibration lacks corroborating trace screenshots');
  const delta = (a, b) => ({ fcp: a.fcp_ms - b.fcp_ms, wallpaper: a.wallpaper_ms - b.wallpaper_ms, usable: a.usable_ms - b.usable_ms });
  const repeatDelta = delta(repeat, plain);
  if (Object.values(repeatDelta).some(ms => Math.abs(ms) > MAX_CONTROL_DRIFT_MS)) throw new Error('calibration repeat drift exceeds 60 ms');
  const injected = delta(delayed, plain);
  if (Math.abs(injected.usable - DELAY_MS) > MARKER_TOLERANCE_MS) throw new Error(`calibration usable time did not move by ${DELAY_MS} ms`);
  if (Math.abs(injected.fcp) > MAX_CONTROL_DRIFT_MS) throw new Error('calibration FCP shifted with the injected delay');
  if (Math.abs(injected.wallpaper) > MAX_CONTROL_DRIFT_MS) throw new Error('calibration wallpaper shifted with the injected delay');
  return { injectedDelayMs: DELAY_MS, injectedDeltaMs: injected, identicalInputRepeatDeltaMs: repeatDelta };
}
