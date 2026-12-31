import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { companyJobListUrl, jobListUrl, looksLikeJobList, parseJobList } from '../../src/careerviet/list-parser.js';
import { parseCompanyPage, parseJobPage } from '../../src/careerviet/parser.js';
import { stripInlineScripts } from '../../src/careerviet/trim.js';
import { companyNameKey } from '../../src/adapters/vnejob/company-name.js';
import { careerVietIdOf, websiteKey } from '../../src/core/match.js';
import { detectImage } from '../../src/core/logo.js';
import { sha256Hex } from '../../src/normalize/sha256.js';
import { PNG } from '../helpers/fake-site.js';

const FIX = join(import.meta.dirname, '../fixtures');
const read = (f: string) => readFileSync(join(FIX, f), 'utf8');

describe('trang danh sách', () => {
  it('trang 1: 50 tin, 34 công ty, có hạn nộp', () => {
    const items = parseJobList(read('list/jobs-page-1.html'));
    expect(items).toHaveLength(50);
    expect(new Set(items.map((i) => i.companyId)).size).toBe(34);
    expect(items[0]).toEqual({
      jobId: '35C91B34',
      url: 'https://careerviet.vn/vi/tim-viec-lam/head-of-devsecops-aws-mainly-tnex-4b068.35C91B34.html',
      title: 'Head of DevSecOps (AWS Mainly) - TNEX - 4B068',
      companyId: '35A9C6EC',
      companyUrl: 'https://careerviet.vn/vi/nha-tuyen-dung/cong-ty-tai-chinh-tnhh-mtv-tnex-tnex-finance.35A9C6EC.html',
      companyName: 'CÔNG TY TÀI CHÍNH TNHH MTV TNEX (TNEX Finance)',
      locations: ['Hà Nội'],
      deadline: '2027-01-28',
    });
  });

  it('trang quá cuối vẫn là trang danh sách hợp lệ, 0 tin', () => {
    const html = read('list/jobs-page-400.html');
    expect(looksLikeJobList(html)).toBe(true);
    expect(parseJobList(html)).toEqual([]);
    expect(looksLikeJobList('<html><body>Access denied</body></html>')).toBe(false);
  });

  it('trang công ty có 10 tin đầu của danh sách đầy đủ', () => {
    const page = parseJobList(read('company/35A8AFC9.html')).map((i) => i.jobId);
    const all = parseJobList(read('list/company-jobs.html')).map((i) => i.jobId);
    expect(all).toHaveLength(15);
    expect(page).toEqual(all.slice(0, 10));
  });

  it('tách nhiều địa điểm; mô tả công ty lấy bản đầy đủ thay vì bản JSON-LD bị cắt', () => {
    const item = (loc: string) => `<div class="job-item"><a href="/vi/tim-viec-lam/a.35C8B556.html">A</a><div class="location"><ul><li>${loc}</li></ul></div></div>`;
    expect(parseJobList(item('Đà Nẵng |  Đồng Nai |  Bình Phước'))[0]!.locations).toEqual(['Đà Nẵng', 'Đồng Nai', 'Bình Phước']);
    const page = (ld: string, main: string) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Organization', description: ld })}</script><div class="box-text"><div class="main-text">${main}</div></div>`;
    expect(parseCompanyPage(page('Bản bị cắt...', '<p>Bản bị cắt nhưng ở đây thì đầy đủ</p>'), 'x').descriptionHtml).toBe('<p>Bản bị cắt nhưng ở đây thì đầy đủ</p>');
    expect(parseCompanyPage(page('Chỉ có JSON-LD', ''), 'x').descriptionHtml).toBe('Chỉ có JSON-LD');
  });

  it('URL', () => {
    expect(jobListUrl(1)).toBe('https://careerviet.vn/viec-lam/tat-ca-viec-lam-vi.html');
    expect(jobListUrl(3)).toBe('https://careerviet.vn/viec-lam/tat-ca-viec-lam-trang-3-vi.html');
    expect(companyJobListUrl('https://careerviet.vn/vi/nha-tuyen-dung/abc.35A8AFC9.html', 2)).toBe('https://careerviet.vn/viec-lam/abc-p35A8AFC9-trang-2-vi.html');
  });
});

describe('bỏ script trước khi đọc', () => {
  it.each(readdirSync(FIX).filter((f) => f.endsWith('.html')))('%s: kết quả như trên bản gốc', (f) => {
    const html = read(f);
    const ctx = { url: `https://careerviet.vn/vi/tim-viec-lam/x.${f}`, crawledAt: '2026-12-28T00:00:00.000Z' };
    expect(parseJobPage(stripInlineScripts(html), ctx)).toEqual(parseJobPage(html, ctx));
  });
  it('trang công ty', () => {
    const html = read('company/35A66391.html');
    expect(parseCompanyPage(stripInlineScripts(html), 'x')).toEqual(parseCompanyPage(html, 'x'));
    expect(parseJobList(stripInlineScripts(html))).toEqual(parseJobList(html));
  });
});

describe('khóa so khớp', () => {
  it('tên', () => {
    const k = companyNameKey('Công ty Cổ phần Đồng Tâm');
    for (const n of ['CTCP Đồng Tâm', 'CÔNG TY CP ĐỒNG TÂM', 'Cty CP Đồng Tâm']) expect(companyNameKey(n)).toBe(k);
    expect(companyNameKey('Công ty TNHH Đồng Tâm')).not.toBe(k);
    expect(companyNameKey('Công ty TNHH MTV ABC')).toBe(companyNameKey('Công ty Trách nhiệm hữu hạn Một thành viên ABC'));
  });
  it('website', () => {
    expect(websiteKey('https://WWW.Abc.vn/gioi-thieu')).toBe('abc.vn');
    expect(websiteKey('abc.vn')).toBe('abc.vn');
    for (const w of ['', null, 'không có', 'https://facebook.com/abc', 'https://vi.linkedin.com/x']) expect(websiteKey(w)).toBe('');
  });
  it('mã CareerViet', () => {
    expect(careerVietIdOf({ source_url: 'https://careerviet.vn/vi/nha-tuyen-dung/a-b.35A8AFC9.html' })).toBe('35A8AFC9');
    expect(careerVietIdOf({ source_url: 'https://careerviet.vn/viec-lam/a-b-p35A8AFC9-vi.html' })).toBe('35A8AFC9');
    expect(careerVietIdOf({ id: 'careerviet-company-35A8AFC9', source_url: '' })).toBe('35A8AFC9');
    expect(careerVietIdOf({ id: 'x', source_url: 'https://careerviet.vn/vi/tim-viec-lam/a.35C91B34.html' })).toBe('');
  });
});

it('sha256Hex giống node:crypto', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
    const s = 'đ€a'.repeat(n).slice(0, n);
    expect(sha256Hex(s)).toBe(createHash('sha256').update(s).digest('hex'));
  }
});

it('nhận dạng ảnh theo nội dung', () => {
  expect(detectImage(PNG)).toEqual({ ext: 'png', type: 'image/png' });
  expect(detectImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
});
