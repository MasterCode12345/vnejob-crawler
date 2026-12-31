import { beforeEach, describe, expect, it } from 'vitest';
import { CrawlBusyError, CrawlParamError, runCareerVietCrawl, startRun, stepRun } from '../../src/core/index.js';
import type { CrawlDeps, CrawlOptions, CrawlParams } from '../../src/core/types.js';
import { createD1 } from '../helpers/d1.js';
import { FakeSite, companyUrl, jobUrl, type FakeCompany } from '../helpers/fake-site.js';

const NOW = Date.parse('2026-12-28T05:00:00Z');
const cid = (n: number) => `35A0000${n}`;
const jid = (c: number, n: number) => `35C${c}${n.toString(16).toUpperCase().padStart(4, '0')}`;
const company = (n: number, jobs: number, o: Partial<FakeCompany> = {}): FakeCompany => ({
  id: cid(n),
  name: `Công ty TNHH Số ${n}`,
  website: `https://www.congty${n}.vn/gioi-thieu`,
  size: '100-499',
  type: 'Cổ phần',
  jobs: Array.from({ length: jobs }, (_, i) => ({ id: jid(n, i) })),
  ...o,
});

let db: ReturnType<typeof createD1>;
let clock: number;
let sleeps: number[];
beforeEach(() => {
  db = createD1();
  clock = NOW;
  sleeps = [];
});

const deps = (site: FakeSite, o: Partial<CrawlDeps> = {}): CrawlDeps => ({
  db,
  fetch: site.fetch,
  now: () => clock,
  random: () => 0,
  sleep: async (ms) => {
    sleeps.push(ms);
    clock += ms;
  },
  ...o,
});
const P = (o: Partial<CrawlParams> = {}): CrawlParams => ({ startPage: 1, pageCount: 1, maxCompanies: 10, updateExisting: false, ...o });
const run = (site: FakeSite, p: Partial<CrawlParams> = {}, o: CrawlOptions = {}, d: Partial<CrawlDeps> = {}) => runCareerVietCrawl(P(p), deps(site, d), o);
const rows = (table: string): any[] => db.sql.prepare(`SELECT * FROM ${table}`).all();
const seedCompany = (o: Record<string, unknown>) => {
  const r = { id: 'cu-1', name: 'x', short_name: '', industry: '', tax_code: '', email: '', created_at: 1, company_type: '', company_size: '', ...o };
  db.sql.prepare(`INSERT INTO imported_companies (${Object.keys(r).join(',')}) VALUES (${Object.keys(r).map(() => '?').join(',')})`).run(...Object.values(r));
};

