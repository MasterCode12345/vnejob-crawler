import { describe, expect, it } from 'vitest';
import { flattenDivs, htmlToText, sanitizeJobHtml } from '../../src/normalize/html.js';
import { normalizeOtherInfo } from '../../src/normalize/other-info.js';
import { createRedactStats, isContactLabel, REDACTED, redactPii } from '../../src/normalize/pii.js';

describe('sanitizeJobHtml', () => {
  it('chỉ giữ thẻ cơ bản, bỏ thuộc tính', () => {
    const out = sanitizeJobHtml(
      '<p style="color:red" class="x"><strong>A</strong> <em>B</em> <span>C</span> <a href="http://x">D</a></p><img src="x.png"><ul><li data-x="1">E</li></ul>',
    );
    expect(out).toBe('<p><strong>A</strong> <em>B</em> C D</p><ul><li>E</li></ul>');
  });

  it('xóa script/style kèm nội dung', () => {
    expect(sanitizeJobHtml('<p>A</p><script>alert(1)</script><style>p{}</style>')).toBe('<p>A</p>');
  });

  it('div bọc ngoài không sinh <p> lồng nhau; div lá -> p', () => {
    expect(sanitizeJobHtml('<div><p>A</p><div>B</div></div>')).toBe('<p>A</p><p>B</p>');
  });

  it('h2/td -> p, bỏ đoạn rỗng', () => {
    expect(sanitizeJobHtml('<h2>Tiêu đề</h2><p>&nbsp;</p><p> </p><table><tr><td>X</td><td>Y</td></tr></table>')).toBe(
      '<p>Tiêu đề</p><p>X</p><p>Y</p>',
    );
  });

  it('giữ br ở giữa, bỏ br thừa ở đầu/cuối đoạn', () => {
    expect(sanitizeJobHtml('<p>A<br>B</p>')).toBe('<p>A<br />B</p>');
    expect(sanitizeJobHtml('<p><br>A<br><br></p><ul><li><br>X</li></ul>')).toBe('<p>A</p><ul><li>X</li></ul>');
  });

  it('không còn chữ -> null', () => {
    expect(sanitizeJobHtml('<p> </p><div></div>')).toBeNull();
    expect(sanitizeJobHtml(null)).toBeNull();
  });

  it('ẩn SĐT và email trong nội dung', () => {
    const stats = createRedactStats();
    const out = sanitizeJobHtml('<p>Liên hệ chị Lan 0909 123 456 hoặc hr.lan@abc.com.vn</p>', stats);
    expect(out).toBe(`<p>Liên hệ chị ${REDACTED} ${REDACTED} hoặc ${REDACTED}</p>`);
    expect(stats).toEqual({ emails: 1, phones: 1, names: 1 });
  });

  // Lỗi thật gặp ở tin 35C8A2F1: "024&nbsp;2220 0282" lọt qua vì htmlparser2 cắt chữ tại entity.
  it('ẩn SĐT/email chứa entity (&nbsp;, &#64;)', () => {
    const stats = createRedactStats();
    const out = sanitizeJobHtml(
      '<p><strong>Điện thoại liên hệ:</strong> 024&nbsp;2220 0282 - Máy lẻ 174</p><p>Mail: hr&#64;abc.vn</p><p>ĐT: 0912&nbsp;345&nbsp;678</p>',
      stats,
    );
    expect(out).toBe(`<p><strong>Điện thoại liên hệ:</strong> ${REDACTED} - Máy lẻ 174</p><p>Mail: ${REDACTED}</p><p>ĐT: ${REDACTED}</p>`);
    expect(stats).toEqual({ emails: 1, phones: 2, names: 0 });
  });

  it('ẩn SĐT bị cắt ngang bởi thẻ inline, chỉ bỏ định dạng của khối đó', () => {
    const stats = createRedactStats();
    const out = sanitizeJobHtml('<p>Hotline: <b>0912</b> 345 678</p><p><strong>Giữ</strong> định dạng</p>', stats);
    expect(out).toBe(`<p>Hotline: ${REDACTED}</p><p><strong>Giữ</strong> định dạng</p>`);
    expect(stats).toEqual({ emails: 0, phones: 1, names: 0 });
  });

  it('đếm hotline 1800/1900 vào số SĐT đã ẩn', () => {
    const stats = createRedactStats();
    expect(redactPii('Hotline 1800 67 77 58 hoặc 1900 6060, email hr@lpbank.com.vn', stats)).toBe(
      `Hotline ${REDACTED} hoặc ${REDACTED}, email ${REDACTED}`,
    );
    expect(stats).toEqual({ emails: 1, phones: 2, names: 0 });
  });

  it('giữ mã số thuế khi nhãn và số ở hai thẻ khác nhau, vẫn ẩn SĐT cùng khối', () => {
    const stats = createRedactStats();
    expect(sanitizeJobHtml('<p><strong>MST:</strong>&nbsp;0312381417 - ĐT: 0909123456</p>', stats)).toBe(
      `<p><strong>MST:</strong> 0312381417 - ĐT: ${REDACTED}</p>`,
    );
    expect(stats).toEqual({ emails: 0, phones: 1, names: 0 });
    expect(sanitizeJobHtml('<table><tr><td>Mã số thuế</td><td>0312381417-001</td></tr><tr><td>0909123456</td></tr></table>')).toBe(
      `<p>Mã số thuế</p><p>0312381417-001</p><p>${REDACTED}</p>`,
    );
  });

  it('không đổi HTML không có PII và giữ &amp; &lt;', () => {
    const html = '<p>R&amp;D &lt; 5 năm, <em>lương 15.000.000</em></p>';
    expect(sanitizeJobHtml(html)).toBe(html);
  });
});

