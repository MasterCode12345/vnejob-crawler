# Ánh xạ staging → VNeJOB

Trạng thái: **đã duyệt ngày 28/12/2026**, đã cài đặt trong [`src/adapters/vnejob/`](../src/adapters/vnejob/). Các giả định ở mục 7 vẫn chờ sếp xác nhận.
Đích: các bảng trong [`vnejob-schema.sql`](vnejob-schema.sql) (Cloudflare D1/SQLite, bản triển khai 570). Số liệu trong tài liệu là của staging lúc khảo sát (210 tin, 176 công ty); số của bản xuất mới nhất nằm trong `match-report.md`.

Ký hiệu cột "Chắc chắn":

- **Có**: suy ra trực tiếp từ dữ liệu hoặc schema.
- **DDL**: dùng giá trị `DEFAULT` trong schema, nên chắc chắn VNeJOB có dùng giá trị này.
- **Hỏi #n**: giả định, để trong cấu hình; xem câu hỏi số n ở [mục 7](#7-cần-sếp-xác-nhận).

Thứ tự nạp: `imported_companies` → `employer_jobs` → `imported_job_sources`.

---

## 1. `companies` → `imported_companies` (22 cột)

| Cột đích | Lấy từ | Khi thiếu | Chắc chắn |
|---|---|---|---|
| `id` | `"careerviet-company-" + source_company_id` | bỏ qua công ty | Có |
| `name` | `name` | bỏ qua công ty | Có |
| `short_name` | `name` bỏ phần loại hình ở đầu ("Công ty TNHH", "Công ty Cổ phần", "CTCP"…), giữ dấu | `name` | Hỏi #9 |
| `industry` | Ngành xuất hiện trong nhiều tin nhất của công ty, xem [mục 6.5](#65-lĩnh-vực-và-mã-số-thuế) | `''` (hầu hết công ty) | Hỏi #9 |
| `tax_code` | Mã công ty tự ghi trong `description_html`, chỉ khi chắc chắn, xem [mục 6.5](#65-lĩnh-vực-và-mã-số-thuế) | `''` (hầu hết công ty) | Có |
| `email` | `''` | | Có |
| `logo_url` | `logo_url`, hoặc `''` khi `VNEJOB_LOGO_MODE=empty`; ảnh mặc định của CareerViet (`logo-default.png`, 7 công ty) → `''` | `''` | Hỏi #10 |
| `created_at` | `companies.created_at` (lần đầu crawl) | | Hỏi #3 |
| `source` | `"careerviet"` | | Hỏi #1 |
| `source_url` | `source_url` | `''` | Có |
| `status` | `"active"` | | DDL |
| `company_type` | `company_type`, quy đổi theo mục 4.6 | `''` (12 công ty) | Hỏi #5 |
| `company_size` | `company_size`, quy đổi theo mục 4.7 | `''` (40 công ty) | Hỏi #5 |
| `address` | `address` | `''` | Có |
| `ward` | `''` | | Có |
| `province` | Phần cuối của `address`, chỉ khi đúng là tên tỉnh; đổi sang 34 tỉnh | `''` (khoảng 38 công ty) | Có |
| `website` | `website` | `''` (47 công ty) | Có |
| `hotline` | `''` | | Có |
| `founded_year` | `''`. Phần giới thiệu có khi ghi năm, nhưng dễ nhầm với năm của tập đoàn mẹ | | Có |
| `description` | `description_html` | `''` | Hỏi #6 |
| `seo_slug` | slug không dấu của `name` + `"-"` + `source_company_id` viết thường | | Hỏi #1 |
| `is_featured` | `0` | | DDL |

`company_type` và `company_size` luôn được ghi rõ, kể cả khi rỗng. Nếu bỏ trống trong câu INSERT, D1 sẽ tự điền "Công ty TNHH" và "Dưới 10 nhân sự", tức là ghi thông tin sai cho công ty.

## 2. `jobs` → `employer_jobs` (49 cột)

| Cột đích | Lấy từ | Khi thiếu | Chắc chắn |
|---|---|---|---|
| `id` | `"careerviet-job-" + source_job_id` | | Có |
| `employer_id` | `imported_companies.id` của công ty | bỏ qua tin | **Hỏi #2** |
| `title` | `title` | | Có |
| `profession` | `industries[0]` (ngành đầu tiên trên CareerViet) | `''` | Hỏi #5 |
| `level` | `level`, mục 4.2 | `''` (4 tin) | Hỏi #5 |
| `employment_type` | `job_type`, mục 4.3 | `extra.employment_type` | Hỏi #5 |
| `workplace_type` | `"Tại văn phòng"` cho mọi tin (nguồn không có trường này) | | DDL, Hỏi #5 |
| `quantity` | `other_info.headcount` | `1` (cả 210 tin đều không ghi số lượng) | DDL |
| `province` | tỉnh của `locations[0]` → 34 tỉnh, mục 5 | bỏ qua tin | Hỏi #5 |
| `district` | `''` | | Có |
| `address` | `locations[0].address`, nguyên văn | `''` (66 tin) | Có |
| `salary_type` | mục 4.1 | | Hỏi #5 |
| `salary_min`, `salary_max` | mục 4.1, số nguyên theo tháng | `NULL` | Hỏi #4 |
| `currency` | `salary_currency` | `"VND"` (87 tin thỏa thuận) | DDL |
| `experience` | mục 4.4 | | Hỏi #5 |
| `education` | mục 4.5 | | Hỏi #5 |
| `description` | `description_html` | | Hỏi #6 |
| `requirements` | `requirements_html` | `''` (3 tin) | Hỏi #6 |
| `benefits` | `benefits_html` (18 tin); không có thì `<ul>` từ `benefit_tags` (188 tin) | `''` (4 tin) | Hỏi #6 |
| `skills` | mảng JSON từ `tags` | `'[]'` (23 tin) | Có |
| `contact_name`, `contact_email`, `contact_phone` | `''` | | Có |
| `application_method` | `"VNeJOB"` | | DDL, Hỏi #8 |
| `application_email` | `''` | | Có |
| `deadline` | 23:59:59 giờ Việt Nam của ngày hết hạn, đổi sang epoch | bỏ qua tin | Hỏi #3 |
| `status` | `"published"` khi còn hạn; tin hết hạn xem mục 6.2 | | DDL, Hỏi #7 |
| `created_at` | `source_updated_at` ("Ngày cập nhật" trên CareerViet) | `crawled_at` | Hỏi #3 |
| `updated_at` | `source_updated_at` | `crawled_at` | Hỏi #3 |
| `industry_id`, `province_id`, `ward_id`, `occupation_group_id`, `position_id`, `level_id`, `position_master_id`, `career_level_id`, `functional_area_id` | `NULL` (chưa có danh mục) | | Hỏi #5 |
| `industry_ids`, `specialization_ids`, `skill_ids` | `'[]'` | | DDL |
| `ward` | `''` | | Có |
| `seo_code` | `NULL` | | Hỏi #9 |
| `locations` | mảng JSON mọi địa điểm: `[{"province", "province_old", "area", "address"}]` | | Hỏi #9 |
| `source` | `"CareerViet"` | | Hỏi #1 |
| `source_url` | `source_url` | | Có |
| `posted_by_user_id` | `NULL` | | Có |
| `view_count` | `0` | | DDL |

## 3. `imported_job_sources` (4 cột)

| Cột đích | Lấy từ | Chắc chắn |
|---|---|---|
| `source_url` | `jobs.source_url` (khóa chính) | Có |
| `job_id` | `employer_jobs.id` | Có |
| `company_slug` | `imported_companies.seo_slug` của công ty đăng tin | Hỏi #1 |
| `imported_at` | thời điểm chạy export, epoch | Hỏi #3 |

---

## 4. Bảng quy đổi giá trị

Các bảng này nằm trong file cấu hình, sửa được mà không đụng tới code. Giá trị CareerViet không có trong bảng sẽ được giữ nguyên văn và liệt kê trong `match-report.md`.

### 4.1 Lương

| CareerViet | `salary_type` | `salary_min` / `salary_max` | Số tin |
|---|---|---|---|
| Có khoảng, vd "15 - 20 Triệu VND" | `range` (DDL) | cả hai | 119 |
| "Trên 15 Triệu VND" | `range` | 15000000 / `NULL` | 3 |
| "Lên đến 20 Triệu VND" | `range` | `NULL` / 20000000 | 1 |
| "Cạnh tranh" hoặc không ghi | `negotiable` (chưa chắc) | `NULL` / `NULL` | 87 |

- JSON-LD của CareerViet ghi "Trên 15 Triệu" thành 15–15 triệu. Bước chuẩn hóa theo chuỗi hiển thị, nên staging chỉ lưu một cận.
- Có 3 tin trả bằng USD. Giữ nguyên số và `currency = "USD"`, không quy đổi tỷ giá.

### 4.2 Cấp bậc (`level`)

| CareerViet | VNeJOB (đề xuất) | Số tin |
|---|---|---|
| Nhân viên | Nhân viên (DDL) | 156 |
| Quản lý | Quản lý | 20 |
| Trưởng nhóm / Giám sát | Trưởng nhóm / Giám sát | 19 |
| Sinh viên/ Thực tập sinh | Thực tập sinh | 5 |
| Giám đốc | Giám đốc | 3 |
| Mới tốt nghiệp | Mới tốt nghiệp | 3 |
| *(không ghi)* | `''` | 4 |

### 4.3 Hình thức làm việc (`employment_type`)

| CareerViet | VNeJOB (đề xuất) | Số tin |
|---|---|---|
| Nhân viên chính thức | Toàn thời gian (DDL) | 198 |
| Thực tập | Thực tập | 4 |
| Bán thời gian | Bán thời gian | 1 |
| Thời vụ/ Nghề tự do | Thời vụ | 1 |
| Nhiều hình thức cùng lúc | Lấy hình thức đầu tiên; ghi vào báo cáo | 2 |
| *(không ghi)*, JSON-LD là `FULL_TIME` | Toàn thời gian | 4 |

### 4.4 Kinh nghiệm (`experience`)

| CareerViet | VNeJOB (đề xuất) | Số tin |
|---|---|---|
| Không yêu cầu kinh nghiệm; Chưa có kinh nghiệm | Không yêu cầu (DDL) | 42 |
| "1 - 3 Năm" | 1 - 3 năm | 118 |
| "Trên 3 Năm" | Trên 3 năm | 36 |
| "Lên đến 1 Năm" | Lên đến 1 năm | 10 |
| *(không ghi chữ)*, JSON-LD có số năm tối thiểu | Từ N năm | 4 |

Một tin ghi ngược "5 - 2 Năm" được xuất thành "2 - 5 năm".

### 4.5 Học vấn (`education`)

| CareerViet | VNeJOB (đề xuất) | Số tin |
|---|---|---|
| Đại học | Đại học | 90 |
| Cao đẳng | Cao đẳng | 64 |
| Trung cấp | Trung cấp | 23 |
| Trung học | Trung học | 3 |
| Khác (JSON-LD: "Chứng chỉ") | Chứng chỉ | 1 |
| *(không ghi)*, JSON-LD "không yêu cầu bằng cấp" | Không yêu cầu (DDL) | 26 |
| *(không ghi)*, JSON-LD "Đại học/Cử nhân" | Đại học | 3 |

Sau 07/12/2026, CareerViet bỏ hẳn mục học vấn khỏi JSON-LD của tin không yêu cầu bằng cấp: cả 16 tin mất mục này khi crawl lại đều từng ghi "không yêu cầu bằng cấp". Vì vậy, tin không ghi học vấn ở đâu cả được xuất là "Không yêu cầu".

### 4.6 Loại hình công ty (`company_type`)

| CareerViet | VNeJOB (đề xuất) | Số công ty |
|---|---|---|
| Cổ phần | Công ty Cổ phần | 90 |
| Trách nhiệm hữu hạn | Công ty TNHH (DDL) | 49 |
| 100% vốn nước ngoài | giữ nguyên | 15 |
| Cá nhân | giữ nguyên | 4 |
| Nhà nước | giữ nguyên | 2 |
| Công ty đa quốc gia | giữ nguyên | 2 |
| Liên doanh | giữ nguyên | 2 |
| *(không ghi)* | `''` | 12 |

### 4.7 Quy mô (`company_size`)

VNeJOB có giá trị mẫu "Dưới 10 nhân sự", nên đề xuất thêm chữ "nhân sự": "100-499" → "100-499 nhân sự", "Ít hơn 10" → "Dưới 10 nhân sự". Chưa biết các khoảng quy mô mà VNeJOB cho chọn, nên chưa gộp khoảng.

---

## 5. Tỉnh/thành: 63 cũ → 34 mới

Nguồn: Điều 1 Nghị quyết 202/2025/QH15. Đã đối chiếu đủ 23 nhóm sáp nhập và 11 đơn vị giữ nguyên với [bản dịch tiếng Anh của LuatVietnam](https://static3.luatvietnam.vn/uploaded/vietlawfile/2025/6/202_2025_qh15_130625135937.pdf). Mã CareerViet lấy từ `https://careerviet.vn/sitemap/searchjob.xml` và trang tin đã cache.

| Tỉnh/thành mới | Tỉnh cũ (mã CareerViet) |
|---|---|
| An Giang | An Giang (l76), Kiên Giang (l77) |
| Bắc Ninh | Bắc Ninh (l241), Bắc Giang (l240) |
| Cà Mau | Cà Mau (l78), Bạc Liêu (l781) |
| Cao Bằng | Cao Bằng (l26) |
| Cần Thơ | Cần Thơ (l71), Sóc Trăng (l79), Hậu Giang (l780) |
| Đà Nẵng | Đà Nẵng (l511), Quảng Nam (l510) |
| Đắk Lắk | Đắk Lắk (l50), Phú Yên (l57) |
| Điện Biên | Điện Biên (l900) |
| Đồng Nai | Đồng Nai (l61), Bình Phước (l651) |
| Đồng Tháp | Đồng Tháp (l67), Tiền Giang (l73) |
| Gia Lai | Gia Lai (l59), Bình Định (l56) |
| Hà Nội | Hà Nội (l4) |
| Hà Tĩnh | Hà Tĩnh (l39) |
| Hải Phòng | Hải Phòng (l31), Hải Dương (l320) |
| Hồ Chí Minh | Hồ Chí Minh (l8), Bình Dương (l650), Bà Rịa - Vũng Tàu (l64) |
| Huế | Thừa Thiên Huế (l54) |
| Hưng Yên | Hưng Yên (l321), Thái Bình (l36) |
| Khánh Hòa | Khánh Hòa (l58), Ninh Thuận (l68) |
| Lai Châu | Lai Châu (l23) |
| Lạng Sơn | Lạng Sơn (l25) |
| Lào Cai | Lào Cai (l20), Yên Bái (l29) |
| Lâm Đồng | Lâm Đồng (l63), Đắk Nông (l1042), Bình Thuận (l62) |
| Nghệ An | Nghệ An (l38) |
| Ninh Bình | Ninh Bình (l30), Hà Nam (l351), Nam Định (l350) |
| Phú Thọ | Phú Thọ (l210), Vĩnh Phúc (l211), Hòa Bình (l18) |
| Quảng Ngãi | Quảng Ngãi (l55), Kon Tum (l60) |
| Quảng Ninh | Quảng Ninh (l33) |
| Quảng Trị | Quảng Trị (l53), Quảng Bình (l52) |
| Sơn La | Sơn La (l22) |
| Tây Ninh | Tây Ninh (l66), Long An (l72) |
| Thái Nguyên | Thái Nguyên (l280), Bắc Kạn (l281) |
| Thanh Hóa | Thanh Hóa (l37) |
| Tuyên Quang | Tuyên Quang (l27), Hà Giang (l19) |
| Vĩnh Long | Vĩnh Long (l70), Bến Tre (l75), Trà Vinh (l74) |

Quy tắc:

- **Tra theo tên tỉnh trước, mã chỉ để dự phòng.** Ở tin `35C70C14`, CareerViet gắn nhầm mã: Long An mang mã `l8`, Hồ Chí Minh mang mã `l72`. Địa chỉ ở Đức Hòa xác nhận tên mới đúng. Khi tên và mã lệch nhau, tin được ghi vào báo cáo.
- So tên không phân biệt dấu và hoa/thường, có thêm cách viết khác của CareerViet (vd "Bắc Cạn").
- CareerViet còn có mã không phải tỉnh, vd "Toàn quốc" (l1065), "Khác" (l901) và các địa điểm nước ngoài. 210 tin hiện tại không có trường hợp nào. Nếu gặp, tin bị bỏ qua và ghi vào báo cáo.
- Tên xuất ra ở dạng ngắn, không có "Tỉnh"/"Thành phố". Nếu bảng `provinces` của VNeJOB ghi khác thì đổi trong file JSON.

---

## 6. Quy tắc ghép và nạp

### 6.1 Tin và công ty không có danh tính

| Tin | Tiêu đề | Tình trạng | Xử lý |
|---|---|---|---|
| `35C8E6A2` | Trưởng Ban Thanh Tra Xây Dựng | CareerViet ghi "Bảo mật", không có trang công ty | Bỏ qua |
| `35C8F7A1` | Nhân viên chăm sóc khách hàng | Có mã công ty `35AA5420` nhưng tên là "Bảo mật"; link công ty lộ chữ `tp-vietnam` | Bỏ qua |

Không tạo công ty giả tên "Bảo mật". Nếu cần giữ tin, cách khác là gắn vào một hồ sơ chung "Nhà tuyển dụng ẩn danh" do VNeJOB tạo.

### 6.2 Tin hết hạn

Hạn nộp được so lại với ngày chạy export, không dùng cột `status` cũ của staging. Tin hết hạn bị bỏ qua, vì chưa biết VNeJOB dùng giá trị `status` nào cho loại tin này.

### 6.3 Tên người liên hệ

Khi khảo sát, 3 tin còn tên người liên hệ trong nội dung: `35C878C6`, `35C8DCFB`, `35C8F83A`. Bước chuẩn hóa ([`contact-name.ts`](../src/normalize/contact-name.ts)) nay ẩn cả tên khi có danh xưng (Mr, Ms, Mrs, Anh, Chị…) đứng cạnh SĐT/email hoặc sau chữ "Liên hệ", nên staging, CSV, preview và bản xuất đều sạch.

### 6.4 Chạy lại không tạo trùng, không ghi đè phần VNeJOB đã sửa

Khi `id` đã tồn tại, chỉ cập nhật phần nội dung lấy từ CareerViet.

| Bảng | Không ghi đè khi chạy lại |
|---|---|
| `imported_companies` | `created_at`, `status`, `is_featured`, `seo_slug`, `email`, `hotline`, `founded_year`, `ward`; riêng `tax_code` và `industry` được điền khi đang trống, đã có giá trị thì giữ |
| `employer_jobs` | `created_at`, `status`, `employer_id`, `view_count`, `seo_code`, `posted_by_user_id`, ba cột `contact_*`, `application_method`, `application_email`, `district`, `ward`, mọi cột id danh mục |
| `imported_job_sources` | `job_id`, `imported_at` |

Schema có sẵn `crawler_runs` và `careerviet_job_queue`, nên VNeJOB có thể đã nhập một số tin CareerViet với id khác. Vì vậy:

- Tin chỉ được chèn khi link gốc chưa gắn với một `job_id` khác trong `imported_job_sources`.
- Câu cập nhật có điều kiện `source = 'CareerViet'` (công ty: `'careerviet'`), nên không đụng tới tin do nhà tuyển dụng tự đăng.
- `npm run verify:vnejob` kiểm tra các quy tắc này trên SQLite dựng từ `vnejob-schema.sql`.

Nạp thẳng vào DB sẽ không tạo dòng trong `job_published_events`, nên có thể không kích hoạt thông báo việc mới cho ứng viên.

### 6.5 Lĩnh vực và mã số thuế

Lấy từ dữ liệu CareerViet đã có, không thêm request. Code: [`enrich.ts`](../src/adapters/vnejob/enrich.ts), dùng chung cho `export:vnejob` và Tool Crawl (tùy chọn `enrich`, mặc định bật; `export:vnejob` luôn bật).

**`industry`**
- Đếm số tin có mỗi ngành, lấy ngành có nhiều tin nhất. Ngành này phải có trong ít nhất 2 tin và nhiều hơn hẳn ngành thứ hai; không thì để trống.
- Không điền cho công ty tuyển dụng hộ, headhunter, cung ứng nhân sự, vì tin của họ là tuyển cho khách hàng. Nhận ra bằng từ khóa trong tên, danh sách `staffingKeywords` ở [`value-maps.json`](../src/adapters/vnejob/value-maps.json). So khớp trọn từ, không phân biệt hoa thường và dấu, nên "HR" không khớp với "Thrive". `match-report.md` liệt kê các công ty bị loại để kiểm tra.
- `export:vnejob` tính trên mọi tin của công ty trong staging, kể cả tin hết hạn. Tool Crawl tính trên các tin tải được trong lần chạy.
- Không tính 21 ngành chỉ nói về vị trí đang tuyển hoặc quá chung chung (vd "Bán hàng / Kinh doanh", "Kế toán / Kiểm toán", "Ngành khác"): danh sách `functionOnlyIndustries` ở `value-maps.json`, tên phải giống CareerViet. Trong đó "Tư vấn" và "Bảo trì / Sửa chữa" cũng có thể là ngành thật của công ty; vẫn loại vì thà để trống còn hơn điền nhầm. Muốn tính lại ngành nào thì gỡ khỏi danh sách. Các ngành vừa là ngành kinh doanh vừa là chức năng (vd Vận chuyển / Giao nhận / Kho vận, CNTT - Phần mềm, Tài chính / Đầu tư) vẫn được tính.
- Hạn chế: đây là ngành của tin, không phải của công ty, nên vẫn có thể lệch khi công ty có ít tin.

**`tax_code`**: phải đủ mọi điều kiện, thiếu một là để trống.
- Cả phần giới thiệu chỉ có đúng một mã, đứng ngay sau nhãn "Mã số thuế", "MST" hoặc "Mã số doanh nghiệp". Không nhận "Số giấy chứng nhận đăng ký doanh nghiệp", vì số giấy chứng nhận cũ có thể khác mã số thuế.
- Đúng 10 số hoặc 10 số-3 số (chi nhánh), và chữ số thứ 10 đúng số kiểm tra.
- Tên pháp lý gần nhất đứng trước mã, nếu có, là tên công ty đó. Nhờ vậy không lấy mã của công ty mẹ hay đối tác.
- Loại hình không phải "Cá nhân".

Khi nạp lại file SQL, hai cột này chỉ được điền nếu đang trống, đã có giá trị thì giữ nguyên (mục 6.4). `verify:vnejob` kiểm tra cả hai trường hợp.

---

## 7. Cần sếp xác nhận

Phần lớn câu hỏi có thể trả lời bằng cách chạy các câu **chỉ đọc** sau trên VNeJOB rồi gửi lại kết quả (không lấy cột liên hệ):

```sql
SELECT id, source, source_url, seo_slug, status, company_type, company_size, province, industry, short_name, created_at
  FROM imported_companies ORDER BY created_at DESC LIMIT 3;
SELECT id, employer_id, source, source_url, status, profession, level, employment_type, workplace_type,
       salary_type, salary_min, salary_max, currency, experience, education, province, locations,
       application_method, seo_code, substr(description, 1, 200) AS description, deadline, created_at
  FROM employer_jobs WHERE source <> 'VNeJOB' ORDER BY created_at DESC LIMIT 3;
SELECT * FROM imported_job_sources LIMIT 3;
SELECT status, count(*) FROM employer_jobs GROUP BY status;
SELECT DISTINCT company_type FROM imported_companies;
SELECT DISTINCT company_size FROM imported_companies;
SELECT type, code, name, min_value, max_value FROM job_criteria WHERE status = 'active' ORDER BY type, sort_order;
SELECT id, code, name, type FROM provinces WHERE status = 'active' ORDER BY sort_order;
```

| # | Câu hỏi | Đang giả định |
|---|---|---|
| 1 | VNeJOB đã nhập tin CareerViet bao giờ chưa? Nếu có thì `id`, `source`, `seo_slug`, `company_slug` đang theo mẫu nào? | Chưa có dữ liệu cũ; theo mẫu ở mục 1–3 |
| 2 | **`employer_id` của tin nhập ngoài là gì?** Từ điển bảng ghi ứng dụng nối `employer_id` với `employer_profiles.user_id`. Nếu mọi tin đều đi qua chỗ nối đó, tin nhập có thể hiện không có tên công ty | `imported_companies.id`; cấu hình cho phép đổi sang một tài khoản cố định |
| 3 | Thời gian lưu bằng giây hay mili giây? | Mili giây |
| 4 | Lương lưu bằng đồng hay triệu đồng? | Đồng, theo tháng |
| 5 | Các giá trị ở mục 4, cách ghi tên tỉnh và ý nghĩa cột `profession` có đúng danh mục VNeJOB không? Có cần điền các cột id danh mục không? | Theo mục 2, 4, 5; id để `NULL` |
| 6 | `description`, `requirements`, `benefits` và mô tả công ty hiển thị HTML hay chữ thuần? | HTML đã làm sạch (`p, br, ul, ol, li, strong, em, b, i`) |
| 7 | Tin nhập hiển thị luôn hay chờ duyệt? Giá trị `status` cho tin chờ duyệt và tin hết hạn là gì? | `published`; bỏ qua tin hết hạn |
| 8 | Ứng viên nộp hồ sơ ở đâu? Tin không có email liên hệ, nên hồ sơ nộp trên VNeJOB có thể không tới nhà tuyển dụng | `application_method = "VNeJOB"` |
| 9 | `seo_code` để `NULL` thì trang tin có mở được không? `locations` dùng định dạng JSON nào? Có bắt buộc điền `industry` và `short_name` của công ty không? | `NULL`; định dạng ở mục 2; `industry` theo mục 6.5, rỗng khi không xác định được |
| 10 | Dùng link logo của CareerViet hay tải về lưu trên VNeJOB? | Dùng link gốc |