describe('runCareerVietCrawl: nhập mới', () => {
  it('nhập công ty và mọi tin của họ (kể cả tin không nằm trên trang danh sách), không ghi crawler_runs', async () => {
    const site = new FakeSite([company(1, 3), company(2, 1)], [[[cid(1), jid(1, 0)], [cid(2), jid(2, 0)]]]);
    const r = await run(site);
    expect(r).toMatchObject({ scanned: 2, inserted: 2, updated: 0, duplicates: 0, failed: 0, jobsInserted: 4, status: 'completed', stopReason: null, errors: [] });
    expect(r).toMatchObject({ start_page: 1, page_count: 1, limit_count: 10, created_at: NOW });
    expect(r.message).toContain('Đã quét 2 doanh nghiệp: 2 mới, 0 cập nhật, 0 trùng, 0 lỗi. Tin tuyển dụng: 4 mới');
    expect(r.message).toContain('chọn trang khác');
    const c = rows('imported_companies')[0];
    expect(c).toMatchObject({ id: `careerviet-company-${cid(1)}`, source: 'careerviet', company_type: 'Công ty Cổ phần', company_size: '100-499 nhân sự', province: 'Hồ Chí Minh' });
    expect(c.logo_url).toBe('https://images.careerviet.vn/a.png');
    const jobs = rows('employer_jobs');
    expect(jobs).toHaveLength(4);
    expect(jobs[0]).toMatchObject({ employer_id: c.id, province: 'Hồ Chí Minh', salary_min: 15e6, status: 'published', contact_phone: '' });
    expect(rows('imported_job_sources').map((s) => s.job_id).sort()).toEqual(jobs.map((j) => j.id).sort());
    expect(rows('crawler_runs')).toEqual([]);
  });

  it('ẩn SĐT, email và tên người liên hệ', async () => {
    const c = company(1, 1);
    c.jobs[0]!.description = '<p>Làm việc</p><p>Liên hệ: Ms. Vân - 0912 345 678 - van@abc.vn</p>';
    await run(new FakeSite([c], [[[cid(1), jid(1, 0)]]]));
    const all = JSON.stringify([rows('employer_jobs'), rows('imported_companies')]);
    expect(all).toContain('[đã ẩn]');
    expect(all).not.toMatch(/0912|van@abc|Vân/);
  });

  it('mỗi công ty tối đa maxJobsPerCompany tin; cần hơn 10 thì đọc danh sách đầy đủ', async () => {
    const site = new FakeSite([company(1, 14)], [[[cid(1), jid(1, 12)]]]);
    expect((await run(site)).jobsInserted).toBe(10);
    expect(rows('employer_jobs').map((j) => j.id)).toContain(`careerviet-job-${jid(1, 12)}`); // tin trên trang danh sách được ưu tiên
    db = createD1();
    const more = new FakeSite([company(1, 14)], [[[cid(1), jid(1, 0)]]]);
    expect((await run(more, {}, { maxJobsPerCompany: 13 })).jobsInserted).toBe(13);
    expect(more.calls.some((u) => u.endsWith(`/viec-lam/x-p${cid(1)}-vi.html`))).toBe(true);
  });

  it('dừng ở maxCompanies và không đọc trang ngoài phạm vi', async () => {
    const cs = [1, 2, 3].map((n) => company(n, 1));
    const site = new FakeSite(cs, [cs.map((c) => [c.id, c.jobs[0]!.id]), [[cid(1), jid(1, 0)]]]);
    const r = await run(site, { maxCompanies: 2 });
    expect(r.inserted).toBe(2);
    expect(site.visited).toEqual(['robots:careerviet.vn', 'tat-ca-viec-lam-vi.html', cid(1), jid(1, 0), cid(2), jid(2, 0)]);
    expect(r.message).not.toContain('chọn trang khác');
  });

  it('bỏ qua tin hết hạn, tin ngoài danh mục tỉnh, tin ẩn danh; không tạo công ty giả', async () => {
    const c = company(1, 4);
    c.jobs[1]!.deadline = '2026-12-01';
    c.jobs[2]!.province = 'Nhật Bản';
    c.jobs[3]!.companyName = 'Bảo mật';
    const site = new FakeSite([c], [c.jobs.map((j) => [c.id, j.id])]);
    const r = await run(site);
    expect(r).toMatchObject({ inserted: 1, jobsInserted: 1, jobsFailed: 0 });
    expect(r.jobsSkipped).toBeGreaterThanOrEqual(3);
    expect(rows('imported_companies')).toHaveLength(1);
    expect(site.visited).not.toContain(jid(1, 1));
    expect(site.visited).not.toContain(jid(1, 2));
  });

  it('tin nhiều địa điểm ghi trong một dòng trên trang công ty vẫn được nhập', async () => {
    const c = company(1, 3);
    c.jobs[1]!.province = 'Hà Nội |  Hồ Chí Minh';
    c.jobs[2]!.province = 'KV Đông Nam Bộ';
    const site = new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]);
    await run(site);
    expect(site.visited).toContain(jid(1, 1));
    expect(site.visited).not.toContain(jid(1, 2));
  });

  it('trang vượt quá trang cuối: báo rõ, không coi là bị chặn', async () => {
    const r = await run(new FakeSite([], [[]]), { startPage: 400 });
    expect(r).toMatchObject({ scanned: 0, status: 'completed', stopReason: null });
    expect(r.errors[0]!.reason).toContain('quá trang cuối');
  });
});

