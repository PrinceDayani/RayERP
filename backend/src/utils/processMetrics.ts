import os from 'os';
import { Request, Response, NextFunction } from 'express';

let requestsSinceSample = 0;
let lastCpu = process.cpuUsage();
let lastSampleAt = process.hrtime.bigint();

/** Counts API requests so the admin panel can show request volume between samples. */
export const countRequest = (_req: Request, _res: Response, next: NextFunction) => {
  requestsSinceSample++;
  next();
};

const percent = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

/** 1-minute load average per CPU as a whole percentage (0 on Windows). Reads no shared state. */
export const currentSystemLoad = () => percent((os.loadavg()[0] / (os.cpus().length || 1)) * 100);

/**
 * Real process figures for the admin panel. systemLoad, memoryUsage (share of the V8 heap in use)
 * and cpuUsage (this process's CPU time since the previous sample) are whole percentages;
 * networkActivity is the number of API requests served since the previous sample.
 */
export const sampleProcessMetrics = () => {
  const now = process.hrtime.bigint();
  const elapsedMicros = Number(now - lastSampleAt) / 1000;
  const cpu = process.cpuUsage(lastCpu);
  lastCpu = process.cpuUsage();
  lastSampleAt = now;

  const cores = os.cpus().length || 1;
  const heap = process.memoryUsage();
  const networkActivity = requestsSinceSample;
  requestsSinceSample = 0;

  return {
    systemLoad: currentSystemLoad(),
    memoryUsage: percent((heap.heapUsed / heap.heapTotal) * 100),
    cpuUsage: elapsedMicros > 0 ? percent(((cpu.user + cpu.system) / elapsedMicros / cores) * 100) : 0,
    networkActivity
  };
};
