# Huế · Nguồn, phạm vi và quyền dùng cho bài tập khảo sát địa bàn

Kiểm tra ngày **16/12/2026** (giờ Việt Nam), từ mốc `fcc57b38f1c82bd8419d740ff075bb47df53b82a`. Mục đích học thuật không tự tạo quyền phân phối. Không dùng hồ sơ này để xác nhận pháp nhân, quy mô hay tình trạng hoạt động.

## GIS Huế 191: truy vấn được, chưa đủ điều kiện xuất bản

[Trụ sở doanh nghiệp, lớp 191](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191?f=json) · [dịch vụ](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer?f=json) · [hợp đồng truy vấn](https://developers.arcgis.com/rest/services-reference/enterprise/query-map-service-layer/).

Ba lần `returnCountOnly=true` cho `where=1=1` đều trả **3.182** (0,148 / 0,136 / 0,133 giây). Đối chiếu ba trang offset 0, 200 và 3000 trả 200, 200 và 182 đối tượng. Lần kiểm tra độc lập thứ hai dùng URL của `scripts/hue/gis191.py` tại `7534c858cc7a69975123283d6ad3604dcc9fe364`, thay `outFields` bằng `OBJECTID,maDoanhNghiep`, `returnGeometry=true`, `outSR=4326`, `orderByFields=OBJECTID`, `resultRecordCount=200`, `resultOffset` từ 0 đến 3000 bước 200, `f=json`. Chỉ tổng hợp trong bộ nhớ, không lưu bản ghi. Kiểm `wkid`/`latestWkid`, thứ tự và tính duy nhất của `OBJECTID`, đếm tập mã và cặp `(geometry.x,geometry.y)` trước/sau làm tròn 7 số thập phân.

| Phép đo | Kết quả một lượt (curl, HTTPS công khai) |
|---|---:|
| 15 trang đủ và 1 trang cuối 182 | 3.182 OBJECTID riêng, 1–3.182 |
| Có mã / số mã phân biệt | 3.182 / 3.180 |
| Có hình điểm / số cặp tọa độ khác nhau | 3.182 / 3.026 (cả hai cách làm tròn) |
| Vị trí có từ hai bản ghi trở lên | 130 |
| Tổng thời gian gồm 15 lần nghỉ 1 giây | 18,31 giây |

Thời gian từng trang (giây, theo thứ tự offset): `0.198 0.196 0.198 0.211 0.194 0.250 0.195 0.201 0.205 0.195 0.224 0.194 0.199 0.214 0.228 0.199`. Trước đó có một lần chờ 60 giây không nhận byte nào và ba lần HTTP 504 khi thử trang đầu bằng urllib. Không có phép đo đối chứng giữa hai IP hay hai nước. Không suy ra nguyên nhân hoặc cam kết thời gian 2 giây. Không suy số mã trùng từ các trang `returnDistinctValues` không ổn định. Trùng mã hoặc tọa độ không chứng minh cùng pháp nhân hay chi nhánh.

`tenLoaiHinh` là hình thức pháp lý, không phải ngành; không lấy cột thuộc tính `x`, `y` thay cho hình học. `diaDiem` không có dữ liệu hữu ích trong mẫu kiểm tra. Không phát hành thông tin liên hệ. `copyrightText` trống trên cả lớp và dịch vụ, không thấy điều khoản cho phép tái phân phối. Cần cơ quan chủ quản xác nhận phạm vi thu thập, lưu, xử lý, phân phối lại từng trường, ghi công, cập nhật, sửa/gỡ. [Quy trình cục bộ](../qa/hue-gis-import.md) không phải giấy phép. Không đưa dữ liệu GIS vào kho, bản dựng hay trình diễn.

## Địa mã hóa và lớp nền WeMap

[Search API v2](https://docs.wemap.asia/api-docs/geocode/v2/search) và [Vector Styles](https://docs.wemap.asia/api-docs/maps/v2/vector-styles) là hai dịch vụ khác nhau. Không tìm thấy hạn mức, chi phí được duyệt hoặc quyền lưu và phát hành lại kết quả trong các trang API liệt kê ở [sitemap](https://docs.wemap.asia/sitemap.xml). Cần xác nhận với FIMO và có danh sách gốc hợp lệ trước khi địa mã hóa hàng loạt. Không dùng khóa nền cho việc này. Lớp dữ liệu cục bộ vẫn dùng được khi thiếu nền trực tuyến.

## Cơ sở có thể công bố

[Overture Places 2026-11-18.0](https://stac.overturemaps.org/2026-11-18.0/places/place/collection.json) · [phân vùng 00013](https://stac.overturemaps.org/2026-11-18.0/places/place/00013/00013.json) · [nguồn và giấy phép](https://docs.overturemaps.org/guides/places/) · [CDLA 2.0 §2.1](https://cdla.dev/permissive-2-0/). Phân vùng 729.011.761 byte, SHA-256 `d6aa993930798f3a3829c7a6eb6e69af2655b58318e222c74fd9f37722b545a2`. Đếm 23.808 place trong đa giác thành phố (không dùng khung bao làm địa giới), chỉ 25 có trạng thái hoạt động. Đây không phải số doanh nghiệp. `data/hue/places.json` có SHA-256 `bfbb74e6fc2142a776f4a0ae16bf45ce489bca1a7f8ba7d4ba95180e6434e6e1`. [Bộ trích](../../scripts/hue/businesses.py) chọn các điểm có nguồn meta + Overture cùng CDLA, giữ nguyên nhóm ngành cơ bản, loại tên chứa dấu hiệu liên hệ và bản ghi trùng gần nhau. Không lấy điện thoại, email, tài khoản, địa chỉ riêng, quy mô hay mã pháp nhân. Có [nguyên văn giấy phép](../../public/hue/CDLA-Permissive-2.0.txt) trong bộ phát hành.

[OSM qua HOT 03/12/2026 và OCHA](../../public/hue/OSM.md) · [ODbL](https://www.openstreetmap.org/copyright). Sau khi loại chỉ dẫn xâm nhập `node/12622178803` trước khi xuất, còn 2.935 POI, trong đó có 456 điểm thương mại có tên đường. Các POI này không được chuyển sang lớp công ty. Phần cơ sở bổ sung có thể khác OSM về độ cập nhật và phân loại. Bản trích riêng theo CDLA, cơ sở dữ liệu ghép theo ODbL kèm thông báo từng nguồn. Không dùng số lượt ghim làm số pháp nhân.

### Đối soát và tác động lên điểm sàng lọc

Trong 992 ứng viên đã lọc trước theo nguồn, độ tin cậy ≥ 0,75 và ngành, không có tọa độ trùng khít OSM nhưng có 70 cặp cách nhau dưới hoặc bằng 10 m. Không xem hai hàng xóm là cùng cơ sở. [Bộ xuất](../../scripts/hue/osm.py) bỏ 15 điểm cách POI hoặc điểm công ty OSM không quá khoảng 50 m và trùng tên sau chuẩn hóa (bỏ dấu, khoảng cách và dấu câu; bằng nhau hoặc bao hàm chuỗi dài ít nhất 5 ký tự). Tiếp đó bỏ 26 tên gợi ý ngành không phù hợp với nhóm dịch vụ đã chọn, như chợ, khách sạn và nhà hàng. Đây là sàng lọc, không định danh: tên viết khác có thể bị sót, tên thương hiệu gần nhau có thể bị loại nhầm.

Còn **951 cơ sở Overture** (27 nhóm, 35/40 địa bàn) + **17 điểm công ty OSM** = **968 điểm kinh doanh mẫu**. Cả 970 vị trí kể cả 2 OSM chờ duyệt có tọa độ riêng. Trước đây chỉ cộng 17 điểm OSM vào nhu cầu trên toàn thành phố; nay cộng tất cả điểm mẫu nằm trong vòng vào mật độ dân số hồ sơ × πr². Đây là biến đại diện, không phải số người hay sức mua thực. Cạnh tranh chỉ đếm POI OSM cùng nhóm. Tham chiếu cũng tính lại theo mẫu mới. [Kiểm thử](../../tests/features/hue-site-score.test.ts) giữ cả đối chứng OSM và kết quả mới, với bán kính 1 km, ăn uống, trọng số 40/35/25:

| Tâm | OSM công ty | Overture cơ sở | POI cạnh tranh | Điểm chỉ OSM → mẫu mới |
|---|---:|---:|---:|---:|
| Mọt | 1 | 136 | 301 | 65,26 → 64,21 |
| Highlands Coffee | 0 | 147 | 71 | 63,55 → 64,61 |
| Mr. Rado | 0 | 48 | 26 | 63,95 → 63,95 |

Biên độ 0,66 điểm không đủ cho kết luận chắc chắn. Không suy ra doanh thu, quy mô, số nhân viên hay vị thế pháp lý. Hình trong thẻ kinh doanh là minh họa ngành tự vẽ, không phải ảnh chụp địa điểm.

## Di tích và điểm tham quan

[UNESCO 678](https://whc.unesco.org/en/list/678/) xác nhận quần thể di tích Cố đô Huế được ghi danh năm 1993. [Cục Du lịch Quốc gia](https://vietnamtourism.vn/index.php/tourism/items/447/8) cung cấp mốc Ngọ Môn năm 1833. [Cổng Đà Nẵng](https://danang.gov.vn/vi/w/di-tich-quoc-gia-hai-van-quan) nêu Hải Vân Quan trên địa bàn cả Đà Nẵng và Huế. Không coi mọi điểm trưng bày là di sản UNESCO hoặc suy từ ảnh ra tình trạng mở cửa.

[Ghi công và giấy phép từng bản WebP](../../public/hue/sights/credits.json) · [Danh mục 11 ảnh và nguồn từng câu](../../src/features/hue/sights-data.ts) ghi URL Commons, tác giả, giấy phép, mô tả và thay đổi. Đã đọc thông tin tệp Commons, đối chiếu chủ thể, thu nhỏ 900 px và chuyển WebP. Giữ CC BY/CC BY-SA theo phiên bản ghi trên từng thẻ, ba tệp tác giả đưa vào phạm vi công cộng theo PD-self. Ảnh chùa Từ Hiếu và lăng Tự Đức dựa vào mô tả người đăng, chưa xác nhận bằng EXIF. Loại ảnh cửa Quảng Đức chưa rõ chủ thể. [Kiểm tra](../../tests/features/hue-sights.test.ts) đối chiếu 9 tọa độ POI; riêng [Kỳ Đài](https://www.openstreetmap.org/way/218427614) và [lăng Tự Đức](https://www.openstreetmap.org/relation/18005954) dùng điểm đại diện OSM tra ngày 16/12/2026 chỉ trong khám phá, không thêm vào 2.935 POI phân tích. Tất cả tọa độ là mốc tham khảo, không phải lối vào đã khảo sát.