describe('không lặp lại vô ích', () => {
  it('chạy lại cùng trang: không tải lại gì, chuyển sang công ty tiếp theo', async () => {
    const cs = [1, 2, 3].map((n) => company(n, 2));
    const pages: Array<Array<[string, string]>> = [cs.map((c) => [c.id, c.jobs[0]!.id])];
    await run(new FakeSite(cs, pages), { maxCompanies: 2 });
    const second = new FakeSite(cs, pages);
    expect(await run(second, { maxCompanies: 2 })).toMatchObject({ scanned: 3, inserted: 1, duplicates: 2, jobsInserted: 2 });
    expect(second.visited).not.toContain(cid(1));
    const third = new FakeSite(cs, pages);
    expect(await run(third, { maxCompanies: 2 })).toMatchObject({ scanned: 3, inserted: 0, duplicates: 3, jobsInserted: 0 });
    expect(third.calls).toHaveLength(2); // robots.txt + trang danh sách
  });

  it('công ty đã có nhưng có tin mới: chỉ tải tin mới, gắn vào bản ghi cũ', async () => {
    const c = company(1, 2);
    await run(new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]));
    c.jobs.unshift({ id: jid(1, 99) });
    const site = new FakeSite([c], [[[c.id, jid(1, 99)]]]);
    expect(await run(site)).toMatchObject({ inserted: 0, updated: 0, duplicates: 1, jobsInserted: 1 });
    expect(site.visited.slice(2)).toEqual([cid(1), jid(1, 99)]);
    expect(rows('imported_companies')).toHaveLength(1);
  });

  it('tin mới ở trang sau của một công ty đã biết vẫn được nhập, và công ty chỉ đếm một lần', async () => {
    const c = company(1, 1);
    await run(new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]));
    c.jobs.push({ id: jid(1, 50) });
    const r = await run(new FakeSite([c], [[[c.id, jid(1, 0)]], [[c.id, jid(1, 50)]]]), { pageCount: 2 });
    expect(r).toMatchObject({ scanned: 1, duplicates: 1, jobsInserted: 1 });
  });

  it('tin đã nhập rồi bị xóa trên VNeJOB thì không nhập lại', async () => {
    const c = company(1, 1);
    const site = () => new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]);
    await run(site());
    db.sql.exec('DELETE FROM employer_jobs');
    expect((await run(site())).jobsInserted).toBe(0);
    expect(rows('employer_jobs')).toEqual([]);
  });
});

