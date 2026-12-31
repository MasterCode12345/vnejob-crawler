# Khảo sát: tìm mã số thuế bằng tìm kiếm trên mạng

Ngày 31/12/2026. Thử với 30 công ty trong staging. Mỗi công ty tìm một lần với truy vấn `<tên công ty> mã số thuế`, chỉ đọc kết quả tìm kiếm, không mở trang tra cứu MST nào. Từng MST ứng viên được kiểm qua API của VietQR. Không ghi gì vào staging.

**Kết luận: làm được, nhưng chỉ điền được khoảng một nửa.** 14/30 công ty có MST đạt, 6 không chắc, 10 không tìm thấy. Chưa thấy trường hợp nào điền nhầm. Bước kiểm tra bằng API là bắt buộc: nếu chỉ tin kết quả tìm kiếm thì có ít nhất 3 công ty dễ bị điền sai hoặc điền bừa (mục 3).

**Đề xuất:**

- **Cách điền:** máy chỉ tự điền khi khớp cả tên và địa chỉ (10/30 công ty), 8 công ty nữa đưa vào danh sách gợi ý để admin duyệt (mục 8).
- **Nguồn dữ liệu:** thử trước dịch vụ tìm thẳng theo tên doanh nghiệp là doanhnghiep.vn (hướng B, mục 7), với điều kiện họ đồng ý bằng văn bản cho VNeJOB lưu MST. Không được thì dùng Serper + Casso (hướng A).

## 1. Tổng hợp

| Nhóm | Số công ty | Đạt | Không chắc | Không tìm thấy |
|---|---|---|---|---|
| Tên pháp lý đầy đủ | 15 | 6 | 2 | 7 |
| Chỉ có tên thương hiệu | 10 | 4 | 3 | 3 |
| Công ty lớn | 5 | 4 | 1 | 0 |
| **Tổng** | **30** | **14 (47%)** | **6 (20%)** | **10 (33%)** |

Con số 14 là khi **đọc tay** cả tên lẫn địa chỉ. Khi để máy tự xét trên cùng dữ liệu đã kiểm, kết quả thấp hơn:

| Quy tắc của máy | Chỉ dùng địa chỉ công ty | Thiếu tỉnh thì lấy theo tin |
|---|---|---|
| **Chặt:** hàm so tên và so tỉnh hiện có của dự án | 3/30 | 4/30 |
| **Nới:** hiểu "TMCP", bỏ loại hình khi công ty chỉ ghi tên thương hiệu, nhận địa chỉ có nhiều tỉnh | 10/30 | 11/30 |
| **Khớp tên và địa chỉ** (đường, tòa nhà hoặc khu công nghiệp, xem mục 8) | 10/30 | Không cần tỉnh |

Các công ty máy cho đạt đều nằm trong 14 công ty đọc tay. Quy tắc nới và quy tắc địa chỉ được chỉnh trên chính mẫu này, nên khi chạy thật có thể kém hơn.

**Lấy tỉnh theo tin chỉ giúp thêm 1 công ty.** Có 4 công ty ghi địa chỉ thiếu tỉnh; tỉnh được lấy là tỉnh xuất hiện trong nhiều tin nhất, hòa thì để trống:

| Công ty | Tỉnh trong các tin | Kết quả |
|---|---|---|
| Truyền thông Kim Cương | Hà Nội 2, Thái Nguyên 1 | Ra Hà Nội, **đạt thêm** |
| Đầu tư K&G Việt Nam | Hồ Chí Minh 1 | **Ra sai tỉnh:** trụ sở ở Hà Nội, tin tuyển cho TP.HCM. Vẫn không đạt |
| Alphanam Group | 5 tỉnh, mỗi tỉnh 1 | Hòa, để trống |
| TÜV SÜD Vietnam | "Toàn quốc" (1 tin) | Không phải tỉnh, để trống |

