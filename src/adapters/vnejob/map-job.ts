import type { StagingJob } from '../../careerviet/types.js';
import { JOB_ID_PREFIX, JOB_SOURCE, VALUE_MAPS, type VnejobConfig } from './constants.js';
import { content, lookup, toEpoch } from './map-company.js';
import { resolveProvince } from './provinces.js';
import type { AddNote, EmployerJobRow } from './types.js';

export const jobId = (sourceJobId: string) => `${JOB_ID_PREFIX}${sourceJobId}`;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Có benefits_html thì dùng; không thì dựng <ul> từ các nhãn phúc lợi. */
export function mapBenefits(j: Pick<StagingJob, 'benefits_html' | 'benefit_tags'>): string {
  if (j.benefits_html) return j.benefits_html;
  return j.benefit_tags.length ? `<ul>${j.benefit_tags.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : '';
}

export function mapSalary(
  j: Pick<StagingJob, 'salary_min' | 'salary_max' | 'salary_currency'>,
  cfg: Pick<VnejobConfig, 'salaryUnit'>,
): Pick<EmployerJobRow, 'salary_type' | 'salary_min' | 'salary_max' | 'currency'> {
  const currency = j.salary_currency ?? 'VND';
  if (j.salary_min == null && j.salary_max == null) {
    return { salary_type: VALUE_MAPS.salaryType.negotiable, salary_min: null, salary_max: null, currency };
  }
  const unit = (v: number | null) => (v == null ? null : currency === 'VND' && cfg.salaryUnit === 'trieu' ? v / 1e6 : v);
  return { salary_type: VALUE_MAPS.salaryType.range, salary_min: unit(j.salary_min), salary_max: unit(j.salary_max), currency };
}

export function mapExperience(j: Pick<StagingJob, 'experience_text' | 'experience_min_years' | 'experience_max_years'>): string {
  const text = j.experience_text;
  if (!text) return j.experience_min_years ? `Từ ${j.experience_min_years} năm` : '';
  if (VALUE_MAPS.noExperience.includes(text)) return VALUE_MAPS.noExperienceValue;
  // Nguồn có khi ghi ngược "5 - 2 Năm": dùng min/max đã sắp xếp của staging.
  const range = /^([\d.,]+)\s*-\s*([\d.,]+)(\s+.*)$/.exec(text);
  if (range && Number(range[1]) > Number(range[2])) return `${range[2]} - ${range[1]}${range[3]!.toLowerCase()}`;
  return text.replace(/Năm|Tháng/g, (m) => m.toLowerCase());
}

function mapEducation(j: StagingJob, ref: string, addNote: AddNote): string {
  const unmapped = (value: string) => () => addNote({ kind: 'unmapped', ref, field: 'education', value });
  const e = j.other_info.education;
  if (e) return lookup(VALUE_MAPS.education, e, unmapped(e));
  const ld = j.extra['education_credential'] as { name?: string | null; category?: string | null } | null | undefined;
  // CareerViet bỏ hẳn mục học vấn khi tin không yêu cầu bằng cấp (đối chiếu 16/16 tin trước và sau khi trang đổi định dạng).
  if (!ld?.category) return VALUE_MAPS.educationNotStated;
  const known = (VALUE_MAPS.educationJsonLd as Record<string, string>)[ld.category];
  if (known) return known;
  unmapped(ld.name ?? ld.category)();
  return ld.name ?? ld.category;
}

function mapEmploymentType(j: StagingJob, ref: string, addNote: AddNote): string {
  if (j.job_type) {
    const types = j.job_type.split(/\s*,\s*/).filter(Boolean);
    if (types.length > 1) addNote({ kind: 'review', ref, field: 'employment_type', value: `nhiều hình thức, lấy cái đầu tiên: ${types.join(', ')}` });
    const t = types[0] ?? j.job_type;
    return lookup(VALUE_MAPS.employmentType, t, () => addNote({ kind: 'unmapped', ref, field: 'employment_type', value: t }));
  }
  const ld = (j.extra['employment_type'] as string[] | undefined)?.[0];
  return ld ? lookup(VALUE_MAPS.employmentTypeJsonLd, ld, () => addNote({ kind: 'unmapped', ref, field: 'employment_type', value: ld })) : '';
}

/** 23:59:59 giờ Việt Nam của ngày hết hạn. */
export const deadlineIso = (ymd: string) => new Date(`${ymd}T23:59:59+07:00`).toISOString();

/** Địa điểm chính: địa điểm đầu tiên quy đổi được sang tỉnh. */
export function primaryLocation(j: Pick<StagingJob, 'locations'>) {
  for (const loc of j.locations) {
    const p = resolveProvince(loc.province, loc.province_code);
    if (p) return { loc, province: p.name };
  }
  return null;
}

/** Giả định: tin đã qua bộ lọc của buildExport (có công ty, có hạn nộp, có tỉnh). */
export function mapJob(j: StagingJob, employerId: string, cfg: VnejobConfig, addNote: AddNote): EmployerJobRow {
  const id = jobId(j.source_job_id);
  const primary = primaryLocation(j);
  if (!primary || !j.deadline) throw new Error(`Tin ${j.source_job_id} thiếu tỉnh hoặc hạn nộp`);

  const locations = j.locations.map((l) => {
    const p = resolveProvince(l.province, l.province_code);
    if (!p) addNote({ kind: 'unmapped', ref: id, field: 'province', value: l.province });
    if (p?.codeMismatch) addNote({ kind: 'review', ref: id, field: 'province', value: `tên và mã tỉnh trên CareerViet lệch nhau (${l.province} / ${l.province_code}), dùng tên` });
    return { province: p?.name ?? l.province, province_old: l.province, area: l.area ?? '', address: l.address ?? '' };
  });
  if (!j.requirements_html) addNote({ kind: 'review', ref: id, field: 'requirements', value: 'trang gốc không có mục Yêu cầu (có thể nằm trong Mô tả)' });
  if (!j.description_html) addNote({ kind: 'review', ref: id, field: 'description', value: 'trống' });
  if (!j.level) addNote({ kind: 'review', ref: id, field: 'level', value: 'CareerViet không ghi, để trống' });

  const updated = toEpoch(j.source_updated_at ?? j.crawled_at, cfg);
  return {
    id,
    employer_id: employerId,
    title: j.title,
    profession: j.industries[0] ?? '',
    level: j.level ? lookup(VALUE_MAPS.level, j.level, () => addNote({ kind: 'unmapped', ref: id, field: 'level', value: j.level! })) : '',
    employment_type: mapEmploymentType(j, id, addNote),
    workplace_type: VALUE_MAPS.workplaceType,
    quantity: j.other_info.headcount && j.other_info.headcount > 0 ? j.other_info.headcount : 1,
    province: primary.province,
    district: '',
    address: primary.loc.address ?? '',
    ...mapSalary(j, cfg),
    experience: mapExperience(j),
    education: mapEducation(j, id, addNote),
    description: content(j.description_html, cfg),
    requirements: content(j.requirements_html, cfg),
    benefits: content(mapBenefits(j) || null, cfg),
    skills: JSON.stringify(j.tags),
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    application_method: cfg.applicationMethod,
    application_email: '',
    deadline: toEpoch(deadlineIso(j.deadline), cfg),
    status: cfg.jobStatus,
    created_at: updated,
    updated_at: updated,
    industry_id: null,
    province_id: null,
    ward_id: null,
    ward: '',
    seo_code: null,
    locations: JSON.stringify(locations),
    source: JOB_SOURCE,
    source_url: j.source_url,
    posted_by_user_id: null,
    view_count: 0,
    industry_ids: '[]',
    occupation_group_id: null,
    position_id: null,
    specialization_ids: '[]',
    skill_ids: '[]',
    level_id: null,
    position_master_id: null,
    career_level_id: null,
    functional_area_id: null,
  };
}
