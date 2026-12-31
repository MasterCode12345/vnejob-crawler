import robotsParser from 'robots-parser';
import type { CrawlConfig } from '../config.js';

export const ROBOTS_URL = 'https://careerviet.vn/robots.txt';
const MAX_REDIRECTS = 5;
const MAX_BACKOFF_MS = 120_000;

export class RobotsDisallowedError extends Error {
  override name = 'RobotsDisallowedError';
  constructor(public readonly url: string) {
    super(`robots.txt không cho phép truy cập: ${url}`);
  }
}

export class BlockedError extends Error {
  override name = 'BlockedError';
}

export type Sleep = (ms: number) => Promise<void>;
export const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Bảo đảm khoảng cách giữa 2 lần bắt đầu request >= ngẫu nhiên trong [minMs, maxMs],
 * kể cả khi có nhiều tác vụ chạy song song (các lời gọi wait() được xếp hàng).
 */
export class RateGate {
  private nextAt = 0;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly minMs: number,
    private readonly maxMs: number,
    private readonly sleep: Sleep = realSleep,
    private readonly now: () => number = Date.now,
    private readonly random: () => number = Math.random,
    /** Thời điểm sớm nhất được gửi request đầu tiên (để nối tiếp một lô trước đó). */
    startAt = 0,
  ) {
    this.nextAt = startAt;
  }

  /** Thời điểm (epoch ms) sớm nhất được gửi request kế tiếp. */
  get nextRequestAt(): number {
    return this.nextAt;
  }

  wait(): Promise<void> {
    const run = async () => {
      const waitMs = this.nextAt - this.now();
      if (waitMs > 0) await this.sleep(waitMs);
      this.nextAt = this.now() + this.minMs + Math.round(this.random() * (this.maxMs - this.minMs));
    };
    const p = this.chain.then(run);
    this.chain = p.catch(() => undefined);
    return p;
  }
}

/**
 * Đếm số trang "bị chặn" LIÊN TIẾP (403/429 hoặc trang không có nội dung tin).
 * Đạt ngưỡng -> ném BlockedError để dừng hẳn. Không tìm cách vượt qua.
 */
export class BlockDetector {
  private consecutive = 0;
  readonly reasons: string[] = [];

  constructor(private readonly threshold: number) {}

  ok(): void {
    this.consecutive = 0;
    this.reasons.length = 0;
  }

  blocked(reason: string): void {
    this.consecutive++;
    this.reasons.push(reason);
    if (this.consecutive >= this.threshold) {
      throw new BlockedError(
        `Phát hiện có thể bị chặn: ${this.consecutive} trang liên tiếp bất thường.\n  - ${this.reasons.slice(-this.threshold).join('\n  - ')}`,
      );
    }
  }

  get count(): number {
    return this.consecutive;
  }
}

export interface FetchResult {
  status: number;
  /** URL ban đầu */
  url: string;
  /** URL sau khi theo redirect */
  finalUrl: string;
  body: string;
}

export interface BinaryResult {
  status: number;
  contentType: string;
  body: Uint8Array;
}

interface RawResponse<T> {
  status: number;
  body: T | null;
  location: string | null;
  contentType: string;
}

export interface FetcherDeps {
  fetch?: typeof fetch;
  sleep?: Sleep;
  log?: (msg: string) => void;
  random?: () => number;
  /** Dùng chung một RateGate cho nhiều fetcher (vd trang web và máy chủ ảnh). */
  gate?: RateGate;
}

export interface FetcherStats {
  requests: number;
  retries: number;
  bytes: number;
}

/**
 * HTTP "lịch sự": kiểm tra robots.txt cho từng URL (kể cả URL redirect tới), giới hạn tốc độ,
 * retry có backoff khi 429/5xx/lỗi mạng, User-Agent rõ ràng.
 */
export class PoliteFetcher {
  private robots: ReturnType<typeof robotsParser> | null = null;
  /** Nội dung robots.txt đã đọc (chuỗi rỗng khi máy chủ không có file này). */
  robotsText: string | null = null;
  private readonly gate: RateGate;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: Sleep;
  private readonly log: (msg: string) => void;
  private readonly random: () => number;
  readonly stats: FetcherStats = { requests: 0, retries: 0, bytes: 0 };

  constructor(
    private readonly cfg: CrawlConfig,
    deps: FetcherDeps = {},
  ) {
    // Bọc lại: Workers báo "Illegal invocation" nếu gọi fetch như một phương thức của đối tượng khác.
    const f = deps.fetch ?? fetch;
    this.fetchImpl = (input, init) => f(input, init);
    this.sleep = deps.sleep ?? realSleep;
    this.log = deps.log ?? (() => undefined);
    this.random = deps.random ?? Math.random;
    this.gate = deps.gate ?? new RateGate(cfg.minDelayMs, cfg.maxDelayMs, this.sleep, Date.now, this.random);
  }