Nơi làm việc không phải lúc nào cũng là nơi đặt trụ sở. Vì vậy chỉ nên dùng tỉnh theo tin để xếp thứ tự gợi ý, không dùng làm căn cứ tự điền.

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
| **Serper** (kết quả Google) | 2.500 lượt đầu | 50 USD cho 50.000 lượt, dùng trong 6 tháng | Khoảng 8 USD, vì gói hết hạn sau 6 tháng | Lấy dữ liệu từ Google qua kênh không chính thức. Không nói rõ được hay không được lưu kết quả (xem dưới) |
| Brave Search API | 5 USD mỗi tháng | 5 USD/1.000 lượt | 0 USD, vừa hết phần miễn phí | **Cấm lưu hoặc dựng cơ sở dữ liệu từ kết quả**, trừ khi mua gói riêng |
| Tavily | 1.000 lượt mỗi tháng | 0,008 USD/lượt | 0 USD, vừa hết phần miễn phí | Chỉ dùng cho nội bộ doanh nghiệp. Với các tính năng AI, hãng được dùng nội dung gửi lên để huấn luyện |
| SerpApi (kết quả Google) | 250 lượt mỗi tháng | 25 USD/tháng cho 1.000 lượt | 25 USD | Chưa đọc hết điều khoản |
| Google Custom Search | | | Không dùng được | Không nhận khách mới, ngừng từ 01/01/2027 |

**Trong nhóm này nên chọn Serper**, vì rẻ và 2.500 lượt miễn phí đủ để thử lại. Phương án dự phòng là Tavily.

