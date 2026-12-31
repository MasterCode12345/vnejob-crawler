import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildExport, type VnejobExport } from '../../src/adapters/vnejob/build.js';
import { loadVnejobConfig } from '../../src/adapters/vnejob/config.js';
import { companySlug, mapCompany, mapCompanySize, shortName } from '../../src/adapters/vnejob/map-company.js';
import { companyIndustry, isValidTaxCode, staffingKeyword, taxCodeFromIntro, topIndustry } from '../../src/adapters/vnejob/enrich.js';
import { VALUE_MAPS } from '../../src/adapters/vnejob/constants.js';
import { deadlineIso, mapBenefits, mapExperience, mapJob, mapSalary } from '../../src/adapters/vnejob/map-job.js';
import { PROVINCES, provinceFromAddress, resolveProvince } from '../../src/adapters/vnejob/provinces.js';
import { renderReport } from '../../src/adapters/vnejob/report.js';
import { companySql, sqlLiteral } from '../../src/adapters/vnejob/sql.js';
import type { MappingNote } from '../../src/adapters/vnejob/types.js';
import { ROLLBACK_SQL, verifyExport } from '../../src/adapters/vnejob/verify.js';
import { writeExport } from '../../src/adapters/vnejob/write.js';
import type { DbCompany, DbJob } from '../../src/export/dataset.js';

const ROOT = join(import.meta.dirname, '..', '..');
const SCHEMA = join(ROOT, 'docs', 'vnejob-schema.sql');
const cfg = loadVnejobConfig({});
const NOW = new Date('2026-12-28T03:00:00.000Z');

const company = (o: Partial<DbCompany> = {}): DbCompany => ({
  id: 1,
  job_count: 1,
  active_job_count: 1,
  created_at: '2026-12-07T03:00:00.000Z',
  source: 'careerviet',
  source_company_id: '35A4F126',
  source_url: 'https://careerviet.vn/vi/nha-tuyen-dung/dong-tam.35A4F126.html',
  name: "Công Ty Cổ Phần Đồng Tâm (D'Tâm)",
  name_normalized: 'cong ty co phan dong tam d tam',
  logo_url: 'https://images.careerviet.vn/a.png',
  website: null,
  company_size: '100-499',
  company_size_min: 100,
  company_size_max: 499,
  company_type: 'Cổ phần',
  address: 'Số 7, KCN Bến Lức, Long An',
  description_html: "<p>It's; nội dung -- có dấu nháy ''</p>",
  extra: { pii_redacted: { phones: 0, emails: 0, names: 0 } },
  content_hash: '',
  ...o,
});

let seq = 0;
const job = (o: Partial<DbJob> = {}): DbJob => {
  const hex = (0x35c80000 + ++seq).toString(16).toUpperCase();
  return {
    id: seq,
    company_id: 1,
    source: 'careerviet',
    source_job_id: hex,
    source_url: `https://careerviet.vn/vi/tim-viec-lam/x.${hex}.html`,
    source_company_id: '35A4F126',
    title: `Kế toán '${hex}'`,
    salary_min: 15e6,
    salary_max: 20e6,
    salary_currency: 'VND',
    salary_negotiable: false,
    salary_text: '15 - 20 Triệu VND',
    experience_min_years: 1,
    experience_max_years: 3,
    experience_text: '1 - 3 Năm',
    level: 'Nhân viên',
    job_type: 'Nhân viên chính thức',
    industries: ['Kế toán / Kiểm toán', 'Ngân hàng'],
    locations: [{ province: 'Bình Dương', province_code: 'l650', area: 'Dĩ An', address: '1 Đường A' }],
    description_html: '<p>Mô tả; BEGIN; COMMIT;</p>',
    benefits_html: null,
    requirements_html: '<p>Dòng 1\nDòng 2</p>',
    other_info: { education: 'Đại học', items: [] },
    benefit_tags: ['Bảo hiểm', 'Du lịch <&>'],
    tags: ['Kế toán'],
    extra: {},
    source_updated_at: '2026-12-19T17:00:00.000Z',
    deadline: '2027-01-15',
    status: 'active',
    sitemap_lastmod: null,
    content_hash: '',
    crawled_at: '2026-12-20T03:00:00.000Z',
    ...o,
  };
};

