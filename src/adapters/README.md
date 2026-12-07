# Adapter: chuyển dữ liệu staging sang VnEJob

Hiện **chưa có adapter nào**. Crawler chỉ ghi vào database staging local `vnejob_crawler_demo` và không kết nối tới bất kỳ database hay API nào của VnEJob.
Thư mục này để dành cho lớp cuối cùng của pipeline:

```
crawl (careerviet/) → parse → normalize/ → staging (db/, vnejob_crawler_demo) → adapter (adapters/vnejob/)  ← chưa làm
```

Chỉ adapter được biết schema của VnEJob. Các lớp phía trước giữ nguyên khi VnEJob đổi schema; ngược lại, khi thêm một nguồn crawl mới thì không phải sửa adapter.

---

## 1. Dữ liệu đầu vào của adapter (staging)

Adapter đọc từ hai bảng `companies` và `jobs` trong `vnejob_crawler_demo`. Định nghĩa đầy đủ ở [`src/db/migrations/001_init.sql`](../db/migrations/001_init.sql), kiểu TypeScript ở [`src/careerviet/types.ts`](../careerviet/types.ts) (`StagingJob`, `StagingCompany`).

| Nhóm | Cột | Ghi chú cho người viết adapter |
|---|---|---|
| Khóa nguồn | `source`, `source_job_id`, `source_company_id` | Khóa duy nhất `(source, source_job_id)`. Dùng làm khóa ngoài khi đồng bộ để chạy lại không tạo trùng. |
| Lương | `salary_min`, `salary_max`, `salary_currency`, `salary_negotiable`, `salary_text` | Số đã quy về **mỗi tháng**, theo `salary_currency` (VND/USD…). `salary_negotiable = true` nghĩa là "Thỏa thuận/Cạnh tranh". `salary_text` luôn giữ chuỗi gốc. |
| Kinh nghiệm | `experience_min_years`, `experience_max_years`, `experience_text` | Đơn vị năm (có thể lẻ, vd 0.5). "Không yêu cầu kinh nghiệm" = `0` / `null`; "Lên đến N năm" = `0` / `N`. |
| Danh mục (chuỗi gốc) | `level`, `job_type`, `industries[]` | Giữ nguyên tên của CareerViet, **chưa** đổi sang danh mục VnEJob. Mã ngành CareerViet nằm ở `extra.industry_codes` (vd `c30`). |
| Địa điểm | `locations` (jsonb) | Mảng `{province, province_code, area, address}`. `province_code` là mã CareerViet (vd `l63`). Tỉnh theo **danh mục 63 tỉnh cũ** (xem mục 4). |
| Nội dung | `description_html`, `requirements_html`, `benefits_html` | HTML đã làm sạch: chỉ còn `p, br, ul, ol, li, strong, em, b, i`, không có thuộc tính. SĐT/email đã thay bằng `[đã ẩn]`. |
| Khác | `other_info` (jsonb), `benefit_tags[]`, `tags[]`, `extra` (jsonb) | `other_info` có các trường đã tách (`education`, `age`, `gender`, `headcount`, `probation`, `work_hours`) và `items` gốc. Không có thông tin người liên hệ. |
| Mẫu trang | `extra.page_template`, `extra.description_source` | `"custom"` = mẫu trang riêng của nhà tuyển dụng lớn (khoảng 2% số tin), thường thiếu `level` và `province_code`. `description_source = "json_ld"` nghĩa là mô tả lấy từ JSON-LD vì trang không có mục Mô tả. Mô tả này có thể gộp cả phần yêu cầu, còn `requirements_html` để null. Adapter nên gắn cờ để người duyệt kiểm tra. |
| Thời gian | `source_updated_at`, `deadline` (date), `status` (`active`/`expired`) | Giờ đã quy đúng về múi giờ Việt Nam. |
| Theo dõi thay đổi | `content_hash`, `updated_at` | `content_hash` chỉ đổi khi nội dung tin đổi. Có thể dùng để đồng bộ tăng dần. |

---

## 2. Cách thêm adapter `src/adapters/vnejob/`

### Bước 0 — Lấy schema VnEJob (do đội VnEJob làm)

Nhờ đội VnEJob xuất **chỉ cấu trúc, không có dữ liệu**:

```bash
pg_dump --schema-only --no-owner --no-privileges -d <database_vnejob> > vnejob-schema.sql
```

Đặt file vào `docs/vnejob-schema.sql`. Crawler **không** tự kết nối vào database của VnEJob để lấy schema.