describe('chống trùng công ty', () => {
  const one = (o: Partial<FakeCompany> = {}) => {
    const c = company(1, 1, o);
    return new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]);
  };

  it.each([
    ['tên viết khác kiểu', { name: 'CTCP Đồng Tâm' }, { name: 'CÔNG TY CỔ PHẦN ĐỒNG TÂM' }],
    ['website', { name: 'Tên khác hẳn', website: 'congty1.vn' }, {}],
    ['URL nguồn', { name: 'Tên khác hẳn', source_url: companyUrl(cid(1)) }, {}],
  ])('khớp theo %s với công ty không do crawler tạo; tin gắn vào bản ghi có sẵn', async (_, seed, site) => {
    seedCompany(seed);
    expect(await run(one(site))).toMatchObject({ inserted: 0, duplicates: 1, jobsInserted: 1 });
    expect(rows('imported_companies')).toHaveLength(1);
    expect(rows('employer_jobs')[0].employer_id).toBe('cu-1');
    const again = one(site);
    expect(await run(again)).toMatchObject({ scanned: 1, duplicates: 1, jobsInserted: 0 });
    expect(again.calls).toHaveLength(2);
  });

  it('không gộp hai mã CareerViet khác nhau chỉ vì trùng website', async () => {
    const a = company(1, 1, { name: 'Công ty CP Vinhomes', website: 'https://vinhomes.vn' });
    const b = company(2, 1, { name: 'Công ty CP Vincons', website: 'https://vinhomes.vn' });
    const r = await run(new FakeSite([a, b], [[[a.id, a.jobs[0]!.id], [b.id, b.jobs[0]!.id]]]));
    expect(r.inserted).toBe(2);
    expect(new Set(rows('employer_jobs').map((j) => j.employer_id)).size).toBe(2);
  });

  it('không nhận diện bằng website dùng chung như Facebook', async () => {
    seedCompany({ name: 'Công ty khác', website: 'https://facebook.com/khac' });
    expect((await run(one({ website: 'https://www.facebook.com/abc' }))).inserted).toBe(1);
  });

  it.each([
    ['tên', { company_name: 'công ty tnhh số 1', website: '' }],
    ['website', { company_name: 'Tên khác', website: 'http://congty1.vn' }],
  ])('trùng nhà tuyển dụng đã đăng ký theo %s: không nhập gì, ghi lý do', async (_, p) => {
    db.sql.prepare('INSERT INTO employer_profiles (user_id, company_name, website, updated_at) VALUES (?, ?, ?, 1)').run('u1', p.company_name, p.website);
    const r = await run(one());
    expect(r).toMatchObject({ scanned: 1, duplicates: 1, inserted: 0, jobsInserted: 0, jobsSkipped: 1 });
    expect(r.errors).toEqual([{ scope: 'company', ref: 'Công ty TNHH Số 1', reason: expect.stringContaining('đã có tài khoản nhà tuyển dụng') }]);
    expect(r.message).toContain('Không nhập 1 doanh nghiệp đã có tài khoản nhà tuyển dụng: Công ty TNHH Số 1.');
    expect(rows('imported_companies')).toEqual([]);
    expect(rows('employer_jobs')).toEqual([]);
  });
});

describe('updateExisting', () => {
  const c = company(1, 1);
  const site = () => new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]);

  it('chỉ điền cột trống, không ghi đè cột đã có', async () => {
    seedCompany({ name: c.name, address: 'Địa chỉ do admin nhập', company_type: 'Công ty TNHH' });
    expect(await run(site(), { updateExisting: true })).toMatchObject({ updated: 1, duplicates: 0, jobsInserted: 1 });
    expect(rows('imported_companies')[0]).toMatchObject({
      id: 'cu-1', address: 'Địa chỉ do admin nhập', company_type: 'Công ty TNHH', company_size: '100-499 nhân sự', website: 'https://www.congty1.vn/gioi-thieu', source: 'admin_import', created_at: 1,
    });
    const again = site();
    expect(await run(again, { updateExisting: true })).toMatchObject({ updated: 0, duplicates: 1 });
    expect(again.calls).toHaveLength(2);
  });

  it('tắt: không sửa công ty đã có', async () => {
    seedCompany({ name: c.name });
    expect(await run(site())).toMatchObject({ updated: 0, duplicates: 1 });
    expect(rows('imported_companies')[0]).toMatchObject({ address: '', website: '' });
  });

  it('công ty chỉ thiếu thông tin được xử lý sau công ty có tin mới', async () => {
    const gap = company(2, 1, { website: undefined });
    const fresh = company(3, 1);
    await run(new FakeSite([gap], [[[gap.id, gap.jobs[0]!.id]]]));
    const s = new FakeSite([gap, fresh], [[[gap.id, gap.jobs[0]!.id], [fresh.id, fresh.jobs[0]!.id]]]);
    expect(await run(s, { updateExisting: true, maxCompanies: 1 })).toMatchObject({ inserted: 1 });
    expect(s.visited).not.toContain(gap.id);
  });

  it('gia hạn: chỉ đổi deadline và updated_at, chỉ khi bật', async () => {
    const x = company(1, 1);
    const s = () => new FakeSite([x], [[[x.id, x.jobs[0]!.id]]]);
    await run(s());
    const before = rows('employer_jobs')[0];
    x.jobs[0] = { ...x.jobs[0]!, deadline: '2027-03-15', title: 'Tiêu đề mới' };
    clock = NOW + 86_400_000;
    expect((await run(s())).jobsUpdated).toBe(0);
    expect(rows('employer_jobs')[0]).toEqual(before);
    const r = await run(s(), { updateExisting: true });
    expect(r).toMatchObject({ jobsUpdated: 1, jobsInserted: 0 });
    expect(r.message).toContain('1 gia hạn');
    const after = rows('employer_jobs')[0];
    expect(after).toEqual({ ...before, deadline: Date.parse('2027-03-15T23:59:59+07:00'), updated_at: expect.any(Number) });
    expect(after.updated_at).toBeGreaterThan(before.updated_at);
    expect((await run(s(), { updateExisting: true })).jobsUpdated).toBe(0);
  });

  it('tin đã hết hạn trên VNeJOB nhưng còn trên trang công ty: tải lại để gia hạn', async () => {
    const x = company(1, 2);
    x.jobs[1]!.deadline = '2026-12-30';
    await run(new FakeSite([x], [[[x.id, x.jobs[0]!.id]]]));
    clock = Date.parse('2027-01-05T05:00:00Z');
    x.jobs[1]!.deadline = '2027-02-28';
    x.jobs.push({ id: jid(1, 70) });
    expect(await run(new FakeSite([x], [[[x.id, jid(1, 70)]]]), { updateExisting: true })).toMatchObject({ jobsInserted: 1, jobsUpdated: 1 });
  });
});