const build = (jobs: DbJob[], companies: DbCompany[] = [company()], over: Partial<typeof cfg> = {}, limit?: number): VnejobExport =>
  buildExport({ jobs, companies }, { ...cfg, ...over }, { now: NOW, limit });

describe('tỉnh 63 -> 34', () => {
  it('đủ 63 mã cũ, 34 tỉnh mới, không trùng', () => {
    expect(PROVINCES).toHaveLength(63);
    expect(new Set(PROVINCES.map((p) => p.code)).size).toBe(63);
    expect(new Set(PROVINCES.map((p) => p.old)).size).toBe(63);
    expect(new Set(PROVINCES.map((p) => p.new)).size).toBe(34);
  });

  it('mọi mã và mọi tên cũ đều quy đổi được; tên mới tự trỏ về chính nó', () => {
    for (const p of PROVINCES) {
      expect(resolveProvince(null, p.code)?.name).toBe(p.new);
      expect(resolveProvince(p.old, null)).toEqual({ name: p.new, codeMismatch: false });
      expect(resolveProvince(p.new)?.name).toBe(p.new);
    }
  });

  it.each([
    ['Bà Rịa - Vũng Tàu', 'l64', 'Hồ Chí Minh'],
    ['Dak Lak', 'l50', 'Đắk Lắk'],
    ['Bắc Cạn', 'l281', 'Thái Nguyên'],
    ['Thừa Thiên Huế', 'l54', 'Huế'],
  ])('%s (%s) -> %s', (name, code, expected) => {
    expect(resolveProvince(name, code)).toEqual({ name: expected, codeMismatch: false });
  });

  it('tên thắng mã khi nguồn gắn nhầm mã (tin 35C70C14)', () => {
    expect(resolveProvince('Long An', 'l8')).toEqual({ name: 'Tây Ninh', codeMismatch: true });
  });

  it('không phải tỉnh -> null', () => {
    expect(resolveProvince('Toàn quốc', 'l1065')).toBeNull();
  });

  it.each<[string | null, string]>([
    ['Số 7, KCN Bến Lức, Long An', 'Tây Ninh'],
    ['111A Pasteur, Phường Sài Gòn, TP. Hồ Chí Minh, Việt Nam', 'Hồ Chí Minh'],
    ['Phan Chu Trinh, Hoàn Kiếm, HN', 'Hà Nội'],
    ['H. Nhơn Trạch – T. Đồng Nai', 'Đồng Nai'],
    ['600 Điện Biên Phủ, Quận Bình Thạnh', ''],
    ['Quận 7', ''],
    [null, ''],
  ])('tỉnh từ địa chỉ công ty: %s', (address, expected) => {
    expect(provinceFromAddress(address)).toBe(expected);
  });
});

describe('ánh xạ công ty', () => {
  it('đủ cột, id và slug cố định, cột liên hệ trống', () => {
    const row = mapCompany(company(), cfg, () => undefined);
    expect(row).toMatchObject({
      id: 'careerviet-company-35A4F126',
      short_name: "Đồng Tâm (D'Tâm)",
      seo_slug: 'cong-ty-co-phan-dong-tam-d-tam-35a4f126',
      company_type: 'Công ty Cổ phần',
      company_size: '100-499 nhân sự',
      province: 'Tây Ninh',
      source: 'careerviet',
      created_at: Date.parse('2026-12-07T03:00:00.000Z'),
      email: '',
      tax_code: '',
      hotline: '',
    });
  });

  it('thiếu loại hình/quy mô -> chuỗi rỗng, không để D1 điền mặc định', () => {
    const row = mapCompany(company({ company_type: null, company_size: null }), cfg, () => undefined);
    expect(row).toMatchObject({ company_type: '', company_size: '' });
  });

  it('VNEJOB_LOGO_MODE: source_url | empty; ảnh mặc định của CareerViet luôn bỏ', () => {
    const logo = (c: Partial<DbCompany>, mode?: string) => mapCompany(company(c), loadVnejobConfig({ VNEJOB_LOGO_MODE: mode }), () => undefined).logo_url;
    expect(logo({})).toBe('https://images.careerviet.vn/a.png');
    expect(logo({}, 'empty')).toBe('');
    expect(logo({ logo_url: 'https://static.careerviet.vn/x/logo-default.png' })).toBe('');
  });

  it.each([
    ['Công ty TNHH Một Thành Viên D-JOY', 'D-JOY'],
    ['CÔNG TY CỔ PHẦN VINHOMES', 'VINHOMES'],
    ['Công Ty NABATI Việt Nam', 'NABATI Việt Nam'],
    ['Ngân Hàng TMCP Quân Đội', 'Ngân Hàng TMCP Quân Đội'],
    ['Tổng công ty Xây dựng số 1', 'Tổng công ty Xây dựng số 1'],
  ])('tên ngắn: %s', (name, expected) => {
    expect(shortName(name)).toBe(expected);
  });

  it('slug không có ký tự ASCII vẫn hợp lệ; quy mô', () => {
    expect(companySlug('日本', '35A00001')).toBe('cong-ty-35a00001');
    expect(mapCompanySize('Ít hơn 10')).toBe('Dưới 10 nhân sự');
    expect(mapCompanySize('1000 - 1200')).toBe('1000-1200 nhân sự');
  });
});

