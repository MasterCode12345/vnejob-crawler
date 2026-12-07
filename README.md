# vnejob-crawler (bản demo)

Crawler thu thập tin tuyển dụng công khai từ **CareerViet**. Dữ liệu được chuẩn hóa rồi lưu vào database **staging riêng** `vnejob_crawler_demo` (PostgreSQL chạy local), sau đó xuất ra CSV và một trang HTML xem trước để duyệt.
Bản này **chưa** đưa dữ liệu lên VnEJob. Cách thêm bước đó xem ở [`src/adapters/README.md`](src/adapters/README.md).

```
sitemap CareerViet ─► crawl (cache HTML) ─► parse ─► normalize ─► data/out/careerviet.ndjson
                                                                     │
                                                    npm run load ────┘──► PostgreSQL vnejob_crawler_demo
                                                                               │
                                              npm run export / preview ◄──────┘──► data/exports/*.csv, data/reports/preview.html
```

## Nguyên tắc an toàn (đã cài sẵn trong code)

- **Chỉ dùng database `vnejob_crawler_demo` trên máy local.** Chương trình từ chối kết nối nếu `DATABASE_URL` trỏ tới database khác hoặc tới máy khác, và không bao giờ kết nối database của VnEJob.
- **Tôn trọng robots.txt:**
  - Chỉ đọc sitemap và trang chi tiết tin (cùng trang công ty nếu bật `--with-companies`).
  - Mỗi URL, kể cả URL chuyển hướng, đều được kiểm tra bằng `robots-parser`.
- **Tốc độ:**
  - Mặc định 1 request mỗi 2–3 giây, chạy tuần tự (concurrency 1), User-Agent ghi rõ mục đích.
  - Gặp 429/5xx thì thử lại với thời gian chờ tăng dần và tôn trọng `Retry-After`.
- **Bị chặn thì dừng hẳn:**
  - Điều kiện: 5 trang liên tiếp bị 403/429, hoặc trả về trang không phải tin tuyển dụng (captcha…).
  - Khi đó chương trình dừng với mã thoát `2`, lưu mẫu trang nghi vấn vào `data/reports/suspect-*.html`, và **không** tìm cách vượt qua.
- **Không lưu dữ liệu cá nhân:**
  - Không lưu tên, SĐT, email người liên hệ.
  - SĐT/email xuất hiện trong bất kỳ trường văn bản nào đều bị thay bằng `[đã ẩn]` và được đếm trong báo cáo.
- `.env` và thư mục `data/` nằm trong `.gitignore`. Mật khẩu không bao giờ được in ra màn hình; thông báo lỗi chỉ hiện `***`.

## Cài đặt

Yêu cầu:

- Node.js ≥ 20 (đã thử với Node 22).
- Docker Desktop (để chạy PostgreSQL 16). Có thể dùng PostgreSQL cài sẵn nếu tạo được database tên `vnejob_crawler_demo`.

```bash
npm install
cp .env.example .env        # sau đó sửa .env, xem mục dưới
npm run db:up               # khởi động PostgreSQL 16 trong Docker, chờ tới khi sẵn sàng
npm run db:migrate          # tạo bảng companies, jobs
```

## Cấu hình `.env`

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `POSTGRES_USER` | `crawler` | User PostgreSQL trong container |
| `POSTGRES_PASSWORD` | *(bắt buộc đổi)* | Mật khẩu. Tạo ngẫu nhiên bằng lệnh `openssl rand -hex 24`. |
| `POSTGRES_PORT` | `5435` | Cổng mở ra máy, chỉ trên `127.0.0.1`. Đổi nếu cổng đã bị chiếm. |
| `DATABASE_URL` | `postgres://crawler:…@127.0.0.1:5435/vnejob_crawler_demo` | Phải khớp user, mật khẩu, cổng ở trên. Tên database bắt buộc là `vnejob_crawler_demo`. |
| `CRAWL_USER_AGENT` | `VnEJobDemoCrawler/0.1 (…)` | Nên ghi thêm thông tin liên hệ của đơn vị. |
| `CRAWL_MIN_DELAY_MS` / `CRAWL_MAX_DELAY_MS` | `2000` / `3000` | Khoảng cách ngẫu nhiên giữa hai request. |
| `CRAWL_CONCURRENCY` | `1` | Số request chạy song song. Nên giữ 1. |
| `CRAWL_MAX_RETRIES` | `3` | Số lần thử lại khi gặp 429/5xx hoặc lỗi mạng. |
| `CRAWL_TIMEOUT_MS` | `30000` | Thời gian chờ tối đa cho mỗi request. |
| `CRAWL_BLOCK_THRESHOLD` | `5` | Số trang bị chặn liên tiếp thì dừng hẳn. |
| `DATA_DIR` | `./data` | Thư mục chứa cache, kết quả, báo cáo. |

