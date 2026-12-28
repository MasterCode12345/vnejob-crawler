import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseJobPage } from '../src/careerviet/parser.js';
import type { StagingRecord } from '../src/careerviet/types.js';
import { mergeCompanyWithExisting } from '../src/db/load.js';
import { parseRecordLine } from '../src/db/record-schema.js';
import { csvCell, toCsv } from '../src/export/csv.js';
import type { Dataset, DbCompany, DbJob } from '../src/export/dataset.js';
import { buildPreviewModel, jsonForScript, renderPreviewHtml, salaryBucket } from '../src/export/preview.js';
import { contentHash } from '../src/normalize/hash.js';
import { normalizeJob } from '../src/normalize/job.js';

const FIX = join(import.meta.dirname, 'fixtures');
const record = (id: string): StagingRecord =>
  normalizeJob(
    parseJobPage(readFileSync(join(FIX, `${id}.html`), 'utf8'), {
      url: `https://careerviet.vn/vi/tim-viec-lam/x.${id}.html`,
      crawledAt: '2026-12-07T03:00:00.000Z',
    }),
    { sitemapLastmod: '2026-11-26T15:00:00.000Z', today: '2026-12-07' },
  );

describe('CSV', () => {
  it('csvCell: null, số, boolean, dấu nháy kép', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(15000000)).toBe('15000000');
    expect(csvCell(Number.NaN)).toBe('');
    expect(csvCell(true)).toBe('Có');
    expect(csvCell(false)).toBe('Không');
    expect(csvCell('Nói "xin chào", ok')).toBe('"Nói ""xin chào"", ok"');
  });

  it('csvCell: chống CSV injection (= + - @)', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('- Chịu trách nhiệm')).toBe(`"'- Chịu trách nhiệm"`);
    expect(csvCell('+84')).toBe(`"'+84"`);
    expect(csvCell('@abc')).toBe(`"'@abc"`);
    expect(csvCell('Bình thường')).toBe('"Bình thường"');
  });

  it('csvCell: cắt chuỗi quá dài cho Excel', () => {
    const cell = csvCell('a'.repeat(40_000));
    expect(cell.length).toBeLessThan(32_767);
    expect(cell.endsWith('…"')).toBe(true);
  });

  it('toCsv: có BOM, xuống dòng CRLF', () => {
    const out = toCsv(['Mã', 'Tên'], [['1', 'Ấn Độ'], ['2', 'Đà Lạt\nLâm Đồng']]);
    expect(out.startsWith('﻿"Mã","Tên"\r\n')).toBe(true);
    expect(out).toContain('"2","Đà Lạt\nLâm Đồng"\r\n');
    expect(out.endsWith('\r\n')).toBe(true);
  });
});

describe('parseRecordLine', () => {
  it('nhận bản ghi do normalizeJob tạo ra', () => {
    const rec = record('35C8BE3F');
    expect(parseRecordLine(JSON.stringify(rec))).toEqual(rec);
  });

  it('báo lỗi rõ ràng khi JSON hỏng hoặc sai schema', () => {
    expect(() => parseRecordLine('{"job":')).toThrow(/JSON không hợp lệ/);
    const rec = record('35C8BE3F');
    const bad = { ...rec, job: { ...rec.job, source_job_id: '../etc', salary_currency: 'vnd' } };
    expect(() => parseRecordLine(JSON.stringify(bad))).toThrow(/job\.source_job_id.*job\.salary_currency/);
  });
});

describe('mergeCompanyWithExisting', () => {
  const { company } = record('35C8BE3F');
  if (!company) throw new Error('fixture thiếu công ty');

  it('không có bản cũ -> giữ nguyên', () => {
    expect(mergeCompanyWithExisting(company, null)).toBe(company);
  });

  it('address / company_type null không xóa giá trị đã có; hash được tính lại', () => {
    const incoming = { ...company, address: null, company_type: null };
    const merged = mergeCompanyWithExisting(incoming, { address: '12 Lê Lợi, Đà Lạt', company_type: 'Công ty TNHH' });
    expect(merged.address).toBe('12 Lê Lợi, Đà Lạt');
    expect(merged.company_type).toBe('Công ty TNHH');
    const { content_hash, ...rest } = merged;
    expect(content_hash).toBe(contentHash(rest, []));
    expect(content_hash).not.toBe(incoming.content_hash);
  });

  it('giá trị mới khác null thì ghi đè', () => {
    const incoming = { ...company, address: 'Địa chỉ mới', company_type: null };
    const merged = mergeCompanyWithExisting(incoming, { address: 'Địa chỉ cũ', company_type: 'Cổ phần' });
    expect(merged.address).toBe('Địa chỉ mới');
    expect(merged.company_type).toBe('Cổ phần');
  });
});