  /** Tải và đọc robots.txt. Phải gọi trước get(). */
  async init(robotsUrl: string = ROBOTS_URL): Promise<void> {
    const res = await this.request(robotsUrl, (r) => r.text());
    if (res.status === 200) {
      this.useRobots(robotsUrl, res.body ?? '');
    } else if (res.status === 404 || res.status === 410) {
      this.useRobots(robotsUrl, '');
    } else {
      throw new Error(`Không đọc được robots.txt (HTTP ${res.status}). Dừng để an toàn.`);
    }
  }

  /** Dùng nội dung robots.txt đã đọc trước đó trong cùng lần chạy. */
  useRobots(robotsUrl: string, text: string): void {
    this.robotsText = text;
    this.robots = robotsParser(robotsUrl, text);
  }

  isAllowed(url: string): boolean {
    if (!this.robots) throw new Error('Chưa gọi PoliteFetcher.init() để đọc robots.txt');
    return this.robots.isAllowed(url, this.cfg.userAgent) === true;
  }

  /** GET có kiểm tra robots.txt, tự theo redirect (kiểm tra robots từng bước). */
  async get(url: string): Promise<FetchResult> {
    const { res, finalUrl } = await this.follow(url, (r) => r.text());
    return { status: res.status, url, finalUrl, body: res.body ?? '' };
  }

  /** Như get() nhưng trả dữ liệu nhị phân (logo). */
  async getBytes(url: string): Promise<BinaryResult> {
    const { res } = await this.follow(url, async (r) => new Uint8Array(await r.arrayBuffer()));
    return { status: res.status, contentType: res.contentType, body: res.body ?? new Uint8Array() };
  }

  private async follow<T extends string | Uint8Array>(
    url: string,
    read: (res: Response) => Promise<T>,
  ): Promise<{ res: RawResponse<T>; finalUrl: string }> {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!this.isAllowed(current)) throw new RobotsDisallowedError(current);
      const res = await this.request(current, read);
      if ([301, 302, 303, 307, 308].includes(res.status) && res.location) {
        current = new URL(res.location, current).toString();
        continue;
      }
      return { res, finalUrl: current };
    }
    throw new Error(`Quá nhiều redirect: ${url}`);
  }

  private backoffMs(attempt: number, retryAfter: string | null): number {
    const ra = retryAfter != null ? Number(retryAfter) : NaN;
    if (Number.isFinite(ra) && ra >= 0) return Math.min(ra * 1000, MAX_BACKOFF_MS);
    return Math.min(5000 * 2 ** attempt + Math.round(this.random() * 1000), MAX_BACKOFF_MS);
  }

  private async request<T extends string | Uint8Array>(url: string, read: (res: Response) => Promise<T>): Promise<RawResponse<T>> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= this.cfg.maxRetries; attempt++) {
      if (attempt > 0) this.stats.retries++;
      await this.gate.wait();
      this.stats.requests++;
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          redirect: 'manual',
          headers: {
            'User-Agent': this.cfg.userAgent,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'vi-VN,vi;q=0.9',
          },
          signal: AbortSignal.timeout(this.cfg.timeoutMs),
        });
      } catch (err) {
        lastError = err;
        if (attempt < this.cfg.maxRetries) {
          const wait = this.backoffMs(attempt, null);
          this.log(`  lỗi mạng (${(err as Error).message}), thử lại sau ${Math.round(wait / 1000)}s`);
          await this.sleep(wait);
          continue;
        }
        throw err;
      }

      if ((res.status === 429 || res.status >= 500) && attempt < this.cfg.maxRetries) {
        const wait = this.backoffMs(attempt, res.headers.get('retry-after'));
        this.log(`  HTTP ${res.status}, thử lại sau ${Math.round(wait / 1000)}s (lần ${attempt + 1}/${this.cfg.maxRetries})`);
        await res.body?.cancel().catch(() => undefined);
        await this.sleep(wait);
        continue;
      }

      const isRedirect = res.status >= 300 && res.status < 400;
      const body = isRedirect ? null : await read(res);
      if (isRedirect) await res.body?.cancel().catch(() => undefined);
      this.stats.bytes += body?.length ?? 0;
      return { status: res.status, body, location: res.headers.get('location'), contentType: res.headers.get('content-type') ?? '' };
    }
    throw lastError instanceof Error ? lastError : new Error(`Yêu cầu thất bại: ${url}`);
  }
}
