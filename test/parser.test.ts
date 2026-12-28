import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ldAddress,
  extractCompanyId,
  extractJobId,
  looksLikeJobPage,
  ParseError,
  parseCompanyPage,
  parseJobPage,
} from '../src/careerviet/parser.js';
import { trimHtmlForCache } from '../src/careerviet/trim.js';
import type { CareerVietJob } from '../src/careerviet/types.js';

const FIX = join(import.meta.dirname, 'fixtures');
const CRAWLED_AT = '2026-12-07T03:00:00.000Z';
const html: Record<string, string> = {};
const parsed: Record<string, CareerVietJob> = {};

const URLS: Record<string, string> = {
  '35C8BE3F': 'https://careerviet.vn/vi/tim-viec-lam/giam-sat-ban-hang-fmcg-kenh-gt.35C8BE3F.html',
  '35C8BE69': 'https://careerviet.vn/vi/tim-viec-lam/nam-ky-su-du-toan-qs.35C8BE69.html',
  '35C8BE78': 'https://careerviet.vn/vi/tim-viec-lam/sales-consultant-chuyen-vien-tu-van-bds-cao-cap.35C8BE78.html',
  // slug rỗng trong sitemap, server redirect sang info.35C8ED16.html
  '35C8ED16': 'https://careerviet.vn/vi/tim-viec-lam/.35C8ED16.html',
};

beforeAll(() => {
  for (const [id, url] of Object.entries(URLS)) {
    html[id] = readFileSync(join(FIX, `${id}.html`), 'utf8');
    parsed[id] = parseJobPage(html[id]!, { url, crawledAt: CRAWLED_AT });
  }
});

describe('extractJobId / extractCompanyId', () => {
  it('lấy JOB_ID kể cả khi slug rỗng', () => {
    expect(extractJobId('https://careerviet.vn/vi/tim-viec-lam/nam-ky-su-du-toan-qs.35C8BE69.html')).toBe('35C8BE69');
    expect(extractJobId('https://careerviet.vn/vi/tim-viec-lam/.35C8ED16.html')).toBe('35C8ED16');
    expect(extractJobId('https://careerviet.vn/vi/tim-viec-lam/abc.35c8be69.html')).toBeNull();
    expect(extractJobId('https://careerviet.vn/vi/tim-viec-lam/abc.html')).toBeNull();
  });
  it('lấy ID công ty', () => {
    expect(extractCompanyId('/vi/nha-tuyen-dung/cong-ty-nabati-viet-nam.35A66391.html')).toBe('35A66391');
    expect(extractCompanyId(null)).toBeNull();
  });
});

describe('looksLikeJobPage', () => {
  it('nhận trang tin thật', () => {
    expect(looksLikeJobPage(html['35C8BE3F']!)).toBe(true);
  });
  it('trang có chữ "captcha" trong bảng dịch nhưng không có nội dung tin -> false', () => {
    expect(looksLikeJobPage('<html><body><script>{"job_message_member_captcha":"x"}</script><h1>Access denied</h1></body></html>')).toBe(false);
  });
  it('parseJobPage báo lỗi với trang không phải tin', () => {
    expect(() => parseJobPage('<html><body>Blocked</body></html>', { url: URLS['35C8BE3F']!, crawledAt: CRAWLED_AT })).toThrow(ParseError);
  });
});

