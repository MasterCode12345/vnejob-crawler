# Khảo sát: tìm mã số thuế bằng tìm kiếm trên mạng

Ngày 31/12/2026. Thử với 30 công ty trong staging. Mỗi công ty tìm một lần với truy vấn `<tên công ty> mã số thuế`, chỉ đọc kết quả tìm kiếm, không mở trang tra cứu MST nào. Từng MST ứng viên được kiểm qua API của VietQR. Không ghi gì vào staging.

**Kết luận: làm được, nhưng chỉ điền được khoảng một nửa.** 14/30 công ty có MST đạt, 6 không chắc, 10 không tìm thấy. Chưa thấy trường hợp nào điền nhầm. Bước kiểm tra bằng API là bắt buộc: nếu chỉ tin kết quả tìm kiếm thì có ít nhất 3 công ty dễ bị điền sai hoặc điền bừa (mục 3).

## 1. Tổng hợp

| Nhóm | Số công ty | Đạt | Không chắc | Không tìm thấy |
|---|---|---|---|---|
| Tên pháp lý đầy đủ | 15 | 6 | 2 | 7 |
| Chỉ có tên thương hiệu | 10 | 4 | 3 | 3 |
| Công ty lớn | 5 | 4 | 1 | 0 |
| **Tổng** | **30** | **14 (47%)** | **6 (20%)** | **10 (33%)** |

Con số 14 là khi **đọc tay** cả tên lẫn địa chỉ. Khi để máy tự xét, kết quả thấp hơn:

| Cách xét | Đạt |
|---|---|
| Hàm so tên và so tỉnh hiện có của dự án | 3/30 |
| Nới quy tắc: hiểu "TMCP", bỏ loại hình khi công ty chỉ ghi tên thương hiệu, nhận địa chỉ có nhiều tỉnh | 10/30 |
| Đọc tay | 14/30 |

- 10 công ty của quy tắc nới đều nằm trong 14 công ty đọc tay. Quy tắc này được chỉnh trên chính mẫu đang xét, nên khi chạy thật có thể kém hơn.
- 4 công ty còn lại: 3 công ty không ghi tỉnh trong địa chỉ trên CareerViet (Kim Cương, K&G, TÜV SÜD), 1 công ty viết tên khác thứ tự từ (Viet C.A.D).

**Số lần gọi:** trung bình mỗi công ty 1 lần tìm kiếm và 2,4 lần kiểm MST. Tổng cộng 74 request tới VietQR (giới hạn đặt ra là 100), gồm 71 cho 30 công ty, 2 để đối chứng và 1 gọi thử.

**Thời gian:** VietQR trả lời trong 0,2 giây, nhưng chỉ cho 5 request/phút nên phải giãn 13 giây, tức khoảng 30 giây mỗi công ty. Thời gian tìm kiếm không đo riêng được vì các truy vấn chạy song song.

## 2. Bảng 30 công ty

"Mã khác" là mã của công ty có tên khác hẳn, đã kiểm và loại.

### Tên pháp lý đầy đủ

