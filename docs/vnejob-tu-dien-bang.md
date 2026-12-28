# VNeJOB — Cấu trúc bảng doanh nghiệp và tin tuyển dụng

Nguồn: mã nguồn bản triển khai **570**, commit `4c8aecf9e7010a8219fc72346fec4ee54b541c35`. Dựng lại từ 95 migration SQL và các khai báo bổ sung của Worker cho doanh nghiệp nhập ngoài/bảng đánh dấu nổi bật. Đây không phải dump trực tiếp từ D1 production.

Phạm vi: **39 bảng**, **452 cột**, **80 chỉ mục khai báo**. Không có dữ liệu bản ghi, tài khoản, CV hoặc bí mật cấu hình.

## Cách đọc các liên kết chính

| Luồng | Liên kết |
|---|---|
| Tin → hồ sơ nhà tuyển dụng | Ứng dụng nối `employer_jobs.employer_id` với `employer_profiles.user_id`; không suy diễn đây là FK trực tiếp sang hồ sơ doanh nghiệp. |
| Doanh nghiệp → TG ONE | `employer_profiles.ioc_company_id` là trường ánh xạ Company Master; bản này không xuất cấu trúc DB TG ONE. |
| Thương hiệu tuyển dụng | Hồ sơ, media và audit dùng `company_id`; kiểu ràng buộc thực tế xem DDL từng bảng. |
| Tin → ứng tuyển | `job_applications.job_id` tham chiếu tin; bảng lịch phỏng vấn và hoạt động theo hồ sơ ứng tuyển. |

Các đích FK ngoài phạm vi: `users`. Không tạo bảng giả cho các đích này. File SQL dùng để đọc/đối chiếu hoặc dựng schema thử nghiệm, không phải migration chạy thẳng trên production.

NOT NULL trong bảng bên dưới phản ánh cờ khai báo từ SQLite; xem PK riêng và DDL để biết đầy đủ ràng buộc.

## Doanh nghiệp và ủy quyền
### `employer_profiles`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| user_id | TEXT | Có | — | 1 |
| company_name | TEXT | Có | '' | — |
| short_name | TEXT | Có | '' | — |
| tax_code | TEXT | Có | '' | — |
| address | TEXT | Có | '' | — |
| website | TEXT | Có | '' | — |
| industry | TEXT | Có | '' | — |
| company_size | TEXT | Có | '' | — |
| company_type | TEXT | Có | '' | — |
| founded_year | TEXT | Có | '' | — |
| contact_name | TEXT | Có | '' | — |
| contact_position | TEXT | Có | '' | — |
| description | TEXT | Có | '' | — |
| logo_key | TEXT | Có | '' | — |
| updated_at | INTEGER | Có | — | — |
| contact_email | TEXT | Có | '' | — |
| contact_phone | TEXT | Có | '' | — |
| ioc_company_id | TEXT | Không | — | — |
| company_type_id | TEXT | Không | — | — |

**Chỉ mục khai báo:** `employer_profiles_company_name_idx`, `employer_profiles_company_type_idx`, `employer_profiles_ioc_company_idx`, `employer_profiles_unique_ioc_company`.

### `company_recruitment_profiles`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| company_id | TEXT | Có | — | — |
| hero_banner_url | TEXT | Có | '' | — |
| hero_banner_alt | TEXT | Có | '' | — |
| hero_title | TEXT | Có | '' | — |
| hero_description | TEXT | Có | '' | — |
| recruitment_intro | TEXT | Có | '' | — |
| culture_description | TEXT | Có | '' | — |
| capabilities_json | TEXT | Có | '[]' | — |
| benefits_json | TEXT | Có | '[]' | — |
| recruitment_process | TEXT | Có | '[]' | — |
| status | TEXT | Có | 'ACTIVE' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| updated_by | TEXT | Có | — | — |

**Chỉ mục khai báo:** `company_recruitment_profile_company_idx`, `company_recruitment_profile_status_idx`.

### `company_recruitment_media`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| company_id | TEXT | Có | — | — |
| media_type | TEXT | Có | 'GALLERY_IMAGE' | — |
| file_url | TEXT | Có | — | — |
| storage_key | TEXT | Có | — | — |
| thumbnail_url | TEXT | Có | '' | — |
| thumbnail_storage_key | TEXT | Có | '' | — |
| caption | TEXT | Có | '' | — |
| alt_text | TEXT | Có | '' | — |
| sort_order | INTEGER | Có | 0 | — |
| status | TEXT | Có | 'ACTIVE' | — |
| width | INTEGER | Có | — | — |
| height | INTEGER | Có | — | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| created_by | TEXT | Có | — | — |
| updated_by | TEXT | Có | — | — |

