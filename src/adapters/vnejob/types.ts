/** Dòng ghi vào D1. Tên thuộc tính trùng tên cột trong docs/vnejob-schema.sql. */

export interface ImportedCompanyRow {
  id: string;
  name: string;
  short_name: string;
  industry: string;
  tax_code: string;
  email: string;
  logo_url: string;
  created_at: number;
  source: string;
  source_url: string;
  status: string;
  company_type: string;
  company_size: string;
  address: string;
  ward: string;
  province: string;
  website: string;
  hotline: string;
  founded_year: string;
  description: string;
  seo_slug: string;
  is_featured: number;
}

export interface EmployerJobRow {
  id: string;
  employer_id: string;
  title: string;
  profession: string;
  level: string;
  employment_type: string;
  workplace_type: string;
  quantity: number;
  province: string;
  district: string;
  address: string;
  salary_type: string;
  salary_min: number | null;
  salary_max: number | null;
  currency: string;
  experience: string;
  education: string;
  description: string;
  requirements: string;
  benefits: string;
  skills: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  application_method: string;
  application_email: string;
  deadline: number;
  status: string;
  created_at: number;
  updated_at: number;
  industry_id: null;
  province_id: null;
  ward_id: null;
  ward: string;
  seo_code: null;
  locations: string;
  source: string;
  source_url: string;
  posted_by_user_id: null;
  view_count: number;
  industry_ids: string;
  occupation_group_id: null;
  position_id: null;
  specialization_ids: string;
  skill_ids: string;
  level_id: null;
  position_master_id: null;
  career_level_id: null;
  functional_area_id: null;
}

export interface ImportedJobSourceRow {
  source_url: string;
  job_id: string;
  company_slug: string;
  imported_at: number;
}

/** Ghi lại điều cần người xem lại. field + value được gộp và đếm trong match-report.md. */
export interface MappingNote {
  kind: 'unmapped' | 'review';
  ref: string;
  field: string;
  value: string;
}
export type AddNote = (note: MappingNote) => void;