describe('flattenDivs', () => {
  it('không có div -> giữ nguyên', () => {
    expect(flattenDivs('<p>A</p>')).toBe('<p>A</p>');
  });
});

describe('htmlToText', () => {
  it('chuyển thẻ khối thành xuống dòng', () => {
    expect(htmlToText('<p>A &amp; B</p><ul><li>X</li><li>Y</li></ul>')).toBe('A & B\n• X\n• Y');
  });
});

describe('redactPii', () => {
  it.each([
    ['Gọi 0909123456', `Gọi ${REDACTED}`],
    ['Gọi 0909.123.456', `Gọi ${REDACTED}`],
    ['Gọi 090-912-3456', `Gọi ${REDACTED}`],
    ['ĐT: (+84) 909 123 456', `ĐT: ${REDACTED}`],
    ['+84909123456', REDACTED],
    ['Bàn: 028 3822 1234', `Bàn: ${REDACTED}`],
    ['Email: a.b@c.vn', `Email: ${REDACTED}`],
    // Tổng đài 1800/1900 (lỗi thật: giới thiệu công ty LPBank còn "1800 67 77 58")
    ['Hotline: 1800 67 77 58', `Hotline: ${REDACTED}`],
    ['Số điện thoại: 0909 123 456/ 1800 67 77 58', `Số điện thoại: ${REDACTED}/ ${REDACTED}`],
    ['Tổng đài 1800.1234', `Tổng đài ${REDACTED}`],
    ['Gọi 1900 6060 (miễn phí)', `Gọi ${REDACTED} (miễn phí)`],
    ['CSKH: 1900-1234.', `CSKH: ${REDACTED}.`],
    ['Hotline 1900.54.54.15', `Hotline ${REDACTED}`],
    ['Tổng đài 1800588822', `Tổng đài ${REDACTED}`],
    // Số nước ngoài sau nhãn liên hệ (lỗi thật: địa chỉ công ty có "ĐT: 510-661-6793 Fax: 510-661-2105")
    ['ĐT: 510-661-6793 Fax: 510-661-2105', `ĐT: ${REDACTED} Fax: ${REDACTED}`],
    ['Tel: +1 (408) 555-0199, Fremont CA', `Tel: ${REDACTED}, Fremont CA`],
    ['Phone: +65 6123 4567', `Phone: ${REDACTED}`],
    ['Điện thoại liên hệ: 024 2220 0282 - Máy lẻ 174', `Điện thoại liên hệ: ${REDACTED} - Máy lẻ 174`],
    // Mã số thuế đứng cạnh SĐT: giữ mã, vẫn ẩn SĐT
    ['MST: 0312381417 - ĐT: 0909123456', `MST: 0312381417 - ĐT: ${REDACTED}`],
    ['MST: 0312381417, 0909123456', `MST: 0312381417, ${REDACTED}`],
    ['0909123456 MST 0312381417', `${REDACTED} MST 0312381417`],
    // Có chữ MST nhưng không phải mã số thuế ngay sau nhãn, hoặc sai định dạng
    ['Hỏi về mã số thuế gọi 0909123456', `Hỏi về mã số thuế gọi ${REDACTED}`],
    ['MST cá nhân: 0312381417', `MST cá nhân: ${REDACTED}`],
    ['MST: 0909 123 456', `MST: ${REDACTED}`],
    ['MST: 0909.123.456', `MST: ${REDACTED}`],
    ['MST: +84909123456', `MST: ${REDACTED}`],
    ['MST: 02838221234', `MST: ${REDACTED}`],
    ['Mã số: 0909123456', `Mã số: ${REDACTED}`],
  ])('%s', (input, expected) => {
    expect(redactPii(input)).toBe(expected);
  });

  it.each([
    'Lương 3.500.000 - 18.300.000 VND',
    'Mã tin 2026TD452839',
    'Thử việc 02 tháng',
    'Giờ làm 08:30–17:30',
    'Quy mô 10.000-19.999',
    'Năm 2009 doanh số 140 triệu USD',
    'Lương 1800-2000 USD',
    'Lương 1800 - 2000 USD',
    'Quy mô 1800 nhân viên',
    'Thành lập năm 1900, có 1800 người',
    'Mã 18001',
    'Lương 18000000 - 25000000',
    'Thu nhập 19000000/tháng',
    'Vốn ĐT: 2.000.000.000 đồng',
    'ĐT: 3 tháng',
    'Hotel 2023-2024 rooms',
    'Công ty có mã số thuế 3703312110',
    // Lỗi thật: "MST: 0312381417" của KOTITI bị ẩn như SĐT
    'MST: 0312381417',
    'Mã số thuế: 0312381417',
    'MÃ SỐ THUẾ : 0312381417.',
    'Mã số thuế (MST): 0312381417',
    'Mã số doanh nghiệp: 0312381417-001',
    'Mã số DN 0312381417 do Sở KHĐT cấp',
    'Tax code: 0312381417',
    'Mã số thuế\n0312381417',
  ])('không ẩn nhầm: %s', (input) => {
    expect(redactPii(input)).toBe(input);
  });
});