| Công ty | MST ứng viên | MST đạt | Lý do |
|---|---|---|---|
| Vua Nệm | 0107968516, 0317686155 | **0107968516** | Trùng tên, Hà Nội là một trong hai địa chỉ của công ty. Mã kia là "CTCP Đầu tư Vua Nệm" ở TP.HCM, công ty khác |
| Truyền thông Kim Cương | 0102049163 | **0102049163** | Trùng tên, cùng cụm công nghiệp Lai Xá |
| Đầu tư K&G Việt Nam | 0105911105, 0109876028 | **0105911105** | Trùng tên, cùng tòa nhà. Mã kia là K&G Holding, cùng địa chỉ nhưng khác pháp nhân |
| Thực phẩm Cholimex | 0304475742 | **0304475742** | Trùng tên và địa chỉ |
| Hóa Mỹ Phẩm Mỹ Hảo | 0306371001, 1 mã khác | **0306371001** | Trùng tên và địa chỉ |
| Viet C.A.D | 0301706021 | **0301706021** | Cùng địa chỉ. Tên chỉ khác thứ tự từ |
| Giáo Dục Đại Dương | 0104750871, 4 mã khác | Không chắc | Cùng địa chỉ, nhưng tên hiện tại là "CTCP Vươn Cao Tiếng Anh Việt Nam" |
| Hasaki Vietnam | 0313421461, 3 mã khác | Không chắc | Là "Công ty **TNHH** Hasaki", khác loại hình và địa chỉ |
| VITECCONS | Không có | Không thấy | Chỉ ra các công ty tên na ná |
| Vĩnh Quang | 0004359062, 1 mã khác | Không thấy | Mã của kho chi nhánh, sai số kiểm tra |
| Sheh Fung Screws Việt Nam | 3 mã khác | Không thấy | |
| AUSSCO Việt Nam | 9 mã khác | Không thấy | MST thật đã biết từ trước, tìm kiếm không ra |
| KOTITI Việt Nam | 4 mã khác | Không thấy | Như trên. CareerViet và cơ quan thuế ghi tên là "K O T I T I", còn truy vấn đã viết liền |
| Phòng thử nghiệm Phúc Gia | 6 mã khác | Không thấy | |
| POSCO - Việt Nam | 0200126916, 3501620257 | Không thấy | Đều là công ty POSCO khác |

### Chỉ có tên thương hiệu

| Công ty | MST ứng viên | MST đạt | Lý do |
|---|---|---|---|
| Koei Tecmo Software Vietnam | 0104193042 | **0104193042** | Khớp tên và địa chỉ. Suy từ mã chi nhánh |
| ILA Việt Nam | 0302145410, 1 mã khác | **0302145410** | Khớp tên và tỉnh, khác số nhà. Suy từ mã chi nhánh |
| TÜV SÜD Vietnam | 0305391686 | **0305391686** | Khớp tên, cùng đường 19/5A, KCN Tân Bình |
| Sonion Vietnam | 0304155005, 2 mã khác | **0304155005** | Khớp tên và địa chỉ |
| HYOSUNG & HS HYOSUNG | 3603277021, 3600890952, 1 mã chi nhánh | Không chắc | Hai pháp nhân cùng khu công nghiệp, trang tuyển dụng dùng chung |
| IMG Huế | 0305358181, 2 mã khác | Không chắc | CTCP Đầu tư IMG ở cùng tòa nhà, nhưng không rõ "IMG Huế" có phải pháp nhân này. Loại hình trên CareerViet là "Cá nhân", theo quy tắc cũ thì không điền |
| Alphanam Group | 0106338261, 2 mã khác | Không chắc | CTCP Alphanam đăng ký ở Hưng Yên, công ty ghi địa chỉ Hà Nội |
| NANOCO GROUP | 4 mã | Không thấy | Hai công ty Nanoco ở Khánh Hòa và Nghệ An, không có công ty ở TP.HCM |
| Vietnam Evasion | Không có | Không thấy | Kết quả toàn về tội trốn thuế (tax evasion) |
| Ashton Furniture | Không có | Không thấy | |

### Công ty lớn

| Công ty | MST ứng viên | MST đạt | Lý do |
|---|---|---|---|
| Ngân hàng TMCP Quân Đội | 0100283873 | **0100283873** | Khớp tên và địa chỉ |
| HDBank | 0300608092 | **0300608092** | Khớp tên và tỉnh, khác số nhà |
| VPBank | 0100233583 | **0100233583** | Khớp tên và địa chỉ |
| Tập đoàn Đèo Cả | 0313365915 | **0313365915** | Trùng tên và địa chỉ |
| Tập đoàn Tân Á Đại Thành | 0108623987, 0102232458, 2 mã khác | Không chắc | Hai công ty cùng tên thương hiệu, cùng số 124 Tôn Đức Thắng, đều đang hoạt động |

## 3. Có điền nhầm không?

**Chưa thấy trong 14 mã đạt.**