describe('ánh xạ tin', () => {
  const map = (o: Partial<DbJob> = {}, over: Partial<typeof cfg> = {}) => {
    const notes: MappingNote[] = [];
    return { row: mapJob(job(o), 'E', { ...cfg, ...over }, (n) => notes.push(n)), notes };
  };

  it('các cột chính', () => {
    const { row, notes } = map();
    expect(row).toMatchObject({
      employer_id: 'E',
      profession: 'Kế toán / Kiểm toán',
      level: 'Nhân viên',
      employment_type: 'Toàn thời gian',
      province: 'Hồ Chí Minh',
      district: '',
      ward: '',
      address: '1 Đường A',
      salary_type: 'range',
      experience: '1 - 3 năm',
      education: 'Đại học',
      benefits: '<ul><li>Bảo hiểm</li><li>Du lịch &lt;&amp;&gt;</li></ul>',
      skills: '["Kế toán"]',
      quantity: 1,
      contact_name: '',
      contact_email: '',
      contact_phone: '',
      seo_code: null,
      industry_ids: '[]',
      source: 'CareerViet',
    });
    expect(JSON.parse(row.locations)).toEqual([{ province: 'Hồ Chí Minh', province_old: 'Bình Dương', area: 'Dĩ An', address: '1 Đường A' }]);
    expect(notes).toEqual([]);
  });

  it('hạn nộp là 23:59:59 giờ Việt Nam; đơn vị thời gian theo cấu hình', () => {
    expect(deadlineIso('2027-01-15')).toBe('2027-01-15T16:59:59.000Z');
    const ms = map().row.deadline;
    expect(map({}, { timeUnit: 's' }).row.deadline).toBe(ms / 1000);
  });

  it('lương: một cận, thỏa thuận, ngoại tệ, đơn vị triệu', () => {
    const s = (min: number | null, max: number | null, cur: string | null, unit: 'dong' | 'trieu' = 'dong') =>
      Object.values(mapSalary({ salary_min: min, salary_max: max, salary_currency: cur }, { salaryUnit: unit }));
    expect(s(15e6, null, 'VND')).toEqual(['range', 15e6, null, 'VND']);
    expect(s(null, 20e6, 'VND')).toEqual(['range', null, 20e6, 'VND']);
    expect(s(null, null, null)).toEqual(['negotiable', null, null, 'VND']);
    expect(s(15e6, 20e6, 'VND', 'trieu')).toEqual(['range', 15, 20, 'VND']);
    expect(s(800, 1500, 'USD', 'trieu')).toEqual(['range', 800, 1500, 'USD']);
  });

  it.each<[string | null, number | null, string]>([
    ['Không yêu cầu kinh nghiệm', 0, 'Không yêu cầu'],
    ['Chưa có kinh nghiệm', 0, 'Không yêu cầu'],
    ['Trên 3 Năm', 3, 'Trên 3 năm'],
    ['Lên đến 1 Năm', 0, 'Lên đến 1 năm'],
    ['5 - 2 Năm', 2, '2 - 5 năm'],
    [null, 5, 'Từ 5 năm'],
    [null, null, ''],
  ])('kinh nghiệm %s', (text, min, expected) => {
    expect(mapExperience({ experience_text: text, experience_min_years: min, experience_max_years: null })).toBe(expected);
  });

  it('giá trị lạ: giữ nguyên văn và ghi chú để báo cáo', () => {
    const { row, notes } = map({ level: 'Chuyên gia', other_info: { education: 'Tiến sĩ', items: [] } });
    expect(row).toMatchObject({ level: 'Chuyên gia', education: 'Tiến sĩ' });
    expect(notes.map((n) => [n.kind, n.field, n.value])).toEqual([
      ['unmapped', 'level', 'Chuyên gia'],
      ['unmapped', 'education', 'Tiến sĩ'],
    ]);
  });

  it('mẫu trang riêng: dùng JSON-LD cho hình thức và học vấn, không đoán cấp bậc', () => {
    const { row } = map({
      level: null,
      job_type: null,
      other_info: { items: [] },
      extra: { employment_type: ['FULL_TIME'], education_credential: { name: 'không yêu cầu bằng cấp', category: 'no requirements' } },
    });
    expect(row).toMatchObject({ level: '', employment_type: 'Toàn thời gian', education: 'Không yêu cầu' });
  });

  it('không ghi học vấn ở đâu cả -> Không yêu cầu', () => {
    expect(map({ other_info: { items: [] }, extra: { education_credential: null } }).row.education).toBe('Không yêu cầu');
  });

  it('quyền lợi: ưu tiên benefits_html, không có gì thì rỗng; chế độ chữ thuần', () => {
    expect(mapBenefits({ benefits_html: '<p>A</p>', benefit_tags: ['B'] })).toBe('<p>A</p>');
    expect(mapBenefits({ benefits_html: null, benefit_tags: [] })).toBe('');
    expect(map({}, { contentFormat: 'text' }).row.benefits).toBe('• Bảo hiểm\n• Du lịch <&>');
  });
});

