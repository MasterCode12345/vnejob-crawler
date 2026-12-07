/** [chuỗi quy mô, min, max] */
export const normalizeCompanySizeCases: Array<[string | null, number | null, number | null]> = [
  ['500-999', 500, 999],
  ['1.000-4.999', 1000, 4999],
  ['10.000-19.999', 10_000, 19_999],
  ['Trên 10.000', 10_000, null],
  ['10.000+', 10_000, null],
  ['Dưới 10', null, 10],
  ['25', 25, 25],
  ['--', null, null],
  [null, null, null],
];