- 11/14 mã khớp cả tên lẫn tòa nhà, đường hoặc khu công nghiệp.
- 3 mã chỉ khớp tên và tỉnh: Vua Nệm, ILA, HDBank. Nên xem lại 3 mã này nếu muốn chắc hoàn toàn.
- Có 5 công ty đã biết MST từ trước. Tìm kiếm ra đúng 3 (Cholimex, Mỹ Hảo, Viet C.A.D), không ra 2 (AUSSCO, KOTITI), không sai công ty nào.

**Những chỗ suýt nhầm**, là lý do không được bỏ bước kiểm tra:

- **Đổi tên:** kết quả tìm kiếm khẳng định 0104750871 là Giáo Dục Đại Dương, còn dữ liệu thuế cho thấy pháp nhân này đã đổi tên.
- **Nhiều pháp nhân cùng thương hiệu:** với Tân Á Đại Thành và Hyosung, kết quả tìm kiếm nêu một mã như đáp án chính, trong khi có hai công ty cùng phù hợp.
- **Tên gần giống:** Hasaki, Vua Nệm và K&G đều có công ty khác tên rất giống. So tên kiểu "gần đúng" sẽ điền nhầm.

**Giới hạn của lần thử:** mẫu nhỏ và do chọn tay, nên 47% chỉ là ước lượng thô. Công cụ tìm kiếm dùng ở đây không phải dịch vụ sẽ mua, nên cần thử lại với dịch vụ thật.

## 4. API tìm kiếm

Giá lấy từ trang chính thức của từng hãng ngày 31/12/2026, chưa gồm thuế.

| Dịch vụ | Miễn phí | Giá | 1.000 lượt tìm/tháng | Điều khoản đáng chú ý |
|---|---|---|---|---|
| **Serper** (kết quả Google) | 2.500 lượt đầu | 50 USD cho 50.000 lượt, dùng trong 6 tháng | Khoảng 8 USD, vì gói hết hạn sau 6 tháng | Không thấy điều khoản cấm lưu kết quả. Là bên thứ ba lấy dữ liệu từ Google, không liên kết với Google |
| Brave Search API | 5 USD mỗi tháng | 5 USD/1.000 lượt | 0 USD, vừa hết phần miễn phí | **Cấm lưu hoặc dựng cơ sở dữ liệu từ kết quả**, trừ khi mua gói riêng |
| Tavily | 1.000 lượt mỗi tháng | 0,008 USD/lượt | 0 USD, vừa hết phần miễn phí | Chỉ dùng cho nội bộ doanh nghiệp. Với các tính năng AI, hãng được dùng nội dung gửi lên để huấn luyện |
| SerpApi (kết quả Google) | 250 lượt mỗi tháng | 25 USD/tháng cho 1.000 lượt | 25 USD | Chưa đọc hết điều khoản |
| Google Custom Search | | | Không dùng được | Không nhận khách mới, ngừng từ 01/01/2027 |

**Đề xuất: Serper**, vì rẻ, không thấy điều khoản cấm lưu, và 2.500 lượt miễn phí đủ để thử lại. Phương án dự phòng là Tavily. Nên để người phụ trách pháp lý xem điều khoản trước khi mua.

## 5. API kiểm tra MST

**API vừa dùng không dùng tiếp được.** Casso thông báo ngắt hoàn toàn `api.vietqr.io/v2/business` vào 31/12/2026, tức đúng ngày khảo sát. Chưa tìm thấy văn bản điều khoản nào về việc lưu trữ hay dùng thương mại dữ liệu này.

| Dịch vụ | Miễn phí | Giá | Ghi chú |
|---|---|---|---|
| **Casso Open Platform** (thay thế API cũ) | 1.000 lượt (cá nhân) hoặc 5.000 lượt (doanh nghiệp), đã xác thực, chỉ một lần | 1.000.000đ cho 20.000 token/năm; 3.500.000đ cho 100.000 token/năm | Có trạng thái hoạt động và ngành nghề chính. Tối đa 300 request/phút |
| dulieuphapluat.vn | Gói miễn phí không tra được MST | 199.000đ/tháng cho 20.000 lượt, chưa VAT | Không tìm được theo tên |
| Pay2S, TConnect, Xinvoice | | Không thấy bảng giá | Chưa xem xét kỹ |