describe('cấu hình', () => {
  it('fixed cần VNEJOB_EMPLOYER_ID; giá trị sai bị từ chối; biến để trống dùng mặc định', () => {
    expect(() => loadVnejobConfig({ VNEJOB_EMPLOYER_ID_MODE: 'fixed' })).toThrow(/VNEJOB_EMPLOYER_ID/);
    expect(() => loadVnejobConfig({ VNEJOB_LOGO_MODE: 'abc' })).toThrow(/VNEJOB_LOGO_MODE/);
    expect(loadVnejobConfig({ VNEJOB_LOGO_MODE: '' })).toEqual(cfg);
  });
});

describe('bổ sung lĩnh vực và mã số thuế', () => {
  it('lĩnh vực: ngành có trong nhiều tin nhất và ít nhất 2 tin; hòa hoặc không có thì trống', () => {
    expect(topIndustry([['Xây dựng', 'Kiến trúc'], ['Kế toán', 'Xây dựng']])).toBe('Xây dựng');
    expect(topIndustry([['Xây dựng']])).toBe(''); // chỉ một tin
    expect(topIndustry([['Xây dựng'], []])).toBe('');
    expect(topIndustry([['Xây dựng'], ['Xây dựng']])).toBe('Xây dựng');
    expect(topIndustry([['Xây dựng', 'Kiến trúc']])).toBe('');
    expect(topIndustry([['A', 'B'], ['A', 'B'], ['C']])).toBe('');
    expect(topIndustry([['A', 'A'], ['B']])).toBe(''); // một tin chỉ tính một lần cho mỗi ngành
    expect(topIndustry([[], ['']])).toBe('');
    expect(topIndustry([])).toBe('');
  });

  it('không tính ngành chỉ nói về vị trí; không còn ngành nào thì trống', () => {
    // Giáo Dục Đại Dương (Ocean Edu): 5/5 tin có Bán hàng, 4/5 có Giáo dục
    const sales = 'Bán hàng / Kinh doanh';
    const edu = 'Giáo dục / Đào tạo';
    expect(topIndustry([[sales, edu], [sales, edu], [sales, edu, 'Biên phiên dịch'], [sales, edu], [sales, 'Dịch vụ khách hàng']])).toBe(edu);
    expect(topIndustry([['Mỹ thuật / Nghệ thuật / Thiết kế'], ['Mỹ thuật / Nghệ thuật / Thiết kế']])).toBe('');
    expect(topIndustry([[sales, edu], [sales]])).toBe(''); // ngành còn lại chỉ có trong một tin
    for (const i of VALUE_MAPS.functionOnlyIndustries) expect(topIndustry([[i], [i]])).toBe('');
    // Truyền Thông Kim Cương (tổng đài): "Tư vấn" không được thắng chỉ vì "Dịch vụ khách hàng" bị loại
    expect(topIndustry([['Tư vấn', 'Dịch vụ khách hàng'], ['Tư vấn', 'Dịch vụ khách hàng'], ['Ngành khác']])).toBe('');
    // vừa là ngành vừa là chức năng: vẫn tính
    for (const i of ['Vận chuyển / Giao nhận / Kho vận', 'CNTT - Phần mềm', 'Tài chính / Đầu tư']) expect(topIndustry([[i], [i]])).toBe(i);
  });

  it.each([
    'Headhunter HRchannels Group', 'CÔNG TY TNHH TALENT VIỆT', 'Công ty CP Tuyển Dụng ABC', 'Công ty Dịch vụ NHÂN SỰ Xanh', 'ABC Recruitment', 'ABC Staffing Vietnam',
    'ManPower Việt Nam', 'HR Partners', 'Công ty ABC-HR', 'Công ty Cung ứng lao động X',
  ])('công ty tuyển dụng hộ không lấy lĩnh vực từ tin: %s', (name) => {
    expect(staffingKeyword(name)).not.toBeNull();
    expect(companyIndustry(name, [['Xây dựng'], ['Xây dựng']])).toBe('');
  });

  it.each(['Công ty TNHH Thrive', 'Công ty CP Chrome Việt', 'Shroff Vietnam', 'Talentnet', 'Công ty Nhân Sâm'])('từ khóa phải trọn từ, không loại nhầm: %s', (name) => {
    expect(staffingKeyword(name)).toBeNull();
    expect(companyIndustry(name, [['Xây dựng'], ['Xây dựng']])).toBe('Xây dựng');
  });

  it('match-report liệt kê công ty tuyển dụng hộ kèm từ khóa và lĩnh vực đã bỏ', () => {
    const x = build([job(), job({ industries: ['Ngân hàng'] })], [company({ name: 'Công ty CP Talent Một' })]);
    expect(x.companies[0]!.industry).toBe('');
    expect(renderReport(x, cfg)).toContain('| Công ty CP Talent Một | careerviet-company-35A4F126 | talent | Ngân hàng |');
  });

  it('số kiểm tra của mã số thuế', () => {
    for (const c of ['0312381417', '3703312110', '0306371001', '0301706021-001']) expect(isValidTaxCode(c)).toBe(true);
    for (const c of ['0312381418', '0909123456', '031238141', '03123814170', '0312381417-01', '']) expect(isValidTaxCode(c)).toBe(false);
  });

  const tax = (html: string, o: Partial<DbCompany> = {}) => taxCodeFromIntro(company({ name: 'Công ty TNHH Một', company_type: 'Trách nhiệm hữu hạn', description_html: html, ...o }));

  it.each([
    ['nhãn MST ở đoạn riêng', '<p>CÔNG TY TNHH MỘT</p><p><strong>MST:</strong> 0312381417</p>', '0312381417'],
    ['trong câu', '<p>Công ty có mã số thuế 3703312110, thành lập 2024.</p>', '3703312110'],
    ['mã số doanh nghiệp, chi nhánh', '<p>Mã số doanh nghiệp: 0301706021-001</p>', '0301706021-001'],
    ['cùng một mã ghi hai lần', '<p>MST: 0312381417</p><p>Mã số thuế: 0312381417</p>', '0312381417'],
  ])('lấy: %s', (_, html, code) => expect(tax(html)).toBe(code));

  it.each([
    ['hai mã khác nhau', '<p>MST: 0301706021</p><p>MST: 0301706021-001</p>'],
    ['sai số kiểm tra', '<p>MST: 0312381418</p>'],
    ['không có nhãn', '<p>0312381417</p>'],
    ['nhãn giấy chứng nhận đăng ký', '<p>Số giấy chứng nhận đăng ký doanh nghiệp: 0304475742</p>'],
    ['nhãn ngoài danh sách', '<p>Tax code: 0312381417</p>'],
    ['mã của công ty mẹ', '<p>Công ty TNHH Một là thành viên của Công ty Cổ phần Hai, MST: 0312381417</p>'],
    ['tên gần giống', '<p>Công ty TNHH Một Hai</p><p>Công ty TNHH Mộtt, MST: 0312381417</p>'],
    ['không có giới thiệu', ''],
  ])('để trống: %s', (_, html) => expect(tax(html)).toBe(''));

  it('để trống với loại hình Cá nhân; tên có chữ "Tập đoàn" vẫn nhận ra là chính công ty', () => {
    expect(tax('<p>MST: 0312381417</p>', { company_type: 'Cá nhân' })).toBe('');
    expect(tax('<p>CTCP Tập đoàn Một, MST: 0312381417</p>', { name: 'Công ty Cổ phần Tập đoàn Một' })).toBe('0312381417');
  });

  it('buildExport: tính ngành trên cả tin hết hạn; MST lấy từ giới thiệu; năm thành lập trống', () => {
    const x = build(
      [job({ industries: ['Xây dựng', 'Kiến trúc'] }), job({ industries: ['Xây dựng'], deadline: '2026-12-01' })],
      [company({ description_html: '<p>Thành lập năm 2009. MST: 0312381417</p>' })],
    );
    expect(x.companies).toHaveLength(1);
    expect(x.companies[0]).toMatchObject({ industry: 'Xây dựng', tax_code: '0312381417', founded_year: '', email: '', hotline: '' });
  });
});

