import * as cheerio from 'cheerio';
import { cleanText } from '../normalize/text.js';
import { BASE_URL, extractCompanyId, extractJobId } from './parser.js';

export interface JobListItem {
  jobId: string;
  url: string;
  title: string | null;
  companyId: string | null;
  companyUrl: string | null;
  companyName: string | null;
  /** Tên tỉnh cũ như trên trang, vd "Bình Dương". */
  locations: string[];
  /** Hạn nộp YYYY-MM-DD; null khi trang không ghi (trang công ty không có mục này). */
  deadline: string | null;
}

/** Trang danh sách việc làm. Trang 1 không có số trang trong URL. */
export const jobListUrl = (page: number) => `${BASE_URL}/viec-lam/tat-ca-viec-lam${page > 1 ? `-trang-${page}` : ''}-vi.html`;

/** Trang liệt kê mọi tin của một công ty (50 tin mỗi trang), suy từ URL trang công ty. */
export function companyJobListUrl(companyUrl: string, page = 1): string | null {
  const m = /\/nha-tuyen-dung\/([^/?#]*)\.([0-9A-F]{8})\.html/.exec(companyUrl);
  return m ? `${BASE_URL}/viec-lam/${m[1]}-p${m[2]}${page > 1 ? `-trang-${page}` : ''}-vi.html` : null;
}

/** Trang danh sách hợp lệ, kể cả khi hết tin (trang vượt quá số trang vẫn có thanh phân trang). */
export function looksLikeJobList(html: string): boolean {
  return /class="job-item[\s"]|id="jobs-side-list-content"|-trang-\d+-vi\.html/.test(html);
}

const abs = (href: string) => new URL(href, BASE_URL).toString();

/** Đọc các mục tin trên trang danh sách việc làm hoặc trang công ty, giữ thứ tự, bỏ trùng. */
export function parseJobList(html: string): JobListItem[] {
  const $ = cheerio.load(html);
  const out = new Map<string, JobListItem>();
  $('.job-item').each((_, el) => {
    const link = $(el).find('a[href*="/tim-viec-lam/"]').filter((_, a) => !!cleanText($(a).text())).first();
    const any = link.length ? link : $(el).find('a[href*="/tim-viec-lam/"]').first();
    const href = any.attr('href');
    const jobId = extractJobId(href);
    if (!href || !jobId || out.has(jobId)) return;
    const company = $(el).find('a.company-name').first();
    const companyHref = company.attr('href');
    const companyId = extractCompanyId(companyHref);
    let deadline: string | null = null;
    $(el)
      .find('.time li')
      .each((_, li) => {
        if (/hạn nộp/i.test($(li).text())) deadline = /^\d{4}-\d{2}-\d{2}/.exec($(li).find('time').attr('datetime') ?? '')?.[0] ?? null;
      });
    out.set(jobId, {
      jobId,
      url: abs(href),
      title: cleanText(any.attr('title')) ?? cleanText(any.text()),
      companyId,
      companyUrl: companyId ? abs(companyHref!) : null,
      companyName: cleanText(company.text()) ?? cleanText($(el).find('.company-name').first().text()),
      locations: $(el)
        .find('.location li')
        // Trang công ty ghi mọi địa điểm trong một mục: "Hà Nội | Hồ Chí Minh".
        .map((_, li) => $(li).text().split('|').map((s) => cleanText(s)))
        .get()
        .filter((s): s is string => !!s),
      deadline,
    });
  });
  // Mẫu trang riêng của một số nhà tuyển dụng lớn (khoảng 3%) không có .job-item, chỉ có link tin.
  if (out.size === 0) {
    $('a[href*="/tim-viec-lam/"]').each((_, a) => {
      const href = $(a).attr('href')!;
      const jobId = extractJobId(href);
      if (!jobId || out.has(jobId)) return;
      out.set(jobId, { jobId, url: abs(href), title: cleanText($(a).text()), companyId: null, companyUrl: null, companyName: null, locations: [], deadline: null });
    });
  }
  return [...out.values()];
}