**Đề xuất: Casso.** Dữ liệu cùng loại với API vừa thử, và ngành nghề chính có thể giúp điền thêm cột lĩnh vực. Cần hỏi Casso hai điều trước khi mua: mỗi lần tra tốn mấy token, và có được lưu kết quả vào VNeJOB không.

## 6. Chi phí cho 1.000 công ty mỗi tháng

| Khoản | Số lượt mỗi tháng | Chi phí |
|---|---|---|
| Tìm kiếm (Serper) | 1.000 | Khoảng 8 USD/tháng |
| Kiểm MST (Casso) | 1.500 đến 2.400 | 1.000.000đ đến 3.500.000đ/năm |

- Giả định mỗi lần tra MST tốn 1 token. Với 2.400 lượt/tháng (28.800/năm) phải mua gói 3.500.000đ. Nếu loại sớm các mã có tên khác hẳn, còn dưới khoảng 1.600 lượt/tháng thì gói 1.000.000đ là đủ.
- Phần miễn phí 5.000 lượt của Casso đủ cho khoảng 2 đến 3 tháng đầu.
- Số MST điền được: khoảng 330 công ty nếu máy tự xét như quy tắc nới (10/30), tối đa khoảng 470 nếu có người duyệt thêm.

## 7. Cách gắn vào module Tool Crawl

- **Bật/tắt:** thêm tùy chọn `taxCodeSearch`, **mặc định tắt**. Thiếu một trong các key thì tự tắt và ghi lý do vào `message`, không làm hỏng lần crawl.
- **Key:** đặt bằng `wrangler secret put` (vd `SERPER_API_KEY`, `CASSO_APP_ID`, `CASSO_APP_SECRET`) rồi truyền vào qua `env`. Không ghi vào code, `cursor`, `errors` hay log.
- **Khi nào chạy:** chỉ với công ty mới nhập, chưa có MST và loại hình khác "Cá nhân". Mỗi công ty tìm một lần để không trả tiền lặp lại.
- **Giới hạn:** có số lượt tối đa cho mỗi lần chạy (vd 50). Hết hạn mức hoặc bị từ chối thì dừng phần này, tin vẫn nhập bình thường.
- **Điều kiện điền:** giữ nguyên các điều kiện của lần thử này. Có hai ứng viên phù hợp, khác tỉnh, thiếu tỉnh hoặc khác tên thì để trống.
- **Công ty không chắc:** trả về danh sách trong kết quả để người quản trị tự chọn, không tự điền.
- **Thời gian:** ước tính thêm vài giây mỗi công ty, cần đo lại với API thật.

## 8. Việc cần quyết định

1. Có làm tiếp không, khi máy chỉ tự điền được khoảng một phần ba số công ty.
2. Ai đăng ký tài khoản Serper và Casso. Nên đăng ký Casso bằng tài khoản doanh nghiệp để có 5.000 lượt miễn phí.
3. Nếu làm: thử lại chính 30 công ty này bằng API thật trước khi viết vào module.

## Nguồn

- Tìm kiếm: [Serper](https://serper.dev/), [điều khoản Serper](https://serper.dev/terms), [giá Brave](https://api-dashboard.search.brave.com/documentation/pricing), [điều khoản Brave](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service), [giá Tavily](https://docs.tavily.com/documentation/api-credits), [điều khoản Tavily](https://www.tavily.com/terms), [giá SerpApi](https://serpapi.com/pricing), [Google Custom Search](https://developers.google.com/custom-search/v1/overview)
- Kiểm tra MST: [Casso](https://open.casso.vn/api-tra-cuu-mst), [thông báo ngừng API cũ](https://open.casso.vn/so-sanh-casso-open-platform-vietqr-io.md), [dulieuphapluat.vn](https://dulieuphapluat.vn/api-du-lieu/tra-cuu-ma-so-thue.html)
