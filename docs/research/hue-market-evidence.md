# Huế · Bằng chứng thị trường cho mốc #37

Kiểm tra ngày **17/12/2026** trên mốc `ecb16d42eec07eaf775d42ab91c32be987424578`. Mục đích: trả lời ba câu hỏi còn treo khi trang chỉ còn Huế — (1) quyền tái phân phối lớp 191 của GIS Huế, (2) quan hệ giữa Overture và "doanh nghiệp" theo nghĩa pháp lý, (3) số liệu niên giám 2025 của Huế so với hồ sơ sắp xếp đang nằm trong `data/communes/profiles.json`. Chỉ đọc công bố, tài liệu và trang gốc công khai; không tải hàng loạt, không sao chép dữ liệu nguồn vào kho, không gọi mô hình AI.

**Tình trạng: ISSUES.** Ba khẳng định trong tài liệu Huế hiện có dùng được, hai khẳng định phải sửa cách diễn đạt, hai việc bị chặn cho tới khi cơ quan chủ quản trả lời bằng văn bản.

## 1. Số liệu Huế 2025 dùng được trên trang

| Chỉ tiêu | Giá trị | Đơn vị | Nguồn và vị trí |
|---|---:|---|---|
| Đơn vị hành chính cấp xã | 40 (21 phường, 19 xã) | đơn vị | [NQ 1675/NQ-UBTVQH15, 16/6/2025](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm), Điều 1 khoản 40; phường Dương Nỗ giữ nguyên |
| Diện tích | 4.947,11 | km² | [Cổng TTĐT Huế](https://hue.gov.vn/), khối "Thông tin tổng hợp", dẫn Niên giám thống kê thành phố Huế 2025 |
| Dân số | 1.190.336 | người | như trên; cùng giá trị trong [bảng PL.V02.01](https://www.nso.gov.vn/px-web-2/?pxid=PLV0201) của Cục Thống kê (đơn vị nghìn người → nhân 1000) |
| Mật độ dân số | 240,6 | người/km² | như trên; kiểm lại: 1.190.336 ÷ 4.947,11 = 240,61 |
| Doanh nghiệp đăng ký mới 2025 | 1.042 | doanh nghiệp | [PL.V05.01](https://www.nso.gov.vn/px-web-2?pxid=PLV0501), mã tỉnh `46`, qua [`data/sprint3/business.json`](../../data/sprint3/business.json) |
| Bán lẻ và doanh thu dịch vụ tiêu dùng 2025 | 60.382,49 | tỷ đồng, giá hiện hành | [PL.V08.01](https://www.nso.gov.vn/px-web-2/?pxid=PLV0801), qua [`data/sprint3/retail.json`](../../data/sprint3/retail.json) |
| GRDP bình quân 2025 | 75,27 | triệu đồng/người | [PL.V03.02](https://www.nso.gov.vn/px-web-2?pxid=PLV0302) |
| Tăng trưởng GRDP 2025 | 8,5 | % so với 2024 | [PL.V03.01](https://www.nso.gov.vn/px-web-2?pxid=PLV0301), đã trừ 100 |
| Lực lượng lao động từ 15 tuổi | 628,5 | nghìn người | [PL.V02.24](https://www.nso.gov.vn/px-web-2?pxid=PLV0224) |

Không dùng 8 chỉ tiêu cấp tỉnh ở trên như số của một phường, một tuyến phố hay một mặt bằng. Niên giám 2025 của Huế không mở toàn văn: cổng thành phố chỉ dẫn ba con số đầu tiên, còn ấn phẩm đầy đủ chỉ thấy qua danh mục bán của bên thứ ba ([615 trang, song ngữ](https://www.niengiamthongke.net/home/nien-giam-thong-ke-2025/hue-2025), không phải trang của cơ quan thống kê), nên mọi chỉ tiêu cấp xã phải thu riêng từ cơ quan thống kê.

### Số ước 2026 đang hiển thị ở trang Địa bàn (đối chiếu 27/12/2026)

| Chỉ tiêu | Giá trị | Nguồn |
|---|---:|---|
| Tăng trưởng GRDP | 10,02%; quý IV 13,39% | [Thống kê thành phố Huế](https://thongkehue.nso.gov.vn/tin-tuc/91) |
| Quy mô GRDP; bình quân đầu người | 101.052 tỷ đồng; khoảng 3.500 USD (+14%) | [Nông nghiệp và Môi trường, 24/12/2026](https://nongnghiepmoitruong.vn/hue-tang-truong-kinh-te-tren-10-tao-da-phat-trien-moi-d846193.html), dẫn UBND TP. Huế |
| Bán lẻ và dịch vụ tiêu dùng | 78.702 tỷ đồng (+20,9%) | [Gia đình và Xã hội, 26/12/2026](https://giadinh.suckhoedoisong.vn/du-lich-hue-thu-uoc-dat-20000-ty-dong-tang-hon-51-172261226101934915.htm), dẫn UBND; Thống kê Huế ước 78.773 ([08/12](https://www.vietnamplus.vn/du-lich-dich-vu-dong-luc-lan-toa-tang-truong-kinh-te-hue-post1153142.vnp)) |
| Khách và doanh thu du lịch | 7,66 triệu lượt; 20.000 tỷ đồng | như trên; bản ước đầu tháng 12 là 7,5 triệu |
| Doanh nghiệp thành lập mới, 9 tháng | 800; vốn 11.252,27 tỷ đồng | [Báo Đầu tư, 13/10/2026](https://baodautu.vn/hue-hon-800-doanh-nghiep-thanh-lap-moi-9-thang-nam-2026-d722389.html) |
| Sinh viên chính quy Đại học Huế | 53.745 | Báo cáo thường niên 2025, [dẫn lại 23/6/2026](https://afamily.vn/viet-nam-co-1-dai-hoc-vung-so-huu-doi-ngu-258-giao-su-pho-giao-su-861-tien-si-huong-toi-muc-tieu-vao-top-300-truong-hang-dau-chau-a-236260623190411322.chn) |
| Tân sinh viên 2026–2027 | gần 16.500 | [Đại học Huế, 5/9/2026](https://hueuni.edu.vn/portal/vi/index.php/News/dai-hoc-hue-khai-giang-nam-hoc-2026-2027.html) |

Đây là số ước, không cùng chuỗi với bảng NSO 2025 ở trên: bán lẻ 78.702 tỷ tăng 20,9% ứng với gốc 2025 khoảng 65.100 tỷ, không phải 60.382. Không lấy hai bảng chia cho nhau. `data/sprint3` giữ nguyên năm 2025 vì đó là bảng so sánh 34 tỉnh, thành cùng kỳ.

## 2. Niên giám 2025 so với hồ sơ sắp xếp: khác khái niệm, khớp địa giới, lệch hình học

`data/communes/profiles.json` (khóa `46`) cộng 40 đơn vị được **1.432.986 người**, **4.947,14 km²**. Đây là số của hồ sơ sắp xếp 2025 (nguồn dẫn: [bản đồ sáp nhập](https://sapnhap.bando.com.vn/), xem [quy tắc đọc](../../data/communes/README.md)), **không phải** số niên giám:

- **Chênh dân số:** 1.432.986 − 1.190.336 = **242.650 người**, tức **+20,39%**.
- **Mật độ nếu trộn hai nguồn:** 1.432.986 ÷ 4.947,14 = **289,66 người/km²**, trong khi số công bố là **240,6**. Sai 20,4%, đúng bằng chênh dân số.
- **Đối chiếu diện tích:** diện tích hồ sơ 4.947,14 km² so với 4.947,11 km² của niên giám, lệch 0,03 km². Diện tích gần nhau không chứng minh ranh giới hoặc phương pháp tương đương.
- **Hình học phân tích hụt:** cộng diện tích vẽ trong [`public/hue/wards.geojson`](../../public/hue/wards.geojson) và [`city.geojson`](../../public/hue/city.geojson) (OCHA COD-AB v02, bản 1 hiệu lực 18/02/2026, CC BY 3.0 IGO) được **4.838,3 km²**, hụt **108,8 km² (−2,20%)** so với số niên giám. Mật độ tính trên hình học vì thế cao hơn thực tế khoảng 2,2% (1.190.336 ÷ 4.838,3 = 246,02). Chưa xác định phân bố chênh lệch theo xã.
- **Phương pháp:** chưa đối chiếu được phương pháp trong bản in niên giám; chuỗi đối chiếu là dân số trung bình năm 2025 (bảng PL.V02.01, đơn vị nghìn người, 34 tỉnh theo địa giới sau 1/7/2025). Hồ sơ sắp xếp dùng "quy mô dân số" tại thời điểm lập đề án để xét tiêu chí thành lập đơn vị. NQ 1675 **không** in bảng diện tích/dân số từng đơn vị; bảng đó nằm trong [Đề án 401/ĐA-CP ngày 09/5/2025](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm) — văn bản được NQ dẫn chiếu nhưng không công bố toàn văn. Vì vậy số 1.432.986 hiện chỉ đọc được qua bản đồ sáp nhập và các trang tra cứu, không qua bản gốc.

**Hệ quả cho trang:** câu "1.432.986 người theo hồ sơ 2025" đang có trong [`docs/qa/hue-coffee-demo.md`](../qa/hue-coffee-demo.md) và [`docs/research/hue-map-coordinate-sources.md`](hue-map-coordinate-sources.md) dễ bị đọc thành dân số thành phố. Chênh lệch giữa hai nguồn không đo được sai số nhu cầu. Cách viết an toàn: nêu 1.190.336 người (niên giám 2025) cho quy mô thành phố; nếu cần mẫu số theo phường thì ghi rõ "quy mô dân số hồ sơ sắp xếp" và không cộng với số niên giám.

## 3. Overture không phải danh bạ doanh nghiệp

- **Giấy phép thì rõ:** theme places phát hành theo [CDLA Permissive 2.0 và Apache 2.0](https://docs.overturemaps.org/guides/places/); trang hướng dẫn khẳng định theme **không chứa dữ liệu OpenStreetMap** và không mang nghĩa vụ chia sẻ tương tự của ODbL. Bản CDLA có trong bộ phát hành: [`public/hue/CDLA-Permissive-2.0.txt`](../../public/hue/CDLA-Permissive-2.0.txt).
- **Nhưng đối tượng không phải pháp nhân:** [schema `place`](https://docs.overturemaps.org/schema/reference/places/place/) chỉ có `id`, `geometry`, `names`, `categories`/`taxonomy`, `confidence`, `websites`, `socials`, `phones`, `brand`, `addresses`, `sources[]`, `operating_status`. Không có mã đăng ký doanh nghiệp, mã số thuế, loại hình pháp lý hay ngày thành lập. Một place là *cơ sở/địa điểm*, không phải chủ thể kinh doanh.
- **Quy mô đo được** (giữ nguyên từ [bản đối soát](hue-defense.md) và [khảo sát nguồn](hue-roadmap-sources.md)): 23.808 place nằm trong đa giác thành phố; chỉ **25** place (0,11%) có `operating_status = open`, 23.783 để trống; sau sàng lọc còn **951 cơ sở** mẫu trong 27 nhóm ngành. Nguồn gốc chủ yếu là `meta` (trang doanh nghiệp trên mạng xã hội), tức không phải hồ sơ đăng ký.
- **Lớp duy nhất có dấu hiệu pháp lý** là GIS Huế lớp 191 (`maDoanhNghiep`, `tenLoaiHinh`), và lớp đó chưa có quyền phát hành (mục 4). Lớp công ty OSM chỉ có 17 điểm mẫu, không có mã pháp nhân.
- **Số doanh nghiệp hợp pháp để trích dẫn** là chuỗi đăng ký mới của Cục Thống kê: 1.042 doanh nghiệp đăng ký mới năm 2025. Con số này đếm *lượt đăng ký trong năm*, không phải số doanh nghiệp đang hoạt động; tồn kho doanh nghiệp là chỉ tiêu khác, chưa có trong kho dữ liệu.

**Hệ quả:** không đổi nhãn 951 cơ sở Overture, 2.935 POI OSM hay 17 điểm OSM thành "doanh nghiệp"/"công ty". Nếu cần câu "Huế có bao nhiêu doanh nghiệp", chỉ có hai lựa chọn đúng: trích PL.V05.01 kèm định nghĩa, hoặc chờ văn bản cho phép lớp 191.

## 4. GIS Huế lớp 191: đọc được, chưa có quyền tái phân phối

Metadata lớp đọc ngày 17/12/2026 tại [URL lớp 191](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191?f=json) và [dịch vụ](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer?f=json): `name` = "Trụ sở doanh nghiệp"; `description` = ""; **`copyrightText` = ""**; **không có `accessInformation`**; `capabilities` = `Map,Query,Data`; `maxRecordCount` = 2000; `spatialReference.wkid` = 102100 (Web Mercator), đổi sang 4326 khi truy vấn; trường gồm `OBJECTID, id, maDoanhNghiep, x, y, lat, long, note, district, province, districtID, ten, loaiHinhIDoanhNghiep, tenLoaiHinh, diaDiem, gioiThieu, moTa`. Danh mục dịch vụ ([`services?f=json`](https://gishue.hue.gov.vn/server/rest/services?f=json)) có 5 thư mục, không thư mục nào là kho dữ liệu mở. Không truy vấn bản ghi nào trong lần kiểm tra này; số 3.182 bản ghi và 3.180 mã vẫn là phép đo đã ghi trong [bản đối soát](hue-defense.md).

Khung pháp lý cho thấy **truy cập không sinh quyền tái phân phối**:

- [Luật Dữ liệu số 60/2024/QH15](https://xaydungchinhsach.chinhphu.vn/toan-van-luat-du-lieu-119250226145839949.htm): Điều 3 khoản 4 định nghĩa dữ liệu mở là dữ liệu "mọi cơ quan, tổ chức, cá nhân có nhu cầu đều được tiếp cận, chia sẻ, khai thác, sử dụng"; Điều 13 khoản 1 điểm a buộc phân loại thành dùng chung/dùng riêng/**mở**; Điều 21 khoản 4 buộc cơ quan nhà nước công bố **danh mục dữ liệu mở**; Điều 38 khoản 3 cho phép thu phí với tổ chức, cá nhân ngoài phạm vi miễn phí. Lớp 191 không nằm trong danh mục mở nào mà tôi đọc được, nên mặc định là dữ liệu không mở.
- [Nghị định 194/2025/NĐ-CP](https://congbao.chinhphu.vn/van-ban/nghi-dinh-so-194-2025-nd-cp-45437.htm) Điều 26 (Công bố mở): dữ liệu mở chỉ được cung cấp **theo Công bố mở** của cơ quan cung cấp, và tổ chức, cá nhân khai thác phải tuân thủ nội dung công bố đó. Không có công bố mở thì không có điều kiện sử dụng nào để dựa vào.
- [Luật Tiếp cận thông tin 104/2016/QH13](https://vanban.chinhphu.vn/default.aspx?docid=184568&pageid=27160): Điều 5 và Điều 17 nói về quyền *tiếp cận* thông tin và nghĩa vụ *công khai*, không nói về quyền sao chép, biên tập và phát hành lại.
- Quy định địa phương: [QĐ 1046/QĐ-UBND ngày 31/3/2026](https://www.dulieuphapluat.vn/van-ban/cong-nghe-thong-tin-van-ban/quyet-dinh-1046qd-ubnd-nam-2026-quy-dinh-quan-ly-van-hanh-va-khai-thac-he-thong-du-lieu-dung-chung-tren-dia-ban-thanh-pho-hue-1252871.html) quy định Kho cơ sở dữ liệu dùng chung, "quản lý tài khoản và phân quyền khai thác dữ liệu" (Điều 6 khoản 2) và có nhắc Cổng dữ liệu mở của thành phố; đây là cơ chế cấp quyền, không phải giấy phép mặc định cho lớp 191.
- Bối cảnh mới: [Nghị định 326/2026/NĐ-CP ngày 19/8/2026, hiệu lực 01/9/2026](https://hue.gov.vn/Portals/0/Uploads/VBPL/Nam2026/Thang8/326_2026_nd-cp_19082026_3-signed.signed.pdf) về định danh địa điểm, chia dữ liệu địa điểm thành công khai và không công khai (Điều 7 khoản 3) và cấm chuyển giao, chia sẻ tiếp thông tin đã khai thác nếu không có yêu cầu hoặc đồng ý của chủ thể dữ liệu (Điều 8 khoản 6). Nghị định này quản lý Cơ sở dữ liệu định danh địa điểm quốc gia, **không** cấp quyền cho lớp 191, nhưng cho thấy hướng siết chặt hơn, không nới ra.

**Việc phải xin bằng văn bản** (Sở KH&CN hoặc đơn vị vận hành GIS Huế, qua Văn phòng UBND): phạm vi từng trường được phát hành lại; tên và nội dung Công bố mở; điều kiện ghi công; tần suất và ngày cập nhật; cơ chế sửa/gỡ khi doanh nghiệp đề nghị; phí nếu có; cam kết không tái nhận dạng hộ kinh doanh cá thể. Trước khi có văn bản, giữ `source_registry.access_right = 'restricted'`, không đưa lớp vào tệp phát hành.

## 5. Đối chứng từng khẳng định

| Khẳng định | Nguồn A | Nguồn B | Kết quả |
|---|---|---|---|
| Dân số Huế 2025 = 1.190.336 người | Cổng TTĐT Huế (dẫn niên giám 2025) | PL.V02.01 qua `population-2025.json` | Khớp tuyệt đối |
| Mật độ 240,6 người/km² | Cổng TTĐT Huế | 1.190.336 ÷ 4.947,11 | Khớp (240,61) |
| Bảng dân số cấp tỉnh tự nhất quán | 34 tỉnh cộng lại = 102.345.320 | dòng "VN" = 102.345.320 | Khớp tuyệt đối |
| 40 đơn vị, 21 phường/19 xã | NQ 1675 Điều 1 khoản 40 | `wards.geojson` có 40 hình, 21 tên bắt đầu "Phường" | Khớp |
| Hồ sơ sắp xếp 1.432.986 người | `profiles.json` cộng 40 đơn vị | Bảng tra cứu NQ 1675 (4.947,1 km²; 1.432.986 người) | Khớp số, **khác khái niệm** với niên giám |
| Diện tích hồ sơ khớp niên giám | 4.947,14 km² (thuộc tính) | 4.947,11 km² | Khớp trong 0,03 km² |
| Hình học OCHA thiếu diện tích | 4.838,3 km² (tính trên GeoJSON) | 4.947,11 km² | Thiếu 108,8 km² (−2,20%) |
| Overture không phải pháp nhân | Schema `place` không có mã/loại hình pháp lý | Lớp 191 có `maDoanhNghiep`, `tenLoaiHinh` | Xác nhận, không thể đổi nhãn |
| Overture tái phân phối được | CDLA-Permissive-2.0/Apache-2.0, không chứa OSM | Bản CDLA trong `public/hue/` | Xác nhận |
| Chưa tìm thấy giấy phép lớp 191 | `copyrightText` rỗng, không `accessInformation` | Luật Dữ liệu số Đ21 + NĐ 194/2025 Đ26 | Xác nhận, chặn phát hành |
| Số doanh nghiệp hợp pháp | PL.V05.01 = 1.042 (đăng ký mới 2025) | Định nghĩa "new registrations" trong manifest | Xác nhận, khác "đang hoạt động" |

## 6. Chặn và khoảng trống

1. **Chặn — quyền lớp 191.** Chưa có Công bố mở, chưa có văn bản cho phép. Không phát hành, không suy ra số doanh nghiệp từ lớp này cho tới khi có trả lời.
2. **Chặn — bản gốc số liệu sắp xếp.** Đề án 401/ĐA-CP và Tờ trình 400/TTr-CP không công bố toàn văn; số 1.432.986 chỉ đọc được qua bản đồ sáp nhập và trang tra cứu. Cần bản PDF có dấu của Đề án, hoặc xác nhận của Sở Nội vụ về ngày chốt số liệu.
3. **Khoảng trống — đơn vị của PL.V02.01.** Đơn vị "nghìn người" lấy từ manifest; trang PX-Web là ứng dụng JS và các đường API tôi thử đều trả 404 (`/px-web-2/api/v1/vi/PLV0201`, `/pxweb/api/v1/vi/PLV0201`, `pxweb.nso.gov.vn`). Việc nhân 1000 chỉ được kiểm gián tiếp qua khớp với niên giám.
4. **Khoảng trống — bảng cấp xã của niên giám.** Ấn phẩm đầy đủ không mở trên cổng thành phố; cổng chỉ có ba con số. Chưa xác nhận niên giám 2025 của Huế có bảng dân số từng phường, xã hay không.
5. **Khoảng trống — nguồn gốc 951 cơ sở Overture.** Con số là kết quả sàng lọc nội bộ ([`scripts/hue/osm.py`](../../scripts/hue/osm.py), [`scripts/hue/businesses.py`](../../scripts/hue/businesses.py)); tôi không tải lại phân vùng Overture trong lần kiểm tra này, chỉ đối chiếu tài liệu và schema.
6. **Khoảng trống — phía địa giới.** Diện tích hình học tính bằng công thức cầu (bán kính 6.371,0088 km) trên GeoJSON đã lược điểm, không phải diện tích đo đạc; chênh 108,8 km² là chỉ dấu, không phải kết luận địa chính.

## 7. Lệnh tái lập

```bash
# Số liệu Huế và kiểm tra nhất quán bảng dân số
python3 - <<'PY'
import json
P=json.load(open('data/communes/profiles.json'))['46']
print(sum(v['population'] for v in P.values()), round(sum(v['areaKm2'] for v in P.values()),2))
q=json.load(open('data/sprint1/population-2025.json'))['values']
print([v for v in q if v['code']=='46'], sum(v['people'] for v in q if v['code']!='VN'), [v for v in q if v['code']=='VN'])
PY

# Diện tích hình học so với số niên giám
python3 - <<'PY'
import json, math
R=6371.0088
def ring(c):
    s=0.0
    for (l1,p1),(l2,p2) in zip(c,c[1:]):
        s+=math.radians(l2-l1)*(math.sin(math.radians(p1))+math.sin(math.radians(p2)))/2
    return abs(s)*R*R
def area(g):
    return ring(g['coordinates'][0]) if g['type']=='Polygon' else sum(ring(p[0]) for p in g['coordinates'])
w=json.load(open('public/hue/wards.geojson'))
print(round(sum(area(f['geometry']) for f in w['features']),1))
PY

# Metadata lớp 191 (không truy vấn bản ghi)
curl -s -o /tmp/l191.json "https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191?f=json"
python3 -c "import json;d=json.load(open('/tmp/l191.json'));print(repr(d.get('copyrightText')),repr(d.get('accessInformation')),d.get('capabilities'))"
```

Không dùng số trong ghi chú này thay cho khảo sát thực địa, không suy doanh thu, sức mua hay vị thế pháp lý từ số điểm, và không trộn dân số niên giám với dân số hồ sơ sắp xếp trong cùng một phép chia.

## Đối chiếu sáu trang tại #37 (ecb16d42eec07eaf775d42ab91c32be987424578)

Chạy các hàm trong `src/features/hue` trên [ảnh chụp POI](../../public/hue/pois.geojson), cùng tâm B Mọt (107.5983449, 16.4695754), bán kính 1 km, ngành café: 661 POI. [Khách hàng](../../src/features/hue/studies/customers-analysis.ts) đếm 21 theo [danh mục thị trường](../../src/features/hue/market-categories.ts), [Mặt bằng](../../src/features/hue/competition.ts) chỉ 20 theo nhóm POI. Hiệu duy nhất: **way/118540998**, Trung tâm Nghệ thuật Điềm Phùng Thị, museum, 979,49 m; không phải lỗi làm tròn. Đối chứng A (107.5616013, 16.4539007): cả hai đếm 1. Toàn thành phố: 262 so với 236, chênh 16 museum, 5 ceremonial_gate, 3 gallery, 1 obelisk và 1 stupa. Bộ lọc bản đồ dùng danh mục; biểu đồ cơ cấu và [Atlas](../../src/features/hue/studies/atlas-data.ts) dùng nhóm; [Bản sắc](../../src/features/hue/studies/heritage-study.ts) cộng lưu trú; khảo sát tuyến không có chỉ số này. Phải phân biệt tổng theo phạm vi với lớp đang bật và nhóm phân loại loại trừ nhau với danh mục thị trường.

## Nền bản đồ và thời gian di chuyển

- [SDK](../../package.json) wemap-gl-js 0.0.4, [khởi tạo, nguồn và sự kiện](../../src/features/hue/wemap-map.ts), [proxy tài nguyên](../../src/app/api/site-visit/wemap/[...asset]/route.ts). Không suy ra quyền xuất nền từ quyền hiển thị. Kiểm tra hợp đồng trước khi phát hành; giữ ghi công [OSM](https://www.openstreetmap.org/copyright) và [Overture theo nguồn](https://docs.overturemaps.org/attribution/).
- [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) khác [Dynamic Maps tính phí](https://developers.google.com/maps/billing-and-pricing/pricing). Khi nhúng cần [hạn chế khóa](https://developers.google.com/maps/api-security-best-practices), [CSP](https://developers.google.com/maps/documentation/javascript/content-security-policy) và [điều khoản](https://cloud.google.com/maps-platform/terms). Không thu thập, lưu lại hay in nền Google. Chưa thử dịch vụ thật.
- [Valhalla](https://valhalla.github.io/valhalla/api/isochrone/) nhận các đường đồng thời gian 5/10/15 phút. [Bộ tích hợp cũ](../../src/features/isochrone/provider.ts) đòi 10/20/30; [mô phỏng](../../src/features/isochrone/model.ts) không chứng minh đi qua cầu. Cần đồ thị liên thông có chiều, hạn chế rẽ, phương tiện, tốc độ và kiểm tra thực địa hai bờ sông Hương. Không đổi bán kính hay số đoạn đường thành phút.
