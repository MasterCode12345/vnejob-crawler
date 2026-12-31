/** CareerViet giả lập: dựng HTML tối thiểu theo đúng cấu trúc mà parser đọc. */
export interface FakeJob {
  id: string;
  title?: string;
  /** YYYY-MM-DD */
  deadline?: string;
  province?: string;
  description?: string;
  industries?: string[];
  /** Tên hiển thị khi tin ẩn danh. */
  companyName?: string;
}
export interface FakeCompany {
  id: string;
  name: string;
  website?: string;
  address?: string;
  size?: string;
  type?: string;
  logo?: string;
  /** HTML phần giới thiệu. */
  intro?: string;
  jobs: FakeJob[];
}

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);
const vn = (ymd: string) => ymd.split('-').reverse().join('/');
const slug = 'x';
const companyPath = (c: FakeCompany) => `/vi/nha-tuyen-dung/${slug}.${c.id}.html`;
const jobPath = (j: FakeJob) => `/vi/tim-viec-lam/${slug}.${j.id}.html`;
export const jobUrl = (id: string) => `https://careerviet.vn/vi/tim-viec-lam/${slug}.${id}.html`;
export const companyUrl = (id: string) => `https://careerviet.vn/vi/nha-tuyen-dung/${slug}.${id}.html`;
const dl = (j: FakeJob) => j.deadline ?? '2027-01-31';
const prov = (j: FakeJob) => j.province ?? 'Bình Dương';

const listItem = (c: FakeCompany, j: FakeJob) => `<div class="job-item  has-badge" id="job-item-${j.id}">
  <div class="image"><a href="${companyPath(c)}"><img></a></div>
  <h2><a class="job_link" href="${jobPath(j)}" title="${j.title ?? 'Kế toán'}">${j.title ?? 'Kế toán'}</a></h2>
  <h3>${j.companyName ? `<span class="company-name">${j.companyName}</span>` : `<a class="company-name" href="${companyPath(c)}">${c.name}</a>`}</h3>
  <div class="location"><ul><li>${prov(j)}</li></ul></div>
  <div class="time"><ul><li><span>Hạn nộp: </span><time datetime="${dl(j)}">x</time></li><li><span>Cập nhật:</span><time datetime="2026-12-28">x</time></li></ul></div></div>`;

const listPage = (items: string[]) => `<title>Việc làm</title><script>var junk = '<div class="job-item">';</script>
  <div id="jobs-side-list-content">${items.join('')}</div><a href="/viec-lam/tat-ca-viec-lam-trang-2-vi.html">2</a>`;

