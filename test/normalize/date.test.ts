import { describe, expect, it } from 'vitest';
import {
  isPastDeadline,
  parseSinceArg,
  parseVnDate,
  parseVnWallClock,
  todayVn,
  vnDateOf,
  vnDateToIso,
} from '../../src/normalize/date.js';

describe('parseVnDate', () => {
  it.each<[string | null, string | null]>([
    ['26/12/2026', '2026-12-26'],
    ['26-12-2026', '2026-12-26'],
    ['26.12.2026', '2026-12-26'],
    ['6/1/2027', '2027-01-06'],
    ['Hết hạn nộp: 08/01/2027', '2027-01-08'],
    ['29/02/2028', '2028-02-29'],
    ['29/02/2027', null], // không có ngày này
    ['31/04/2026', null],
    ['12/31/2026', null], // tháng 31 không hợp lệ (không đoán là mm/dd)
    ['2026-12-26', null], // không phải dd/mm/yyyy
    ['', null],
    [null, null],
  ])('%s -> %s', (input, expected) => {
    expect(parseVnDate(input)).toBe(expected);
  });
});

describe('vnDateToIso', () => {
  it('00:00 giờ VN = 17:00 UTC ngày hôm trước', () => {
    expect(vnDateToIso('2026-11-26')).toBe('2026-11-25T17:00:00.000Z');
  });
  it('ngày sai -> null', () => {
    expect(vnDateToIso('2026-02-30')).toBeNull();
    expect(vnDateToIso('26/11/2026')).toBeNull();
  });
});

describe('parseVnWallClock — JSON-LD/sitemap gắn "Z" nhưng thực chất là giờ VN', () => {
  it('validThrough "2026-12-26T23:59:00Z" là 23:59 ngày 26/12 giờ VN (không phải ngày 27/12)', () => {
    const iso = parseVnWallClock('2026-12-26T23:59:00Z');
    expect(iso).toBe('2026-12-26T16:59:00.000Z');
    expect(vnDateOf(iso!)).toBe('2026-12-26');
  });

  it('datePosted "2026-11-26T22:00:37.322Z" khớp "Ngày cập nhật 26/11/2026" trên trang', () => {
    const iso = parseVnWallClock('2026-11-26T22:00:37.322Z');
    expect(iso).toBe('2026-11-26T15:00:37.322Z');
    expect(vnDateOf(iso!)).toBe('2026-11-26');
    // Nếu đọc "Z" như UTC thật thì sẽ ra 27/11 — sai so với trang.
    expect(vnDateOf('2026-11-26T22:00:37.322Z')).toBe('2026-11-27');
  });

  it('sitemap lastmod "2026-12-07T05:58:18Z" = 05:58 sáng giờ VN', () => {
    expect(parseVnWallClock('2026-12-07T05:58:18Z')).toBe('2026-12-06T22:58:18.000Z');
  });

  it('không có múi giờ -> giờ VN', () => {
    expect(parseVnWallClock('2026-12-07T08:00:00')).toBe('2026-12-07T01:00:00.000Z');
  });

  it('có offset tường minh khác Z -> tôn trọng offset', () => {
    expect(parseVnWallClock('2026-12-07T08:00:00+08:00')).toBe('2026-12-07T00:00:00.000Z');
    expect(parseVnWallClock('2026-12-07T08:00:00+0700')).toBe('2026-12-07T01:00:00.000Z');
  });

  it('chỉ có ngày -> 00:00 giờ VN', () => {
    expect(parseVnWallClock('2026-12-07')).toBe('2026-12-06T17:00:00.000Z');
  });

  it('chuỗi rác -> null', () => {
    expect(parseVnWallClock('abc')).toBeNull();
    expect(parseVnWallClock(null)).toBeNull();
  });
});

describe('todayVn / isPastDeadline / parseSinceArg', () => {
  it('todayVn theo múi giờ VN', () => {
    // 2026-12-06T18:00Z = 01:00 ngày 07/12 giờ VN
    expect(todayVn(new Date('2026-12-06T18:00:00Z'))).toBe('2026-12-07');
  });

  it('hạn nộp là ngày cuối còn nhận hồ sơ', () => {
    expect(isPastDeadline('2026-12-06', '2026-12-07')).toBe(true);
    expect(isPastDeadline('2026-12-07', '2026-12-07')).toBe(false);
    expect(isPastDeadline(null, '2026-12-07')).toBe(false);
  });

  it('--since', () => {
    expect(parseSinceArg('2026-12-01')).toBe('2026-11-30T17:00:00.000Z');
    expect(() => parseSinceArg('01/12/2026')).toThrow(/YYYY-MM-DD/);
    expect(() => parseSinceArg('2026-13-01')).toThrow();
  });
});
