# Tích hợp module crawl CareerViet vào trang Tool Crawl

Module nhận tham số của trang Tool Crawl, lấy doanh nghiệp **và tin đang tuyển của họ** từ CareerViet, rồi ghi thẳng vào D1. Module chạy độc lập: không cần cài thêm gói npm, không cần bật `nodejs_compat`.

## 1. Cài đặt

Chép hai file trong [`integrations/vnejob-worker/`](../integrations/vnejob-worker/) vào dự án, để cạnh nhau:

- `careerviet-crawler.mjs`: toàn bộ module (khoảng 500 KB).
- `careerviet-crawler.d.mts`: khai báo kiểu TypeScript.

Cần **Workers Paid**: đọc HTML tốn nhiều CPU hơn mức 10 ms mỗi lần gọi của gói Free.

Module đọc và ghi các bảng có sẵn: `imported_companies`, `employer_jobs`, `imported_job_sources`; đọc tên và website trong `employer_profiles`. Không cần tạo bảng hay thêm cột.

## 2. Cách chính: chạy trọn trong một lần gọi

```ts
import { runCareerVietCrawl } from './careerviet-crawler.mjs';

const result = await runCareerVietCrawl(
  { startPage: 1, pageCount: 1, maxCompanies: 10, updateExisting: false },
  { db: env.DB },
);
```

Trang admin gọi API và chờ kết quả như hiện nay. **Phải giữ tab mở tới khi xong**: đóng tab thì Cloudflare có thể hủy lần chạy. Phần đã ghi vẫn còn, và chạy lại cùng tham số sẽ nhập nốt phần thiếu mà không tạo trùng.

Module chỉ gửi 1 request mỗi 2–3 giây nên thời gian phụ thuộc số tin:

| Số doanh nghiệp | Thường gặp | Lâu nhất (công ty nào cũng đủ 10 tin mới) |
|---|---|---|
| 5 | 1,5 phút | 2,5 phút |
| 10 | 3 phút | 5 phút |
| 20 | 6 phút | 10 phút |
| 50 | 15 phút | 25 phút |

Cột "Thường gặp" suy từ hai lần chạy thử thật ngày 28/12/2026, mỗi lần 5 doanh nghiệp. Chưa tính thời gian thử lại khi mạng lỗi.

### Tham số