**Chỉ mục khai báo:** `company_recruitment_media_order_idx`, `company_recruitment_media_storage_idx`.

### `company_recruitment_audit`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| company_id | TEXT | Có | — | — |
| actor_user_id | TEXT | Có | — | — |
| actor_role | TEXT | Có | — | — |
| partner_id | TEXT | Không | — | — |
| action | TEXT | Có | — | — |
| resource | TEXT | Có | — | — |
| created_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `company_recruitment_audit_company_idx`.

### `company_recruitment_profile_translations`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| profile_id | TEXT | Có | — | 1 |
| language_code | TEXT | Có | — | 2 |
| heroTitle | TEXT | Có | '' | — |
| heroDescription | TEXT | Có | '' | — |
| recruitmentIntro | TEXT | Có | '' | — |
| cultureDescription | TEXT | Có | '' | — |
| seo_title | TEXT | Có | '' | — |
| seo_description | TEXT | Có | '' | — |
| status | TEXT | Có | 'draft' | — |
| revision | INTEGER | Có | — | — |
| updated_by | TEXT | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| operation_id | TEXT | Có | — | — |

### `company_featured_settings`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| company_id | TEXT | Có | — | 1 |
| source | TEXT | Có | — | 2 |
| featured | INTEGER | Có | 0 | — |
| updated_at | INTEGER | Có | — | — |

### `imported_companies`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Không | — | 1 |
| name | TEXT | Có | — | — |
| short_name | TEXT | Có | — | — |
| industry | TEXT | Có | — | — |
| tax_code | TEXT | Có | — | — |
| email | TEXT | Có | — | — |
| logo_url | TEXT | Có | '' | — |
| created_at | INTEGER | Có | — | — |
| source | TEXT | Có | 'admin_import' | — |
| source_url | TEXT | Có | '' | — |
| status | TEXT | Có | 'active' | — |
| company_type | TEXT | Có | 'Công ty TNHH' | — |
| company_size | TEXT | Có | 'Dưới 10 nhân sự' | — |
| address | TEXT | Có | '' | — |
| ward | TEXT | Có | '' | — |
| province | TEXT | Có | '' | — |
| website | TEXT | Có | '' | — |
| hotline | TEXT | Có | '' | — |
| founded_year | TEXT | Có | '' | — |
| description | TEXT | Có | '' | — |
| seo_slug | TEXT | Có | '' | — |
| is_featured | INTEGER | Có | 0 | — |

**Chỉ mục khai báo:** `imported_companies_source_url_idx`.

### `partner_company_authorizations`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| partner_id | TEXT | Có | — | — |
| employer_id | TEXT | Có | — | — |
| status | TEXT | Có | 'active' | — |
| authorized_by | TEXT | Có | — | — |
| authorized_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**FK:** authorized_by → users.id (UPDATE NO ACTION, DELETE RESTRICT); employer_id → users.id (UPDATE NO ACTION, DELETE CASCADE); partner_id → users.id (UPDATE NO ACTION, DELETE CASCADE).

**Chỉ mục khai báo:** `partner_company_authorizations_employer_status_idx`, `partner_company_authorizations_one_active_partner`, `partner_company_authorizations_partner_status_idx`, `partner_company_authorizations_unique`.

### `authorized_partner_applications`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| partner_type | TEXT | Có | — | — |
| full_name | TEXT | Có | — | — |
| phone | TEXT | Có | — | — |
| email | TEXT | Có | — | — |
| province_id | TEXT | Có | '' | — |
| province_name | TEXT | Có | — | — |
| status | TEXT | Có | 'new' | — |
| created_at | INTEGER | Có | — | — |
| company_name | TEXT | Có | '' | — |
| tax_code | TEXT | Có | '' | — |
| ward_id | TEXT | Có | '' | — |
| ward_name | TEXT | Có | '' | — |
| address | TEXT | Có | '' | — |
| user_id | TEXT | Không | — | — |
| reviewed_at | INTEGER | Không | — | — |
| reviewed_by | TEXT | Không | — | — |

