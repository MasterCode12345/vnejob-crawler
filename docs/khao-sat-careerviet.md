# Khảo sát HTML CareerViet (07/12/2026)

Mẫu: 3 trang yêu cầu + 8 trang lấy rải trong `job_vi_0.xml` + 1 trang công ty. Tất cả 11 trang tin
dùng cùng một template (`section.apply-now-banner.template-2-banner`). Trang là Next.js, ~1,4 MB/trang
(~92% là script inline RSC/i18n).

Fixture trong `test/fixtures/`:

| File | Đặc điểm |
|---|---|
| `35C8BE3F.html` | Lương có số (15–20 Triệu), 2 tỉnh, "Không yêu cầu kinh nghiệm", quyền lợi viết lẫn trong mô tả |
| `35C8BE69.html` | Lương "Cạnh tranh", nhãn URGENT, "Thông tin khác" có nhiều mục (giới tính, thử việc, giờ làm...) |
| `35C8BE78.html` | **Đã hết hạn** (hạn 30/11/2026) nhưng vẫn trả HTTP 200; không có tag; phúc lợi viết trong "Yêu cầu" |
| `35C8ED16.html` | URL slug rỗng `/vi/tim-viec-lam/.35C8ED16.html` → redirect sang `info.35C8ED16.html`; tiêu đề tiếng Trung; **không có** mục "Địa điểm làm việc" |
| `company/35A66391.html` | Trang công ty: có địa chỉ, loại hình |

## Sitemap

- Index `https://careerviet.vn/sitemap/sitemap.xml` → `job_vi_0..2.xml`, `job_en_0..2.xml`, `job_current_date.xml`, ...
- `job_vi_N.xml`: ~5.200 url/file, `lastmod` dạng ISO có giờ (`2026-12-07T05:23:47Z`).
- `job_current_date.xml`: 90 url (45 `/vi/`, 45 `/en/search-job/` → bỏ), `lastmod` chỉ có ngày, có `image:loc` (logo).
- robots.txt: `/vi/tim-viec-lam/*`, `/vi/nha-tuyen-dung/*`, `/sitemap/*` được phép.

## Nguồn dữ liệu

Có 3 khối JSON-LD: `#ld-schema` (WebSite), `#job-detail-schema` (BreadcrumbList), `#job-posting-schema` (**JobPosting**).

Lưu ý về JSON-LD JobPosting:
- `description` gộp chung Mô tả + Yêu cầu + vài dòng meta → **không** dùng để tách mục.
- `experienceRequirements` chỉ có giá trị min (`monthsOfExperience`), có khi thiếu (meta ghi "Kinh nghiệm: null Năm") → dùng HTML.
- `employmentType` bị bọc thừa dấu nháy: `["\"FULL_TIME\""]`.
- `jobLocation` lúc là object, lúc là mảng; khi tin không có địa chỉ cụ thể thì `streetAddress` = tên tỉnh.
- `datePosted` / `validThrough` (và cả `lastmod` trong sitemap) gắn `Z` nhưng thực chất là giờ VN (vd `validThrough 2026-12-26T23:59:00Z` ↔ HTML "26/12/2026"; `datePosted 2026-11-26T22:00Z` ↔ "Ngày cập nhật 26/11/2026") → lấy ngày từ HTML.

## Bảng trường → nguồn/selector