describe('enrich: lĩnh vực và mã số thuế', () => {
  const MST = '0312381417';
  const c = () => company(1, 3, { intro: `<p>Công ty TNHH Số 1</p><p>MST: ${MST}</p>`, jobs: [['Xây dựng', 'Kiến trúc'], ['Xây dựng'], ['Kế toán']].map((industries, i) => ({ id: jid(1, i), industries })) });
  const site = (x: FakeCompany) => new FakeSite([x], [[[x.id, x.jobs[0]!.id]]]);

  it('công ty mới: điền cả hai, không thêm request, năm thành lập để trống', async () => {
    const s = site(c());
    const r = await run(s);
    expect(r).toMatchObject({ inserted: 1, updated: 0, industryFilled: 1, taxCodeFilled: 1, errors: [] });
    expect(r.message).toContain('Bổ sung từ CareerViet: 1 lĩnh vực, 1 mã số thuế.');
    expect(rows('imported_companies')[0]).toMatchObject({ industry: 'Xây dựng', tax_code: MST, founded_year: '', email: '', hotline: '' });
    const off = site(c());
    db = createD1();
    const r2 = await run(off, {}, { enrich: false });
    expect(r2).toMatchObject({ industryFilled: 0, taxCodeFilled: 0 });
    expect(r2.message).not.toContain('Bổ sung');
    expect(rows('imported_companies')[0]).toMatchObject({ industry: '', tax_code: '' });
    expect(off.calls).toEqual(s.calls);
  });

  it('chỉ có một tin, hoặc là công ty tuyển dụng hộ: để trống', async () => {
    const one = c();
    one.jobs = [{ id: jid(1, 0), industries: ['Nhân sự'] }];
    expect((await run(site(one))).industryFilled).toBe(0);
    db = createD1();
    expect((await run(site({ ...c(), name: 'Công ty TNHH Talent Một' }))).industryFilled).toBe(0);
    expect(rows('imported_companies')[0].industry).toBe('');
  });

  it('ngành hòa thì để trống', async () => {
    const x = c();
    x.jobs = [0, 1].map((i) => ({ id: jid(1, i), industries: ['A', 'B'] }));
    expect((await run(site(x))).industryFilled).toBe(0);
    expect(rows('imported_companies')[0].industry).toBe('');
  });

  it('công ty đã có: chỉ điền khi bật updateExisting và cột đang trống; tính là cập nhật', async () => {
    const full = { name: 'Công ty TNHH Số 1', address: 'a', website: 'https://a.vn', company_type: 'a', company_size: 'a', logo_url: 'a', description: 'a', province: 'a' };
    seedCompany(full);
    expect(await run(site(c()))).toMatchObject({ updated: 0, duplicates: 1, industryFilled: 0, taxCodeFilled: 0 });
    expect(rows('imported_companies')[0]).toMatchObject({ industry: '', tax_code: '' });

    db = createD1();
    seedCompany({ ...full, tax_code: 'admin' });
    expect(await run(site(c()), { updateExisting: true })).toMatchObject({ scanned: 1, updated: 1, duplicates: 0, industryFilled: 1, taxCodeFilled: 0 });
    expect(rows('imported_companies')[0]).toMatchObject({ industry: 'Xây dựng', tax_code: 'admin' });

    db = createD1();
    seedCompany({ ...full, industry: 'admin' });
    expect(await run(site(c()), { updateExisting: true })).toMatchObject({ updated: 1, industryFilled: 0, taxCodeFilled: 1 });
    expect(rows('imported_companies')[0]).toMatchObject({ industry: 'admin', tax_code: MST });
  });

  it('khớp với công ty đã có chỉ nhờ website: không điền mã số thuế', async () => {
    seedCompany({ name: 'Công ty khác cùng tập đoàn', website: 'congty1.vn' });
    expect((await run(site(c()), { updateExisting: true })).taxCodeFilled).toBe(0);
    expect(rows('imported_companies')[0].tax_code).toBe('');
  });

  it('thiếu lĩnh vực hoặc mã số thuế không làm công ty bị tải lại ở mỗi lần cập nhật', async () => {
    const x = company(1, 1);
    await run(site(x));
    const again = site(x);
    await run(again, { updateExisting: true });
    expect(again.calls).toHaveLength(2);
  });

  it('chạy theo lô cho cùng kết quả', async () => {
    let s = await startRun(P(), deps(site(c())));
    const d = deps(site(c()));
    let steps = 0;
    while (!s.done) {
      s = await stepRun(s.cursor!, d, { stepBudgetMs: 1 });
      steps++;
    }
    expect(steps).toBeGreaterThan(3);
    expect(s.result).toMatchObject({ inserted: 1, industryFilled: 1, taxCodeFilled: 1 });
    expect(rows('imported_companies')[0]).toMatchObject({ industry: 'Xây dựng', tax_code: MST });
  });
});