const companyPage = (c: FakeCompany) => `<script type="application/ld+json">${JSON.stringify({
  '@type': 'Organization', name: c.name, url: `https://careerviet.vn${companyPath(c)}`, logo: c.logo ?? 'https://images.careerviet.vn/a.png',
  description: c.intro ?? '<p>Giới thiệu, gọi 0912 345 678</p>', ...(c.website && { sameAs: c.website }), address: { streetAddress: c.address ?? 'Số 1, Quận 7, Hồ Chí Minh' },
})}</script><div class="info"><div class="content"><h1 class="name">${c.name}</h1><ul>
  ${c.size ? `<li>Quy mô công ty:${c.size}</li>` : ''}${c.type ? `<li>Loại hình hoạt động: ${c.type}</li>` : ''}</ul></div></div>
  <div class="list-job">${c.jobs.slice(0, 10).map((j) => `<div class="job-item"><h3 class="title"><a href="${jobPath(j)}">${j.title ?? 'Kế toán'}</a></h3><div class="location"><ul><li>${prov(j)}</li></ul></div><div class="time">28-12-2026</div></div>`).join('')}</div>`;

const jobPage = (c: FakeCompany, j: FakeJob) => `<link rel="canonical" href="${jobUrl(j.id)}"><script type="application/ld+json">${JSON.stringify({
  '@type': 'JobPosting', title: j.title ?? 'Kế toán', hiringOrganization: { name: j.companyName ?? c.name, url: `https://careerviet.vn${companyPath(c)}` },
  baseSalary: { currency: 'VND', value: { minValue: 15e6, maxValue: 20e6, unitText: 'MONTH' } }, employmentType: ['FULL_TIME'], ...(j.industries && { industry: j.industries.join(', ') }),
}).replace(/</g, '\\u003c')}</script><script>window.junk = 1</script>
  <section class="apply-now-banner"><h1 class="title">x</h1><div class="meta-salary">Lương: 15 - 20 Triệu VND</div>
  <a class="meta-location-link" href="/viec-lam/x-l650-vi.html">${prov(j)}</a>
  <div class="job-overview-item"><span class="overview-label">Hết hạn nộp</span><span class="overview-value">${vn(dl(j))}</span></div>
  <div class="job-overview-item"><span class="overview-label">Ngày cập nhật</span><span class="overview-value">28/12/2026</span></div></section>
  <section class="job-detail-content"><div class="detail-row"><h2 class="detail-title">Mô tả Công việc</h2><div>${j.description ?? '<p>Làm sổ sách</p>'}</div></div>
  <div class="detail-row"><h2 class="detail-title">Yêu Cầu Công Việc</h2><div><p>Cẩn thận</p></div></div></section>`;

export type Override = (url: string) => Response | null;

/** pages[n]: các cặp [công ty, mã tin] hiện trên trang danh sách n + 1. */
export class FakeSite {
  readonly calls: string[] = [];
  override: Override = () => null;
  constructor(
    public companies: FakeCompany[],
    public pages: Array<Array<[string, string]>>,
  ) {}

  private find(companyId: string, jobId: string): [FakeCompany, FakeJob] {
    const c = this.companies.find((x) => x.id === companyId)!;
    return [c, c.jobs.find((j) => j.id === jobId)!];
  }

  respond(url: string): Response {
    this.calls.push(url);
    const o = this.override(url);
    if (o) return o;
    const html = (s: string) => new Response(`<html><body>${s}</body></html>`, { headers: { 'content-type': 'text/html' } });
    const { hostname, pathname } = new URL(url);
    if (hostname === 'images.careerviet.vn') {
      return pathname === '/robots.txt' ? new Response('không có', { status: 404 }) : new Response(PNG.slice(), { headers: { 'content-type': 'image/png' } });
    }
    if (pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /vi/jobs/*\n');
    const list = /^\/viec-lam\/tat-ca-viec-lam(?:-trang-(\d+))?-vi\.html$/.exec(pathname);
    if (list) return html(listPage((this.pages[Number(list[1] ?? 1) - 1] ?? []).map(([c, j]) => listItem(...this.find(c, j)))));
    const companyList = /-p([0-9A-F]{8})(?:-trang-(\d+))?-vi\.html$/.exec(pathname);
    if (companyList) {
      const c = this.companies.find((x) => x.id === companyList[1])!;
      const p = Number(companyList[2] ?? 1);
      return html(listPage(c.jobs.slice((p - 1) * 50, p * 50).map((j) => listItem(c, j))));
    }
    const id = /\.([0-9A-F]{8})\.html$/.exec(pathname)?.[1];
    const company = this.companies.find((c) => c.id === id);
    if (company) return html(companyPage(company));
    for (const c of this.companies) for (const j of c.jobs) if (j.id === id) return html(jobPage(c, j));
    return new Response('not found', { status: 404 });
  }

  fetch = (async (input: string | URL | Request) => this.respond(String(input))) as typeof fetch;

  /** Các request sau robots.txt, rút gọn thành mã để dễ so sánh. */
  get visited(): string[] {
    return this.calls.map((u) => (u.endsWith('/robots.txt') ? `robots:${new URL(u).hostname}` : (/([0-9A-F]{8})(?:-(?:trang-\d+-)?vi)?\.html$/.exec(u)?.[1] ?? new URL(u).pathname.split('/').pop()!)));
  }
}