| Trường | Nguồn chính | Dự phòng | Ghi chú |
|---|---|---|---|
| source_job_id | URL regex `/\.([0-9A-F]{8})\.html$/` | `identifier.value` (LD) | |
| source_url | `link[rel=canonical]` | URL sau redirect | |
| title | LD `title` | `h1.title` | |
| company name | LD `hiringOrganization.name` | `a.job-company-name` | |
| source_company_id | regex trên `hiringOrganization.url` / `a.job-company-name[href]` `/\.([0-9A-F]{8})\.html$/` | | |
| logo_url | LD `hiringOrganization.logo` | `og:image`; `img.company-logo-img` (là `/_next/image?url=…` phải decode) | |
| website | LD `hiringOrganization.sameAs` | `.company-card-footer` mục "Website" | "--" → null |
| company_size | `.company-card-footer` mục "Quy mô công ty" | | "--" → null |
| company_type | trang công ty: `.info .content ul > li` "Loại hình hoạt động" | | trên trang tin mục này là lĩnh vực hoặc "--" (vd "Ngành tiêu dùng nhanh." ≠ "100% vốn nước ngoài") → không dùng |
| company description | LD `hiringOrganization.description` | `.company-desc-text` | |
| company address | trang công ty: JSON-LD `#company-profile-schema` → `Organization.address.streetAddress` | | **không có trên trang tin** |
| salary_text | `.meta-salary` (bỏ tiền tố "Lương:") | "Thông tin khác" → "Lương: 15 Tr - 20 Tr VND" | |
| salary min/max/currency | LD `baseSalary.value.minValue/maxValue`, `currency` | parse `salary_text` | "Cạnh tranh" → LD `value.value = "Cạnh tranh"` |
| locations.province | `.meta-location-link` (text; href chứa mã tỉnh `-l63-`) | LD `addressLocality` | dùng danh mục **63 tỉnh cũ** (Long An, Bình Dương...) |
| locations.area | LD `addressRegion` (khi khác tên tỉnh) | | |
| locations.address | `.info-place-detail .place-name > span` (ghép theo `.place`) | LD `streetAddress` (khi khác tên tỉnh) | mục "Địa điểm làm việc" thiếu ở 3/11 tin |
| job_type | `.job-overview-item` "Hình thức" → `.overview-value` | LD `employmentType` | |
| experience_text | `.job-overview-item` "Kinh nghiệm" | LD `experienceRequirements` | |
| level | `.job-overview-item` "Cấp bậc" | | |
| industries | `.job-overview-item` "Ngành nghề" → `a` (href chứa mã ngành `-c30-`) | LD `industry` (tách dấu phẩy — nguy hiểm vì tên ngành có thể chứa dấu phẩy) | |
| source_updated_at | `.job-overview-item` "Ngày cập nhật" (dd/mm/yyyy) | LD `datePosted` | |
| deadline | `.job-overview-item` "Hết hạn nộp" (dd/mm/yyyy) | LD `validThrough` | |
| description_html | `section.job-detail-content > .detail-row` có `h2.detail-title` "Mô tả Công việc" → `> div` | | so khớp tiêu đề không phân biệt hoa/thường |
| requirements_html | `.detail-row` "Yêu Cầu Công Việc" → `> div` | | |
| benefits_html | `.detail-row` "Quyền lợi" (nếu có) | mục "Phúc lợi:" trong "Thông tin khác" | **0/11 trang có mục riêng**; không tự cắt mô tả (description_html giữ đầy đủ) |
| benefit_tags | `ul.welfare-list li` text | LD `jobBenefits` (tách dấu phẩy) | danh sách HTML chính xác hơn khi tên có dấu phẩy; 2 kiểu icon: `img.benefit-icon` / `span.fa.fa-*` |
| other_info | `.detail-row` "Thông tin khác" → `.content_fck > ul > li` dạng "Nhãn: giá trị" | | React chèn `<!-- -->` giữa nhãn và ":"; nhãn gặp: Bằng cấp, Giới tính, Độ tuổi, Thời gian thử việc, Thời gian làm việc, Lương, và nhãn tự do. Bỏ mục liên hệ, ẩn SĐT/email |
| tags | `.job-tags li a` | LD `skills` | thiếu 1/11 |
| extra.skills / workHours / education | LD `skills`, `workHours`, `educationRequirements` | | |
| extra.urgent / premium | `.status-tags-row .status-urgent`, `.status-premium` | | |
| hết hạn | `deadline < hôm nay` | `og:description` chứa "đã hết hạn ứng tuyển"; nút `.apply-now-btn a` không có `href` | |

Nhãn trong `.overview-label` chứa chữ của icon (`layers`, `calendar_today`, `event`) → phải bỏ `.material-icons` trước khi đọc nhãn.

