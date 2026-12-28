-- VNeJOB | Schema only | deployed source version 570 | 4c8aecf9e7010a8219fc72346fec4ee54b541c35
-- Reconstructed from migrations and Worker declarations; not a production dump.
-- External FK table definitions excluded: users
-- Review only; not a production migration.

-- Doanh nghiệp và ủy quyền
CREATE TABLE `employer_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`company_name` text DEFAULT '' NOT NULL,
	`short_name` text DEFAULT '' NOT NULL,
	`tax_code` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`industry` text DEFAULT '' NOT NULL,
	`company_size` text DEFAULT '' NOT NULL,
	`company_type` text DEFAULT '' NOT NULL,
	`founded_year` text DEFAULT '' NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`contact_position` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`logo_key` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL
, `contact_email` text DEFAULT '' NOT NULL, `contact_phone` text DEFAULT '' NOT NULL, ioc_company_id TEXT, company_type_id TEXT);
CREATE INDEX `employer_profiles_company_name_idx` ON `employer_profiles` (`company_name`);
CREATE INDEX employer_profiles_company_type_idx
  ON employer_profiles (company_type_id);
CREATE INDEX employer_profiles_ioc_company_idx
  ON employer_profiles (ioc_company_id);
CREATE UNIQUE INDEX employer_profiles_unique_ioc_company ON employer_profiles(ioc_company_id) WHERE ioc_company_id IS NOT NULL AND ioc_company_id<>'';

CREATE TABLE `company_recruitment_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`hero_banner_url` text DEFAULT '' NOT NULL,
	`hero_banner_alt` text DEFAULT '' NOT NULL,
	`hero_title` text DEFAULT '' NOT NULL,
	`hero_description` text DEFAULT '' NOT NULL,
	`recruitment_intro` text DEFAULT '' NOT NULL,
	`culture_description` text DEFAULT '' NOT NULL,
	`capabilities_json` text DEFAULT '[]' NOT NULL,
	`benefits_json` text DEFAULT '[]' NOT NULL,
	`recruitment_process` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL
);
CREATE UNIQUE INDEX `company_recruitment_profile_company_idx` ON `company_recruitment_profiles` (`company_id`);
CREATE INDEX `company_recruitment_profile_status_idx` ON `company_recruitment_profiles` (`company_id`,`status`);

CREATE TABLE `company_recruitment_media` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`media_type` text DEFAULT 'GALLERY_IMAGE' NOT NULL,
	`file_url` text NOT NULL,
	`storage_key` text NOT NULL,
	`thumbnail_url` text DEFAULT '' NOT NULL,
	`thumbnail_storage_key` text DEFAULT '' NOT NULL,
	`caption` text DEFAULT '' NOT NULL,
	`alt_text` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL
);
CREATE INDEX `company_recruitment_media_order_idx` ON `company_recruitment_media` (`company_id`,`media_type`,`status`,`sort_order`);
CREATE UNIQUE INDEX `company_recruitment_media_storage_idx` ON `company_recruitment_media` (`storage_key`);

