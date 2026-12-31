import maps from './value-maps.json' with { type: 'json' };

/** Giá trị cố định dùng làm khóa nguồn; hoàn tác (rollback) dựa vào các giá trị này. */
export const JOB_SOURCE = 'CareerViet';
export const COMPANY_SOURCE = 'careerviet';
export const JOB_ID_PREFIX = 'careerviet-job-';
export const COMPANY_ID_PREFIX = 'careerviet-company-';

export type ValueMaps = typeof maps;
export const VALUE_MAPS: ValueMaps = maps;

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

/** Giá trị mặc định, giống mặc định của các biến VNEJOB_*. */
export const DEFAULT_VNEJOB_CONFIG: VnejobConfig = {
  logoMode: 'source_url',
  timeUnit: 'ms',
  salaryUnit: 'dong',
  employerIdMode: 'imported_company',
  fixedEmployerId: '',
  jobStatus: 'published',
  companyStatus: 'active',
  applicationMethod: 'VNeJOB',
  contentFormat: 'html',
};
