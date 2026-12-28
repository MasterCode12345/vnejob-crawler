import { z } from 'zod';
import maps from './value-maps.json' with { type: 'json' };

/** Giá trị cố định dùng làm khóa nguồn; hoàn tác (rollback) dựa vào các giá trị này. */
export const JOB_SOURCE = 'CareerViet';
export const COMPANY_SOURCE = 'careerviet';
export const JOB_ID_PREFIX = 'careerviet-job-';
export const COMPANY_ID_PREFIX = 'careerviet-company-';

export type ValueMaps = typeof maps;
export const VALUE_MAPS: ValueMaps = maps;

const EnvSchema = z
  .object({
    /** source_url: dùng link ảnh của CareerViet; empty: để trống logo_url. */
    VNEJOB_LOGO_MODE: z.enum(['source_url', 'empty']).default('source_url'),
    /** Đơn vị epoch của deadline, created_at, updated_at, imported_at. */
    VNEJOB_TIME_UNIT: z.enum(['ms', 's']).default('ms'),
    /** Đơn vị lương VND. Ngoại tệ luôn giữ nguyên số. */
    VNEJOB_SALARY_UNIT: z.enum(['dong', 'trieu']).default('dong'),
    /** imported_company: employer_id = imported_companies.id; fixed: mọi tin dùng VNEJOB_EMPLOYER_ID. */
    VNEJOB_EMPLOYER_ID_MODE: z.enum(['imported_company', 'fixed']).default('imported_company'),
    VNEJOB_EMPLOYER_ID: z.string().trim().default(''),
    VNEJOB_JOB_STATUS: z.string().trim().min(1).default('published'),
    VNEJOB_COMPANY_STATUS: z.string().trim().min(1).default('active'),
    VNEJOB_APPLICATION_METHOD: z.string().trim().min(1).default('VNeJOB'),
    /** html: giữ HTML đã làm sạch; text: chữ thuần, xuống dòng bằng \n. */
    VNEJOB_CONTENT_FORMAT: z.enum(['html', 'text']).default('html'),
  })
  .refine((e) => e.VNEJOB_EMPLOYER_ID_MODE !== 'fixed' || e.VNEJOB_EMPLOYER_ID !== '', {
    message: 'VNEJOB_EMPLOYER_ID_MODE=fixed cần đặt VNEJOB_EMPLOYER_ID',
  });

export interface VnejobConfig {
  logoMode: 'source_url' | 'empty';
  timeUnit: 'ms' | 's';
  salaryUnit: 'dong' | 'trieu';
  employerIdMode: 'imported_company' | 'fixed';
  fixedEmployerId: string;
  jobStatus: string;
  companyStatus: string;
  applicationMethod: string;
  contentFormat: 'html' | 'text';
}

export function loadVnejobConfig(env: NodeJS.ProcessEnv = process.env): VnejobConfig {
  // Biến để trống trong .env ("X=") coi như không đặt.
  const input = Object.fromEntries(Object.entries(env).filter(([k, v]) => k.startsWith('VNEJOB_') && v !== ''));
  const r = EnvSchema.safeParse(input);
  if (!r.success) {
    throw new Error(`Cấu hình VNEJOB_* không hợp lệ:\n${r.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`).join('\n')}`);
  }
  const e = r.data;
  return {
    logoMode: e.VNEJOB_LOGO_MODE,
    timeUnit: e.VNEJOB_TIME_UNIT,
    salaryUnit: e.VNEJOB_SALARY_UNIT,
    employerIdMode: e.VNEJOB_EMPLOYER_ID_MODE,
    fixedEmployerId: e.VNEJOB_EMPLOYER_ID,
    jobStatus: e.VNEJOB_JOB_STATUS,
    companyStatus: e.VNEJOB_COMPANY_STATUS,
    applicationMethod: e.VNEJOB_APPLICATION_METHOD,
    contentFormat: e.VNEJOB_CONTENT_FORMAT,
  };
}
