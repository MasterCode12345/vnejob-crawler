import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseJobPage } from '../../src/careerviet/parser.js';
import { mergeCompanyPage } from '../../src/careerviet/crawl.js';
import { normalizeCompanySizeCases } from './company-cases.js';
import { normalizeJob } from '../../src/normalize/job.js';
import { normalizeWebsite, parseCompanySize } from '../../src/normalize/company.js';

const FIX = join(import.meta.dirname, '..', 'fixtures');
const load = (id: string, crawledAt = '2026-12-07T03:00:00.000Z') =>
  parseJobPage(readFileSync(join(FIX, `${id}.html`), 'utf8'), { url: `https://careerviet.vn/vi/tim-viec-lam/x.${id}.html`, crawledAt });

describe('normalizeJob', () => {
  const ctx = { sitemapLastmod: '2026-11-26T15:00:00.000Z', today: '2026-12-07' };

  it('35C8BE3F -> bản ghi staging', () => {
    const { job, company } = normalizeJob(load('35C8BE3F'), ctx);
    expect(job).toMatchObject({
      source: 'careerviet',
      source_job_id: '35C8BE3F',
      source_company_id: '35A66391',
      salary_min: 15_000_000,
      salary_max: 20_000_000,
      salary_currency: 'VND',
      salary_negotiable: false,
      salary_text: '15 - 20 Triệu VND',
      experience_min_years: 0,
      experience_max_years: null,
      experience_text: 'Không yêu cầu kinh nghiệm',
      industries: ['Bán lẻ / Bán sỉ', 'Bán hàng / Kinh doanh', 'Tiếp thị / Marketing'],
      source_updated_at: '2026-11-25T17:00:00.000Z',
      deadline: '2026-12-26',
      status: 'active',
      sitemap_lastmod: '2026-11-26T15:00:00.000Z',
    });
    expect(job.locations[0]).toEqual({ province: 'Lâm Đồng', province_code: 'l63', area: 'Thành phố Đà Lạt', address: 'Đà Lạt, Lâm Đồng' });
    expect(job.description_html?.startsWith('<p><strong>1. Địa điểm làm việc:')).toBe(true);
    expect(job.description_html).not.toMatch(/<p><p>/);
    expect(job.extra).toMatchObject({ industry_codes: [{ name: 'Bán lẻ / Bán sỉ', code: 'c30' }, { code: 'c31' }, { code: 'c4' }] });
    expect(company).toMatchObject({ source_company_id: '35A66391', name_normalized: 'cong ty nabati viet nam', company_size_min: 500, company_size_max: 999 });
  });

  it('35C8BE69: Cạnh tranh -> negotiable, kinh nghiệm 1..5, benefits từ Thông tin khác', () => {
    const { job } = normalizeJob(load('35C8BE69'), ctx);
    expect(job).toMatchObject({
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_negotiable: true,
      salary_text: 'Cạnh tranh',
      experience_min_years: 1,
      experience_max_years: 5,
      benefits_html: '<p>Thưởng cuối năm theo hiệu quả công việc.<br />Du lịch và hội thao thường niên</p>',
    });
    expect(job.other_info).toMatchObject({ education: 'Cao đẳng', gender: 'Nam', probation: '02 tháng', age: 'Không giới hạn tuổi' });
    expect(job.extra['is_urgent']).toBe(true);
  });

  it('35C8BE78: hạn 30/11/2026 < hôm nay -> expired', () => {
    expect(normalizeJob(load('35C8BE78'), ctx).job.status).toBe('expired');
    expect(normalizeJob(load('35C8BE78'), { ...ctx, today: '2026-11-30' }).job.status).toBe('active');
  });

  it('content_hash không đổi khi chỉ crawled_at / sitemap_lastmod / hôm nay thay đổi', () => {
    const a = normalizeJob(load('35C8BE3F', '2026-12-07T03:00:00.000Z'), ctx).job;
    const b = normalizeJob(load('35C8BE3F', '2026-12-08T09:00:00.000Z'), { sitemapLastmod: null, today: '2026-12-08' }).job;
    expect(a.crawled_at).not.toBe(b.crawled_at);
    expect(a.content_hash).toBe(b.content_hash);
  });

  it('content_hash đổi khi nội dung đổi', () => {
    const j = load('35C8BE3F');
    const a = normalizeJob(j, ctx).job.content_hash;
    const b = normalizeJob({ ...j, title: `${j.title} (mới)` }, ctx).job.content_hash;
    expect(a).not.toBe(b);
  });

  it('gộp trang công ty: lấy địa chỉ + loại hình', () => {
    const j = load('35C8BE3F');
    const merged = mergeCompanyPage(j.company, {
      sourceCompanyId: '35A66391',
      url: j.company.url,
      name: 'Công Ty NABATI Việt Nam',
      address: 'Lầu 2, Tòa nhà Phượng Long',
      logoUrl: null,
      website: null,
      size: '500-999',
      type: '100% vốn nước ngoài',
      descriptionHtml: null,
    });
    const { company } = normalizeJob({ ...j, company: merged }, ctx);
    expect(company).toMatchObject({ address: 'Lầu 2, Tòa nhà Phượng Long', company_type: '100% vốn nước ngoài', website: 'http://www.nabatisnack.co.id' });
  });
});