Nếu mật khẩu chứa ký tự đặc biệt (`@ : / ? #`) thì phải mã hóa URL trong `DATABASE_URL`. Dùng mật khẩu dạng hex sẽ tránh được việc này.

## Các lệnh

| Lệnh | Việc làm |
|---|---|
| `npm run db:up` / `npm run db:down` | Bật / tắt PostgreSQL. `db:down` giữ nguyên dữ liệu, vì dữ liệu nằm trong volume `vnejob_crawler_demo_pgdata`. |
| `npm run db:migrate` | Áp dụng các file trong `src/db/migrations/`. Chạy lại nhiều lần vẫn an toàn. |
| `npm run crawl -- [cờ]` | Crawl và ghi kết quả ra `data/out/careerviet.ndjson`. Báo cáo lưu ở `data/reports/crawl-*.json`. |
| `npm run load [-- --file đường_dẫn.ndjson]` | Upsert NDJSON vào database. Mỗi tin một transaction, chỉ cập nhật khi nội dung đổi (`content_hash`). Tin lỗi ghi vào `data/reports/load-errors-*.ndjson` rồi chạy tiếp. Cuối cùng đánh dấu `expired` cho các tin đã quá hạn nộp. |
| `npm run export` | Xuất `data/exports/jobs.csv` và `companies.csv` (UTF-8 có BOM, mở thẳng bằng Excel được). |
| `npm run preview` | Tạo `data/reports/preview.html`, một trang tĩnh duy nhất: thống kê, tỷ lệ thiếu từng trường, danh sách tin có tìm kiếm và lọc, xem chi tiết, link về tin gốc. |
| `npm run daily` | Chạy lần lượt crawl tin trong ngày → load → export → preview. |
| `npm test` / `npm run typecheck` | Chạy test (vitest) và kiểm tra kiểu TypeScript. |

### Cờ của `crawl`

| Cờ | Ý nghĩa |
|---|---|
| `--limit N` | Dừng khi đã **ghi ra** N tin. Tin hết hạn hoặc vượt giới hạn mỗi công ty không được tính. |
| `--since YYYY-MM-DD` | Chỉ xét tin có `lastmod` trong sitemap từ ngày này. |
| `--today` | Chỉ đọc sitemap tin trong ngày (`job_current_date.xml`), dùng cho chạy hằng ngày. |
| `--sample newest` | Mặc định: lấy tin mới nhất trước, theo `lastmod` giảm dần. |
| `--sample random --seed S` | Chọn ngẫu nhiên. Cùng seed thì cho cùng thứ tự, nên lần chạy sau tái lập được kết quả. |
| `--max-per-company N` | Mỗi công ty ghi tối đa N tin. Tin vượt mức vẫn được cache nhưng không ghi ra. |
| `--max-requests N` | Giới hạn tổng số request mỗi lần chạy (mặc định 500), gồm cả sitemap và trang công ty. |
| `--with-companies` | Tải thêm trang công ty để có địa chỉ, loại hình, giới thiệu đầy đủ. Mỗi công ty chỉ tải một lần và được cache. |
| `--refresh` | Bỏ qua cache HTML, tải lại toàn bộ. |
| `--offline [--from file.ndjson]` | **Không gửi request nào**, kể cả robots/sitemap. Chuẩn hóa lại đúng các tin trong file NDJSON (mặc định `data/out/careerviet.ndjson`) từ HTML đã cache. Dùng sau khi sửa parser hoặc bộ lọc. Truyền lại các cờ cũ (`--with-companies`…) để ra cùng kết quả. |

Lệnh demo đã chạy:

```bash
npm run crawl -- --since 2026-11-23 --sample random --seed 42 --limit 200 --max-per-company 5 --with-companies
npm run load && npm run export && npm run preview
open data/reports/preview.html
```

### Cache

- HTML trang tin lưu ở `data/raw/{jobId}.html.gz`, trang công ty ở `data/raw/company/{companyId}.html.gz`. Trước khi nén gzip, các script không cần thiết đã được bỏ, chỉ giữ JSON-LD.
- Trang tin được dùng lại từ cache nếu tải sau thời điểm `lastmod` trong sitemap. Trang công ty được cache vĩnh viễn; dùng `--refresh` để tải lại.
- Nhờ vậy, chạy lại cùng lệnh gần như không tốn request: chỉ robots.txt và sitemap. Thêm `--offline` thì không gửi request nào:

```bash
npm run crawl -- --since 2026-11-23 --sample random --seed 42 --limit 200 --max-per-company 5 --with-companies --offline
npm run load && npm run export && npm run preview
```

## Chạy định kỳ hằng ngày

`npm run daily` tương đương:

```bash
npm run crawl -- --today --with-companies && npm run load && npm run export && npm run preview
```

Các lệnh nối bằng `&&`, nên nếu crawl dừng vì nghi bị chặn (mã thoát 2) hoặc load có dòng lỗi (mã thoát 1) thì các bước sau không chạy. Dữ liệu cũ trong database được giữ nguyên.

**Ví dụ cron (macOS/Linux):** chạy 6h30 sáng mỗi ngày, ghi log theo ngày.

```cron
30 6 * * * cd /đường/dẫn/vnejob-crawler && PATH=/usr/local/bin:/opt/homebrew/bin:$PATH npm run daily >> data/reports/daily-$(date +\%F).log 2>&1
```

Lưu ý:

- **PATH:** cron không nạp PATH của shell. Thay bằng thư mục chứa `node`/`npm` trên máy bạn (lấy bằng `dirname $(which npm)`).
- **Docker:** Docker Desktop phải đang chạy. Container có `restart: unless-stopped`, nên tự bật lại khi Docker khởi động.
- **Số request:** mặc định tối đa 500 request mỗi lần, khoảng 20–25 phút ở tốc độ 2–3 giây/request. Nếu sitemap trong ngày có nhiều tin hơn, tăng giới hạn bằng `npm run crawl -- --today --with-companies --max-requests 1500`. Không nên giảm khoảng cách giữa các request.
- **Theo dõi:**
  - Kiểm tra mã thoát và file `data/reports/crawl-*.json` (trường `stopReason`, `blocked`).
  - Nếu thấy `stopReason: "blocked"`: dừng lịch chạy, mở thử trang bằng trình duyệt, rồi báo lại trước khi chạy tiếp.
- **Dung lượng:** cache HTML tăng dần theo thời gian. Có thể xóa định kỳ các file `.html.gz` cũ trong `data/raw/` mà không ảnh hưởng database.

## Cấu trúc thư mục

```
src/
  careerviet/   sitemap, fetcher (robots, giới hạn tốc độ, retry, phát hiện bị chặn), cache, parser, crawl
  normalize/    lương, kinh nghiệm, ngày giờ VN, địa điểm, làm sạch HTML, ẩn SĐT/email, hash
  db/           kết nối (chỉ vnejob_crawler_demo), migrate, load (upsert), migrations/*.sql
  export/       đọc dataset, CSV, preview.html
  adapters/     README cho bước tích hợp VnEJob (chưa có code)
  cli.ts        các lệnh crawl / migrate / load / export / preview
test/           test và fixtures (trang CareerViet đã lưu)
docs/           khảo sát CareerViet (selector, quyết định đã chốt)
data/           (gitignore) raw/ cache HTML, out/ NDJSON, exports/ CSV, reports/ báo cáo + preview.html
```

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `Không kết nối được PostgreSQL (…:***@127.0.0.1:5435/…)` | Chạy `npm run db:up`. Kiểm tra Docker Desktop đang chạy và `docker ps` có `vnejob-crawler-demo-pg`. |
| `port is already allocated` khi `db:up` | Cổng đã bị chương trình khác dùng (vd Postgres.app dùng 5432/5433). Đổi `POSTGRES_PORT` và cổng trong `DATABASE_URL`, rồi chạy lại `db:up`. |
| `password authentication failed` sau khi đổi mật khẩu | Mật khẩu chỉ được áp dụng khi volume được tạo lần đầu. Cách sửa: đổi lại mật khẩu cũ, hoặc xóa volume bằng `docker compose down -v` (**mất dữ liệu staging**), rồi `db:up` và `db:migrate`. |
| Crawl dừng với mã 2 (nghi bị chặn) | Xem `data/reports/suspect-*.html` và báo cáo crawl. Không chạy lại ngay, không giảm thời gian chờ. |
| `Migration … đã bị sửa` | Không sửa file migration đã chạy; tạo file mới `002_….sql`. |
