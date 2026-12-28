import { describe, expect, it } from 'vitest';
import { sanitizeJobHtml } from '../../src/normalize/html.js';
import { createRedactStats, REDACTED as R, redactPii } from '../../src/normalize/pii.js';

describe('ẩn tên người liên hệ', () => {
  it.each([
    // 3 mẫu câu thật gặp trong staging (tên và số đã đổi)
    ['Liên hệ: Cán bộ phụ trách tuyển dụng Ms. Minh Thu, SĐT: 0909 123 456 máy lẻ 827.', `Liên hệ: Cán bộ phụ trách tuyển dụng Ms. ${R}, SĐT: ${R} máy lẻ 827.`],
    ['📞 Liên hệ: Phòng HCNS – Mrs Hoa. 0909123456', `📞 Liên hệ: Phòng HCNS – Mrs ${R}. ${R}`],
    ['Ms. Thảo: 0909123456', `Ms. ${R}: ${R}`],
    // Cạnh SĐT/email
    ['Mr Nam - 0909123456', `Mr ${R} - ${R}`],
    ['MS. THẢO 0909123456', `MS. ${R} ${R}`],
    ['Mr/Ms Nam: a@b.vn', `Mr/Ms ${R}: ${R}`],
    ['0909123456 (chị Lan)', `${R} (chị ${R})`],
    ['0909123456 gặp Anh Tuấn', `${R} gặp Anh ${R}`],
    ['Chị Nguyễn Thị Lan (HR) - Zalo: 0909123456', `Chị ${R} (HR) - Zalo: ${R}`],
    ['Ms. Thảo SĐT: 0909123456', `Ms. ${R} SĐT: ${R}`],
    ['Phòng Nhân Sự Chị Lan 0909123456', `Phòng Nhân Sự Chị ${R} ${R}`],
    ['anh Văn 0909123456', `anh ${R} ${R}`],
    // Sau chữ "Liên hệ" / "gặp", không cần SĐT
    ['Liên hệ chị Lan để biết thêm chi tiết', `Liên hệ chị ${R} để biết thêm chi tiết`],
    ['LIÊN HỆ: MR. NAM', `LIÊN HỆ: MR. ${R}`],
    ['Nộp hồ sơ tại phòng bảo vệ, gặp Cô Hạnh', `Nộp hồ sơ tại phòng bảo vệ, gặp Cô ${R}`],
    // Không có danh xưng nhưng nằm giữa nhãn liên hệ và SĐT
    ['Liên hệ: Nguyễn Văn An - 0909123456', `Liên hệ: ${R} - ${R}`],
  ])('%s', (input, expected) => {
    expect(redactPii(input)).toBe(expected);
    expect(redactPii(expected)).toBe(expected); // chạy lại không đổi thêm
  });

  it.each([
    'Thành thạo tiếng Anh',
    'Liên hệ khách hàng bằng tiếng Anh Mỹ',
    'Giáo viên Anh Văn',
    'Liên hệ trung tâm Anh Văn Hội Việt Mỹ',
    'Liên hệ Anh Ngữ Đông Phương',
    'Liên hệ đối tác tại thị trường Anh Pháp Đức',
    'Công ty TNHH Thương mại Anh Minh',
    'Liên hệ Công ty Cổ phần Tập đoàn Trần Anh Long An',
    'Liên hệ văn phòng tại Bà Rịa - Vũng Tàu',
    'Liên hệ: 35 Hai Bà Trưng, Hà Nội',
    'Liên hệ văn phòng 12 Ông Ích Khiêm, Đà Nẵng',
    'Liên hệ khách hàng, sử dụng thành thạo MS Office, Ms Project',
    'Ông Trần Văn Bình sáng lập công ty năm 1990',
    'Anh/Chị quan tâm vui lòng liên hệ phòng nhân sự',
    'Tìm kiếm, liên hệ và lấy báo giá từ các nhà cung cấp',
    'Contact Center & BPO',
  ])('không ẩn nhầm: %s', (input) => {
    expect(redactPii(input)).toBe(input);
  });

  it.each([
    ['Công ty TNHH Anh Minh, ĐT: 0909123456', `Công ty TNHH Anh Minh, ĐT: ${R}`],
    ['Trung tâm Anh Văn: 0909123456', `Trung tâm Anh Văn: ${R}`],
    ['Tiếng Anh. Email: a@b.vn', `Tiếng Anh. Email: ${R}`],
    ['Số 5 Ông Ích Khiêm, ĐT: 0909123456', `Số 5 Ông Ích Khiêm, ĐT: ${R}`],
  ])('chỉ ẩn số, giữ tên riêng không phải người: %s', (input, expected) => {
    expect(redactPii(input)).toBe(expected);
  });

  it('HTML: tên trong thẻ inline và tên nằm riêng một khối', () => {
    const stats = createRedactStats();
    expect(sanitizeJobHtml('<p>LIÊN HỆ:</p><ul><li><em><strong>Ms. Thảo: 0909123456</strong></em></li></ul>', stats)).toBe(
      `<p>LIÊN HỆ:</p><ul><li><em><strong>Ms. ${R}: ${R}</strong></em></li></ul>`,
    );
    expect(sanitizeJobHtml('<p><b>Liên hệ:</b></p><p>Ms. Thảo</p><p>SĐT: 0909123456</p>', stats)).toBe(
      `<p><b>Liên hệ:</b></p><p>Ms. ${R}</p><p>SĐT: ${R}</p>`,
    );
    expect(sanitizeJobHtml('<p>Liên hệ: <b>Ms. Thảo</b> 0909123456</p>', stats)).toBe(`<p>Liên hệ: Ms. ${R} ${R}</p>`);
    expect(stats).toEqual({ emails: 0, phones: 3, names: 3 });
  });
});