**Chỉ mục khai báo:** `authorized_partner_applications_created_idx`, `authorized_partner_applications_status_type_idx`, `authorized_partner_applications_user_idx`.

## Tin tuyển dụng và nguồn nhập
### `employer_jobs`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| employer_id | TEXT | Có | — | — |
| title | TEXT | Có | — | — |
| profession | TEXT | Có | '' | — |
| level | TEXT | Có | 'Nhân viên' | — |
| employment_type | TEXT | Có | 'Toàn thời gian' | — |
| workplace_type | TEXT | Có | 'Tại văn phòng' | — |
| quantity | INTEGER | Có | 1 | — |
| province | TEXT | Có | — | — |
| district | TEXT | Có | '' | — |
| address | TEXT | Có | '' | — |
| salary_type | TEXT | Có | 'range' | — |
| salary_min | INTEGER | Không | — | — |
| salary_max | INTEGER | Không | — | — |
| currency | TEXT | Có | 'VND' | — |
| experience | TEXT | Có | 'Không yêu cầu' | — |
| education | TEXT | Có | 'Không yêu cầu' | — |
| description | TEXT | Có | — | — |
| requirements | TEXT | Có | — | — |
| benefits | TEXT | Có | — | — |
| skills | TEXT | Có | '[]' | — |
| contact_name | TEXT | Có | — | — |
| contact_email | TEXT | Có | — | — |
| contact_phone | TEXT | Có | — | — |
| application_method | TEXT | Có | 'VNeJOB' | — |
| application_email | TEXT | Có | '' | — |
| deadline | INTEGER | Có | — | — |
| status | TEXT | Có | 'published' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| industry_id | TEXT | Không | — | — |
| province_id | TEXT | Không | — | — |
| ward_id | TEXT | Không | — | — |
| ward | TEXT | Có | '' | — |
| seo_code | TEXT | Không | — | — |
| locations | TEXT | Có | '[]' | — |
| source | TEXT | Có | 'VNeJOB' | — |
| source_url | TEXT | Có | '' | — |
| posted_by_user_id | TEXT | Không | — | — |
| view_count | INTEGER | Có | 0 | — |
| industry_ids | TEXT | Có | '[]' | — |
| occupation_group_id | TEXT | Không | — | — |
| position_id | TEXT | Không | — | — |
| specialization_ids | TEXT | Có | '[]' | — |
| skill_ids | TEXT | Có | '[]' | — |
| level_id | TEXT | Không | — | — |
| position_master_id | TEXT | Không | — | — |
| career_level_id | TEXT | Không | — | — |
| functional_area_id | TEXT | Không | — | — |

**Chỉ mục khai báo:** `employer_jobs_industry_idx`, `employer_jobs_occupation_group_idx`, `employer_jobs_owner_status_idx`, `employer_jobs_owner_updated_idx`, `employer_jobs_owner_views_idx`, `employer_jobs_position_idx`, `employer_jobs_position_master_idx`, `employer_jobs_poster_updated_idx`, `employer_jobs_region_idx`, `employer_jobs_seo_code_unique`.

### `imported_job_sources`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| source_url | TEXT | Có | — | 1 |
| job_id | TEXT | Có | — | — |
| company_slug | TEXT | Có | — | — |
| imported_at | INTEGER | Có | — | — |

### `crawler_runs`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Không | — | 1 |
| source | TEXT | Có | — | — |
| start_page | INTEGER | Có | — | — |
| page_count | INTEGER | Có | — | — |
| limit_count | INTEGER | Có | — | — |
| status | TEXT | Có | — | — |
| scanned | INTEGER | Có | 0 | — |
| inserted | INTEGER | Có | 0 | — |
| updated | INTEGER | Có | 0 | — |
| duplicates | INTEGER | Có | 0 | — |
| failed | INTEGER | Có | 0 | — |
| message | TEXT | Có | '' | — |
| created_at | INTEGER | Có | — | — |
| finished_at | INTEGER | Không | — | — |

**Chỉ mục khai báo:** `crawler_runs_created_idx`.

### `careerviet_job_queue`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| source_url | TEXT | Có | — | — |
| payload | TEXT | Có | — | — |
| created_at | INTEGER | Có | — | — |
| approved_at | INTEGER | Không | — | — |
| approved_by | TEXT | Không | — | — |

