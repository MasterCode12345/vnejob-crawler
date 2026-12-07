import { describe, expect, it } from 'vitest';
import { normalizeExperience, parseExperience } from '../../src/normalize/experience.js';

describe('parseExperience', () => {
  it.each<[string | null, number | null, number | null]>([
    ['Không yêu cầu kinh nghiệm', 0, null],
    ['Chưa có kinh nghiệm', 0, null],
    ['1 - 3 Năm', 1, 3],
    ['1 - 5 Năm', 1, 5],
    ['2-5 năm', 2, 5],
    ['1 Năm', 1, 1],
    ['Trên 5 Năm', 5, null],
    ['Từ 2 năm', 2, null],
    ['Ít nhất 3 năm', 3, null],
    ['Dưới 1 năm', null, 1],
    // "Lên đến N năm" = 0..N (đã chốt GĐ3); "Dưới N năm" giữ null..N
    ['Lên đến 2 năm', 0, 2],
    ['Lên đến 1 Năm', 0, 1],
    ['Lên tới 3 năm', 0, 3],
    ['Up to 2 years', 0, 2],
    ['6 tháng', 0.5, 0.5],
    ['6 - 18 tháng', 0.5, 1.5],
    ['1.5 năm', 1.5, 1.5],
    ['3 - 1 Năm', 1, 3],
    ['null Năm', null, null],
    ['Kinh nghiệm: null Năm', null, null],
    ['', null, null],
    [null, null, null],
  ])('%s -> %s..%s', (input, min, max) => {
    expect(parseExperience(input)).toEqual({ minYears: min, maxYears: max });
  });
});

describe('normalizeExperience', () => {
  it('ưu tiên chuỗi trên trang hơn JSON-LD', () => {
    // Trang ghi "1 - 5 Năm", JSON-LD chỉ có monthsOfExperience = 12
    expect(normalizeExperience('1 - 5 Năm', 12)).toEqual({ minYears: 1, maxYears: 5 });
  });

  it('JSON-LD "null Năm" coi như không có; dùng chuỗi trên trang', () => {
    expect(normalizeExperience('Không yêu cầu kinh nghiệm', null)).toEqual({ minYears: 0, maxYears: null });
  });

  it('không có chuỗi -> dùng monthsOfExperience làm mức tối thiểu', () => {
    expect(normalizeExperience(null, 24)).toEqual({ minYears: 2, maxYears: null });
  });

  it('không có gì -> null', () => {
    expect(normalizeExperience(null, null)).toEqual({ minYears: null, maxYears: null });
  });
});