CREATE TABLE `company_recruitment_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`actor_role` text NOT NULL,
	`partner_id` text,
	`action` text NOT NULL,
	`resource` text NOT NULL,
	`created_at` integer NOT NULL
);
CREATE INDEX `company_recruitment_audit_company_idx` ON `company_recruitment_audit` (`company_id`,`created_at`);

CREATE TABLE company_recruitment_profile_translations(profile_id TEXT NOT NULL,language_code TEXT NOT NULL,heroTitle TEXT NOT NULL DEFAULT '',heroDescription TEXT NOT NULL DEFAULT '',recruitmentIntro TEXT NOT NULL DEFAULT '',cultureDescription TEXT NOT NULL DEFAULT '',seo_title TEXT NOT NULL DEFAULT '',seo_description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','hidden')),revision INTEGER NOT NULL,updated_by TEXT NOT NULL,updated_at INTEGER NOT NULL,operation_id TEXT NOT NULL,PRIMARY KEY(profile_id,language_code));

CREATE TABLE company_featured_settings (company_id TEXT NOT NULL,source TEXT NOT NULL,featured INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,PRIMARY KEY(company_id,source));

CREATE TABLE imported_companies (id TEXT PRIMARY KEY,name TEXT NOT NULL,short_name TEXT NOT NULL,industry TEXT NOT NULL,tax_code TEXT NOT NULL,email TEXT NOT NULL,logo_url TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'admin_import', source_url TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active', company_type TEXT NOT NULL DEFAULT 'Công ty TNHH', company_size TEXT NOT NULL DEFAULT 'Dưới 10 nhân sự', address TEXT NOT NULL DEFAULT '', ward TEXT NOT NULL DEFAULT '', province TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', hotline TEXT NOT NULL DEFAULT '', founded_year TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', seo_slug TEXT NOT NULL DEFAULT '', is_featured INTEGER NOT NULL DEFAULT 0);
CREATE INDEX imported_companies_source_url_idx ON imported_companies(source_url);

CREATE TABLE partner_company_authorizations (
  id TEXT PRIMARY KEY NOT NULL,
  partner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active',
  authorized_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  authorized_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX partner_company_authorizations_employer_status_idx ON partner_company_authorizations(employer_id, status);
CREATE UNIQUE INDEX partner_company_authorizations_one_active_partner
ON partner_company_authorizations(employer_id) WHERE status='active';
CREATE INDEX partner_company_authorizations_partner_status_idx ON partner_company_authorizations(partner_id, status);
CREATE UNIQUE INDEX partner_company_authorizations_unique ON partner_company_authorizations(partner_id, employer_id);

CREATE TABLE `authorized_partner_applications` (
	`id` text PRIMARY KEY NOT NULL,
	`partner_type` text NOT NULL,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text NOT NULL,
	`province_id` text DEFAULT '' NOT NULL,
	`province_name` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`created_at` integer NOT NULL
, `company_name` text DEFAULT '' NOT NULL, `tax_code` text DEFAULT '' NOT NULL, `ward_id` text DEFAULT '' NOT NULL, `ward_name` text DEFAULT '' NOT NULL, `address` text DEFAULT '' NOT NULL, `user_id` text, `reviewed_at` integer, `reviewed_by` text);
CREATE INDEX `authorized_partner_applications_created_idx` ON `authorized_partner_applications` (`created_at`);
CREATE INDEX `authorized_partner_applications_status_type_idx` ON `authorized_partner_applications` (`status`,`partner_type`);
CREATE INDEX `authorized_partner_applications_user_idx` ON `authorized_partner_applications` (`user_id`);

-- Tin tuyển dụng và nguồn nhập
CREATE TABLE `employer_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`employer_id` text NOT NULL,
	`title` text NOT NULL,
	`profession` text DEFAULT '' NOT NULL,
	`level` text DEFAULT 'Nhân viên' NOT NULL,
	`employment_type` text DEFAULT 'Toàn thời gian' NOT NULL,
	`workplace_type` text DEFAULT 'Tại văn phòng' NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`province` text NOT NULL,
	`district` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`salary_type` text DEFAULT 'range' NOT NULL,
	`salary_min` integer,
	`salary_max` integer,
	`currency` text DEFAULT 'VND' NOT NULL,
	`experience` text DEFAULT 'Không yêu cầu' NOT NULL,
	`education` text DEFAULT 'Không yêu cầu' NOT NULL,
	`description` text NOT NULL,
	`requirements` text NOT NULL,
	`benefits` text NOT NULL,
	`skills` text DEFAULT '[]' NOT NULL,
	`contact_name` text NOT NULL,
	`contact_email` text NOT NULL,
	`contact_phone` text NOT NULL,
	`application_method` text DEFAULT 'VNeJOB' NOT NULL,
	`application_email` text DEFAULT '' NOT NULL,
	`deadline` integer NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