describe('parseJobPage — 35C8BE3F (lương có số, 2 tỉnh, không yêu cầu kinh nghiệm)', () => {
  it('trường cơ bản', () => {
    const j = parsed['35C8BE3F']!;
    expect(j.sourceJobId).toBe('35C8BE3F');
    expect(j.sourceUrl).toBe(URLS['35C8BE3F']);
    expect(j.crawledAt).toBe(CRAWLED_AT);
    expect(j.title).toBe('Giám Sát Bán Hàng FMCG Kênh GT');
    expect(j.salaryText).toBe('15 - 20 Triệu VND');
    expect(j.salaryLd).toEqual({ currency: 'VND', minValue: 15_000_000, maxValue: 20_000_000, valueText: null, unitText: 'MONTH' });
    expect(j.jobType).toBe('Nhân viên chính thức');
    expect(j.experienceText).toBe('Không yêu cầu kinh nghiệm');
    expect(j.experienceLdMonths).toBeNull();
    expect(j.level).toBe('Trưởng nhóm / Giám sát');
    expect(j.updatedDateText).toBe('26/11/2026');
    expect(j.deadlineText).toBe('26/12/2026');
    expect(j.validThroughLd).toBe('2026-12-26T23:59:00Z');
    expect(j.employmentTypeLd).toEqual(['FULL_TIME']);
  });

  it('ngành kèm mã CareerViet', () => {
    expect(parsed['35C8BE3F']!.industries).toEqual([
      { name: 'Bán lẻ / Bán sỉ', code: 'c30' },
      { name: 'Bán hàng / Kinh doanh', code: 'c31' },
      { name: 'Tiếp thị / Marketing', code: 'c4' },
    ]);
  });

  it('địa điểm từ 3 nguồn', () => {
    const j = parsed['35C8BE3F']!;
    expect(j.headerLocations).toEqual([
      { name: 'Lâm Đồng', code: 'l63' },
      { name: 'Bình Dương', code: 'l650' },
    ]);
    expect(j.places).toEqual([
      { province: 'Lâm Đồng', address: 'Đà Lạt, Lâm Đồng' },
      { province: 'Bình Dương', address: 'Thuận An - Dĩ An' },
    ]);
    expect(j.ldLocations).toHaveLength(2);
  });

  it('các mục nội dung', () => {
    const j = parsed['35C8BE3F']!;
    expect(j.descriptionHtml).toContain('Chịu trách nhiệm kiểm soát hoạt động bán hàng');
    expect(j.descriptionHtml).toContain('3. Quyền lợi'); // quyền lợi viết lẫn trong mô tả -> giữ nguyên
    expect(j.requirementsHtml).toContain('Tốt nghiệp Trung Cấp trở lên');
    expect(j.benefitsHtml).toBeNull(); // không có mục "Quyền lợi" riêng, không có "Phúc lợi:" trong Thông tin khác
    expect(j.benefitsSource).toBeNull();
    expect(j.benefitTags).toHaveLength(11);
    expect(j.benefitTags[0]).toBe('Chế độ bảo hiểm');
    expect(j.otherInfo.map((i) => [i.label, i.value])).toEqual([
      ['Độ tuổi', 'Không giới hạn tuổi'],
      ['Lương', '15 Tr - 20 Tr VND'],
    ]);
    expect(j.tags).toEqual([
      'Giám Sát Tiếp Thị Kênh bán lẻ',
      'GS Bán Hàng Kênh GT Kênh Bán Lẻ',
      'Điều Hành Kinh Doanh',
      'Giám Sát Bán Hàng FMCG Kênh GT',
      'GS Bán Hàng Kênh MT Siêu Thị',
    ]);
  });

  it('công ty (không lấy "Người liên hệ")', () => {
    const c = parsed['35C8BE3F']!.company;
    expect(c).toMatchObject({
      sourceCompanyId: '35A66391',
      url: 'https://careerviet.vn/vi/nha-tuyen-dung/cong-ty-nabati-viet-nam.35A66391.html',
      name: 'Công Ty NABATI Việt Nam',
      logoUrl: 'https://images.careerviet.vn/employer_folders/lot3/96913/165829logonabati-01.png',
      website: 'http://www.nabatisnack.co.id',
      size: '500-999',
      type: null,
      address: null,
    });
    expect(c.descriptionHtml).toContain('Nabati Indonesia');
    expect(JSON.stringify(parsed['35C8BE3F'])).not.toContain('HR Dept');
  });
});

describe('parseJobPage — 35C8BE69 (Cạnh tranh, URGENT, "Phúc lợi:" trong Thông tin khác)', () => {
  it('lương, kinh nghiệm (HTML ưu tiên hơn JSON-LD)', () => {
    const j = parsed['35C8BE69']!;
    expect(j.salaryText).toBe('Cạnh tranh');
    expect(j.salaryLd?.valueText).toBe('Cạnh tranh');
    expect(j.experienceText).toBe('1 - 5 Năm');
    expect(j.experienceLdMonths).toBe(12);
    expect(j.isUrgent).toBe(true);
    expect(j.isPremium).toBe(true);
  });

  it('benefits_html lấy từ "Phúc lợi:" trong Thông tin khác, đã bỏ nhãn', () => {
    const j = parsed['35C8BE69']!;
    expect(j.benefitsSource).toBe('other_info');
    expect(j.benefitsHtml).toBe('<p>Thưởng cuối năm theo hiệu quả công việc.<br>Du lịch và hội thao thường niên</p>');
  });

  it('Thông tin khác tách nhãn đúng dù React chèn comment', () => {
    const labels = parsed['35C8BE69']!.otherInfo.map((i) => i.label);
    expect(labels).toEqual(['Bằng cấp', 'Giới tính', 'Thời gian thử việc', 'Độ tuổi', 'Thời gian làm việc', 'Đồng nghiệp', 'Phúc lợi', 'Ngày nghỉ', 'Lương']);
    const wh = parsed['35C8BE69']!.otherInfo.find((i) => i.label === 'Thời gian làm việc');
    expect(wh?.value).toBe('Từ thứ 2 - Thứ 7 (Thứ 7 về lúc 15:00)');
  });

  it('không chứa tên người liên hệ', () => {
    expect(JSON.stringify(parsed['35C8BE69'])).not.toContain('Võ Duy Khanh');
  });
});