**Rủi ro điều khoản của Serper** ([bản cập nhật 29/05/2024](https://serper.dev/terms)):

- **Nguồn:** Serper tự ghi là cung cấp dữ liệu "web-scraped" và "not affiliated with or endorsed by Google", tức không được Google cho phép hay bảo trợ.
- **Lưu kết quả:** điều khoản **không có câu nào cho phép hay cấm** việc lưu kết quả trả về. Có hai ràng buộc liên quan: nội dung của bên thứ ba có thể có bản quyền, khi đó phải được phép mới dùng; và không được xóa hay làm sai lệch nguồn.
- **Thay đổi:** Serper được sửa điều khoản mà không báo trước, và được ngừng quyền sử dụng bất cứ lúc nào.
- **Kiện tụng:** Google từng kiện SerpApi, một dịch vụ cùng loại, rồi [tự rút đơn ngày 17/12/2026](https://searchengineland.com/google-drops-lawsuit-against-serpapi-504645) nhưng vẫn có quyền kiện lại. Dịch vụ kiểu này có thể bị gián đoạn.
- **Cách giảm rủi ro:** chỉ dùng kết quả để rút MST ứng viên rồi bỏ đi. VNeJOB chỉ lưu MST đã kiểm, không lưu tiêu đề hay đoạn trích.

## 5. API kiểm tra MST

**API vừa dùng không dùng tiếp được.** Casso thông báo ngắt hoàn toàn `api.vietqr.io/v2/business` vào 31/12/2026, tức đúng ngày khảo sát. Chưa tìm thấy văn bản điều khoản nào về việc lưu trữ hay dùng thương mại dữ liệu này.

| Dịch vụ | Miễn phí | Giá | Ghi chú |
|---|---|---|---|
| **Casso Open Platform** (thay thế API cũ) | 1.000 lượt (cá nhân) hoặc 5.000 lượt (doanh nghiệp), đã xác thực, chỉ một lần | 1.000.000đ cho 20.000 token/năm; 3.500.000đ cho 100.000 token/năm | Có trạng thái hoạt động và ngành nghề chính. Tối đa 300 request/phút |
| dulieuphapluat.vn | Gói miễn phí không tra được MST | 199.000đ/tháng cho 20.000 lượt, chưa VAT | Không tìm được theo tên |
| Pay2S, TConnect, Xinvoice | | Không thấy bảng giá | Chưa xem xét kỹ |

**Nếu đi hướng A thì chọn Casso.** Dữ liệu cùng loại với API vừa thử, và ngành nghề chính có thể giúp điền thêm cột lĩnh vực. Cần hỏi Casso hai điều trước khi mua: mỗi lần tra tốn mấy token, và có được lưu kết quả vào VNeJOB không.

## 6. Chi phí hướng A cho 1.000 công ty mỗi tháng

| Khoản | Số lượt mỗi tháng | Chi phí |
|---|---|---|
| Tìm kiếm (Serper) | 1.000 | Khoảng 8 USD/tháng |
| Kiểm MST (Casso) | 1.500 đến 2.400 | 1.000.000đ đến 3.500.000đ/năm |

- Giả định mỗi lần tra MST tốn 1 token. Với 2.400 lượt/tháng (28.800/năm) phải mua gói 3.500.000đ. Nếu loại sớm các mã có tên khác hẳn, còn dưới khoảng 1.600 lượt/tháng thì gói 1.000.000đ là đủ.
- Phần miễn phí 5.000 lượt của Casso đủ cho khoảng 2 đến 3 tháng đầu.
- Số MST điền được: máy tự điền khoảng 330 công ty (10/30), tối đa khoảng 470 nếu admin duyệt thêm (14/30).

## 7. Hướng B: dịch vụ tìm thẳng theo tên doanh nghiệp

Chỉ đọc tài liệu công khai, chưa gọi API nào của các dịch vụ này.

| Dịch vụ | API tìm theo tên | Giá | Điều khoản về dữ liệu | Nguồn dữ liệu (theo họ tự ghi) |
|---|---|---|---|---|
| **doanhnghiep.vn** | **Có**, tài liệu đầy đủ: `/api/v1/search`, lọc được theo tỉnh và trạng thái, tối đa 20 kết quả | Miễn phí 500 doanh nghiệp/tháng; 199.000đ cho 3.000; 690.000đ cho 12.000 | Được dùng cho cá nhân và **công việc nội bộ**. Tài liệu API ghi **chỉ cache tối đa 24 giờ**. Cấm phát hành lại để cạnh tranh | Cổng đăng ký doanh nghiệp quốc gia, Tổng cục Thuế, các sàn chứng khoán. 2,8 triệu mã số thuế |
| masothue.pro | **Có**: `/v1/companies?q=`, 1 credit/lượt | Bán theo gói credit, phải đăng nhập mới thấy giá | Không tìm thấy điều khoản về việc lưu lại | "Nguồn công khai", ghi nguồn và ngày kiểm tra cho từng hồ sơ |
| TopMST | Chưa rõ. Web có tìm theo tên; API phải liên hệ, không có tài liệu công khai | Phải hỏi | **Cấm khai thác thương mại** dưới mọi hình thức nếu chưa có văn bản đồng ý | Phần lớn từ Tổng cục Thuế và cổng đăng ký doanh nghiệp |
| xinvoice.vn | Chưa rõ. Phần hỏi đáp nói có, nhưng tài liệu chỉ có tra theo MST | Ghi là miễn phí, không nêu hạn mức | Không tìm thấy | Tự ghi 3 triệu doanh nghiệp |

- Trang xinvoice.vn từ chối truy cập tự động (403), nên thông tin lấy từ đoạn trích trong kết quả tìm kiếm.
- Không xét thongtindoanhnghiep.co: có API tìm theo tên nhưng trang chặn truy cập tự động.
- dulieuphapluat.vn và Casso không có tìm theo tên.
- Các dịch vụ trên đều do công ty tư nhân vận hành, không phải API của cơ quan nhà nước.

### So sánh hai hướng

| | A: Serper + Casso | B: doanhnghiep.vn |
|---|---|---|
| Máy tự điền | 10/30, đã đo | **Chưa đo.** Ước tính cao nhất khoảng 17/30 |
| Mạnh ở đâu | Tên thương hiệu, vì kết quả Google thường kèm tên pháp lý | Tên pháp lý đầy đủ, vì tìm thẳng trong dữ liệu đăng ký |
| Yếu ở đâu | Công ty ít xuất hiện trên mạng: trượt 7/15 tên pháp lý | Tên thương hiệu khác hẳn tên pháp lý, vd Vietnam Evasion |
| Chi phí 1.000 công ty/tháng | Khoảng 8 USD cộng 83.000đ đến 292.000đ | 199.000đ hoặc 690.000đ, chưa VAT |
| Số dịch vụ phải đăng ký | 2 | 1 |
| Rủi ro điều khoản | Trung bình: nguồn Google không chính thức, điều khoản không nói về việc lưu | **Cao nếu chưa hỏi:** lưu MST lâu dài và hiển thị trên VNeJOB có thể trái với mức cache 24 giờ và phạm vi "nội bộ" |
| Rủi ro khác | Serper có thể bị gián đoạn | Chưa phát hành hóa đơn VAT. Dữ liệu có thể thiếu hoặc cũ |

- **Mức 17/30** tính như sau: 10 công ty hướng A đã tự điền được, cộng 7 công ty có tên pháp lý mà hướng A không tìm thấy, nếu hướng B tìm ra hết và địa chỉ đều khớp.
- **Chi phí hướng B** tùy cách tính hạn mức. Bảng giá ghi mỗi doanh nghiệp trong danh sách trả về bị trừ một suất. Nếu đường tìm theo tên cũng bị tính như vậy và lấy 5 kết quả mỗi lần, 1.000 công ty tốn tới 5.000 suất, phải mua gói 690.000đ. Lấy 3 kết quả thì gói 199.000đ vừa đủ.

**Đề xuất: thử hướng B trước.** Gói miễn phí 500 doanh nghiệp/tháng đủ để chạy lại đúng 30 công ty này (tối đa 150 suất). Trước đó cần hỏi doanhnghiep.vn và xin trả lời bằng văn bản:

1. VNeJOB có được lưu lâu dài MST, tên pháp lý và địa chỉ, và hiển thị MST trên trang công ty không?
2. Kết quả của `/api/v1/search` bị trừ hạn mức thế nào?

Nếu họ không đồng ý cho lưu thì dùng hướng A. Cũng cần hỏi Casso câu 1 nếu đi hướng A.

## 8. Thiết kế "gợi ý để duyệt"

### Phân loại

| Kết quả | Điều kiện | Xử lý |
|---|---|---|
| **Tự điền** | Đủ cả: đúng định dạng và số kiểm tra, mã 10 số, đang hoạt động, khớp tên, **khớp địa chỉ**, và không có ứng viên nào khác cũng khớp tên | Ghi `tax_code` nếu đang trống |
| **Gợi ý** | Đang hoạt động, chỉ khớp tên hoặc chỉ khớp địa chỉ, hoặc có nhiều ứng viên | Đưa vào danh sách chờ duyệt |
| **Bỏ qua** | Không khớp cả hai, hoặc đã ngừng hoạt động | Không hiện, chỉ đếm số |

**Khớp địa chỉ** nghĩa là có chung ít nhất một mục: số nhà và tên đường; mã lô (vd "I3-9"); tên tòa nhà; tên khu công nghiệp. Chung phường, quận hoặc tỉnh thì chưa đủ. Công ty loại hình "Cá nhân" không bao giờ tự điền.

### Thử trên 30 công ty

| Kết quả | Số công ty | Gồm |
|---|---|---|
| Tự điền | 10 | Kim Cương, K&G, Cholimex, Mỹ Hảo, Koei Tecmo, TÜV SÜD, Sonion, MB, VPBank, Đèo Cả |
| Gợi ý | 8 | Vua Nệm, ILA, HDBank (chỉ khớp tên); Viet C.A.D, Giáo Dục Đại Dương, IMG Huế (chỉ khớp địa chỉ); Hyosung, Tân Á Đại Thành (hai ứng viên) |
| Bỏ qua hoặc không thấy | 12 | Còn lại, gồm cả Hasaki và Alphanam |

- Cả 10 công ty tự điền đều đạt khi đọc tay. Trong 8 gợi ý có 4 công ty đọc tay cũng cho đạt.
- Kim Cương và TÜV SÜD chỉ khớp ở mức cụm hoặc khu công nghiệp, là mức yếu nhất. Muốn chặt hơn thì chuyển loại này sang gợi ý, khi đó còn 8 công ty tự điền.

### Mỗi dòng gợi ý gồm gì

| Cột | Ví dụ |
|---|---|
| Công ty trên VNeJOB, địa chỉ, link CareerViet | HYOSUNG & HS HYOSUNG, Đường N2, KCN Nhơn Trạch 5 |
| MST ứng viên | 3600890952 |
| Tên pháp lý | CÔNG TY TNHH HS HYOSUNG VIỆT NAM |
| Địa chỉ đăng ký, trạng thái | Đường N2, KCN Nhơn Trạch 5, đang hoạt động |
| Lý do | Khớp khu công nghiệp. Có 2 ứng viên |

Mỗi ứng viên là một dòng, nên Hyosung có hai dòng để admin chọn một.

### Xuất ra đâu: bảng riêng

| | Bảng riêng trong D1 | File CSV |
|---|---|---|
| Duyệt | Bấm duyệt ngay trong trang admin | Sửa file rồi phải có chỗ nhập ngược lại |
| Nhớ trạng thái | Có: đã duyệt hoặc đã từ chối thì không tìm lại, đỡ tốn tiền | Không |
| Lỗi dễ gặp | Phải tạo thêm bảng và một màn hình nhỏ | **Excel làm mất số 0 ở đầu MST** (0304475742 thành 304475742) |

**Đề xuất dùng bảng riêng.** VNeJOB đã có mẫu tương tự là `careerviet_job_queue`, với cột `approved_at` và `approved_by`. CSV chỉ nên dùng cho đợt thử đầu, khi chưa có màn hình duyệt.

```sql
CREATE TABLE company_tax_code_suggestions (
  id TEXT PRIMARY KEY NOT NULL,          -- company_id + ':' + tax_code, chạy lại không tạo trùng
  company_id TEXT NOT NULL,              -- imported_companies.id
  tax_code TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  legal_address TEXT NOT NULL DEFAULT '',
  tax_status TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  provider TEXT NOT NULL,                -- nguồn dữ liệu
  status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT
);
```

- **Khi duyệt:** ghi `tax_code` vào `imported_companies` nếu đang trống, rồi chuyển các gợi ý khác của công ty đó sang `rejected`.
- **Tên và địa chỉ pháp lý** cũng là dữ liệu của nhà cung cấp. Nếu họ không cho lưu lâu, xóa các dòng đã xử lý và dòng quá hạn.
- **Công ty không tìm thấy** cần được ghi nhớ để không tìm lại. Đơn giản nhất là chỉ tìm một lần, lúc công ty mới được nhập.

## 9. Cách gắn vào module Tool Crawl

- **Bật/tắt:** thêm tùy chọn `taxCodeSearch`, **mặc định tắt**. Thiếu key thì tự tắt và ghi lý do vào `message`, không làm hỏng lần crawl.
- **Key:** đặt bằng `wrangler secret put` (vd `DOANHNGHIEP_API_KEY`, hoặc `SERPER_API_KEY`, `CASSO_APP_ID`, `CASSO_APP_SECRET`) rồi truyền vào qua `env`. Không ghi vào code, `cursor`, `errors` hay log.
- **Đổi được nhà cung cấp:** tách phần gọi dịch vụ khỏi phần so khớp, để chuyển giữa hướng A và B mà không sửa quy tắc.
- **Khi nào chạy:** chỉ với công ty mới nhập, chưa có MST và loại hình khác "Cá nhân".
- **Giới hạn:** có số lượt tối đa cho mỗi lần chạy (vd 50). Hết hạn mức hoặc bị từ chối thì dừng phần này, tin vẫn nhập bình thường.
- **Kết quả trả về:** thêm số MST tự điền và danh sách gợi ý. Chưa tạo bảng ở mục 8 thì trang admin vẫn đọc được danh sách này để xuất CSV.
- **Thời gian:** ước tính thêm vài giây mỗi công ty, cần đo lại với API thật.

## 10. Việc cần quyết định

1. Có làm tiếp không, khi máy chỉ tự điền được khoảng một phần ba số công ty và phần còn lại cần người duyệt.
2. Nếu làm: ai liên hệ doanhnghiep.vn để hỏi quyền lưu dữ liệu và đăng ký key miễn phí.
3. VNeJOB có đồng ý tạo thêm bảng gợi ý và một màn hình duyệt không.

Sau đó thử lại chính 30 công ty này bằng API thật trước khi viết vào module.

## Nguồn

- Tìm kiếm: [Serper](https://serper.dev/), [điều khoản Serper](https://serper.dev/terms), [giá Brave](https://api-dashboard.search.brave.com/documentation/pricing), [điều khoản Brave](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service), [giá Tavily](https://docs.tavily.com/documentation/api-credits), [điều khoản Tavily](https://www.tavily.com/terms), [giá SerpApi](https://serpapi.com/pricing), [Google Custom Search](https://developers.google.com/custom-search/v1/overview)
- Kiểm tra MST: [Casso](https://open.casso.vn/api-tra-cuu-mst), [thông báo ngừng API cũ](https://open.casso.vn/so-sanh-casso-open-platform-vietqr-io.md), [dulieuphapluat.vn](https://dulieuphapluat.vn/api-du-lieu/tra-cuu-ma-so-thue.html)
- Tìm theo tên: doanhnghiep.vn ([tài liệu API](https://doanhnghiep.vn/api/docs), [giá](https://doanhnghiep.vn/pricing), [điều khoản](https://doanhnghiep.vn/dieu-khoan)), masothue.pro ([tài liệu API](https://masothue.pro/developers), [đặc tả](https://masothue.pro/openapi.json)), TopMST ([điều khoản](https://topmst.com/dieu-khoan-su-dung/)), [xinvoice.vn](https://xinvoice.vn/apis/tra-cuu-ma-so-thue/)
