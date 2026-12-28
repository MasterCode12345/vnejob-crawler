# Báo cáo ghép doanh nghiệp ↔ tin tuyển dụng

Tạo lúc 2026-12-28T03:36:57.230Z. Hạn nộp được xét theo ngày 2026-12-28 (giờ Việt Nam).

**Đây là bản mẫu:** 20 tin lấy rải đều trong 223 tin đủ điều kiện.

## Tổng quan

| Chỉ số | Số lượng |
|---|---|
| Tin trong staging | 291 |
| Công ty trong staging | 236 |
| Tin bỏ qua | 68 |
| Tin đủ điều kiện | 223 |
| **Tin xuất ra** (`employer_jobs`) | 20 |
| **Công ty xuất ra** (`imported_companies`) | 20 |
| Link nguồn (`imported_job_sources`) | 20 |

Chỉ xuất công ty có ít nhất một tin được xuất.

## Tin bỏ qua

| Lý do | Số tin |
|---|---|
| Không có công ty (CareerViet ẩn tên nhà tuyển dụng); không tạo công ty giả | 3 |
| Công ty ẩn danh tên "Bảo mật"; không tạo công ty giả | 1 |
| Đã hết hạn nộp tính đến ngày export | 62 |
| Không có hạn nộp (cột deadline bắt buộc) | 0 |
| Không quy đổi được địa điểm sang tỉnh/thành (cột province bắt buộc) | 2 |

Mỗi tin chỉ tính vào một lý do, ưu tiên theo thứ tự trong bảng.

| Mã tin | Tiêu đề | Lý do | Chi tiết |
|---|---|---|---|
| 35C9155F | Marketing Country Coordinator & Social Media Specialist | Không quy đổi được địa điểm sang tỉnh/thành (cột province bắt buộc) | Toàn quốc |
| 35C90ECB | Phó Quản Lý Cửa Hàng Chuỗi Cửa Hàng Xe Đạp (HCM, Bình Dương, Vũng Tàu) | Không có công ty (CareerViet ẩn tên nhà tuyển dụng); không tạo công ty giả |  |
| 35C91624 | Senior Designer | Không quy đổi được địa điểm sang tỉnh/thành (cột province bắt buộc) | Khác |
| 35C90431 | Hiệu Trưởng Mầm Non (Preschool Principal) | Không có công ty (CareerViet ẩn tên nhà tuyển dụng); không tạo công ty giả |  |
| 35C8E6A2 | Trưởng Ban Thanh Tra Xây Dựng | Không có công ty (CareerViet ẩn tên nhà tuyển dụng); không tạo công ty giả |  |
| 35C8F7A1 | Nhân viên chăm sóc khách hàng | Công ty ẩn danh tên "Bảo mật"; không tạo công ty giả | Bảo mật (35AA5420) |

Mã các tin hết hạn: 35C8FBC2, 35C8EFC8, 35C8F46B, 35C87374, 35C8EA49, 35C8EA6B, 35C87617, 35C8E9BB, 35C8E9DE, 35C8E9B5, 35C8DD7A, 35C8DCA1, 35C8E504, 35C8EF19, 35C8EEE1, 35C8DAA4, 35C8E28E, 35C8D8B7, 35C8EB4A, 35C8D659, 35C8DF3C, 35C8D69B, 35C8F2B9, 35C88912, 35C889D9, 35C8D3F6, 35C8D410, 35C8C0F2, 35C8BEFC, 35C8EED9, 35C8E203, 35C8EC81, 35C8838F, 35C8839A, 35C70C14, 35C87F89, 35C87F7C, 35C87B56, 35C8B5E7, 35C8DD5B, 35C87A8D, 35C87A6B, 35C8784D, 35C878CB, 35C8D8D8, 35C8744E, 35C873C8, 35C8734B, 35C874B7, 35C87279, 35C86F35, 35C8A772, 35C86E3B, 35C86CA2, 35C86AA2, 35C86864, 35C8D5D8, 35C86794, 35C8612D, 35C8670D, 35C865C2, 35C8638D.

## Giá trị không quy đổi được

Không có. Mọi giá trị đều có trong bảng quy đổi.

