// File sinh tự động từ src/core/types.ts bằng "npm run build:toolcrawl". Không sửa tay.
/**
 * Kiểu công khai của module Tool Crawl. File này KHÔNG import gì: bước build chép nguyên văn sang
 * integrations/vnejob-worker/careerviet-crawler.d.mts.
 */

/** Tham số từ trang Tool Crawl. Nhận cả số dạng chuỗi ("10") như giá trị của ô nhập. */
export interface CrawlParams {
  /** Trang bắt đầu của danh sách việc làm CareerViet (50 tin, khoảng 35 công ty mỗi trang). */
  startPage: number;
  /** Số trang quét. */
  pageCount: number;
  /** Số doanh nghiệp tối đa phải xử lý; công ty không có gì mới thì không tính vào. */
  maxCompanies: number;
  /** true: điền các cột đang trống của công ty đã có và gia hạn tin. false: chỉ thêm mới. */
  updateExisting: boolean;
}

/** Tập con của D1Database; truyền thẳng env.DB. */
export interface D1Like {
  prepare(sql: string): D1StatementLike;
  batch(statements: any[]): Promise<Array<{ meta?: { changes?: number } }>>;
}
export interface D1StatementLike {
  bind(...values: any[]): D1StatementLike;
  first(): Promise<any>;
  all(): Promise<{ results: any[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

/** Tập con của R2Bucket; truyền thẳng env.STORAGE. */
export interface StorageLike {
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
}

export interface CrawlDeps {
  db: D1Like;
  /** Không bắt buộc. Cần kèm options.logoPublicBaseUrl; thiếu một trong hai thì logo_url giữ link CareerViet. */
  storage?: StorageLike | undefined;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Epoch mili giây. */
  now?: () => number;
  random?: () => number;
  logger?: (message: string) => void;
}

/** Cách ghi dữ liệu vào các bảng VNeJOB. */
export interface MappingOptions {
  timeUnit: 'ms' | 's';
  /** Đơn vị lương VND. */
  salaryUnit: 'dong' | 'trieu';
  /** imported_company: employer_id = imported_companies.id; fixed: mọi tin dùng fixedEmployerId. */
  employerIdMode: 'imported_company' | 'fixed';
  fixedEmployerId: string;
  jobStatus: string;
  companyStatus: string;
  applicationMethod: string;
  contentFormat: 'html' | 'text';
}

export interface CrawlOptions {
  /** Số tin mới nhất xét cho mỗi công ty. Mặc định 10. */
  maxJobsPerCompany?: number;
  /** Điền lĩnh vực và mã số thuế của công ty từ dữ liệu CareerViet đã tải, không thêm request. Mặc định true. */
  enrich?: boolean;
  /** true: module tự ghi crawler_runs. Mặc định false vì trang Tool Crawl đã tự ghi. */
  logRun?: boolean;
  /** Giá trị ghi vào crawler_runs (chỉ dùng khi logRun = true) và trả về trong kết quả. */
  runSource?: string;
  runStatus?: { running: string; completed: string; failed: string };
  /** Khi logRun = true: không cho chạy nếu có lượt "đang chạy" mới hơn khoảng này. Mặc định 15 phút. */
  runLockMs?: number;
  /** Địa chỉ công khai của kho logo, vd "https://cdn.example.vn". logo_url = địa chỉ này + "/" + key. */
  logoPublicBaseUrl?: string;
  /** Thư mục trong kho. Mặc định "imported-companies/careerviet". */
  logoKeyPrefix?: string;
  mapping?: Partial<MappingOptions>;
  userAgent?: string;
  /** Khoảng cách giữa hai request, mặc định 2000–3000 ms; không cho đặt dưới 2000. */
  minDelayMs?: number;
  maxDelayMs?: number;
  /** Số lần thử lại khi 429, 5xx hoặc lỗi mạng. Mặc định 2. */
  maxRetries?: number;
  timeoutMs?: number;
  /** Dừng khi có bấy nhiêu lỗi liên tiếp. Mặc định 3. */
  blockThreshold?: number;
  /** Chỉ cho stepRun: thời gian mỗi lô. Mặc định 25000 ms. */
  stepBudgetMs?: number;
}

export interface CrawlErrorItem {
  scope: 'run' | 'company' | 'job';
  /** Tên công ty, mã tin hoặc URL. */
  ref: string;
  reason: string;
}

/** Tên trường trùng tên cột crawler_runs, thêm phần đếm tin (bảng này không có cột cho tin). */
export interface CrawlResult {
  id: string;
  source: string;
  start_page: number;
  page_count: number;
  limit_count: number;
  status: string;
  /** Số công ty đã xét = inserted + updated + duplicates + failed. */
  scanned: number;
  inserted: number;
  updated: number;
  duplicates: number;
  failed: number;
  message: string;
  created_at: number;
  finished_at: number | null;

  jobsInserted: number;
  /** Tin được gia hạn (chỉ đổi deadline và updated_at). */
  jobsUpdated: number;
  /** Tin đã có, hết hạn, ẩn danh hoặc không quy đổi được tỉnh. */
  jobsSkipped: number;
  jobsFailed: number;
  /** Số công ty được điền lĩnh vực / mã số thuế (options.enrich). */
  industryFilled: number;
  taxCodeFilled: number;
  /** Số request đã gửi. */
  requests: number;
  /** null khi chạy xong bình thường. */
  stopReason: 'blocked' | 'error' | null;
  errors: CrawlErrorItem[];
}

export interface StepResult {
  done: boolean;
  /** Gửi lại nguyên văn cho stepRun; null khi đã xong. */
  cursor: string | null;
  result: CrawlResult;
}

/** Tham số hoặc cấu hình sai. */
export declare class CrawlParamError extends Error {}
/** Đang có lượt chạy khác (chỉ khi options.logRun = true). */
export declare class CrawlBusyError extends Error {}
/** Chạy trọn trong một lần gọi. */
export declare function runCareerVietCrawl(params: CrawlParams, deps: CrawlDeps, options?: CrawlOptions): Promise<CrawlResult>;
/** Mở một lần chạy theo lô, chưa gửi request nào. */
export declare function startRun(params: CrawlParams, deps: CrawlDeps, options?: CrawlOptions): Promise<StepResult>;
/** Chạy tiếp một lô với cursor của lần gọi trước. */
export declare function stepRun(cursor: string, deps: CrawlDeps, options?: CrawlOptions): Promise<StepResult>;