### `hr_job_reference`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| tenant_id | TEXT | Có | — | — |
| company_id | TEXT | Có | — | — |
| requisition_id | TEXT | Có | — | — |
| job_id | TEXT | Có | — | — |
| request_hash | TEXT | Có | — | — |
| idempotency_key | TEXT | Có | — | — |
| created_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `hr_job_reference_job_id_unique`, `hr_job_reference_unique_0`.

## Ứng tuyển và tương tác
### `job_applications`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| job_id | TEXT | Có | — | — |
| candidate_id | TEXT | Có | — | — |
| cv_id | TEXT | Không | — | — |
| status | TEXT | Có | 'new' | — |
| cover_letter | TEXT | Có | '' | — |
| applied_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| hr_note | TEXT | Có | '' | — |
| next_action_at | INTEGER | Không | — | — |

**Chỉ mục khai báo:** `job_applications_candidate_idx`, `job_applications_job_candidate_unique`, `job_applications_job_status_idx`.

### `application_interviews`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| application_id | TEXT | Có | — | — |
| round_no | INTEGER | Có | — | — |
| title | TEXT | Có | — | — |
| scheduled_at | INTEGER | Có | — | — |
| duration_minutes | INTEGER | Có | 60 | — |
| format | TEXT | Có | 'offline' | — |
| location | TEXT | Có | '' | — |
| interviewer | TEXT | Có | '' | — |
| status | TEXT | Có | 'scheduled' | — |
| score | INTEGER | Không | — | — |
| feedback | TEXT | Có | '' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `application_interviews_application_idx`.

### `application_activities`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| application_id | TEXT | Có | — | — |
| actor_id | TEXT | Có | — | — |
| type | TEXT | Có | — | — |
| from_status | TEXT | Có | '' | — |
| to_status | TEXT | Có | '' | — |
| content | TEXT | Có | '' | — |
| created_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `application_activities_application_idx`.

### `saved_jobs`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| candidate_id | TEXT | Có | — | — |
| job_id | TEXT | Có | — | — |
| created_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `saved_jobs_candidate_created_idx`, `saved_jobs_candidate_job_unique`, `saved_jobs_job_idx`.

### `candidate_company_follows`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Không | — | 1 |
| candidate_id | TEXT | Có | — | — |
| company_id | TEXT | Có | — | — |
| status | TEXT | Có | 'ACTIVE' | — |
| notify_new_job | INTEGER | Có | 1 | — |
| notify_push | INTEGER | Có | 1 | — |
| notify_email | INTEGER | Có | 0 | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `company_follow_active_idx`.

### `candidate_followed_companies`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| candidate_id | TEXT | Có | — | 1 |
| company_slug | TEXT | Có | — | 2 |
| created_at | INTEGER | Có | — | — |

### `job_published_events`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Không | — | 1 |
| job_id | TEXT | Có | — | — |
| company_id | TEXT | Có | — | — |
| published_at | INTEGER | Có | — | — |
| status | TEXT | Có | 'QUEUED' | — |
| cursor | TEXT | Có | '' | — |
| lease_until | INTEGER | Có | 0 | — |
| lease_token | TEXT | Có | '' | — |
| attempts | INTEGER | Có | 0 | — |
| error_code | TEXT | Có | '' | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `job_event_queue_idx`.

### `candidate_job_matches`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| candidate_id | TEXT | Có | — | 1 |
| job_id | TEXT | Có | — | 2 |
| match_score | INTEGER | Có | — | — |
| match_level | TEXT | Có | — | — |
| reasons_json | TEXT | Có | — | — |
| skill_gaps_json | TEXT | Có | — | — |
| updated_at | INTEGER | Có | — | — |

### `candidate_job_notifications`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Không | — | 1 |
| candidate_id | TEXT | Có | — | — |
| job_id | TEXT | Có | — | — |
| company_id | TEXT | Có | — | — |
| type | TEXT | Có | 'JOB_OPPORTUNITY' | — |
| title | TEXT | Có | — | — |
| body | TEXT | Có | — | — |
| metadata_json | TEXT | Có | — | — |
| in_app_enabled | INTEGER | Có | 1 | — |
| created_at | INTEGER | Có | — | — |
| read_at | INTEGER | Không | — | — |

**Chỉ mục khai báo:** `candidate_job_notice_owner_idx`.