, `industry_id` text, `province_id` text, `ward_id` text, `ward` text DEFAULT '' NOT NULL, `seo_code` text, `locations` text DEFAULT '[]' NOT NULL, source TEXT NOT NULL DEFAULT 'VNeJOB', source_url TEXT NOT NULL DEFAULT '', posted_by_user_id TEXT, view_count INTEGER NOT NULL DEFAULT 0, `industry_ids` text DEFAULT '[]' NOT NULL, `occupation_group_id` text, `position_id` text, `specialization_ids` text DEFAULT '[]' NOT NULL, `skill_ids` text DEFAULT '[]' NOT NULL, `level_id` text, position_master_id TEXT, career_level_id TEXT, functional_area_id TEXT);
CREATE INDEX `employer_jobs_industry_idx` ON `employer_jobs` (`industry_id`);
CREATE INDEX `employer_jobs_occupation_group_idx` ON `employer_jobs` (`occupation_group_id`,`status`);
CREATE INDEX `employer_jobs_owner_status_idx` ON `employer_jobs` (`employer_id`,`status`);
CREATE INDEX `employer_jobs_owner_updated_idx` ON `employer_jobs` (`employer_id`,`updated_at`);
CREATE INDEX employer_jobs_owner_views_idx ON employer_jobs(employer_id,view_count);
CREATE INDEX `employer_jobs_position_idx` ON `employer_jobs` (`position_id`,`status`,`created_at`);
CREATE INDEX employer_jobs_position_master_idx
  ON employer_jobs (position_master_id);
CREATE INDEX employer_jobs_poster_updated_idx ON employer_jobs(posted_by_user_id, updated_at);
CREATE INDEX `employer_jobs_region_idx` ON `employer_jobs` (`province_id`,`ward_id`);
CREATE UNIQUE INDEX `employer_jobs_seo_code_unique` ON `employer_jobs` (`seo_code`);

CREATE TABLE `imported_job_sources` (
  `source_url` text PRIMARY KEY NOT NULL,
  `job_id` text NOT NULL,
  `company_slug` text NOT NULL,
  `imported_at` integer NOT NULL
);

CREATE TABLE crawler_runs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  start_page INTEGER NOT NULL,
  page_count INTEGER NOT NULL,
  limit_count INTEGER NOT NULL,
  status TEXT NOT NULL,
  scanned INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX crawler_runs_created_idx ON crawler_runs(created_at);

CREATE TABLE careerviet_job_queue (
  id TEXT PRIMARY KEY NOT NULL,
  source_url TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  approved_at INTEGER,
  approved_by TEXT
);

CREATE TABLE `hr_job_reference` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`company_id` text NOT NULL,
	`requisition_id` text NOT NULL,
	`job_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` integer NOT NULL
);
CREATE UNIQUE INDEX `hr_job_reference_job_id_unique` ON `hr_job_reference` (`job_id`);
CREATE UNIQUE INDEX `hr_job_reference_unique_0` ON `hr_job_reference` (`tenant_id`,`company_id`,`idempotency_key`);

-- Ứng tuyển và tương tác
CREATE TABLE `job_applications` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`candidate_id` text NOT NULL,
	`cv_id` text,
	`status` text DEFAULT 'new' NOT NULL,
	`cover_letter` text DEFAULT '' NOT NULL,
	`applied_at` integer NOT NULL,
	`updated_at` integer NOT NULL
, hr_note TEXT DEFAULT '' NOT NULL, next_action_at INTEGER);
CREATE INDEX `job_applications_candidate_idx` ON `job_applications` (`candidate_id`,`applied_at`);
CREATE UNIQUE INDEX `job_applications_job_candidate_unique` ON `job_applications` (`job_id`,`candidate_id`);
CREATE INDEX `job_applications_job_status_idx` ON `job_applications` (`job_id`,`status`,`applied_at`);

