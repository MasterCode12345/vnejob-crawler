# Khảo sát nguồn bổ sung mã số thuế, lĩnh vực, năm thành lập

Ngày 31/12/2026, chạy từ máy cá nhân với User-Agent khai thật của crawler. Staging có 236 công ty lấy từ CareerViet.

**Kết luận: chưa có nguồn tự động nào điền được mã số thuế (MST) cho phần lớn công ty.** TopCV và Vieclam24h chặn truy cập tự động. Website của chính công ty thì ít khi ghi MST.

## 1. TopCV và Vieclam24h: không dùng

| Nguồn | robots.txt | Thực tế |
|---|---|---|
| TopCV | Cho phép `/cong-ty` | Sitemap và trang danh sách công ty đều trả 403, trang chặn của Cloudflare. Dừng sau 3 request |
| Vieclam24h | Cho phép trang công ty | Tải được sitemap; 3/3 trang công ty trả 403 |

- Quyết định: bỏ cả hai nguồn, không tìm cách vượt chặn (giả làm trình duyệt, đổi địa chỉ mạng...).
- Sitemap Vieclam24h nằm ở máy chủ phụ `cdn1.vieclam24h.vn`, nơi robots.txt cũng trả 403. Không dùng lại máy chủ này.
- Trang công ty của TopCV có ô "Mã số thuế" cho một phần công ty. Muốn dùng nguồn này thì VNeJOB cần liên hệ TopCV để xin quyền truy cập hoặc API.
- VietnamWorks không hiển thị MST nên không khảo sát thêm.

## 2. Website của chính công ty: tỉ lệ thấp

177/236 công ty (75%) có website. Mẫu 30 công ty chọn ngẫu nhiên theo nhóm quy mô: 9 nhỏ, 9 vừa, 8 lớn, 4 không rõ. Mẫu đã loại công ty "Cá nhân" và website dùng chung. Mỗi công ty chỉ đọc trang chủ và tối đa một trang liên hệ/giới thiệu.

| | Số công ty |
|---|---|
| Đã thử | 30 |
| Đọc được trang chủ | 24 |
| Không vào được (403, lỗi máy chủ, lỗi chứng chỉ, từ chối kết nối) | 6 |
| Có MST trên trang đã đọc | 3 |
| **Đủ mọi điều kiện để điền tự động** | **1** |

Trong 24 công ty đọc được, 2 trang chủ gần như không có chữ khi không chạy JavaScript. 4 công ty chưa được đọc trang liên hệ/giới thiệu vì đã hết 80 request, nên con số 3 có thể thấp hơn thực tế.

| Công ty | Trên website | Kết quả |
|---|---|---|
| Hóa Mỹ Phẩm Mỹ Hảo | `MST 0306371001`, cùng khối với tên pháp lý | Đạt |
| Thực phẩm Cholimex | `0304475742`, cùng khối với tên pháp lý, nhưng nhãn là "Số giấy chứng nhận đăng ký doanh nghiệp" | Không đạt vì nhãn ngoài danh sách. Sẽ đạt nếu thêm nhãn này |
| Viet C.A.D | `0301706021` và `0301706021-001` (chi nhánh), không có tên pháp lý | Không đạt |

- Cả ba MST gốc đều đúng chữ số kiểm tra. Chưa đối chiếu với cơ quan đăng ký kinh doanh.
- Không thấy trường hợp điền nhầm, nhưng một trường hợp đạt là quá ít để kết luận về độ chính xác.
- Rủi ro có thật: website của Dược phẩm FPT Long Châu chỉ ghi tên "Công ty Cổ phần Bán lẻ Kỹ thuật số FPT". Nếu trang đó có MST thì sẽ là MST của công ty khác. Điều kiện khớp tên pháp lý chặn được trường hợp này.

Chi phí đo được, tính cả robots.txt, chuyển hướng và khoảng cách 2–3 giây/request:

| | Request/công ty | Giây/công ty |
|---|---|---|
| Trung bình cả 30 công ty | 2,7 | 4,3 |
| Công ty đọc đủ hai trang (14) | 3,6 | 5,6 |
| Nhiều nhất | 6 | 11,6 |

## 3. Dữ liệu CareerViet đã có

| Trường | Có thể điền | Quyết định |
|---|---|---|
| MST | 2/236 công ty tự ghi trong phần giới thiệu (KOTITI, AUSSCO) | Điền khi đủ điều kiện chặt, xem [`mapping-vnejob.md` mục 6.5](mapping-vnejob.md#65-lĩnh-vực-và-mã-số-thuế) |
| Lĩnh vực | 57/236 công ty có một ngành xuất hiện nhiều nhất. 179 công ty bị hòa, đa số chỉ có 1 tin trong staging. Tool Crawl lấy tới 10 tin mỗi công ty nên có thể cao hơn | Điền ngành xuất hiện nhiều nhất, có trong ít nhất 2 tin, không tính ngành chỉ nói về vị trí; hòa hoặc là công ty tuyển dụng hộ thì để trống |
| Năm thành lập | Tối đa 70/236 có câu nói về năm thành lập | Để trống, vì dễ nhầm năm của tập đoàn mẹ (vd TECO 1956, LOTTE 1948) |

## 4. Hướng có thể chọn cho MST của các công ty còn lại

Đã quyết định không lấy MST từ website công ty: tỉ lệ quá thấp so với thời gian và số request tốn thêm.

1. Để trống khi crawl; quản trị viên hoặc doanh nghiệp tự điền trên VNeJOB.
2. Xin TopCV quyền truy cập hoặc API.
3. Mua dữ liệu doanh nghiệp từ một nhà cung cấp có quyền phân phối.