| Tham số | Ý nghĩa |
|---|---|
| `startPage` | Trang bắt đầu trong [danh sách việc làm CareerViet](https://careerviet.vn/viec-lam/tat-ca-viec-lam-vi.html), tin mới cập nhật đứng đầu. Mỗi trang 50 tin, khoảng 35 công ty |
| `pageCount` | Số trang quét |
| `maxCompanies` | Số doanh nghiệp tối đa phải xử lý. Công ty đã có và không có tin mới thì bỏ qua, không tính vào đây |
| `updateExisting` | Ô "Cập nhật dữ liệu đã có". Bật: điền các cột đang trống của công ty đã có và gia hạn tin |

Bấm chạy lại cùng một trang sẽ chuyển sang các công ty tiếp theo trong trang đó. Khi đã xét hết, `message` nhắc chọn trang khác.

### Kết quả

Tên trường trùng tên cột của `crawler_runs`, nên có thể ghi thẳng vào lịch sử:

| Trường | Ý nghĩa |
|---|---|
| `id`, `source`, `start_page`, `page_count`, `limit_count`, `created_at`, `finished_at` | Thông tin lần chạy |
| `status` | `completed` hoặc `failed` |
| `scanned` | Số công ty đã xét, bằng `inserted + updated + duplicates + failed` |
| `inserted`, `updated`, `duplicates`, `failed` | Công ty mới, được điền thêm, đã có, lỗi |
| `message` | Câu tóm tắt để hiển thị, gồm cả số tin |
| `jobsInserted`, `jobsUpdated`, `jobsSkipped`, `jobsFailed` | Tin mới, được gia hạn, bỏ qua, lỗi. `crawler_runs` không có cột cho phần này |
| `industryFilled`, `taxCodeFilled` | Số công ty được điền lĩnh vực, mã số thuế. `crawler_runs` không có cột cho phần này |
| `stopReason` | `null`: chạy xong. `blocked`: nghi bị CareerViet chặn. `error`: dừng vì lỗi khác |
| `errors` | Danh sách `{ scope, ref, reason }`, tối đa 100 dòng |
| `requests` | Số request đã gửi |

Lỗi khi crawl nằm trong kết quả. Hàm chỉ ném lỗi khi tham số sai (`CrawlParamError`), khi đang có lượt chạy khác (`CrawlBusyError`, chỉ với `logRun`), hoặc khi không ghi được `crawler_runs`.

### Lịch sử chạy

Mặc định module **không** ghi `crawler_runs`, để không trùng với phần trang Tool Crawl tự ghi. Muốn module tự ghi thì truyền `{ logRun: true }` ở tham số thứ ba; khi đó hai lượt không chạy cùng lúc được. Lượt bị ngắt giữa chừng sẽ khóa trong 15 phút (`runLockMs`).

## 3. Lưu logo vào kho của VNeJOB (không bắt buộc)

```ts
await runCareerVietCrawl(params, { db: env.DB, storage: env.STORAGE }, {
  logoPublicBaseUrl: 'https://cdn.vnejob.example', // địa chỉ công khai của kho
});
```

- Logo lưu ở `imported-companies/careerviet/{mã công ty}.{png|jpg|gif|webp}`; cột `logo_url` là địa chỉ đầy đủ.
- Thiếu `storage` hoặc `logoPublicBaseUrl` thì `logo_url` giữ link ảnh của CareerViet.
- Không nhận SVG, vì file SVG có thể chứa script.

## 4. Cách phụ: chạy theo lô

Dùng khi cách chính bị ngắt hoặc hết thời gian. Mỗi lần gọi chạy khoảng 25 giây; trang admin gọi tiếp cho tới khi `done`.

```ts
// Phía Worker
const first = await startRun(params, deps, options);          // chưa gửi request nào
const next = await stepRun(first.cursor, deps, options);      // { done, cursor, result }

// Phía trang admin (đường dẫn theo example.ts)
let s = await post('/api/admin/crawler/careerviet/start', params);
while (!s.done) {
  s = await post('/api/admin/crawler/careerviet/step', { cursor: s.cursor });
  hienTienDo(s.result.message);
}
```

`cursor` chứa toàn bộ trạng thái, gửi lại nguyên văn. Truyền cùng `options` cho mọi lần gọi. Hai lô của cùng một lần chạy phải nối tiếp nhau, không gọi song song.

## 5. Handler ví dụ

[`example.ts`](../integrations/vnejob-worker/example.ts) có cả hai cách:

| API | Body | Trả về |
|---|---|---|
| `POST /api/admin/crawler/careerviet/run` | tham số ở mục 2 | kết quả |
| `POST /api/admin/crawler/careerviet/start` | tham số ở mục 2 | `{ done, cursor, result }` |
| `POST /api/admin/crawler/careerviet/step` | `{ cursor }` | `{ done, cursor, result }` |

| Mã | Khi nào |
|---|---|
| 400 | Tham số hoặc cursor sai |
| 403 | Không có quyền |
| 409 | Đang có lượt chạy khác |
| 500 | Dừng vì lỗi; body vẫn có kết quả phần đã chạy |
| 502 | Nghi bị CareerViet chặn; body vẫn có kết quả phần đã chạy |

**Phải thay hàm `isAdmin`** bằng cách kiểm tra quyền của bạn; mặc định nó từ chối mọi yêu cầu. Ví dụ bật `logRun: true` để minh họa; bỏ dòng đó nếu trang Tool Crawl đã tự ghi lịch sử.

## 6. Quy tắc xử lý

**Công ty trùng**
- So theo mã công ty CareerViet trong URL nguồn, rồi tên chuẩn hóa, rồi website, với mọi công ty đã có trong `imported_companies`.
- Hai công ty có mã CareerViet khác nhau không bị gộp chỉ vì trùng website (vd Vinhomes và Vincons dùng chung `vinhomes.vn`). Website dùng chung như Facebook không dùng để so.
- Công ty đã có mà có tin mới: vẫn nhập tin, gắn vào bản ghi cũ.
- Trùng tên hoặc website với nhà tuyển dụng đã đăng ký (`employer_profiles`): không nhập công ty lẫn tin, ghi lý do vào `errors` và `message`.

**Cập nhật** (`updateExisting = true`)
- Chỉ điền `address`, `province`, `website`, `company_type`, `company_size`, `logo_url`, `description`, `industry`, `tax_code` khi đang trống. Giá trị có sẵn, kể cả mặc định như "Công ty TNHH", được giữ nguyên.
- CareerViet gia hạn tin: chỉ đổi `deadline` và `updated_at`.
- Công ty mà CareerViet cũng không có thông tin (vd không ghi website) sẽ được thử lại ở mỗi lần bật cập nhật, sau các công ty có tin mới.

**Lĩnh vực và mã số thuế** (`enrich`, mặc định bật, không tốn thêm request)
- `industry`: ngành xuất hiện trong nhiều tin nhất, tính trên các tin của công ty được tải trong lần chạy. Ngành này phải có trong ít nhất 2 tin và nhiều hơn hẳn ngành thứ hai; không thì để trống.
  - Công ty tuyển dụng hộ hoặc cung ứng nhân sự (tên chứa từ khóa trong `staffingKeywords` của [`value-maps.json`](../src/adapters/vnejob/value-maps.json), vd "headhunter", "nhân sự", "HR") luôn để trống, vì tin của họ là tuyển cho khách hàng.
  - Không tính các ngành chỉ nói về vị trí đang tuyển (`functionOnlyIndustries` trong cùng file, vd "Bán hàng / Kinh doanh", "Kế toán / Kiểm toán").
  - Đây là ngành CareerViet gắn cho **tin**, nên vẫn có thể lệch với ngành của công ty.
- `tax_code`: chỉ lấy khi công ty tự ghi trong phần giới thiệu trên CareerViet và đủ mọi điều kiện:
  - cả bài chỉ có đúng một mã, đứng ngay sau nhãn "Mã số thuế", "MST" hoặc "Mã số doanh nghiệp";
  - đúng 10 số hoặc 10 số-3 số, và đúng số kiểm tra;
  - tên pháp lý gần nhất đứng trước mã (nếu có) là tên công ty đó;
  - loại hình không phải "Cá nhân".
- Rất ít công ty tự ghi mã số thuế (2/236 trong dữ liệu thử), nên đa số để trống. Các nguồn khác đã khảo sát: [`khao-sat-bo-sung-mst.md`](khao-sat-bo-sung-mst.md).
- `founded_year` luôn để trống, vì năm ghi trong phần giới thiệu hay là năm của tập đoàn mẹ.
- Công ty đã có: chỉ điền khi `updateExisting = true` và cột đang trống. Công ty chỉ khớp nhờ trùng website thì không điền mã số thuế.
- Không có hàm chạy bù riêng cho dữ liệu cũ. Dữ liệu cũ được bổ sung dần, khi công ty được xử lý lại vì có tin mới hoặc còn thiếu thông tin khác. Riêng việc thiếu lĩnh vực hoặc mã số thuế không làm công ty bị tải lại, vì đa số công ty không có hai mục này và sẽ bị tải lại ở mọi lần chạy.
- Lĩnh vực được ghi sau khi tải xong tin của công ty. Lần chạy bị ngắt giữa chừng thì công ty đang xử lý có thể thiếu lĩnh vực.

**Tin**
- Mỗi công ty xét 10 tin mới nhất; tin cũ hơn không được lấy.
- Bỏ qua tin đã nhập (kể cả tin đã bị xóa trên VNeJOB), tin hết hạn, tin ẩn danh "Bảo mật" và tin không thuộc tỉnh/thành Việt Nam.
- Số điện thoại, email và tên người liên hệ trong nội dung được thay bằng `[đã ẩn]`. Tỉnh cũ đổi sang 34 tỉnh/thành mới.

**Với CareerViet**
- Tuân thủ robots.txt, 1 request mỗi 2–3 giây (không đặt nhanh hơn được).
- Dừng hẳn sau 3 lỗi liên tiếp, hoặc ngay khi trang danh sách bị từ chối.

## 7. Tùy chọn

Tham số thứ ba của `runCareerVietCrawl` và `startRun`, thứ ba của `stepRun`. Mọi mục đều có giá trị mặc định.

| Tùy chọn | Mặc định | Ý nghĩa |
|---|---|---|
| `maxJobsPerCompany` | `10` | Số tin mới nhất xét cho mỗi công ty |
| `enrich` | `true` | Điền lĩnh vực và mã số thuế, xem mục 6 |
| `logRun` | `false` | Tự ghi `crawler_runs` |
| `runSource` | `'careerviet'` | Cột `crawler_runs.source` |
| `runStatus` | `{ running: 'running', completed: 'completed', failed: 'failed' }` | Cột `crawler_runs.status` |
| `runLockMs` | `900000` | Thời gian một lượt "đang chạy" chặn lượt khác |
| `logoPublicBaseUrl`, `logoKeyPrefix` | không có, `'imported-companies/careerviet'` | Xem mục 3 |
| `stepBudgetMs` | `25000` | Thời gian mỗi lô |
| `minDelayMs`, `maxDelayMs` | `2000`, `3000` | Khoảng cách giữa hai request |
| `maxRetries`, `timeoutMs`, `blockThreshold` | `2`, `30000`, `3` | Thử lại, thời gian chờ, số lỗi liên tiếp thì dừng |
| `userAgent` | `'VnEJobDemoCrawler/0.1 …'` | Nên đổi thành tên của VNeJOB |
| `mapping.timeUnit` | `'ms'` | Đơn vị thời gian trong DB: `'ms'` hoặc `'s'` |
| `mapping.salaryUnit` | `'dong'` | `'dong'` hoặc `'trieu'` |
| `mapping.employerIdMode` | `'imported_company'` | `employer_id` = `imported_companies.id`; `'fixed'` dùng `mapping.fixedEmployerId` cho mọi tin |
| `mapping.jobStatus`, `mapping.companyStatus` | `'published'`, `'active'` | Cột `status` của tin và công ty |
| `mapping.applicationMethod` | `'VNeJOB'` | Cột `application_method` |
| `mapping.contentFormat` | `'html'` | `'text'` nếu trang hiển thị chữ thuần |

Bảng quy đổi cấp bậc, hình thức, học vấn, loại hình, từ khóa công ty tuyển dụng hộ và các ngành không tính vào lĩnh vực nằm trong [`value-maps.json`](../src/adapters/vnejob/value-maps.json); chi tiết từng cột ở [`mapping-vnejob.md`](mapping-vnejob.md). Sửa file này hoặc sửa `src/core` xong thì chạy `npm run build:toolcrawl` và chép lại hai file ở mục 1.

## 8. Lần chạy đầu tiên

Nên chạy `maxCompanies: 1` trước, rồi kiểm tra:

1. Tin hiện đúng tên công ty (đúng `employer_id`), đúng hạn nộp (`timeUnit`) và đúng lương (`salaryUnit`).
2. `stopReason` là `null`. Module mới chỉ được thử từ máy cá nhân, chưa thử từ máy chủ Cloudflare; nếu CareerViet từ chối địa chỉ của Cloudflare thì sẽ thấy `blocked`.

Hoàn tác toàn bộ dữ liệu do module tạo (sao lưu trước khi chạy):

```sql
DELETE FROM imported_job_sources WHERE job_id LIKE 'careerviet-job-%';
DELETE FROM employer_jobs WHERE id LIKE 'careerviet-job-%';
DELETE FROM imported_companies WHERE id LIKE 'careerviet-company-%'
  AND NOT EXISTS (SELECT 1 FROM employer_jobs j WHERE j.employer_id = imported_companies.id);
```

Các cột đã điền vào công ty có sẵn không được hoàn tác bằng các câu này.

## 9. Chạy thử trên máy

```bash
npm install
npm test                          # có test chạy handler ví dụ trong runtime Workers cục bộ
npm run demo:toolcrawl -- 1 1 5   # CareerViet thật, D1 và R2 giả lập; kết quả ở data/toolcrawl-demo.json
```
