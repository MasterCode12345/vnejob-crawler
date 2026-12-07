import { describe, expect, it } from 'vitest';
import { mergeLocations, provinceKey } from '../../src/normalize/location.js';

describe('provinceKey', () => {
  it('bỏ dấu và tiền tố', () => {
    expect(provinceKey('Hồ Chí Minh')).toBe('ho chi minh');
    expect(provinceKey('TP. Hồ Chí Minh')).toBe('ho chi minh');
    expect(provinceKey('Tỉnh Long An')).toBe('long an');
  });
});

describe('mergeLocations', () => {
  it('ghép header + mục "Địa điểm làm việc" + JSON-LD (thứ tự JSON-LD khác header)', () => {
    const r = mergeLocations(
      [
        { name: 'Lâm Đồng', code: 'l63' },
        { name: 'Bình Dương', code: 'l650' },
      ],
      [
        { province: 'Lâm Đồng', address: 'Đà Lạt, Lâm Đồng' },
        { province: 'Bình Dương', address: 'Thuận An - Dĩ An' },
      ],
      [
        { locality: 'Bình Dương', region: 'Thành phố Thuận An', street: 'Thuận An - Dĩ An' },
        { locality: 'Lâm Đồng', region: 'Thành phố Đà Lạt', street: 'Đà Lạt, Lâm Đồng' },
      ],
    );
    expect(r).toEqual([
      { province: 'Lâm Đồng', province_code: 'l63', area: 'Thành phố Đà Lạt', address: 'Đà Lạt, Lâm Đồng' },
      { province: 'Bình Dương', province_code: 'l650', area: 'Thành phố Thuận An', address: 'Thuận An - Dĩ An' },
    ]);
  });

  it('không có mục "Địa điểm làm việc": JSON-LD chỉ có tên tỉnh -> area/address null', () => {
    const r = mergeLocations(
      [
        { name: 'Tây Ninh', code: 'l66' },
        { name: 'Long An', code: 'l72' },
      ],
      [],
      [
        { locality: 'Tây Ninh', region: 'Tây Ninh', street: 'Tây Ninh' },
        { locality: 'Long An', region: 'Long An', street: 'Long An' },
      ],
    );
    expect(r).toEqual([
      { province: 'Tây Ninh', province_code: 'l66', area: null, address: null },
      { province: 'Long An', province_code: 'l72', area: null, address: null },
    ]);
  });

  it('giữ nguyên tên tỉnh gốc (63 tỉnh cũ) kể cả khi địa chỉ ghi tỉnh mới', () => {
    const r = mergeLocations(
      [{ name: 'Long An', code: 'l72' }],
      [{ province: 'Long An', address: 'Khu Công nghiệp Long Hậu, Ấp 3, Cần Giuộc, Tây Ninh' }],
      [],
    );
    expect(r).toEqual([
      { province: 'Long An', province_code: 'l72', area: null, address: 'Khu Công nghiệp Long Hậu, Ấp 3, Cần Giuộc, Tây Ninh' },
    ]);
  });

  it('2 địa chỉ cùng tỉnh -> 2 phần tử', () => {
    const r = mergeLocations(
      [{ name: 'Hà Nội', code: 'l4' }],
      [
        { province: 'Hà Nội', address: '54 Liễu Giai, Ba Đình' },
        { province: 'Hà Nội', address: '177 Trung Kính, Cầu Giấy' },
      ],
      [
        { locality: 'Hà Nội', region: 'Quận Cầu Giấy', street: '177 Trung Kính, Cầu Giấy' },
        { locality: 'Hà Nội', region: 'Quận Ba Đình', street: '54 Liễu Giai, Ba Đình' },
      ],
    );
    expect(r).toEqual([
      { province: 'Hà Nội', province_code: 'l4', area: 'Quận Ba Đình', address: '54 Liễu Giai, Ba Đình' },
      { province: 'Hà Nội', province_code: 'l4', area: 'Quận Cầu Giấy', address: '177 Trung Kính, Cầu Giấy' },
    ]);
  });

  it('tỉnh ở header không có trong các nguồn khác vẫn được giữ', () => {
    const r = mergeLocations(
      [
        { name: 'Hồ Chí Minh', code: 'l8' },
        { name: 'Hà Nội', code: 'l4' },
      ],
      [{ province: 'Hồ Chí Minh', address: '5 Hồ Biểu Chánh, Phú Nhuận' }],
      [],
    );
    expect(r).toEqual([
      { province: 'Hồ Chí Minh', province_code: 'l8', area: null, address: '5 Hồ Biểu Chánh, Phú Nhuận' },
      { province: 'Hà Nội', province_code: 'l4', area: null, address: null },
    ]);
  });

  it('không có gì -> mảng rỗng', () => {
    expect(mergeLocations([], [], [])).toEqual([]);
  });
});
