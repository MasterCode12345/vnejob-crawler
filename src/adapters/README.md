# Adapter: staging → VNeJOB

VNeJOB chạy trên **Cloudflare D1 (SQLite)**, không phải PostgreSQL. PostgreSQL chỉ là staging local của crawler.

Phần ánh xạ (`map-*.ts`, `provinces.ts`, `value-maps.json`) cũng được module Tool Crawl dùng lại; sửa xong thì chạy `npm run build:toolcrawl`.

Adapter **chỉ sinh file**. Nó không kết nối VNeJOB, Cloudflare hay D1 và không đọc token nào. Người có quyền trên VNeJOB tự nạp file, theo [hướng dẫn trong README chính](../../README.md#hướng-dẫn-cho-người-chạy-trên-vnejob).

```
careerviet/ → normalize/ → db/ (staging Postgres) → adapters/vnejob/ → data/vnejob-export/ ⇢ (sếp nạp) ⇢ D1
```

Chỉ adapter biết schema của VNeJOB. Khi VNeJOB đổi schema thì chỉ sửa ở đây; các lớp phía trước giữ nguyên.

## Các file

| File | Việc làm |
|---|---|
| `vnejob/config.ts` | Đọc và kiểm tra biến `VNEJOB_*` |
| `vnejob/constants.ts` | Hằng số và cấu hình mặc định, dùng chung với module Tool Crawl (`src/core/`) |
| `vnejob/value-maps.json` | Bảng quy đổi giá trị CareerViet → VNeJOB, tên công ty bị coi là ẩn danh |
| `vnejob/provinces.json` | 63 tỉnh cũ (mã CareerViet) → 34 tỉnh/thành theo Nghị quyết 202/2025/QH15 |
| `vnejob/provinces.ts` | Tra tỉnh theo tên trước, mã sau; đọc tỉnh từ địa chỉ công ty |
| `vnejob/map-company.ts`, `vnejob/map-job.ts` | Hàm thuần: bản ghi staging → dòng của bảng đích |
| `vnejob/build.ts` | Lọc tin, ghép tin với công ty, ghi lý do bỏ qua |
| `vnejob/sql.ts` | Sinh `INSERT … ON CONFLICT DO UPDATE`; danh sách cột không ghi đè |
| `vnejob/report.ts`, `vnejob/write.ts` | `match-report.md`, ghi các file |
| `vnejob/verify.ts` | Nạp thử vào SQLite tạm dựng từ `docs/vnejob-schema.sql` rồi kiểm tra |

Lý do của từng phép ánh xạ và các câu hỏi còn mở: [`docs/mapping-vnejob.md`](../../docs/mapping-vnejob.md).

## Khi cần thay đổi

- **VNeJOB xác nhận một giá trị khác:** sửa `value-maps.json`, `provinces.json` hoặc `.env`, không cần sửa code.
- **Có dữ liệu danh mục** (`industries`, `provinces`, `job_criteria`…): điền các cột `*_id` trong `map-job.ts`. Các cột này đang nằm trong danh sách không ghi đè (`JOB_KEEP` trong `sql.ts`), nên cũng phải bỏ chúng khỏi danh sách đó thì tin đã nạp mới được cập nhật.
- **VNeJOB đổi schema:** thay `docs/vnejob-schema.sql`, sửa `types.ts` và hai file `map-*.ts`, rồi chạy `npm test` và `npm run verify:vnejob`.
- **Dùng `careerviet_job_queue`** (hàng chờ duyệt): chưa làm vì chưa biết định dạng cột `payload`.

## Giới hạn của D1 cần nhớ

- File SQL không được có `BEGIN`/`COMMIT`.
- Mỗi câu lệnh tối đa 100.000 byte. `sql.ts` báo lỗi nếu vượt, `verify:vnejob` kiểm tra lại.