describe('parseJobPage — 35C8BE78 (đã hết hạn nhưng vẫn trả 200)', () => {
  it('nhận biết hết hạn', () => {
    const j = parsed['35C8BE78']!;
    expect(j.deadlineText).toBe('30/11/2026');
    expect(j.expiredMarker).toBe(true);
    expect(j.tags).toEqual([]);
  });
});

describe('parseJobPage — 35C8ED16 (slug rỗng, tiêu đề tiếng Trung, không có mục Địa điểm)', () => {
  it('lấy URL canonical và ID', () => {
    const j = parsed['35C8ED16']!;
    expect(j.sourceJobId).toBe('35C8ED16');
    expect(j.sourceUrl).toBe('https://careerviet.vn/vi/tim-viec-lam/info.35C8ED16.html');
    expect(j.title).toBe('副总经理助理（生产数据统计，需中文）– 眼镜制造厂');
  });
  it('không có mục "Địa điểm làm việc" -> places rỗng, vẫn có header + JSON-LD', () => {
    const j = parsed['35C8ED16']!;
    expect(j.places).toEqual([]);
    expect(j.headerLocations.map((h) => h.name)).toEqual(['Tây Ninh', 'Long An']);
    expect(j.ldLocations).toHaveLength(2);
  });
  it('"--" -> null', () => {
    expect(parsed['35C8ED16']!.company.size).toBeNull();
  });
});

describe('cache thu gọn', () => {
  it.each(Object.keys(URLS))('%s: parse bản thu gọn = parse bản gốc, nhỏ hơn 10 lần', (id) => {
    const trimmed = trimHtmlForCache(html[id]!);
    expect(trimmed.length * 10).toBeLessThan(html[id]!.length);
    expect(parseJobPage(trimmed, { url: URLS[id]!, crawledAt: CRAWLED_AT })).toEqual(parsed[id]);
  });
});

describe('parseCompanyPage', () => {
  it('lấy địa chỉ, quy mô, loại hình', () => {
    const page = readFileSync(join(FIX, 'company', '35A66391.html'), 'utf8');
    const c = parseCompanyPage(page, 'https://careerviet.vn/vi/nha-tuyen-dung/cong-ty-nabati-viet-nam.35A66391.html');
    expect(c).toMatchObject({
      sourceCompanyId: '35A66391',
      name: 'Công Ty NABATI Việt Nam',
      address: 'Lầu 2, Tòa nhà Phượng Long - Số 16, Đường Nguyễn Trường Tộ, Phường Xóm Chiếu',
      website: 'http://www.nabatisnack.co.id',
      size: '500-999',
      type: '100% vốn nước ngoài',
    });
    expect(c.descriptionHtml).toContain('Nabati Indonesia');
  });
});

describe('ldAddress: hai định dạng địa chỉ JSON-LD của CareerViet', () => {
  const header = [{ name: 'Hồ Chí Minh', code: 'l8' }];
  const hcm = { locality: 'Hồ Chí Minh', region: 'Quận 1', street: 'A' };

  it('cũ (locality = tỉnh) và mới (region = tỉnh) cho cùng kết quả', () => {
    expect(ldAddress('Hồ Chí Minh', 'Quận 1', 'A', header)).toEqual(hcm);
    expect(ldAddress('Quận 1', 'Hồ Chí Minh', 'A', header)).toEqual(hcm);
    // Mẫu trang riêng không có link tỉnh ở đầu trang.
    expect(ldAddress('Hồ Chí Minh', 'Quận 1', 'A', [])).toEqual(hcm);
    expect(ldAddress('Quận 1', 'Hồ Chí Minh', 'A', [])).toEqual(hcm);
  });

  it('mới, chỉ có tỉnh (tin 35C8EFBB)', () => {
    expect(ldAddress(null, 'Đồng Nai', null, [])).toEqual({ locality: 'Đồng Nai', region: null, street: null });
  });

  it('huyện không có tiền tố vẫn nhận đúng nhờ link tỉnh', () => {
    expect(ldAddress('Côn Đảo', 'Hồ Chí Minh', null, header)).toEqual({ locality: 'Hồ Chí Minh', region: 'Côn Đảo', street: null });
  });

  it('cả hai trường đều là tên tỉnh', () => {
    expect(ldAddress('Hồ Chí Minh', 'Hồ Chí Minh', null, header)).toEqual({ locality: 'Hồ Chí Minh', region: 'Hồ Chí Minh', street: null });
  });
});