Nếu chốt phương án ghi qua API (xem câu hỏi 1), cần thêm tài liệu API: endpoint tạo/cập nhật tin, tạo công ty, cách xác thực, giới hạn tốc độ.

### Bước 1 — Viết bảng ánh xạ trường (`docs/mapping-vnejob.md`)

Mỗi dòng gồm: cột staging → bảng.cột VnEJob, phép biến đổi, giá trị mặc định khi thiếu, ghi chú. Ví dụ:

| Staging | VnEJob | Biến đổi |
|---|---|---|
| `jobs.title` | `job_posts.title` (ví dụ) | giữ nguyên |
| `jobs.salary_min` / `salary_max` | … | đổi đơn vị nếu VnEJob lưu theo triệu |
| `jobs.industries` + `extra.industry_codes` | bảng nối ngành | tra bảng `catalogs/industries.json`, xem câu hỏi 5 |
| `jobs.locations[].province_code` | … | tra bảng 63→34, xem mục 4 |

Bảng này cần được duyệt **trước khi** viết code.

### Bước 2 — Cấu trúc thư mục đề xuất

```
src/adapters/vnejob/
  index.ts            # runVnejobSync(opts): đọc staging -> map -> ghi qua writer, trả báo cáo
  map-job.ts          # StagingJob + StagingCompany -> bản ghi VnEJob (hàm thuần, dễ test)
  map-company.ts
  catalogs/
    industries.json   # tên/mã ngành CareerViet -> id ngành VnEJob
    levels.json       # cấp bậc CareerViet -> id cấp bậc VnEJob
    job-types.json    # hình thức làm việc
    provinces.json    # mã tỉnh CareerViet (l1…l70) -> tỉnh VnEJob (63 cũ hoặc 34 mới)
  writer-api.ts       # nếu ghi qua API backend
  writer-db.ts        # nếu ghi thẳng database
test/adapters/vnejob.test.ts   # test map-*.ts với dữ liệu từ test/fixtures
```

Giao diện gợi ý:

```ts
export interface VnejobWriter {
  upsertCompany(c: VnejobCompany): Promise<{ id: string; outcome: 'created' | 'updated' | 'unchanged' }>;
  upsertJob(j: VnejobJob): Promise<{ id: string; outcome: 'created' | 'updated' | 'unchanged' }>;
  expireJob(externalId: string): Promise<void>;
}
```

### Bước 3 — Đồng bộ tăng dần, chạy lại không tạo trùng

- Thêm migration mới trong staging, ví dụ `002_vnejob_sync.sql`. Bảng `vnejob_sync(source, source_job_id, vnejob_id, synced_hash, synced_at, last_error)` ghi lại tin nào đã đẩy, với `content_hash` nào.
- Mỗi lần chạy chỉ lấy tin có `content_hash` khác `synced_hash`, kèm các tin vừa chuyển sang `expired`.
- **Không sửa file migration cũ.** Trình chạy migration sẽ báo lỗi nếu checksum thay đổi.

### Bước 4 — Chế độ an toàn

- Mặc định chạy **dry-run**: không ghi gì, chỉ xuất `data/exports/vnejob-dry-run.csv` liệt kê tin sẽ tạo/cập nhật và các tin không ánh xạ được danh mục. Phải có cờ `--apply` mới ghi thật.
- Cấu hình đích (`VNEJOB_API_URL`/`VNEJOB_API_TOKEN` hoặc `VNEJOB_DATABASE_URL`) để trong `.env` với tên biến **riêng**, không dùng lại `DATABASE_URL` của staging.
  `requireDemoDatabaseUrl` trong `src/config.ts` vẫn chặn mọi kết nối staging khác `vnejob_crawler_demo`.
- Lần đầu chạy trên môi trường thử (staging/dev) của VnEJob, không chạy thẳng trên production.

### Bước 5 — Thêm lệnh CLI

Trong `src/cli.ts`, thêm lệnh `sync:vnejob` (và script `npm run sync:vnejob -- [--apply]`). Báo cáo in ra theo cùng mẫu với `load`: tạo mới / cập nhật / bỏ qua / lỗi / không ánh xạ được.

---

## 3. Câu hỏi cần sếp trả lời trước khi làm adapter