## Thay đổi của CareerViet, phát hiện ngày 28/12/2026

- JSON-LD `jobLocation.address` đổi nghĩa: `addressRegion` nay là **tỉnh**, `addressLocality` là quận/huyện và bị bỏ khi tin không có địa chỉ cụ thể (trước đây ngược lại). Parser nhận cả hai kiểu (`ldAddress`).
- `educationRequirements` không còn xuất hiện khi tin không yêu cầu bằng cấp (trước đây ghi `no requirements`).
- `datePosted` / `validThrough` nay ghi rõ `+07:00`. Hàm đọc ngày đã tôn trọng múi giờ ghi trong chuỗi nên không cần sửa.

## Phát hiện chặn/captcha

Chuỗi "captcha" có sẵn trong mọi trang (bảng dịch i18n) → **không** được dò bằng từ khóa đơn giản.
Dấu hiệu dùng: HTTP 403/429, hoặc trang 200 nhưng thiếu cả `#job-posting-schema` lẫn `h1.title`.

## Dung lượng cache

| | Trang gốc | Bỏ script inline (giữ JSON-LD) | + gzip |
|---|---|---|---|
| 1 trang | ~1.360 KB | ~60 KB | ~12 KB |
| 18.000 trang | ~24 GB | ~1,1 GB | ~220 MB |

## Quyết định đã chốt (07/12/2026)

- `benefits_html`: mục "Quyền lợi" → nếu không có thì "Phúc lợi:" trong "Thông tin khác" → còn lại NULL. Không tự cắt mô tả.
- Trang công ty: chỉ crawl khi có `--with-companies`, mỗi công ty 1 lần (cache `data/raw/company/{id}.html.gz`).
- Cache: HTML đã bỏ script inline (giữ JSON-LD), gzip → `data/raw/{jobId}.html.gz` + `{jobId}.meta.json`.
- Không lưu tên người liên hệ, SĐT, email (bỏ mục liên hệ; ẩn SĐT/email trong mọi trường văn bản).
- Tỉnh: giữ tên + mã CareerViet (vd `l63`), không đổi sang danh mục 34 tỉnh mới.
- Bị chặn: 5 trang liên tiếp 403/429 hoặc không có cả JSON-LD lẫn `h1.title` → dừng hẳn (exit code 2).

### Bổ sung khi duyệt Giai đoạn 3 (07/12/2026)

- Kinh nghiệm: "Không yêu cầu kinh nghiệm" → 0..null; "Lên đến N năm" → 0..N (giữ `experience_text`). "Dưới N năm" vẫn là null..N.
- Mẫu trang riêng của nhà tuyển dụng lớn (không có `.job-overview-item`, ~2% số tin): **không** viết parser riêng.
  - Ghi `extra.page_template = "custom"`.
  - Nếu trang không có mục Mô tả: lấy `description` trong JSON-LD (sanitize + ẩn SĐT/email) vào `description_html`, ghi `extra.description_source = "json_ld"`. `requirements_html` giữ theo HTML (không có thì null).
- Ẩn SĐT/email: thay bằng `[đã ẩn]`, đếm vào `extra.pii_redacted`. Bao gồm:
  - SĐT Việt Nam;
  - tổng đài 1800/1900 (trừ số tròn như 18000000, hoặc khi theo sau là đơn vị tiền/số lượng);
  - mọi số đứng sau nhãn ĐT/Tel/Fax/Phone/Điện thoại/Hotline, kể cả số nước ngoài;
  - SĐT/email viết có entity (`&nbsp;`, `&#64;`).
  - KHÔNG ẩn mã số thuế: dãy đúng 10 số hoặc 10 số-3 số đứng ngay sau nhãn "Mã số thuế", "MST", "Mã số doanh nghiệp", "Mã số DN", "Tax code" (sửa 31/12/2026; trước đó `MST: 0312381417` bị ẩn nhầm như SĐT). Số có dấu cách/chấm hoặc không có nhãn thì vẫn ẩn.