describe('buildExport: bỏ qua tin', () => {
  const companies = [company(), company({ id: 2, source_company_id: '35AA5420', name: 'Bảo mật' }), company({ id: 3, source_company_id: '35A00003' })];
  const x = build(
    [
      job(),
      job({ deadline: '2026-12-28' }), // hạn đúng hôm nay: còn nhận hồ sơ
      job({ deadline: '2026-12-27' }), // staging chưa kịp đánh dấu expired
      job({ company_id: null }),
      job({ company_id: 2, deadline: '2026-12-18' }), // vừa ẩn danh vừa hết hạn: chỉ tính một lý do
      job({ deadline: null }),
      job({ locations: [{ province: 'Toàn quốc', province_code: 'l1065', area: null, address: null }] }),
    ],
    companies,
  );

  it('đúng lý do, tổng khớp, chỉ xuất công ty có tin', () => {
    expect(x.skipped.map((s) => s.reason)).toEqual(['expired', 'no_company', 'anonymous_company', 'no_deadline', 'no_province']);
    expect(x.jobs).toHaveLength(2);
    expect(x.jobs.length + x.skipped.length).toBe(x.stagingJobs);
    expect(x.companies.map((c) => c.id)).toEqual(['careerviet-company-35A4F126']);
  });

  it('match-report ghi lý do bỏ qua tin Bảo mật', () => {
    const md = renderReport(x, cfg);
    expect(md).toContain('không tạo công ty giả');
    expect(md).toContain('Bảo mật (35AA5420)');
    expect(md).toContain('| **Tin xuất ra** (`employer_jobs`) | 2 |');
  });

  it('--limit lấy rải đều', () => {
    const s = build(Array.from({ length: 10 }, () => job()), [company()], {}, 5);
    expect(s.jobs).toHaveLength(5);
    expect(s.eligibleJobs).toBe(10);
  });
});