## Nên xem lại

Không có.

## Giả định đang dùng (cần sếp xác nhận)

| Nội dung | Đang dùng | Sửa ở |
|---|---|---|
| employer_id | imported_companies.id của công ty đăng tin | VNEJOB_EMPLOYER_ID_MODE, VNEJOB_EMPLOYER_ID |
| Đơn vị thời gian | mili giây | VNEJOB_TIME_UNIT |
| Đơn vị lương VND | đồng/tháng | VNEJOB_SALARY_UNIT |
| Trạng thái tin | published | VNEJOB_JOB_STATUS |
| Trạng thái công ty | active | VNEJOB_COMPANY_STATUS |
| Cách ứng tuyển | VNeJOB | VNEJOB_APPLICATION_METHOD |
| Định dạng nội dung | HTML đã làm sạch | VNEJOB_CONTENT_FORMAT |
| Logo công ty | link ảnh của CareerViet | VNEJOB_LOGO_MODE |
| Cấp bậc, hình thức, học vấn, loại hình, loại lương | theo bảng quy đổi | src/adapters/vnejob/value-maps.json |
| Tên tỉnh/thành | 34 tỉnh/thành, tên ngắn (vd "Hồ Chí Minh") | src/adapters/vnejob/provinces.json |
| Cột id danh mục, seo_code | NULL | chưa có cấu hình, cần danh mục của VNeJOB |
| Dữ liệu CareerViet đã có sẵn trên VNeJOB | chưa có; nếu link gốc đã được nhập với id khác thì tin đó tự động bị bỏ qua khi nạp | — |

Giải thích từng giả định: `docs/mapping-vnejob.md`, mục 7.

## Số tin mỗi công ty

| Công ty | id | Số tin |
|---|---|---|
| ABBank- Ngân Hàng TMCP An Bình | careerviet-company-35A50C5D | 1 |
| Chi nhánh Công ty TNHH MTV BCA-Thăng Long tại TP.HCM | careerviet-company-35A7C8EB | 1 |
| CÔNG TY CỔ PHẦN CHỨNG KHOÁN ASEAN | careerviet-company-35A95F80 | 1 |
| CÔNG TY CỔ PHẦN CITICS | careerviet-company-35A86F6F | 1 |
| Công Ty Cổ Phần Đầu Tư K&G Việt Nam | careerviet-company-35A7FFF4 | 1 |
| Công Ty Cổ Phần Eurowindow | careerviet-company-35A69BE6 | 1 |
| Công Ty Cố Phẩn Every Half Bean | careerviet-company-35A9CE88 | 1 |
| Công ty cổ phần Nafoods Group | careerviet-company-35A83231 | 1 |
| Công ty Cổ phần Thực phẩm Vĩnh Tân | careerviet-company-35A78F1A | 1 |
| CÔNG TY CỔ PHẦN XÂY DỰNG CÔNG TRÌNH THÀNH MINH | careerviet-company-35A967EE | 1 |
| Công ty Cổ phần Xhome Cần Thơ | careerviet-company-35A9F860 | 1 |
| Công ty CP Phát Triển Hùng Hậu | careerviet-company-35A68D4C | 1 |
| CÔNG TY TNHH DẦU KHÍ TRẦN HỒNG QUÂN | careerviet-company-35AA3BEB | 1 |
| CÔNG TY TNHH MATSUMOTO TRADING VIỆT NAM | careerviet-company-35A9F763 | 1 |
| Công Ty TNHH Red Bull (Việt Nam) | careerviet-company-35A5C3B1 | 1 |
| CÔNG TY TNHH TALENT VIỆT | careerviet-company-35AA508C | 1 |
| CÔNG TY TNHH THIẾT BỊ CƠ ĐIỆN EPSEA (VIỆT NAM) | careerviet-company-35AA31A2 | 1 |
| Công ty TNHH TM DV Web Ideas | careerviet-company-35A9D28B | 1 |
| Mega Lifesciences (Vietnam) | careerviet-company-35A503A2 | 1 |
| Ngân hàng TMCP Việt Á – VietABank | careerviet-company-35A50067 | 1 |