## Dịch vụ gắn với tin
### `recruitment_orders`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| order_code | TEXT | Có | — | — |
| employer_id | TEXT | Có | — | — |
| job_id | TEXT | Có | — | — |
| package_id | TEXT | Có | — | — |
| addon_ids | TEXT | Có | '[]' | — |
| subtotal | INTEGER | Có | 0 | — |
| total | INTEGER | Có | 0 | — |
| status | TEXT | Có | — | — |
| payment_method | TEXT | Có | 'sepay_vietqr' | — |
| paid_at | INTEGER | Không | — | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| invoice_source | TEXT | Không | — | — |
| invoice_company_name | TEXT | Không | — | — |
| invoice_tax_code | TEXT | Không | — | — |
| invoice_address | TEXT | Không | — | — |
| invoice_email | TEXT | Không | — | — |
| payer_user_id | TEXT | Không | — | — |

**Chỉ mục khai báo:** `recruitment_orders_code_unique`, `recruitment_orders_job_idx`, `recruitment_orders_owner_created_idx`, `recruitment_orders_payer_created_idx`.

### `job_addon_purchases`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| purchase_key | TEXT | Có | — | — |
| job_id | TEXT | Có | — | — |
| service_id | TEXT | Có | — | — |
| employer_id | TEXT | Có | — | — |
| payer_user_id | TEXT | Có | — | — |
| amount | INTEGER | Có | 0 | — |
| status | TEXT | Có | 'active' | — |
| purchased_at | INTEGER | Có | — | — |
| expires_at | INTEGER | Không | — | — |

**Chỉ mục khai báo:** `job_addon_purchases_job_status_expiry_idx`, `job_addon_purchases_key_idx`, `job_addon_purchases_key_service_unique`, `job_addon_purchases_payer_created_idx`.

### `service_products`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| type | TEXT | Có | 'package' | — |
| name | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| price | INTEGER | Có | 0 | — |
| unit | TEXT | Có | 'tin' | — |
| duration_days | INTEGER | Có | 0 | — |
| features | TEXT | Có | '[]' | — |
| status | TEXT | Có | 'active' | — |
| sort_order | INTEGER | Có | 0 | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| badge_type | TEXT | Có | 'none' | — |
| icon_key | TEXT | Có | '' | — |
| badge_position | TEXT | Có | 'top' | — |

**Chỉ mục khai báo:** `service_products_type_status_idx`.

### `recruitment_service_translations`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| service_id | TEXT | Có | — | 1 |
| language_code | TEXT | Có | — | 2 |
| name | TEXT | Có | '' | — |
| description | TEXT | Có | '' | — |
| status | TEXT | Có | 'draft' | — |
| revision | INTEGER | Có | — | — |
| updated_by | TEXT | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| operation_id | TEXT | Có | — | — |

## Danh mục dùng cho tin
### `industries`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| slug | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| icon | TEXT | Có | '▦' | — |
| status | TEXT | Có | 'active' | — |
| sort_order | INTEGER | Có | 0 | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| icon_image_key | TEXT | Có | '' | — |
| parent_id | TEXT | Không | — | — |
| created_by | TEXT | Có | 'system' | — |
| updated_by | TEXT | Có | 'system' | — |

**Chỉ mục khai báo:** `industries_code_unique`, `industries_slug_unique`, `industries_status_sort_idx`.

### `occupation_groups`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| slug | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| parent_id | TEXT | Không | — | — |
| sort_order | INTEGER | Có | 0 | — |
| status | TEXT | Có | 'active' | — |
| created_by | TEXT | Có | 'system' | — |
| updated_by | TEXT | Có | 'system' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `occupation_groups_code_unique`, `occupation_groups_name_status_idx`, `occupation_groups_slug_unique`.

### `job_positions`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| occupation_group_id | TEXT | Có | — | — |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| slug | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| sort_order | INTEGER | Có | 0 | — |
| status | TEXT | Có | 'active' | — |
| created_by | TEXT | Có | 'system' | — |
| updated_by | TEXT | Có | 'system' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**FK:** occupation_group_id → occupation_groups.id (UPDATE CASCADE, DELETE RESTRICT).

**Chỉ mục khai báo:** `job_positions_code_unique`, `job_positions_group_status_idx`, `job_positions_name_idx`, `job_positions_slug_unique`.

