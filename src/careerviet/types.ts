/**
 * Kiểu dữ liệu ở lớp nguồn (CareerViet). Giữ giá trị GỐC như trên trang, chưa chuẩn hóa.
 * Không tìm thấy -> null (hoặc mảng rỗng), không đoán.
 */

export interface SitemapEntry {
  url: string;
  jobId: string;
  /** ISO UTC, đã hiệu chỉnh (sitemap ghi giờ VN nhưng gắn "Z"). null nếu không có. */
  lastmod: string | null;
}

export interface NamedCode {
  name: string;
  /** Mã của CareerViet lấy từ link, vd 'l63' (tỉnh) hay 'c30' (ngành). */
  code: string | null;
}

export interface RawPlace {
  province: string | null;
  address: string | null;
}

export interface RawLdLocation {
  locality: string | null; // addressLocality = tỉnh
  region: string | null; // addressRegion = quận/huyện/thành phố trực thuộc
  street: string | null; // streetAddress
}

export interface RawLdSalary {
  currency: string | null;
  minValue: number | null;
  maxValue: number | null;
  /** Dạng chữ khi không có số, vd "Cạnh tranh". */
  valueText: string | null;
  unitText: string | null;
}

export interface RawOtherInfoItem {
  label: string | null;
  value: string;
  /** HTML của phần giá trị (bỏ nhãn). */
  valueHtml: string;
}

export interface CareerVietCompany {
  sourceCompanyId: string | null;
  url: string | null;
  name: string | null;
  logoUrl: string | null;
  website: string | null;
  size: string | null;
  /** "Loại hình hoạt động" */
  type: string | null;
  descriptionHtml: string | null;
  /** Chỉ có khi crawl trang công ty. */
  address: string | null;
}

export interface CareerVietJob {
  sourceJobId: string;
  sourceUrl: string;
  crawledAt: string;

  title: string | null;
  company: CareerVietCompany;

  salaryText: string | null;
  salaryLd: RawLdSalary | null;

  headerLocations: NamedCode[];
  places: RawPlace[];
  ldLocations: RawLdLocation[];

  jobType: string | null;
  employmentTypeLd: string[];
  experienceText: string | null;
  experienceLdMonths: number | null;
  level: string | null;
  industries: NamedCode[];

  /** "Ngày cập nhật" dd/mm/yyyy */
  updatedDateText: string | null;
  /** "Hết hạn nộp" dd/mm/yyyy */
  deadlineText: string | null;
  datePostedLd: string | null;
  validThroughLd: string | null;

  descriptionHtml: string | null;
  /** JSON-LD JobPosting.description (HTML) — dự phòng khi trang không có mục Mô tả. */
  descriptionLdHtml: string | null;
  requirementsHtml: string | null;
  benefitsHtml: string | null;
  benefitsSource: 'section' | 'other_info' | null;
  /**
   * 'custom': mẫu trang riêng của nhà tuyển dụng lớn (không có .job-overview-item) — thường thiếu
   * cấp bậc, mã tỉnh, đôi khi thiếu cả mục Mô tả/Yêu cầu. Không viết parser riêng cho mẫu này.
   */
  pageTemplate: 'standard' | 'custom';
  benefitTags: string[];
  otherInfo: RawOtherInfoItem[];
  tags: string[];

  skillsLd: string[];
  workHoursLd: string | null;
  educationLd: { category: string | null; name: string | null } | null;
  isUrgent: boolean;
  isPremium: boolean;
  /** og:description ghi "đã hết hạn ứng tuyển". */
  expiredMarker: boolean;
}

export interface CareerVietCompanyPage {
  sourceCompanyId: string | null;
  url: string | null;
  name: string | null;
  address: string | null;
  logoUrl: string | null;
  website: string | null;
  size: string | null;
  type: string | null;
  descriptionHtml: string | null;
}

// ---------------------------------------------------------------------------
// Bản ghi staging (đã chuẩn hóa) — khớp cột trong src/db/migrations/001_init.sql
// ---------------------------------------------------------------------------

export interface StagingLocation {
  province: string;
  province_code: string | null;
  area: string | null;
  address: string | null;
}

export interface PiiCount {
  phones: number;
  emails: number;
  /** Tên người liên hệ. */
  names: number;
}

export interface StagingCompany {
  source: 'careerviet';
  source_company_id: string;
  source_url: string | null;
  name: string;
  name_normalized: string;
  logo_url: string | null;
  website: string | null;
  company_size: string | null;
  company_size_min: number | null;
  company_size_max: number | null;
  company_type: string | null;
  address: string | null;
  description_html: string | null;
  extra: { pii_redacted: PiiCount };
  content_hash: string;
}

export interface StagingOtherInfo {
  age?: string;
  education?: string;
  gender?: string;
  headcount?: number;
  probation?: string;
  work_hours?: string;
  items: Array<{ label: string | null; value: string }>;
}

export interface StagingJob {
  source: 'careerviet';
  source_job_id: string;
  source_url: string;
  source_company_id: string | null;
  title: string;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_negotiable: boolean;
  salary_text: string | null;
  experience_min_years: number | null;
  experience_max_years: number | null;
  experience_text: string | null;
  level: string | null;
  job_type: string | null;
  industries: string[];
  locations: StagingLocation[];
  description_html: string | null;
  benefits_html: string | null;
  requirements_html: string | null;
  other_info: StagingOtherInfo;
  benefit_tags: string[];
  tags: string[];
  extra: Record<string, unknown>;
  source_updated_at: string | null;
  deadline: string | null;
  status: 'active' | 'expired';
  sitemap_lastmod: string | null;
  content_hash: string;
  crawled_at: string;
}

/** Một dòng trong data/out/careerviet.ndjson */
export interface StagingRecord {
  job: StagingJob;
  company: StagingCompany | null;
}