describe('mẫu trang riêng của nhà tuyển dụng lớn (không viết parser riêng)', () => {
  const ctx = { sitemapLastmod: null, today: '2026-12-07' };

  it('trang chuẩn: pageTemplate standard, không ghi extra.page_template', () => {
    const j = load('35C8BE3F');
    expect(j.pageTemplate).toBe('standard');
    const { job } = normalizeJob(j, ctx);
    expect(job.extra).not.toHaveProperty('page_template');
    expect(job.extra).not.toHaveProperty('description_source');
  });

  // 35C89CD1 (Tập Đoàn Lộc Trời): trang lưu từ cache, không có .job-overview-item, không có mục Mô tả/Yêu cầu.
  it('35C89CD1: thiếu mục Mô tả -> lấy JSON-LD description, requirements null, đánh dấu custom', () => {
    const j = load('35C89CD1');
    expect(j.pageTemplate).toBe('custom');
    expect(j.descriptionHtml).toBeNull();
    expect(j.requirementsHtml).toBeNull();
    expect(j.descriptionLdHtml).toBeTruthy();

    const { job, company } = normalizeJob(j, ctx);
    expect(job.description_html?.startsWith('<p><strong>1. Nhiệm vụ chuyên môn</strong></p>')).toBe(true);
    expect(job.description_html).not.toMatch(/style=|<span|<div/);
    expect(job.requirements_html).toBeNull();
    expect(job.extra).toMatchObject({ page_template: 'custom', description_source: 'json_ld' });
    expect(job).toMatchObject({ salary_negotiable: true, experience_min_years: 5, title: 'Kế toán trưởng (Công ty thành viên)' });
    expect(company?.name).toBe('Tập Đoàn Lộc Trời');
  });

  it('JSON-LD description cũng được ẩn SĐT/email và đếm', () => {
    const j = load('35C89CD1');
    const { job } = normalizeJob(
      { ...j, descriptionLdHtml: '<p style="x">Liên hệ: 0909&nbsp;123 456 – hr@loctroi.vn – Hotline 1800 1234</p>' },
      ctx,
    );
    expect(job.description_html).toBe('<p>Liên hệ: [đã ẩn] – [đã ẩn] – Hotline [đã ẩn]</p>');
    expect(job.extra['pii_redacted']).toEqual({ emails: 1, phones: 2, names: 0 });
  });

  it('có mục Mô tả trên trang thì KHÔNG dùng JSON-LD', () => {
    const j = load('35C8BE3F');
    const { job } = normalizeJob({ ...j, descriptionLdHtml: '<p>KHÁC</p>' }, ctx);
    expect(job.description_html).not.toContain('KHÁC');
  });
});

describe('parseCompanySize / normalizeWebsite', () => {
  it.each(normalizeCompanySizeCases)('%s', (input, min, max) => {
    expect(parseCompanySize(input)).toEqual({ min, max });
  });

  it.each<[string | null, string | null]>([
    ['http://www.nabatisnack.co.id', 'http://www.nabatisnack.co.id'],
    ['www.abc.vn', 'http://www.abc.vn'],
    ['--', null],
    ['Đang cập nhật', null],
    ['không có', null],
    [null, null],
  ])('website %s', (input, expected) => {
    expect(normalizeWebsite(input)).toBe(expected);
  });
});