### `industry_positions`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| industry_id | TEXT | Có | — | — |
| position_id | TEXT | Có | — | — |
| is_primary | INTEGER | Có | false | — |
| status | TEXT | Có | 'active' | — |
| created_at | INTEGER | Có | — | — |

**FK:** position_id → job_positions.id (UPDATE CASCADE, DELETE RESTRICT); industry_id → industries.id (UPDATE CASCADE, DELETE RESTRICT).

**Chỉ mục khai báo:** `industry_positions_position_idx`, `industry_positions_unique`.

### `specializations`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| industry_id | TEXT | Có | — | — |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| slug | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| source | TEXT | Có | 'VNeJOB' | — |
| source_url | TEXT | Có | '' | — |
| status | TEXT | Có | 'active' | — |
| sort_order | INTEGER | Có | 0 | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |
| created_by | TEXT | Có | 'system' | — |
| updated_by | TEXT | Có | 'system' | — |

**FK:** industry_id → industries.id (UPDATE CASCADE, DELETE RESTRICT).

**Chỉ mục khai báo:** `specializations_code_unique`, `specializations_industry_status_idx`, `specializations_slug_unique`.

### `position_specializations`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| position_id | TEXT | Có | — | — |
| specialization_id | TEXT | Có | — | — |
| is_primary | INTEGER | Có | false | — |
| sort_order | INTEGER | Có | 0 | — |
| status | TEXT | Có | 'active' | — |

**FK:** specialization_id → specializations.id (UPDATE CASCADE, DELETE RESTRICT); position_id → job_positions.id (UPDATE CASCADE, DELETE RESTRICT).

**Chỉ mục khai báo:** `position_specializations_specialization_idx`, `position_specializations_unique`.

### `skills`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| slug | TEXT | Có | — | — |
| skill_type | TEXT | Có | 'OTHER' | — |
| description | TEXT | Có | '' | — |
| status | TEXT | Có | 'active' | — |
| created_by | TEXT | Có | 'system' | — |
| updated_by | TEXT | Có | 'system' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `skills_code_unique`, `skills_name_type_status_idx`, `skills_slug_unique`.

### `position_skills`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| position_id | TEXT | Có | — | — |
| skill_id | TEXT | Có | — | — |
| required_level | INTEGER | Có | 1 | — |
| importance | INTEGER | Có | 50 | — |
| is_required | INTEGER | Có | false | — |
| status | TEXT | Có | 'active' | — |

**FK:** skill_id → skills.id (UPDATE CASCADE, DELETE RESTRICT); position_id → job_positions.id (UPDATE CASCADE, DELETE RESTRICT).

**Chỉ mục khai báo:** `position_skills_skill_idx`, `position_skills_unique`.

### `job_criteria`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| type | TEXT | Có | — | — |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| min_value | INTEGER | Không | — | — |
| max_value | INTEGER | Không | — | — |
| status | TEXT | Có | 'active' | — |
| sort_order | INTEGER | Có | 0 | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `job_criteria_type_code_unique`, `job_criteria_type_status_sort_idx`.

### `provinces`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| code | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| type | TEXT | Có | 'province' | — |
| status | TEXT | Có | 'active' | — |
| sort_order | INTEGER | Có | 0 | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `provinces_code_unique`, `provinces_name_status_idx`.

### `wards`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| id | TEXT | Có | — | 1 |
| code | TEXT | Có | — | — |
| province_id | TEXT | Có | — | — |
| name | TEXT | Có | — | — |
| type | TEXT | Có | — | — |
| status | TEXT | Có | 'active' | — |
| created_at | INTEGER | Có | — | — |
| updated_at | INTEGER | Có | — | — |

**Chỉ mục khai báo:** `wards_code_unique`, `wards_province_name_idx`, `wards_status_idx`.

### `catalog_translations`

| Cột | Kiểu SQLite | NOT NULL | Mặc định | PK (thứ tự) |
|---|---|---|---|---|
| kind | TEXT | Có | — | 1 |
| resource_id | TEXT | Có | — | 2 |
| locale | TEXT | Có | — | 3 |
| name | TEXT | Có | — | — |
| description | TEXT | Có | '' | — |
| status | TEXT | Có | 'active' | — |
| revision | INTEGER | Có | 1 | — |
| updated_at | INTEGER | Có | — | — |
| updated_by | TEXT | Có | — | — |
| operation_id | TEXT | Có | — | — |

**Chỉ mục khai báo:** `catalog_translations_locale_status`.