describe('SQL', () => {
  it('escape chuỗi', () => {
    expect(sqlLiteral("D'Tâm")).toBe("'D''Tâm'");
    expect(sqlLiteral(null)).toBe('NULL');
    expect(sqlLiteral('a\0b')).toBe("'ab'");
    expect(() => sqlLiteral(Number.NaN)).toThrow();
  });

  it('không ghi đè cột VNeJOB quản lý; mã số thuế và lĩnh vực chỉ điền khi đang trống', () => {
    const set = /DO UPDATE SET (.*) WHERE/.exec(companySql(mapCompany(company(), cfg, () => undefined)))![1]!;
    for (const c of ['status', 'email', 'hotline', 'seo_slug', 'is_featured', 'created_at']) expect(set).not.toContain(`${c}=`);
    expect(set).toContain('logo_url=excluded.logo_url');
    for (const c of ['tax_code', 'industry']) {
      expect(set).toContain(`${c}=CASE WHEN TRIM(imported_companies.${c})='' THEN excluded.${c} ELSE imported_companies.${c} END`);
      expect(set).not.toContain(`${c}=excluded`);
    }
  });
});

describe('verifyExport trên SQLite dựng từ docs/vnejob-schema.sql', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  const write = async (over: Partial<typeof cfg> = {}) => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-export-'));
    const c = { ...cfg, ...over };
    await writeExport(build([job(), job({ industries: ['Ngân hàng'] }), job({ company_id: 2 })], [company({ description_html: '<p>MST: 0312381417</p>' }), company({ id: 2, source_company_id: '35A00002', name: 'B' })], c), c, dir);
  };
  const failed = async () => (await verifyExport(dir, SCHEMA)).checks.filter((c) => !c.ok).map((c) => c.name);

  it('bản xuất đúng: mọi mục đạt', async () => {
    await write();
    const r = await verifyExport(dir, SCHEMA);
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r.counts).toEqual({ companies: 2, jobs: 3, sources: 3 });
  });

  it('các chế độ cấu hình khác cũng đạt', async () => {
    await write({ employerIdMode: 'fixed', fixedEmployerId: 'user-1', timeUnit: 's', contentFormat: 'text', salaryUnit: 'trieu', logoMode: 'empty' });
    expect(await failed()).toEqual([]);
  });

  const tamper = async (from: string | RegExp, to: string) => {
    const f = join(dir, 'vnejob-import.sql');
    const s = await readFile(f, 'utf8');
    const out = s.replace(from, to);
    expect(out).not.toBe(s);
    await writeFile(f, out);
  };

  it('phát hiện thiếu công ty', async () => {
    await write();
    await tamper(/INSERT INTO imported_companies .*\n/, '');
    expect(await failed()).toContain('Mọi employer_jobs.employer_id có trong imported_companies.id');
  });

  it('phát hiện BEGIN/COMMIT, SQL lỗi và SĐT lọt vào nội dung', async () => {
    await write();
    await tamper(/^/, 'BEGIN;\n');
    expect(await failed()).toContain('File SQL không có BEGIN/COMMIT');
    await rm(dir, { recursive: true });
    await write();
    await tamper('INSERT INTO employer_jobs', 'INSERT INTO khong_co');
    expect(await failed()).toContain('Import lần 1 không lỗi');
    await rm(dir, { recursive: true });
    await write();
    const f = join(dir, 'jobs.json');
    await writeFile(f, (await readFile(f, 'utf8')).replace('Mô tả;', 'Gọi 0909123456;'));
    expect(await failed()).toContain('Không còn SĐT, email, tên người liên hệ trong nội dung');
  });

  it('phát hiện SQL nạp lại không điền cột trống, hoặc ghi đè cột đã có giá trị', async () => {
    const name = 'Nạp lại điền lĩnh vực và MST khi đang trống, giữ nguyên khi đã có giá trị';
    await write();
    expect((await verifyExport(dir, SCHEMA)).checks.find((c) => c.name === name)).toMatchObject({ ok: true, detail: '1 lĩnh vực, 1 MST' });
    await tamper(/, industry=CASE WHEN .*? END(?= WHERE)/g, '');
    expect(await failed()).toContain(name);
    await rm(dir, { recursive: true });
    await write();
    await tamper(/, industry=CASE WHEN .*? END(?= WHERE)/g, ', industry=excluded.industry');
    expect(await failed()).toContain(name);
  });

  it('README ghi đúng lệnh hoàn tác đã được kiểm tra', async () => {
    const readme = await readFile(join(ROOT, 'README.md'), 'utf8');
    for (const s of ROLLBACK_SQL) expect(readme).toContain(s);
  });
});