1. **Ghi thẳng vào database hay qua API backend?**
   - Qua API thì đi qua đủ kiểm tra dữ liệu và các xử lý kèm theo của backend (đánh chỉ mục tìm kiếm, thông báo, ghi log…). Đổi lại cần endpoint và tài khoản kỹ thuật.
   - Ghi thẳng database thì nhanh hơn nhưng bỏ qua toàn bộ logic đó, và adapter phải sửa mỗi khi schema đổi.
   - *Đề xuất:* qua API nếu backend đã có endpoint tạo tin.
2. **Tin nhập vào gắn với tài khoản nhà tuyển dụng nào?** Có ba cách:
   - (a) một tài khoản hệ thống chung, vd "Nguồn CareerViet";
   - (b) tạo hồ sơ công ty "chưa xác thực" cho từng công ty;
   - (c) ghép với công ty đã có trên VnEJob theo tên chuẩn hóa hoặc website, không khớp thì tạo mới.
   Khi nhà tuyển dụng thật đăng ký sau này thì xử lý thế nào?
3. **Trạng thái tin khi nhập:** chờ duyệt hay hiển thị luôn? Nếu hiển thị luôn thì có gắn nhãn nguồn hoặc link về tin gốc không?
4. **Danh mục tỉnh/thành:** dùng 63 tỉnh cũ hay 34 tỉnh/thành sau sáp nhập năm 2025? Dữ liệu nguồn hiện đang theo 63 tỉnh cũ (xem mục 4).
5. **Ngành / cấp bậc / hình thức không khớp danh mục VnEJob:** chọn một trong các cách sau:
   - (a) ánh xạ thủ công một lần bằng file `catalogs/*.json`, giá trị mới phát sinh thì đưa vào "Khác" và ghi báo cáo;
   - (b) bỏ qua tin không ánh xạ được;
   - (c) nhập nhưng để trạng thái chờ duyệt.
   Ai là người duyệt bảng ánh xạ?

Câu hỏi thêm, nên chốt sớm:

6. **Tin hết hạn hoặc bị gỡ trên CareerViet:** VnEJob ẩn tin, xóa, hay giữ đến hết hạn nộp?
7. **Nút "Ứng tuyển":** dẫn về trang gốc trên CareerViet, hay ứng viên nộp trên VnEJob? Nộp trên VnEJob thì hồ sơ gửi tới ai? Dữ liệu staging không lưu thông tin liên hệ.
8. **Logo công ty:** tải về lưu trên VnEJob hay dùng link gốc? Có cần xin phép không?
9. **Pháp lý / điều khoản sử dụng** của CareerViet đối với việc hiển thị lại nội dung: ai chịu trách nhiệm xác nhận?

---

## 4. Tỉnh/thành: cần bảng chuyển đổi 63 → 34

- CareerViet vẫn dùng **danh mục 63 tỉnh/thành cũ**, mã dạng `l<số>` (vd `l63` = Lâm Đồng) trong URL tìm kiếm.
- Staging giữ nguyên **tên tỉnh và mã CareerViet** ở `jobs.locations[].province` / `province_code` và không tự đổi.
  Nhờ vậy dữ liệu khớp với trang gốc và không mất thông tin.
- Năm 2025, các tỉnh/thành được sắp xếp lại còn **34 đơn vị cấp tỉnh** theo Nghị quyết 202/2025/QH15.
  Mỗi tỉnh cũ được nhập **nguyên vẹn** vào đúng một tỉnh/thành mới. Vì vậy chuyển ở cấp tỉnh là ánh xạ **nhiều-một**, không mơ hồ.
- Nếu sếp chọn 34 tỉnh/thành mới (câu hỏi 4), cần thêm:
  - `src/adapters/vnejob/catalogs/provinces.json`: ánh xạ `province_code` CareerViet → tỉnh cũ → tỉnh/thành mới → id tỉnh trong VnEJob. Lập từ văn bản chính thức và kiểm tra chéo với danh mục tỉnh của VnEJob.
  - Một test bảo đảm đủ 63 mã cũ đều có đích.
- **Cấp dưới tỉnh:** từ 01/07/2025 không còn cấp huyện. Trường `area` (vd "Thành phố Đà Lạt", "Quận 7") và `address` vẫn là địa danh **cũ** do nhà tuyển dụng nhập.
  Đề xuất chỉ hiển thị nguyên văn, **không** cố ánh xạ sang xã/phường mới.
- Nếu chọn giữ 63 tỉnh cũ thì `provinces.json` chỉ cần ánh xạ mã CareerViet → id tỉnh VnEJob.
