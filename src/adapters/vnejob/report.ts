import { SKIP_REASONS, type SkipReason, type VnejobExport } from './build.js';
import type { VnejobConfig } from './config.js';

const cell = (s: string | number) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const table = (head: string[], rows: Array<Array<string | number>>) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');

function groupNotes(x: VnejobExport, kind: 'unmapped' | 'review'): Array<Array<string | number>> {
  const g = new Map<string, { field: string; value: string; refs: string[] }>();
  for (const n of x.notes.filter((v) => v.kind === kind)) {
    const k = `${n.field}\0${n.value}`;
    const e = g.get(k) ?? { field: n.field, value: n.value, refs: [] };
    e.refs.push(n.ref);
    g.set(k, e);
  }
  return [...g.values()]
    .sort((a, b) => a.field.localeCompare(b.field) || b.refs.length - a.refs.length)
    .map((e) => [e.field, e.value, e.refs.length, e.refs.slice(0, 5).join(', ') + (e.refs.length > 5 ? ', …' : '')]);
}

export function skippedByReason(x: VnejobExport): Array<{ reason: SkipReason; count: number }> {
  return (Object.keys(SKIP_REASONS) as SkipReason[]).map((reason) => ({ reason, count: x.skipped.filter((s) => s.reason === reason).length }));
}

export function assumptions(cfg: VnejobConfig): Array<[string, string, string]> {
  return [
    [
      'employer_id',
      cfg.employerIdMode === 'fixed' ? `cố định: ${cfg.fixedEmployerId}` : 'imported_companies.id của công ty đăng tin',
      'VNEJOB_EMPLOYER_ID_MODE, VNEJOB_EMPLOYER_ID',
    ],
    ['Đơn vị thời gian', cfg.timeUnit === 'ms' ? 'mili giây' : 'giây', 'VNEJOB_TIME_UNIT'],
    ['Đơn vị lương VND', cfg.salaryUnit === 'dong' ? 'đồng/tháng' : 'triệu đồng/tháng', 'VNEJOB_SALARY_UNIT'],
    ['Trạng thái tin', cfg.jobStatus, 'VNEJOB_JOB_STATUS'],
    ['Trạng thái công ty', cfg.companyStatus, 'VNEJOB_COMPANY_STATUS'],
    ['Cách ứng tuyển', cfg.applicationMethod, 'VNEJOB_APPLICATION_METHOD'],
    ['Định dạng nội dung', cfg.contentFormat === 'html' ? 'HTML đã làm sạch' : 'chữ thuần', 'VNEJOB_CONTENT_FORMAT'],
    ['Logo công ty', cfg.logoMode === 'source_url' ? 'link ảnh của CareerViet' : 'để trống', 'VNEJOB_LOGO_MODE'],
    ['Cấp bậc, hình thức, học vấn, loại hình, loại lương', 'theo bảng quy đổi', 'src/adapters/vnejob/value-maps.json'],
    ['Tên tỉnh/thành', '34 tỉnh/thành, tên ngắn (vd "Hồ Chí Minh")', 'src/adapters/vnejob/provinces.json'],
    ['Cột id danh mục, seo_code', 'NULL', 'chưa có cấu hình, cần danh mục của VNeJOB'],
    ['Dữ liệu CareerViet đã có sẵn trên VNeJOB', 'chưa có; nếu link gốc đã được nhập với id khác thì tin đó tự động bị bỏ qua khi nạp', '—'],
  ];
}

