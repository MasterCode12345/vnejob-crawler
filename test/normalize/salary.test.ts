import { describe, expect, it } from 'vitest';
import { normalizeSalary, parseNumberToken, parseSalaryText } from '../../src/normalize/salary.js';

describe('parseNumberToken', () => {
  it.each([
    ['15', 15],
    ['3.500.000', 3_500_000],
    ['1,500', 1500],
    ['1,5', 1.5],
    ['2.5', 2.5],
    ['10.000.000', 10_000_000],
  ])('%s -> %d', (input, expected) => {
    expect(parseNumberToken(input)).toBe(expected);
  });
});

describe('parseSalaryText', () => {
  it.each<[string, { min: number | null; max: number | null; currency: string | null; negotiable: boolean }]>([
    ['15 - 20 Triệu VND', { min: 15e6, max: 20e6, currency: 'VND', negotiable: false }],
    ['Lương:  15 - 20 Triệu VND', { min: 15e6, max: 20e6, currency: 'VND', negotiable: false }],
    ['15 Tr - 20 Tr VND', { min: 15e6, max: 20e6, currency: 'VND', negotiable: false }],
    ['7,5 - 10 triệu', { min: 7.5e6, max: 10e6, currency: 'VND', negotiable: false }],
    ['Trên 10 Triệu VND', { min: 10e6, max: null, currency: 'VND', negotiable: false }],
    ['Từ 8 triệu', { min: 8e6, max: null, currency: 'VND', negotiable: false }],
    ['Lên đến 30 Triệu VND', { min: null, max: 30e6, currency: 'VND', negotiable: false }],
    ['Tới 25 triệu', { min: null, max: 25e6, currency: 'VND', negotiable: false }],
    ['Dưới 7 triệu', { min: null, max: 7e6, currency: 'VND', negotiable: false }],
    ['12 Triệu VND', { min: 12e6, max: 12e6, currency: 'VND', negotiable: false }],
    ['3.500.000 - 18.300.000 VND', { min: 3_500_000, max: 18_300_000, currency: 'VND', negotiable: false }],
    ['15.000.000đ - 20.000.000đ', { min: 15e6, max: 20e6, currency: 'VND', negotiable: false }],
    ['1,000 - 2,000 USD', { min: 1000, max: 2000, currency: 'USD', negotiable: false }],
    ['1.500 - 2.500 USD', { min: 1500, max: 2500, currency: 'USD', negotiable: false }],
    ['Trên 2,000 USD', { min: 2000, max: null, currency: 'USD', negotiable: false }],
    ['$800 - $1,200', { min: 800, max: 1200, currency: 'USD', negotiable: false }],
    ['20 - 15 Triệu VND', { min: 15e6, max: 20e6, currency: 'VND', negotiable: false }],
    ['Cạnh tranh', { min: null, max: null, currency: null, negotiable: true }],
    ['Thỏa thuận', { min: null, max: null, currency: null, negotiable: true }],
    ['Thoả thuận', { min: null, max: null, currency: null, negotiable: true }],
    ['Negotiable', { min: null, max: null, currency: null, negotiable: true }],
  ])('%s', (input, expected) => {
    expect(parseSalaryText(input)).toEqual(expected);
  });

  it('quy lương năm về tháng', () => {
    expect(parseSalaryText('120 - 240 triệu/năm')).toEqual({ min: 10e6, max: 20e6, currency: 'VND', negotiable: false });
  });

  it('không đoán lương theo giờ/ngày', () => {
    expect(parseSalaryText('25.000 - 30.000 VND/giờ')).toEqual({ min: null, max: null, currency: 'VND', negotiable: false });
  });

  it('chuỗi rỗng / null', () => {
    expect(parseSalaryText(null)).toEqual({ min: null, max: null, currency: null, negotiable: false });
    expect(parseSalaryText('   ')).toEqual({ min: null, max: null, currency: null, negotiable: false });
  });
});

describe('normalizeSalary (kết hợp JSON-LD)', () => {
  it('ưu tiên JSON-LD khi có đủ min + max theo tháng', () => {
    const r = normalizeSalary('15 - 20 Triệu VND', {
      currency: 'VND',
      minValue: 15_000_000,
      maxValue: 20_000_000,
      valueText: null,
      unitText: 'MONTH',
    });
    expect(r).toEqual({ min: 15e6, max: 20e6, currency: 'VND', negotiable: false });
  });

  it('JSON-LD "Cạnh tranh" -> negotiable, không có tiền tệ', () => {
    const r = normalizeSalary('Cạnh tranh', { currency: 'VND', minValue: null, maxValue: null, valueText: 'Cạnh tranh', unitText: 'MONTH' });
    expect(r).toEqual({ min: null, max: null, currency: null, negotiable: true });
  });

  it('JSON-LD chỉ có 1 cận -> dùng chuỗi hiển thị', () => {
    const r = normalizeSalary('Trên 10 Triệu VND', { currency: 'VND', minValue: 10_000_000, maxValue: 0, valueText: null, unitText: 'MONTH' });
    expect(r).toEqual({ min: 10e6, max: null, currency: 'VND', negotiable: false });
  });

  // Lỗi thật: CareerViet ghi minValue = maxValue = 15 triệu trong JSON-LD cho tin "Trên 15 Triệu VND".
  it.each<[string, number, { min: number | null; max: number | null }]>([
    ['Trên 15 Triệu VND', 15e6, { min: 15e6, max: null }],
    ['Lên đến 20 Triệu VND', 20e6, { min: null, max: 20e6 }],
  ])('%s: chỉ một cận dù JSON-LD ghi min = max', (text, v, expected) => {
    const r = normalizeSalary(text, { currency: 'VND', minValue: v, maxValue: v, valueText: null, unitText: 'MONTH' });
    expect(r).toEqual({ ...expected, currency: 'VND', negotiable: false });
  });

  it('khoảng có hai đầu bằng nhau thì giữ cả hai', () => {
    const r = normalizeSalary('1.050 - 1.050 USD', { currency: 'USD', minValue: 1050, maxValue: 1050, valueText: null, unitText: 'MONTH' });
    expect(r).toEqual({ min: 1050, max: 1050, currency: 'USD', negotiable: false });
  });

  it('không có chuỗi hiển thị -> lấy từ JSON-LD', () => {
    const r = normalizeSalary(null, { currency: 'USD', minValue: 1000, maxValue: null, valueText: null, unitText: 'MONTH' });
    expect(r).toEqual({ min: 1000, max: null, currency: 'USD', negotiable: false });
  });
});