describe('logo', () => {
  const c = company(1, 1);
  const site = () => new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]);
  const bucket = () => {
    const files = new Map<string, { size: number; type?: string }>();
    return { files, put: async (k: string, v: Uint8Array, o?: any) => void files.set(k, { size: v.length, type: o?.httpMetadata?.contentType }) };
  };

  it('lưu vào kho và ghi địa chỉ công khai; kiểm tra robots.txt của máy chủ ảnh', async () => {
    const storage = bucket();
    const s = site();
    await run(s, {}, { logoPublicBaseUrl: 'https://cdn.example.vn/' }, { storage });
    const key = `imported-companies/careerviet/${cid(1)}.png`;
    expect(storage.files.get(key)).toEqual({ size: 15, type: 'image/png' });
    expect(rows('imported_companies')[0].logo_url).toBe(`https://cdn.example.vn/${key}`);
    expect(s.visited).toContain('robots:images.careerviet.vn');
  });

  it('có kho nhưng thiếu logoPublicBaseUrl: dùng link CareerViet và nhắc trong message', async () => {
    const storage = bucket();
    const r = await run(site(), {}, {}, { storage });
    expect(storage.files.size).toBe(0);
    expect(r.message).toContain('logoPublicBaseUrl');
  });

  it('file không phải ảnh: để trống logo, vẫn nhập công ty', async () => {
    const storage = bucket();
    const s = site();
    s.override = (u) => (u.endsWith('/a.png') ? new Response('<svg onload="alert(1)"></svg>', { headers: { 'content-type': 'image/png' } }) : null);
    const r = await run(s, {}, { logoPublicBaseUrl: 'https://cdn.example.vn' }, { storage });
    expect(r).toMatchObject({ inserted: 1, jobsInserted: 1 });
    expect(r.errors[0]!.reason).toContain('không lưu được logo');
    expect(rows('imported_companies')[0].logo_url).toBe('');
  });
});