describe('isContactLabel / normalizeOtherInfo', () => {
  it('nhận nhãn liên hệ', () => {
    for (const l of ['Người liên hệ', 'Liên hệ', 'Điện thoại', 'SĐT', 'Email', 'Zalo', 'Hotline']) expect(isContactLabel(l)).toBe(true);
    for (const l of ['Bằng cấp', 'Độ tuổi', 'Thời gian làm việc', null]) expect(isContactLabel(l)).toBe(false);
  });

  it('bỏ mục liên hệ, ẩn SĐT/email, đọc khóa chuẩn', () => {
    const stats = createRedactStats();
    const r = normalizeOtherInfo(
      [
        { label: 'Bằng cấp', value: 'Cao đẳng', valueHtml: 'Cao đẳng' },
        { label: 'Giới tính', value: 'Nam', valueHtml: 'Nam' },
        { label: 'Độ tuổi', value: 'Không giới hạn tuổi', valueHtml: '' },
        { label: 'Số lượng tuyển', value: '05 người', valueHtml: '' },
        { label: 'Thời gian thử việc', value: '02 tháng', valueHtml: '' },
        { label: 'Thời gian làm việc', value: 'Thứ 2 - Thứ 6', valueHtml: '' },
        { label: 'Người liên hệ', value: 'Võ Văn A', valueHtml: '' },
        { label: 'Điện thoại', value: '0909123456', valueHtml: '' },
        { label: 'Ghi chú', value: 'Gửi CV qua a@b.com', valueHtml: '' },
        { label: 'Lương', value: 'Cạnh tranh', valueHtml: '' },
      ],
      stats,
    );
    expect(r).toEqual({
      education: 'Cao đẳng',
      gender: 'Nam',
      age: 'Không giới hạn tuổi',
      headcount: 5,
      probation: '02 tháng',
      work_hours: 'Thứ 2 - Thứ 6',
      items: [
        { label: 'Bằng cấp', value: 'Cao đẳng' },
        { label: 'Giới tính', value: 'Nam' },
        { label: 'Độ tuổi', value: 'Không giới hạn tuổi' },
        { label: 'Số lượng tuyển', value: '05 người' },
        { label: 'Thời gian thử việc', value: '02 tháng' },
        { label: 'Thời gian làm việc', value: 'Thứ 2 - Thứ 6' },
        { label: 'Ghi chú', value: `Gửi CV qua ${REDACTED}` },
        { label: 'Lương', value: 'Cạnh tranh' },
      ],
    });
    expect(JSON.stringify(r)).not.toContain('Võ Văn A');
    expect(stats.emails).toBe(1);
  });
});
