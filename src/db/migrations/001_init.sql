-- 001_init.sql — Schema staging cho dữ liệu tin tuyển dụng crawl (bản đề xuất, Giai đoạn 1)
-- Database: vnejob_crawler_demo (local, tách biệt hoàn toàn với VnEJob)
--
-- Nguyên tắc:
--   * Giữ giá trị gốc dạng text cho ngành, cấp bậc, hình thức, tên tỉnh (chưa map sang danh mục VnEJob).
--   * Các trường đã chuẩn hóa (lương, kinh nghiệm, ngày) luôn đi kèm chuỗi gốc.
--   * Thông tin phụ của nguồn (mã ngành/mã tỉnh CareerViet, kỹ năng, giờ làm...) để trong cột `extra`
--     để adapter VnEJob sau này dùng mà không cần crawl lại.

-- Trình chạy migration (src/db/migrate.ts) tự bọc file này trong một transaction.

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- companies
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS companies (
  id                 bigserial PRIMARY KEY,
  source             text        NOT NULL,                 -- 'careerviet'
  source_company_id  text        NOT NULL,                 -- vd '35A66391' (lấy từ URL /vi/nha-tuyen-dung/{slug}.{ID}.html)
  source_url         text,
  name               text        NOT NULL,
  name_normalized    text        NOT NULL,                 -- chữ thường, bỏ dấu, đ->d, gộp khoảng trắng (để so khớp)
  logo_url           text,
  website            text,
  company_size       text,                                 -- chuỗi gốc, vd '500-999', '1.000-4.999'
  company_size_min   integer,
  company_size_max   integer,
  company_type       text,                                 -- "Loại hình hoạt động", vd '100% vốn nước ngoài'
  address            text,                                 -- chỉ có trên trang công ty (tùy chọn crawl)
  description_html   text,                                 -- đã sanitize
  extra              jsonb       NOT NULL DEFAULT '{}',    -- vd { "pii_redacted": { "phones": 0, "emails": 0 } }
  content_hash       text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT companies_source_uniq UNIQUE (source, source_company_id)
);

CREATE INDEX IF NOT EXISTS companies_name_normalized_idx ON companies (name_normalized);

DROP TRIGGER IF EXISTS companies_set_updated_at ON companies;
CREATE TRIGGER companies_set_updated_at
  BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- jobs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
  id                    bigserial PRIMARY KEY,
  source                text        NOT NULL DEFAULT 'careerviet',
  source_job_id         text        NOT NULL,              -- 8 ký tự hex, vd '35C8BE3F'
  source_url            text        NOT NULL,
  company_id            bigint      REFERENCES companies (id) ON DELETE SET NULL,

  title                 text        NOT NULL,

  -- Lương: quy về THÁNG. 'Cạnh tranh'/'Thỏa thuận' -> negotiable = true, min/max = NULL.
  salary_min            bigint,
  salary_max            bigint,
  salary_currency       text        CHECK (salary_currency IS NULL OR salary_currency ~ '^[A-Z]{3}$'),
  salary_negotiable     boolean     NOT NULL DEFAULT false,
  salary_text           text,                              -- chuỗi gốc, vd '15 - 20 Triệu VND'

  -- Kinh nghiệm (năm, cho phép lẻ: '6 tháng' -> 0.5). 'Không yêu cầu kinh nghiệm' -> min = 0, max = NULL (không đòi hỏi).
  experience_min_years  numeric(4,1),
  experience_max_years  numeric(4,1),
  experience_text       text,                              -- chuỗi gốc, vd '1 - 3 Năm'

  level                 text,                              -- Cấp bậc (gốc), vd 'Trưởng nhóm / Giám sát'
  job_type              text,                              -- Hình thức (gốc), vd 'Nhân viên chính thức'
  industries            text[]      NOT NULL DEFAULT '{}', -- Ngành nghề (gốc)
  locations             jsonb       NOT NULL DEFAULT '[]', -- [{ "province": "Lâm Đồng", "province_code": "l63", "area": "Thành phố Đà Lạt", "address": "Đà Lạt, Lâm Đồng" }]
                                                           -- province = tên tỉnh GỐC của CareerViet (danh mục 63 tỉnh cũ), chưa đổi sang 34 tỉnh mới

  description_html      text,                              -- Mô tả công việc (đã sanitize)
  benefits_html         text,                              -- Mục "Quyền lợi" nếu có; nếu không: mục "Phúc lợi:" trong Thông tin khác; còn lại NULL
  requirements_html     text,                              -- Yêu cầu công việc (đã sanitize)
  other_info            jsonb       NOT NULL DEFAULT '{}', -- { "age": "...", "education": "...", "gender": "...", "headcount": ..., "probation": "...", "work_hours": "...", "items": [{ "label": "...", "value": "..." }] }
                                                           -- đã lọc tên người liên hệ, số điện thoại, email
  benefit_tags          text[]      NOT NULL DEFAULT '{}', -- Phúc lợi dạng icon, vd {'Chế độ bảo hiểm','Du Lịch'}
  tags                  text[]      NOT NULL DEFAULT '{}', -- Từ khoá / Kỹ năng
  extra                 jsonb       NOT NULL DEFAULT '{}', -- dữ liệu phụ của nguồn: mã ngành/tỉnh CareerViet, skills, workHours, education credential, nhãn urgent/premium...

  source_updated_at     timestamptz,                       -- "Ngày cập nhật" (theo ngày, 00:00 Asia/Ho_Chi_Minh)
  deadline              date,                              -- "Hết hạn nộp"
  status                text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),

  sitemap_lastmod       timestamptz,                       -- lastmod trong sitemap, dùng cho crawl tăng dần
  content_hash          text        NOT NULL,              -- sha256 của nội dung đã chuẩn hóa (bỏ crawled_at)
  crawled_at            timestamptz NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT jobs_source_uniq UNIQUE (source, source_job_id),
  CONSTRAINT jobs_salary_range_chk CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max),
  CONSTRAINT jobs_exp_range_chk CHECK (experience_min_years IS NULL OR experience_max_years IS NULL OR experience_min_years <= experience_max_years)
);

CREATE INDEX IF NOT EXISTS jobs_company_id_idx        ON jobs (company_id);
CREATE INDEX IF NOT EXISTS jobs_status_deadline_idx   ON jobs (status, deadline);
CREATE INDEX IF NOT EXISTS jobs_source_updated_at_idx ON jobs (source_updated_at DESC);
CREATE INDEX IF NOT EXISTS jobs_industries_gin        ON jobs USING gin (industries);
CREATE INDEX IF NOT EXISTS jobs_locations_gin         ON jobs USING gin (locations jsonb_path_ops);

DROP TRIGGER IF EXISTS jobs_set_updated_at ON jobs;
CREATE TRIGGER jobs_set_updated_at
  BEFORE UPDATE ON jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