export function renderReport(x: VnejobExport, cfg: VnejobConfig): string {
  const perCompany = new Map<string, number>();
  for (const s of x.sources) perCompany.set(s.company_slug, (perCompany.get(s.company_slug) ?? 0) + 1);
  const companies = [...x.companies].sort(
    (a, b) => perCompany.get(b.seo_slug)! - perCompany.get(a.seo_slug)! || a.name.localeCompare(b.name, 'vi'),
  );
  const skips = skippedByReason(x);
  const named = x.skipped.filter((s) => s.reason !== 'expired');
  const expired = x.skipped.filter((s) => s.reason === 'expired');
  const unmapped = groupNotes(x, 'unmapped');
  const review = groupNotes(x, 'review');
  const sampled = x.jobs.length < x.eligibleJobs;

  const out = [
    '# Báo cáo ghép doanh nghiệp ↔ tin tuyển dụng',
    '',
    `Tạo lúc ${x.exportedAt}. Hạn nộp được xét theo ngày ${x.today} (giờ Việt Nam).`,
    '',
    ...(sampled ? [`**Đây là bản mẫu:** ${x.jobs.length} tin lấy rải đều trong ${x.eligibleJobs} tin đủ điều kiện.`, ''] : []),
    '## Tổng quan',
    '',
    table(
      ['Chỉ số', 'Số lượng'],
      [
        ['Tin trong staging', x.stagingJobs],
        ['Công ty trong staging', x.stagingCompanies],
        ['Tin bỏ qua', x.skipped.length],
        ['Tin đủ điều kiện', x.eligibleJobs],
        ['**Tin xuất ra** (`employer_jobs`)', x.jobs.length],
        ['**Công ty xuất ra** (`imported_companies`)', x.companies.length],
        ['Link nguồn (`imported_job_sources`)', x.sources.length],
      ],
    ),
    '',
    'Chỉ xuất công ty có ít nhất một tin được xuất.',
    '',
    '## Tin bỏ qua',
    '',
    table(['Lý do', 'Số tin'], skips.map((s) => [SKIP_REASONS[s.reason], s.count])),
    '',
    'Mỗi tin chỉ tính vào một lý do, ưu tiên theo thứ tự trong bảng.',
    '',
  ];
  if (named.length) {
    out.push(table(['Mã tin', 'Tiêu đề', 'Lý do', 'Chi tiết'], named.map((s) => [s.sourceJobId, s.title, SKIP_REASONS[s.reason], s.detail])), '');
  }
  if (expired.length) out.push(`Mã các tin hết hạn: ${expired.map((s) => s.sourceJobId).join(', ')}.`, '');
  out.push('## Giá trị không quy đổi được', '');
  out.push(unmapped.length ? table(['Cột', 'Giá trị giữ nguyên văn', 'Số lần', 'Ví dụ'], unmapped) : 'Không có. Mọi giá trị đều có trong bảng quy đổi.', '');
  out.push('## Nên xem lại', '');
  out.push(review.length ? table(['Cột', 'Vấn đề', 'Số lần', 'Ví dụ'], review) : 'Không có.', '');
  out.push('## Lĩnh vực và mã số thuế', '');
  out.push(`Có lĩnh vực: ${x.companies.filter((c) => c.industry).length}/${x.companies.length} công ty. Có mã số thuế: ${x.companies.filter((c) => c.tax_code).length}/${x.companies.length} công ty.`, '');
  out.push('Không điền lĩnh vực cho các công ty sau vì tên cho thấy là công ty tuyển dụng hộ hoặc cung ứng nhân sự. Loại nhầm thì sửa `staffingKeywords` trong `src/adapters/vnejob/value-maps.json`.', '');
  out.push(
    x.staffing.length
      ? table(['Công ty', 'id', 'Từ khóa khớp', 'Lĩnh vực nếu không loại'], x.staffing.map((s) => [s.name, s.id, s.keyword, s.industry || '(vẫn trống)']))
      : 'Không có công ty nào.',
    '',
  );
  out.push('## Giả định đang dùng (cần sếp xác nhận)', '');
  out.push(table(['Nội dung', 'Đang dùng', 'Sửa ở'], assumptions(cfg)), '', 'Giải thích từng giả định: `docs/mapping-vnejob.md`, mục 7.', '');
  out.push('## Số tin mỗi công ty', '');
  out.push(table(['Công ty', 'id', 'Số tin'], companies.map((c) => [c.name, c.id, perCompany.get(c.seo_slug)!])), '');
  return out.join('\n');
}