CREATE TABLE application_interviews (id TEXT PRIMARY KEY NOT NULL,application_id TEXT NOT NULL,round_no INTEGER NOT NULL,title TEXT NOT NULL,scheduled_at INTEGER NOT NULL,duration_minutes INTEGER DEFAULT 60 NOT NULL,format TEXT DEFAULT 'offline' NOT NULL,location TEXT DEFAULT '' NOT NULL,interviewer TEXT DEFAULT '' NOT NULL,status TEXT DEFAULT 'scheduled' NOT NULL,score INTEGER,feedback TEXT DEFAULT '' NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE INDEX application_interviews_application_idx ON application_interviews(application_id,round_no);

CREATE TABLE application_activities (id TEXT PRIMARY KEY NOT NULL,application_id TEXT NOT NULL,actor_id TEXT NOT NULL,type TEXT NOT NULL,from_status TEXT DEFAULT '' NOT NULL,to_status TEXT DEFAULT '' NOT NULL,content TEXT DEFAULT '' NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX application_activities_application_idx ON application_activities(application_id,created_at);

CREATE TABLE `saved_jobs` (
  `id` text PRIMARY KEY NOT NULL,
  `candidate_id` text NOT NULL,
  `job_id` text NOT NULL,
  `created_at` integer NOT NULL
);
CREATE INDEX `saved_jobs_candidate_created_idx` ON `saved_jobs` (`candidate_id`,`created_at`);
CREATE UNIQUE INDEX `saved_jobs_candidate_job_unique` ON `saved_jobs` (`candidate_id`,`job_id`);
CREATE INDEX `saved_jobs_job_idx` ON `saved_jobs` (`job_id`);

CREATE TABLE candidate_company_follows(id TEXT PRIMARY KEY,candidate_id TEXT NOT NULL,company_id TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'ACTIVE',notify_new_job INTEGER NOT NULL DEFAULT 1,notify_push INTEGER NOT NULL DEFAULT 1,notify_email INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,UNIQUE(candidate_id,company_id));
CREATE INDEX company_follow_active_idx ON candidate_company_follows(company_id,status,notify_new_job);

CREATE TABLE candidate_followed_companies(candidate_id TEXT NOT NULL,company_slug TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(candidate_id,company_slug));

CREATE TABLE job_published_events(id TEXT PRIMARY KEY,job_id TEXT NOT NULL UNIQUE,company_id TEXT NOT NULL,published_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'QUEUED',cursor TEXT NOT NULL DEFAULT '',lease_until INTEGER NOT NULL DEFAULT 0,lease_token TEXT NOT NULL DEFAULT '',attempts INTEGER NOT NULL DEFAULT 0,error_code TEXT NOT NULL DEFAULT '',updated_at INTEGER NOT NULL);
CREATE INDEX job_event_queue_idx ON job_published_events(status,lease_until);

CREATE TABLE candidate_job_matches(candidate_id TEXT NOT NULL,job_id TEXT NOT NULL,match_score INTEGER NOT NULL,match_level TEXT NOT NULL,reasons_json TEXT NOT NULL,skill_gaps_json TEXT NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(candidate_id,job_id));

CREATE TABLE candidate_job_notifications(id TEXT PRIMARY KEY,candidate_id TEXT NOT NULL,job_id TEXT NOT NULL,company_id TEXT NOT NULL,type TEXT NOT NULL DEFAULT 'JOB_OPPORTUNITY',title TEXT NOT NULL,body TEXT NOT NULL,metadata_json TEXT NOT NULL,in_app_enabled INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,read_at INTEGER,UNIQUE(candidate_id,job_id,type));
CREATE INDEX candidate_job_notice_owner_idx ON candidate_job_notifications(candidate_id,created_at);

-- Dịch vụ gắn với tin
CREATE TABLE recruitment_orders (
  id TEXT PRIMARY KEY NOT NULL,
  order_code TEXT NOT NULL,
  employer_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  package_id TEXT NOT NULL,
  addon_ids TEXT NOT NULL DEFAULT '[]',
  subtotal INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'sepay_vietqr',
  paid_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, invoice_source TEXT, invoice_company_name TEXT, invoice_tax_code TEXT, invoice_address TEXT, invoice_email TEXT, payer_user_id TEXT);
CREATE UNIQUE INDEX recruitment_orders_code_unique ON recruitment_orders(order_code);
CREATE INDEX recruitment_orders_job_idx ON recruitment_orders(job_id);
CREATE INDEX recruitment_orders_owner_created_idx ON recruitment_orders(employer_id,created_at);
CREATE INDEX recruitment_orders_payer_created_idx ON recruitment_orders(payer_user_id, created_at);

CREATE TABLE `job_addon_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_key` text NOT NULL,
	`job_id` text NOT NULL,
	`service_id` text NOT NULL,
	`employer_id` text NOT NULL,
	`payer_user_id` text NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`purchased_at` integer NOT NULL,
	`expires_at` integer
);
CREATE INDEX `job_addon_purchases_job_status_expiry_idx` ON `job_addon_purchases` (`job_id`,`status`,`expires_at`);
CREATE INDEX `job_addon_purchases_key_idx` ON `job_addon_purchases` (`purchase_key`);
CREATE UNIQUE INDEX `job_addon_purchases_key_service_unique` ON `job_addon_purchases` (`purchase_key`,`service_id`);
CREATE INDEX `job_addon_purchases_payer_created_idx` ON `job_addon_purchases` (`payer_user_id`,`purchased_at`);

CREATE TABLE service_products (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL DEFAULT 'package',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'tin',
  duration_days INTEGER NOT NULL DEFAULT 0,
  features TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, badge_type TEXT NOT NULL DEFAULT 'none', icon_key TEXT NOT NULL DEFAULT '', badge_position TEXT NOT NULL DEFAULT 'top');
CREATE INDEX service_products_type_status_idx ON service_products(type,status,sort_order);

CREATE TABLE recruitment_service_translations(service_id TEXT NOT NULL,language_code TEXT NOT NULL,name TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','hidden')),revision INTEGER NOT NULL,updated_by TEXT NOT NULL,updated_at INTEGER NOT NULL,operation_id TEXT NOT NULL,PRIMARY KEY(service_id,language_code));

-- Danh mục dùng cho tin
CREATE TABLE `industries` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`icon` text DEFAULT '▦' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
, `icon_image_key` text DEFAULT '' NOT NULL, `parent_id` text, `created_by` text DEFAULT 'system' NOT NULL, `updated_by` text DEFAULT 'system' NOT NULL);
CREATE UNIQUE INDEX `industries_code_unique` ON `industries` (`code`);
CREATE UNIQUE INDEX `industries_slug_unique` ON `industries` (`slug`);
CREATE INDEX `industries_status_sort_idx` ON `industries` (`status`,`sort_order`);

CREATE TABLE `occupation_groups` (
  `id` text PRIMARY KEY NOT NULL,
  `code` text NOT NULL,
  `name` text NOT NULL,
  `slug` text NOT NULL,
  `description` text DEFAULT '' NOT NULL,
  `parent_id` text,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `status` text DEFAULT 'active' NOT NULL,
  `created_by` text DEFAULT 'system' NOT NULL,
  `updated_by` text DEFAULT 'system' NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `occupation_groups_code_unique` ON `occupation_groups` (`code`);
CREATE INDEX `occupation_groups_name_status_idx` ON `occupation_groups` (`name`,`status`);
CREATE UNIQUE INDEX `occupation_groups_slug_unique` ON `occupation_groups` (`slug`);

CREATE TABLE `job_positions` (
  `id` text PRIMARY KEY NOT NULL,
  `occupation_group_id` text NOT NULL REFERENCES `occupation_groups`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  `code` text NOT NULL,
  `name` text NOT NULL,
  `slug` text NOT NULL,
  `description` text DEFAULT '' NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `status` text DEFAULT 'active' NOT NULL,
  `created_by` text DEFAULT 'system' NOT NULL,
  `updated_by` text DEFAULT 'system' NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `job_positions_code_unique` ON `job_positions` (`code`);
CREATE INDEX `job_positions_group_status_idx` ON `job_positions` (`occupation_group_id`,`status`);
CREATE INDEX `job_positions_name_idx` ON `job_positions` (`name`);
CREATE UNIQUE INDEX `job_positions_slug_unique` ON `job_positions` (`slug`);

CREATE TABLE `industry_positions` (`id` text PRIMARY KEY NOT NULL,`industry_id` text NOT NULL REFERENCES `industries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,`position_id` text NOT NULL REFERENCES `job_positions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,`is_primary` integer DEFAULT false NOT NULL,`status` text DEFAULT 'active' NOT NULL,`created_at` integer NOT NULL);
CREATE INDEX `industry_positions_position_idx` ON `industry_positions` (`position_id`,`status`);
CREATE UNIQUE INDEX `industry_positions_unique` ON `industry_positions` (`industry_id`,`position_id`);

CREATE TABLE `specializations` (
	`id` text PRIMARY KEY NOT NULL,
	`industry_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'VNeJOB' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL, `created_by` text DEFAULT 'system' NOT NULL, `updated_by` text DEFAULT 'system' NOT NULL,
	FOREIGN KEY (`industry_id`) REFERENCES `industries`(`id`) ON UPDATE cascade ON DELETE restrict
);
CREATE UNIQUE INDEX `specializations_code_unique` ON `specializations` (`code`);
CREATE INDEX `specializations_industry_status_idx` ON `specializations` (`industry_id`,`status`);
CREATE UNIQUE INDEX `specializations_slug_unique` ON `specializations` (`slug`);

CREATE TABLE `position_specializations` (`id` text PRIMARY KEY NOT NULL,`position_id` text NOT NULL REFERENCES `job_positions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,`specialization_id` text NOT NULL REFERENCES `specializations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,`is_primary` integer DEFAULT false NOT NULL,`sort_order` integer DEFAULT 0 NOT NULL,`status` text DEFAULT 'active' NOT NULL);
CREATE INDEX `position_specializations_specialization_idx` ON `position_specializations` (`specialization_id`,`status`);
CREATE UNIQUE INDEX `position_specializations_unique` ON `position_specializations` (`position_id`,`specialization_id`);

CREATE TABLE `skills` (`id` text PRIMARY KEY NOT NULL,`code` text NOT NULL,`name` text NOT NULL,`slug` text NOT NULL,`skill_type` text DEFAULT 'OTHER' NOT NULL,`description` text DEFAULT '' NOT NULL,`status` text DEFAULT 'active' NOT NULL,`created_by` text DEFAULT 'system' NOT NULL,`updated_by` text DEFAULT 'system' NOT NULL,`created_at` integer NOT NULL,`updated_at` integer NOT NULL);
CREATE UNIQUE INDEX `skills_code_unique` ON `skills` (`code`);
CREATE INDEX `skills_name_type_status_idx` ON `skills` (`name`,`skill_type`,`status`);
CREATE UNIQUE INDEX `skills_slug_unique` ON `skills` (`slug`);

CREATE TABLE `position_skills` (`id` text PRIMARY KEY NOT NULL,`position_id` text NOT NULL REFERENCES `job_positions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,`skill_id` text NOT NULL REFERENCES `skills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,`required_level` integer DEFAULT 1 NOT NULL,`importance` integer DEFAULT 50 NOT NULL,`is_required` integer DEFAULT false NOT NULL,`status` text DEFAULT 'active' NOT NULL);
CREATE INDEX `position_skills_skill_idx` ON `position_skills` (`skill_id`,`status`);
CREATE UNIQUE INDEX `position_skills_unique` ON `position_skills` (`position_id`,`skill_id`);

CREATE TABLE `job_criteria` (
  `id` text PRIMARY KEY NOT NULL,
  `type` text NOT NULL,
  `code` text NOT NULL,
  `name` text NOT NULL,
  `description` text DEFAULT '' NOT NULL,
  `min_value` integer,
  `max_value` integer,
  `status` text DEFAULT 'active' NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `job_criteria_type_code_unique` ON `job_criteria` (`type`,`code`);
CREATE INDEX `job_criteria_type_status_sort_idx` ON `job_criteria` (`type`,`status`,`sort_order`);

CREATE TABLE `provinces` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'province' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `provinces_code_unique` ON `provinces` (`code`);
CREATE INDEX `provinces_name_status_idx` ON `provinces` (`name`,`status`);

CREATE TABLE `wards` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`province_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `wards_code_unique` ON `wards` (`code`);
CREATE INDEX `wards_province_name_idx` ON `wards` (`province_id`,`name`);
CREATE INDEX `wards_status_idx` ON `wards` (`status`);

CREATE TABLE catalog_translations (
 kind TEXT NOT NULL,
 resource_id TEXT NOT NULL,
 locale TEXT NOT NULL,
 name TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','hidden','deleted')),
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL,
 updated_by TEXT NOT NULL,
 operation_id TEXT NOT NULL,
 PRIMARY KEY(kind,resource_id,locale)
);
CREATE INDEX catalog_translations_locale_status ON catalog_translations(locale,status,kind,resource_id);