describe('preview', () => {
  it('salaryBucket theo trung điểm VND/tháng', () => {
    const b = (salary_min: number | null, salary_max: number | null, salary_currency: string | null = 'VND', salary_negotiable = false) =>
      salaryBucket({ salary_min, salary_max, salary_currency, salary_negotiable });
    expect(b(null, null, null, true)).toBe('Thỏa thuận / cạnh tranh');
    expect(b(null, null, null, false)).toBe('Không rõ');
    expect(b(8e6, 9e6)).toBe('Dưới 10 triệu');
    expect(b(15e6, 20e6)).toBe('15–20 triệu');
    expect(b(10e6, null)).toBe('10–15 triệu');
    expect(b(null, 60e6)).toBe('Từ 50 triệu');
    expect(b(1000, 2000, 'USD')).toBe('Ngoại tệ (USD…)');
  });

  it('jsonForScript không để lọt </script> hay U+2028', () => {
    const s = jsonForScript({ t: '</script><script>alert(1)</script> ' });
    expect(s).not.toMatch(/<\/script/i);
    expect(s).not.toContain(' ');
    expect(JSON.parse(s)).toEqual({ t: '</script><script>alert(1)</script> ' });
  });

  function dataset(): Dataset {
    const recs = [record('35C8BE3F'), record('35C8BE69'), record('35C8ED16'), record('35C8BE78')];
    const companies = new Map<string, DbCompany>();
    for (const r of recs) {
      if (r.company && !companies.has(r.company.source_company_id)) {
        companies.set(r.company.source_company_id, { ...r.company, id: companies.size + 1, job_count: 0, created_at: '2026-12-07T03:00:00.000Z', active_job_count: 0 });
      }
    }
    const jobs: DbJob[] = recs.map((r, i) => ({
      ...r.job,
      id: i + 1,
      company_id: r.company ? companies.get(r.company.source_company_id)!.id : null,
    }));
    // Tiêu đề độc hại: phải được escape / nhúng an toàn.
    jobs[0] = { ...jobs[0]!, title: 'Kế toán </script><img src=x onerror=alert(1)>' };
    const list = [...companies.values()];
    return { jobs, companies: list, companyById: new Map(list.map((c) => [c.id, c])) };
  }

  it('buildPreviewModel: chỉ tính tin còn hạn, đủ số liệu thống kê', () => {
    const ds = dataset();
    const expired = ds.jobs.filter((j) => j.status === 'expired').length;
    expect(expired).toBe(1);
    const m = buildPreviewModel(ds, expired, new Date('2026-12-07T05:00:00Z'));
    expect(m.jobs).toBe(3);
    expect(m.list).toHaveLength(3);
    expect(m.crawlDates).toEqual({ from: '2026-12-07', to: '2026-12-07' });
    expect(m.companies).toBeGreaterThan(0);
    expect(m.missing.maxJobsPerCompany?.count).toBeGreaterThan(0);
    expect(m.salaryBuckets.reduce((s, b) => s + b.count, 0)).toBe(3);
    expect(m.list.every((j) => j.url.startsWith('https://careerviet.vn/'))).toBe(true);
  });

  it('renderPreviewHtml: dòng ghi chú, thống kê, link tin gốc, không bị chèn mã', () => {
    const ds = dataset();
    const html = renderPreviewHtml(buildPreviewModel(ds, 1, new Date('2026-12-07T05:00:00Z')));
    expect(html).toContain('Dữ liệu demo lấy từ CareerViet ngày 07/12/2026, chưa đưa lên VnEJob.');
    expect(html).toContain('Số tin nhiều nhất của một công ty');
    expect(html).toContain('Số lần ẩn thông tin liên hệ');
    expect(html).toContain('Số công ty');
    expect(html).toContain('Tin gốc');
    // Chỉ có đúng 2 thẻ </script> (khối JSON và khối mã), tiêu đề độc hại không đóng được thẻ.
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html).not.toContain('<img src=x');
    const json = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)?.[1];
    expect(JSON.parse(json!)[0].title).toBe('Kế toán </script><img src=x onerror=alert(1)>');
  });
});