describe('lỗi và chặn', () => {
  const cs = [1, 2, 3, 4, 5].map((n) => company(n, 1));
  const pages: Array<Array<[string, string]>> = [cs.map((c) => [c.id, c.jobs[0]!.id])];

  it('403 liên tiếp: dừng hẳn sau 3 lần', async () => {
    const s = new FakeSite(cs, pages);
    s.override = (u) => (u.includes('/nha-tuyen-dung/') ? new Response('', { status: 403 }) : null);
    const r = await run(s);
    expect(r).toMatchObject({ status: 'failed', stopReason: 'blocked', failed: 3 });
    expect(r.message).toContain('nghi bị CareerViet chặn');
    expect(s.calls).toHaveLength(5);
  });

  it('trang danh sách bị 403: dừng ngay', async () => {
    const s = new FakeSite(cs, pages);
    s.override = (u) => (u.includes('tat-ca-viec-lam') ? new Response('', { status: 403 }) : null);
    expect(await run(s)).toMatchObject({ stopReason: 'blocked', scanned: 0 });
    expect(s.calls).toHaveLength(2);
  });

  it('một công ty lỗi không làm hỏng các công ty khác; lần sau tự thử lại', async () => {
    const s = new FakeSite(cs, pages);
    s.override = (u) => (u.includes(cid(2)) ? new Response('', { status: 404 }) : null);
    expect(await run(s)).toMatchObject({ scanned: 5, inserted: 4, failed: 1, status: 'completed' });
    expect(await run(new FakeSite(cs, pages))).toMatchObject({ inserted: 1, duplicates: 4 });
  });

  it('tin và link nguồn ghi cùng nhau: lỗi thì không còn dòng nào', async () => {
    db.sql.exec(`CREATE TRIGGER t BEFORE INSERT ON imported_job_sources BEGIN SELECT RAISE(ABORT, 'D1 hỏng'); END`);
    const r = await run(new FakeSite(cs, pages));
    expect(r).toMatchObject({ stopReason: null, jobsFailed: 5 });
    expect(rows('employer_jobs')).toEqual([]);
  });

  it('robots.txt cấm thì không tải', async () => {
    const s = new FakeSite(cs, pages);
    s.override = (u) => (u === 'https://careerviet.vn/robots.txt' ? new Response('User-agent: *\nDisallow: /vi/nha-tuyen-dung/') : null);
    const r = await run(s);
    expect(r.failed).toBe(5);
    expect(s.calls).toHaveLength(2);
  });

  it('giữ nhịp tối thiểu 2 giây giữa hai request', async () => {
    const s = new FakeSite(cs, pages);
    await run(s);
    expect(sleeps).toHaveLength(s.calls.length - 1);
    expect(Math.min(...sleeps)).toBeGreaterThanOrEqual(2000);
  });

  it.each([
    [{ startPage: 0 }], [{ pageCount: 'abc' }], [{ maxCompanies: 1.5 }], [{ updateExisting: 'có' }],
  ])('tham số sai %j: báo lỗi trước khi gửi request', async (p) => {
    const s = new FakeSite(cs, pages);
    await expect(run(s, p as any)).rejects.toBeInstanceOf(CrawlParamError);
    expect(s.calls).toEqual([]);
  });

  it('không cho đặt nhịp nhanh hơn 2 giây; nhận số dạng chuỗi từ form', async () => {
    await expect(run(new FakeSite(cs, pages), {}, { minDelayMs: 500 })).rejects.toBeInstanceOf(CrawlParamError);
    expect(await run(new FakeSite(cs, pages), { maxCompanies: '1', updateExisting: 'false' } as any)).toMatchObject({ limit_count: 1, inserted: 1 });
  });
});

