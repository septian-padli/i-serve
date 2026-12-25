import { readFileSync } from 'node:fs';
import { cpus, loadavg, platform } from 'node:os';

/**
 * Provisional pressure policy constants (no history or calibration).
 * - A healthy host keeps the normal two-worker target.
 * - Measured pressure, or an unavailable probe, drops admission to one worker.
 * - Load is measured as the 1-minute load average per logical CPU.
 * - Linux uses MemAvailable. Darwin uses the system pressure estimate.
 */
export const SCHEDULER_PRESSURE_LOAD_PER_CPU = 1.5;
export const SCHEDULER_PRESSURE_AVAILABLE_MEMORY_RATIO = 0.1;

export type HostPressureLevel = 'healthy' | 'pressured' | 'unknown';

export interface HostPressure {
  level: HostPressureLevel;
  reason: string;
}

export interface PressureInputs {
  platform: string;
  loadPerCpu: number | null;
  availableMemoryRatio: number | null;
  systemFreePercent?: number;
}

/** Pure classifier so tests can inject platform and measurements. */
export function classifyHostPressure(input: PressureInputs): HostPressure {
  let loadPerCpu: number | null = null;
  if (
    typeof input.loadPerCpu === 'number' &&
    Number.isFinite(input.loadPerCpu)
  ) {
    loadPerCpu = input.loadPerCpu;
  }
  // Raw macOS free pages exclude reclaimable cache.
  if (
    input.platform === 'darwin' &&
    input.systemFreePercent !== undefined &&
    input.systemFreePercent < 25
  ) {
    return {
      level: 'pressured',
      reason: `system memory free ${input.systemFreePercent}% < 25%`,
    };
  }
  let availableMemoryRatio: number | null = null;
  if (
    input.platform !== 'darwin' &&
    typeof input.availableMemoryRatio === 'number' &&
    Number.isFinite(input.availableMemoryRatio)
  ) {
    availableMemoryRatio = input.availableMemoryRatio;
  }
  if (loadPerCpu !== null && loadPerCpu >= SCHEDULER_PRESSURE_LOAD_PER_CPU) {
    return {
      level: 'pressured',
      reason: `load ${loadPerCpu.toFixed(2)} per CPU >= ${SCHEDULER_PRESSURE_LOAD_PER_CPU}`,
    };
  }
  if (
    availableMemoryRatio !== null &&
    availableMemoryRatio <= SCHEDULER_PRESSURE_AVAILABLE_MEMORY_RATIO
  ) {
    return {
      level: 'pressured',
      reason: `available memory ${(availableMemoryRatio * 100).toFixed(1)}% <= ${SCHEDULER_PRESSURE_AVAILABLE_MEMORY_RATIO * 100}%`,
    };
  }
  if (loadPerCpu === null && availableMemoryRatio === null) {
    return { level: 'unknown', reason: 'host pressure probes unavailable' };
  }
  return { level: 'healthy', reason: 'host pressure nominal' };
}

function linuxAvailableMemoryRatio(): number | null {
  try {
    const content = readFileSync('/proc/meminfo', 'utf8');
    const total = /^MemTotal:\s+(\d+)\s+kB$/m.exec(content);
    const available = /^MemAvailable:\s+(\d+)\s+kB$/m.exec(content);
    if (total === null || available === null) return null;
    const totalKb = Number(total[1]);
    const availableKb = Number(available[1]);
    if (
      !Number.isFinite(totalKb) ||
      !Number.isFinite(availableKb) ||
      totalKb <= 0
    ) {
      return null;
    }
    return availableKb / totalKb;
  } catch {
    return null;
  }
}

/** Read-only, lightweight pressure sample; call outside the admission lock. */
export function sampleHostPressure(): HostPressure {
  const cpuCount = Math.max(1, cpus().length);
  let loadPerCpu: number | null = null;
  try {
    const first = loadavg()[0];
    if (typeof first === 'number' && Number.isFinite(first)) {
      loadPerCpu = first / cpuCount;
    }
  } catch {
    loadPerCpu = null;
  }
  const currentPlatform = platform();
  let systemFreePercent: number | undefined;
  if (currentPlatform === 'darwin') {
    const sample = Bun.spawnSync(['/usr/bin/memory_pressure', '-Q'], {
      timeout: 500,
      stdout: 'pipe',
      stderr: 'ignore',
    });
    const value = /System-wide memory free percentage:\s*(\d+)%/.exec(
      sample.stdout.toString(),
    );
    if (sample.exitCode !== 0 || !value || Number(value[1]) > 100) {
      return { level: 'unknown', reason: 'system memory pressure unavailable' };
    }
    systemFreePercent = Number(value[1]);
  }
  const availableMemoryRatio =
    currentPlatform === 'linux' ? linuxAvailableMemoryRatio() : null;
  return classifyHostPressure({
    platform: currentPlatform,
    systemFreePercent,
    loadPerCpu,
    availableMemoryRatio,
  });
}
