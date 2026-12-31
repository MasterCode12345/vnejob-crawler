import { DEFAULT_VNEJOB_CONFIG, type VnejobConfig } from '../adapters/vnejob/constants.js';
import type { CrawlOptions, CrawlParams } from './types.js';

/** Tham số hoặc cấu hình sai: lỗi của bên gọi, chưa gửi request nào. */
export class CrawlParamError extends Error {
  override name = 'CrawlParamError';
}

export interface ResolvedOptions {
  maxJobsPerCompany: number;
  enrich: boolean;
  logRun: boolean;
  runSource: string;
  runStatus: { running: string; completed: string; failed: string };
  runLockMs: number;
  logoPublicBaseUrl: string;
  logoKeyPrefix: string;
  mapping: VnejobConfig;
  userAgent: string;
  minDelayMs: number;
  maxDelayMs: number;
  maxRetries: number;
  timeoutMs: number;
  blockThreshold: number;
  stepBudgetMs: number;
}

/** Nguyên tắc của dự án: 1 request mỗi 2–3 giây. */
const MIN_DELAY_FLOOR_MS = 2000;

const trimSlash = (s: string) => s.replace(/^\/+|\/+$/g, '');

export function resolveOptions(o: CrawlOptions = {}): ResolvedOptions {
  const mapping: VnejobConfig = { ...DEFAULT_VNEJOB_CONFIG, ...o.mapping, logoMode: 'source_url' };
  if (mapping.employerIdMode === 'fixed' && !mapping.fixedEmployerId) {
    throw new CrawlParamError("mapping.employerIdMode = 'fixed' cần có mapping.fixedEmployerId");
  }
  const minDelayMs = o.minDelayMs ?? MIN_DELAY_FLOOR_MS;
  const maxDelayMs = o.maxDelayMs ?? Math.max(3000, minDelayMs);
  if (!(minDelayMs >= MIN_DELAY_FLOOR_MS) || !(maxDelayMs >= minDelayMs)) {
    throw new CrawlParamError(`minDelayMs phải từ ${MIN_DELAY_FLOOR_MS} và không lớn hơn maxDelayMs`);
  }
  const base = (o.logoPublicBaseUrl ?? '').replace(/\/+$/, '');
  return {
    maxJobsPerCompany: int(o.maxJobsPerCompany ?? 10, 'maxJobsPerCompany', 0, 500),
    enrich: o.enrich ?? true,
    logRun: o.logRun ?? false,
    runSource: o.runSource ?? 'careerviet',
    runStatus: o.runStatus ?? { running: 'running', completed: 'completed', failed: 'failed' },
    runLockMs: o.runLockMs ?? 15 * 60_000,
    logoPublicBaseUrl: base,
    logoKeyPrefix: trimSlash(o.logoKeyPrefix ?? 'imported-companies/careerviet'),
    mapping,
    userAgent: o.userAgent ?? 'VnEJobDemoCrawler/0.1 (demo; 1 request moi 2-3 giay)',
    minDelayMs,
    maxDelayMs,
    maxRetries: int(o.maxRetries ?? 2, 'maxRetries', 0, 5),
    timeoutMs: int(o.timeoutMs ?? 30_000, 'timeoutMs', 1000, 120_000),
    blockThreshold: int(o.blockThreshold ?? 3, 'blockThreshold', 1, 20),
    stepBudgetMs: int(o.stepBudgetMs ?? 25_000, 'stepBudgetMs', 1, 600_000),
  };
}

function int(value: unknown, name: string, min: number, max: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
    throw new CrawlParamError(`${name} phải là số nguyên từ ${min} đến ${max}`);
  }
  return n;
}

export function resolveParams(p: CrawlParams): CrawlParams {
  if (typeof p !== 'object' || p === null) throw new CrawlParamError('Thiếu tham số chạy');
  const u: unknown = p.updateExisting ?? false;
  // "false" dạng chuỗi (từ form) mà hiểu thành true thì sẽ ghi dữ liệu ngoài ý muốn.
  if (typeof u !== 'boolean' && u !== 'true' && u !== 'false') throw new CrawlParamError('updateExisting phải là true hoặc false');
  return {
    startPage: int(p.startPage, 'startPage', 1, 10_000),
    pageCount: int(p.pageCount, 'pageCount', 1, 50),
    maxCompanies: int(p.maxCompanies, 'maxCompanies', 1, 500),
    updateExisting: u === true || u === 'true',
  };
}