describe('startRun / stepRun', () => {
  const cs = [1, 2, 3].map((n) => company(n, 3));
  const pages: Array<Array<[string, string]>> = [cs.map((c) => [c.id, c.jobs[0]!.id])];
  const strip = (t: string) => rows(t).map(({ created_at, imported_at, ...r }) => r);

  it('cho cùng kết quả như chạy một lần, chia nhiều lô, giữ nhịp giữa các lô', async () => {
    const whole = await run(new FakeSite(cs, pages));
    const expected = [strip('imported_companies'), strip('employer_jobs'), strip('imported_job_sources')];

    db = createD1();
    clock = NOW;
    sleeps = [];
    const site = new FakeSite(cs, pages);
    const o: CrawlOptions = { stepBudgetMs: 5000 };
    let s = await startRun(P(), deps(site), o);
    expect(site.calls).toEqual([]);
    expect(s).toMatchObject({ done: false, result: { status: 'running', finished_at: null } });
    let steps = 0;
    while (!s.done) {
      s = await stepRun(s.cursor!, deps(site), o);
      steps++;
    }
    expect(steps).toBeGreaterThan(3);
    expect(s.cursor).toBeNull();
    expect([strip('imported_companies'), strip('employer_jobs'), strip('imported_job_sources')]).toEqual(expected);
    const { id, created_at, finished_at, ...rest } = s.result;
    expect(whole).toMatchObject(rest);
    expect(site.visited.filter((v) => v.startsWith('robots'))).toHaveLength(1);
    expect(sleeps).toHaveLength(site.calls.length - 1);
    expect(Math.min(...sleeps)).toBeGreaterThanOrEqual(2000);
  });

  it('bị ngắt giữa chừng: chạy lại từ đầu thì nhập nốt, không trùng', async () => {
    let s = await startRun(P(), deps(new FakeSite(cs, pages)));
    for (let i = 0; i < 4; i++) s = await stepRun(s.cursor!, deps(new FakeSite(cs, pages)), { stepBudgetMs: 1 });
    const part = rows('employer_jobs').length;
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(9);
    await run(new FakeSite(cs, pages));
    expect(rows('imported_companies')).toHaveLength(3);
    expect(rows('employer_jobs')).toHaveLength(9);
  });

  it.each(['', '{}', 'abc', '{"v":1}'])('cursor hỏng %j bị từ chối', async (c) => {
    await expect(stepRun(c, deps(new FakeSite([], [])))).rejects.toBeInstanceOf(CrawlParamError);
  });
});

describe('logRun', () => {
  const c = company(1, 1);
  const site = () => new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]);

  it('ghi crawler_runs khớp với kết quả trả về', async () => {
    const r = await run(site(), {}, { logRun: true });
    expect(rows('crawler_runs')).toHaveLength(1);
    expect(r).toMatchObject(rows('crawler_runs')[0]);
    expect(rows('crawler_runs')[0]).toMatchObject({ status: 'completed', inserted: 1, limit_count: 10 });
  });

  it('không cho chạy hai lượt cùng lúc; lượt treo quá 15 phút thì cho chạy', async () => {
    await startRun(P(), deps(site()), { logRun: true });
    expect(rows('crawler_runs')[0]).toMatchObject({ status: 'running', finished_at: null });
    await expect(run(site(), {}, { logRun: true })).rejects.toBeInstanceOf(CrawlBusyError);
    clock += 16 * 60_000;
    expect((await run(site(), {}, { logRun: true })).inserted).toBe(1);
  });
});

it('jobUrl của site giả khớp với source_url đã lưu', async () => {
  const c = company(1, 1);
  await run(new FakeSite([c], [[[c.id, c.jobs[0]!.id]]]));
  expect(rows('imported_job_sources')[0].source_url).toBe(jobUrl(jid(1, 0)));
});
