# Lớp bản đồ Huế (46) từ OpenStreetMap

Ba tệp trong thư mục này: `roads.geojson`, `pois.geojson`, `companies.geojson`. Mỗi tệp là một `FeatureCollection` WGS84 (CRS84, kinh độ trước vĩ độ) theo đúng [hợp đồng lớp Huế](../../src/features/hue/model.ts). Đếm ở đây là số đối tượng trong tệp, không phải số phố duy nhất, số doanh nghiệp hay số dịch vụ đang hoạt động.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), dữ liệu lấy qua [HOT Raw Data API](https://export.hotosm.org/). Phần trích và biến đổi dữ liệu OSM trong ba tệp này được cung cấp theo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/): giữ thông báo nguồn này, liên kết giấy phép và tệp dữ liệu máy đọc được khi phát hành lại. Dữ liệu hành chính dùng để cắt có nguồn riêng, ghi bên dưới.

## Cơ sở kinh doanh bổ sung · 18/11/2026 (rá soát 25/12/2026)

Lớp công ty nay có **932 cơ sở** Overture Maps Foundation (762 mẫu, trong đó **28 DN** xác minh pháp nhân qua VietQR/GDT, cộng 170 bản cần duyệt) cùng **19 điểm công ty OSM** (10 mẫu, trong đó **9 DN** xác minh VietQR/GDT, cộng 9 bản cần duyệt); tổng cộng **951 bản ghi** (772 mẫu với **37 pháp nhân đã xác minh**, 179 cần duyệt). Không cộng với POI để đếm pháp nhân. Phần mô tả “Công ty” bên dưới giải thích quy trình tách 19 điểm OSM từ 34 node gốc.

[Tệp nguồn Places](https://stac.overturemaps.org/2026-11-18.0/places/place/00013/00013.json) · [hướng dẫn](https://docs.overturemaps.org/guides/places/) · [CDLA-Permissive-2.0](CDLA-Permissive-2.0.txt). Phát hành cơ sở dữ liệu kết hợp theo ODbL 1.0, kèm nguyên văn CDLA cho phần Places. Bản trích độc lập [places.json](../../data/hue/places.json) theo CDLA: ID, kinh độ, vĩ độ, tên, nhóm, mã địa bàn OCHA, confidence. Tải tệp Parquet ở assets.aws.href rồi chạy `uv run --with duckdb==2.0.1 --with shapely==2.2.0 python scripts/hue/businesses.py /tmp/places.parquet > /tmp/places.json`; đối chiếu trước khi thay bản trích. Mã kiểm SHA-256 cố định, chỉ giữ nguồn meta + Overture cùng CDLA, confidence ≥ 0,75, điểm trong đa giác và loại hình chọn trong mã; bỏ tên chứa thông tin liên hệ, một số tin rao, điểm trùng tọa độ và bản ghi cùng tên trong bán kính ≤ 150 m (ưu tiên confidence cao hơn rồi ID). Ở bước dựng `companies.geojson` (`scripts/hue/osm.py`), bản ghi cùng tên cách 150–500 m hoặc gắn số nhà cụ thể/nhãn chi nhánh đơn lẻ (`chi nhánh`, `cn …`) được giữ với `sample=false`, `verification="review"`; chuỗi cách > 500 m không gắn số nhà cụ thể (ví dụ Điện máy XANH, Viettel Store, FPT Shop) được giữ nguyên là điểm mẫu hợp lệ. Một thương hiệu vẫn có thể xuất hiện ở nhiều nơi; không xác nhận cơ sở độc lập. Không lấy số điện thoại, email, địa chỉ riêng, liên kết mạng xã hội hay trường nhạy cảm.

## Nguồn và giấy phép

- Đường: [HOT, `roads.parquet` của VNM](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/roads.parquet), ảnh chụp tệp 03/12/2026, CRS84.
- Địa điểm: [HOT, `points_of_interest.parquet` của VNM](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/points_of_interest.parquet), cùng ảnh chụp. Các trường `opening_hours`, `addr_full`, `addr_housenumber`, `addr_street` lấy nguyên từ ảnh chụp này.
- Địa giới để cắt: [OCHA COD-AB Việt Nam, bản 1 hiệu lực 18/02/2026](https://data.humdata.org/dataset/cod-ab-vnm), [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/), 40 đa giác cấp xã/phường của `adm1_pcode=VNM.011`. Chỉ dùng để cắt hình học và gán phường, không phải phân định pháp lý.
- Mã phường 5 chữ số: [`data/sprint1/administration.json`](../../data/sprint1/administration.json) (Cục Thống kê), ghép tên chuẩn hóa trong mã cha `46`. Không coi `VNM.011` hay `VN411` là mã Việt Nam.

## Truy vấn nguồn

`adm1_pcode='VN411'` là nhãn cũ của Thừa Thiên Huế trong ảnh chụp HOT, không phải địa giới hiện tại; địa giới mới được cắt sau đó. Tệp đệm được tạo đúng một lần, sau đó mọi bước chạy lại trên tệp đệm:

```sql
COPY (
  SELECT * FROM read_parquet('https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/roads.parquet')
  WHERE adm1_pcode = 'VN411'
) TO 'hue_roads_vn411.parquet' (FORMAT parquet);
-- 31.046 đoạn

COPY (
  SELECT * FROM read_parquet('https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/points_of_interest.parquet')
  WHERE adm1_pcode = 'VN411'
) TO 'hue_poi_vn411.parquet' (FORMAT parquet);
-- 3.033 đối tượng
```

Tệp đệm dùng cho lần dựng này (sha256): `hue_roads_vn411.parquet` `59c29e508ac27c15b6bdb6bc532066f9eac9d5011d8760a536a37a10beaae96c`, `hue_poi_vn411.parquet` `7329e165809878ff9b018242a9510a214a95796acae8e16e2e94689bd0b926cd`, `hue.raw.json` (OCHA, trích `adm2` của `VNM.011`) `c2828f9915479d3599c6caf0181ff5f9269d483c76580de551398bef09e80bd0`.

## Dựng lại

```bash
bash scripts/hue/import.sh
```

Mặc định đọc tệp đệm trong thư mục tạm (`HUE46_CACHE`, `HUE46_ADMIN` để đổi chỗ), dựng ba lớp OSM trong thư mục tạm rồi chạy kiểm tra hình học, độ phủ, số lượng và giá trị theo địa bàn trước khi thay tệp. Báo cáo thay đổi: `docs/qa/hue-quality.json`. Cập nhật kỳ và bảng nguồn khi đổi ảnh chụp. CI chạy `uv run --with shapely==2.2.0 --with pyproj==3.8.0 --with numpy scripts/hue/quality.py --check`. Không lấy mẫu, không cắt tỉa theo số lượng: mọi đoạn và điểm thỏa điều kiện đều có trong tệp. Tọa độ làm tròn 7 chữ số thập phân (khoảng 1 cm). Chạy lại trên cùng ảnh chụp cho ra tệp giống từng byte.

## Phương pháp

- **Ghép phường.** Chuẩn hóa tên OCHA và tên danh mục (bỏ dấu, chữ thường, bỏ tiền tố `Phường`/`Xã`/`Đặc khu`), được 40/40 mã. Hợp 40 đa giác thành đường bao thành phố để cắt; không thay hình học OCHA bằng tâm hay đa giác ước lượng.
- **Đường.** Giao từng đoạn với hợp 40 đa giác; 30.444 đoạn còn lại, trong đó 27.391 đoạn không tên vẫn giữ. 548 đoạn nằm ngoài thành phố mới và 54 đối tượng nguồn có hình dạng vùng (không phải tuyến) bị loại. `kind` lấy từ `highway`. Chỉ `LineString`/`MultiLineString` được ghi nên tệp không có hình vùng.
- **Kiệt, ngõ, ngách, hẻm.** `alley=true` khi tên có từ `kiệt`, `ngõ`, `ngách` hoặc `hẻm` (hoặc dạng không dấu `kiet`, `ngach`, `hem`). Phải có nội dung theo sau từ chỉ kiệt để tránh nhận nhầm các tên như Võ Văn Kiệt, Lý Thường Kiệt. So khớp giữ dấu vì `ngõ` và `Ngô` cùng thành `ngo` khi bỏ dấu. Cách này chỉ nhận diện theo tên: 259 đoạn được đánh dấu, còn lối đi không tên thì không; đường dân cư hay đường dịch vụ không mặc nhiên là kiệt.
- **Địa điểm.** Giữ 2.935 điểm nằm trong thành phố, kể cả điểm không tên (1.181 sau khi bổ sung 4 tên đã có trên OSM Live). 34 node "Công ty" được tách sang tệp công ty, không nằm trong tệp này. `kind` lấy lần lượt `amenity`, `shop`, `tourism`, `man_made`; `ward` là mã 5 chữ số của đa giác OCHA chứa điểm (38/40 phường có ít nhất một điểm). Nguồn có 542 đối tượng dạng vùng: mỗi vùng được thay bằng một điểm nằm **bên trong chính vùng đó** (`representative_point`, không phải tâm hình học), đánh dấu `representative=true` và `verification="representative"`; 43 đối tượng dạng tuyến và 20 đối tượng ngoài thành phố bị loại. `id` giữ nguyên `node/…`, `way/…`, `relation/…` để tra ngược OSM; 22 node đã xóa trên OSM Live và 26 bản trùng gần ≤ 30 m được đánh dấu `verification="review"`; thẻ `wikidata=Q6663916` gán nhầm ở nguồn trên `node/4045127792` được chặn.
- **Địa chỉ, giờ mở cửa.** `address` lấy `addr_full` khi nguồn có; nếu không, ghép số nhà với tên đường khi có tên đường (575 điểm). Điểm chỉ có số nhà mà không có tên đường thì để `address=null` vì số nhà một mình không phải địa chỉ. `openingHours` lấy nguyên `opening_hours` (292 điểm). Không suy đoán giờ mở cửa hay địa chỉ từ tên điểm.
- **Cơ sở thương mại.** `establishment=true` chỉ khi hội đủ ba điều kiện từ nguồn: có tên, có `addr_street`, và ngành là thương mại — `shop`, hoặc `amenity` thuộc nhóm ăn uống/tài chính/nhiên liệu/nhà thuốc/chợ/dịch vụ, hoặc `tourism` lưu trú. Được 456 điểm (quán cà phê 130, nhà hàng 127, khách sạn 64, …). Đây là điểm trên bản đồ, không phải pháp nhân hay cơ sở đã đăng ký; `companies.geojson` là tệp riêng và không trùng `id`.
- **Công ty.** Lọc 34 node có tên bắt đầu "Công ty" (không phân biệt hoa thường), nhóm theo tên chuẩn hóa được 17 tên. Mỗi tên giữ **một node tham chiếu**: node có số OSM nhỏ nhất, tọa độ không đổi, `kind` từ `shop`/`man_made`, `ward` theo đa giác chứa node. 15 tên có hai node trùng cả tên lẫn tọa độ nên cả hai `id` nguồn được ghi trong `sourceIds` của cùng một feature. 2 tên còn lại có node thứ hai ở tọa độ khác: node đó thành feature riêng `sample=false`, `verification="review"`, không gộp theo tên và không suy ra chi nhánh hay pháp nhân. Phần OSM có 19 feature cho đủ 34 node. `address` lấy `addr_full` của nguồn, không hình thành địa chỉ mới. Đây là mẫu địa điểm thiên về tôn thép, không xác nhận trụ sở, tình trạng pháp lý hay hoạt động. Không gán tâm xã cho công ty.

| Lớp | Nguồn | Ngoài thành phố | Loại khác | Trong tệp |
| --- | --- | --- | --- | --- |
| Đường | 31.046 | 548 | 54 (hình vùng) | 30.444 (3.053 có tên, 259 kiệt/ngõ/ngách/hẻm) |
| Địa điểm | 3.033 | 20 | 43 (hình tuyến), 34 (công ty), 1 (chỉ dẫn xâm nhập trái phép, loại `node/12622178803` tại nguồn) | 2.935 (542 từ hình vùng, 1.181 không tên, 456 cơ sở thương mại) |
| Công ty | 34 node OSM + 992 Overture Places | 0 | 15 nghi trùng OSM + 44 xung đột loại hình + 1 trùng tên gần ≤ 150 m; rà soát VietQR/OSM 25/12/2026: 179 cần duyệt, 772 mẫu (37 DN xác minh VietQR/GDT) | 951 (772 mẫu + 179 cần duyệt) |

## Trùng tọa độ và cần duyệt

Không gộp đối tượng theo tên: mỗi đối tượng nguồn vẫn là một feature và giữ `id` riêng, người dùng phải chọn được từng điểm. Có 5 nhóm điểm trong `pois.geojson` dùng chung một tọa độ; 4 nhóm trùng cả tên. Cả 10 điểm đều `verification="review"`. Bốn trường hợp có tên được rà riêng:

| Tên | Hai `id` nguồn | Tọa độ dùng chung | Xử lý |
| --- | --- | --- | --- |
| Hộ Kinh Doanh Hương Toàn (`trade`) | `node/14305328595`, `node/14305374229` | 107.518412, 16.481214 | Giữ cả hai feature, chờ đối chiếu thực địa |
| Nhà Máy Tôn Bảo Khánh Thủy Dương (`works`) | `node/14305374233`, `node/14305328599` | 107.609416, 16.438509 | Giữ cả hai feature, chờ đối chiếu thực địa |
| Doanh Nghiệp Tư Nhân Kim Thuận (`trade`) | `node/14305328596`, `node/14305374230` | 107.558191, 16.492516 | Giữ cả hai feature, chờ đối chiếu thực địa |
| Nhà Máy Cán Tôn Dương Khánh (`works`) | `node/14305346306`, `node/14305374240` | 107.741218, 16.425097 | Giữ cả hai feature, chờ đối chiếu thực địa |
| (không tên, `motorcycle_repair`) | `node/14285469201` ("Sua xe Thao"), `node/14285427601` | 108.0089701, 16.2705082 | Giữ cả hai, không gộp theo tên gần giống |

Hai nhóm công ty cùng tên ở tọa độ khác cũng không gộp, và cũng không được coi là chi nhánh:

| Tên | Node tham chiếu (`sample=true`) | Node cần duyệt (`sample=false`) | Ghi chú |
| --- | --- | --- | --- |
| Công Ty TNHH Hùng Huy Group (NMT Phượng Nông) | `node/14305374224` (107.7267017, 16.3698093) | `node/14305328590` (107.765398, 16.351182) | Cùng `addr_full` (`X. Lộc Bổn` → `Xã Hưng Lộc`, NQ 1675/2025), ưu tiên node đúng xã làm mẫu |
| Công Ty TNHH Tôn Thép Vật Liệu Xây Dựng Dương Phát | `node/14305374237` (107.5957913, 16.514032) | `node/14305346303` (107.628402, 16.491218) | Cùng `addr_full` (`Phường Dương Nỗ`), ưu tiên node đúng phường làm mẫu |

## Chiều dài theo phường, xã

Sau khi cắt theo thành phố, `scripts/hue/roads.py` giao từng đoạn với đa giác đã công bố và lưu `wardMeters` theo mã hành chính. Phần trùng biên chỉ tính một lần cho mã nhỏ nhất. Từng phần đo theo cung tròn lớn (bán kính 6.371.008,8 m), làm tròn đến 0,1 m. Có 679 đoạn thuộc nhiều địa bàn, tổng cộng 8.906,2753 km sau làm tròn. Không cộng toàn tuyến cho từng địa bàn. Các thẻ `lanes`, `oneway` và `surface` giữ nguyên giá trị nguồn nếu có.

## Thuộc tính

`roads.geojson`: `id` (chuỗi, `way/…`, duy nhất trong tệp), `name` (chuỗi, rỗng nếu không tên), `kind` (giá trị `highway`), `alley` (boolean).

`pois.geojson`: `id` (`node/…`, `way/…`, `relation/…`), `name` (chuỗi, rỗng nếu không tên), `kind` (chuỗi, có thể rỗng), `ward` (mã 5 chữ số), `address` (chuỗi hoặc `null`), `openingHours` (chuỗi hoặc `null`), `representative` (boolean, `true` khi điểm thay cho một đối tượng dạng vùng), `establishment` (boolean, xem mục Phương pháp), `verification` (xem bên dưới), `sourceIds` (mảng chuỗi, hiện có một phần tử bằng `id`). Hình học là `Point`.

`companies.geojson`: 932 cơ sở có `siteType=overture-place`, `id=overture/…`, `source=overture`, ngày `sourceDate`, `confidence`, `name`, `kind`, `ward`, `sourceIds` và `establishment=true`, gồm 762 điểm mẫu (`sample=true`, trong đó **28 DN** đạt `verifiedBusiness=true` qua VietQR/GDT khớp phường sau 2025) và 170 bản ghi cần rà soát (`sample=false`, `verification=review`: MST chấm dứt/tạm ngừng, sai phường, sales cá nhân/HKD, nhiễu phân loại hoặc trùng lặp). Cờ `establishment=true` đánh dấu cơ sở tại nguồn này, không dùng để cộng chung với 456 POI thương mại. Loại 15 điểm nghi trùng tên với OSM trong 50 m, 44 tên xung đột ngành/phi doanh nghiệp và 1 bản trùng tên gần ≤ 150 m từ 992 ứng viên; các chuỗi cách > 300 m được giữ nguyên (`Điện máy XANH`: 5, `Viettel Store`: 3, `FPT Shop`: 3). Phần OSM có `siteType=osm-company`, `id` (`node/…`), `name`, `kind`, `ward`, `address` (chuỗi hoặc `null`), `sample` (boolean: `true` cho 10 node đúng địa bàn gồm **9 DN** đạt `verifiedBusiness=true`, `false` cho 9 node lệch phường/trùng tên khác tọa độ), `verification`, `sourceIds`. Hình học là `Point`.

`verification` dùng ba mức, chỉ mô tả cách có được điểm chứ không phải đã xác minh thực địa:

- `unverified`: một điểm OSM, chưa đối chiếu ngoài hiện trường.
- `representative`: điểm nằm trong vùng của chính đối tượng dạng vùng, không phải cổng hay lối vào.
- `review`: dùng chung tọa độ với điểm khác trong cùng tệp, hoặc cùng tên công ty ở tọa độ khác; giữ nguyên để rà soát.

`id` không ổn định theo thời gian: OSM có thể sửa, gộp hoặc xóa đối tượng, nên chỉ dùng để tra cứu tại ảnh chụp 03/12/2026.

## Kiểm tra

`tests/features/hue-osm.test.ts` kiểm tra cấu trúc, kiểu thuộc tính, `id` duy nhất trong từng tệp, quan hệ giữa `alley` và tên, việc giữ đủ 34 node công ty qua `sourceIds`, việc không gộp điểm trùng tọa độ, mức `verification`, và khoảng tọa độ của Huế. `scripts/hue/osm-import.test.ts` chạy lại `scripts/hue/osm.py` khi có tệp đệm và `uv`, rồi so `pois.geojson` và `companies.geojson` với tệp đã phát hành từng byte.

Các con số 30.444 / 259 / 2.935 / 1.181 / 19 / 10 / 34 / 456 (cùng 37 DN `verifiedBusiness=true`) trong bộ kiểm thử gắn với ảnh chụp 03/12/2026 và đợt rà soát 25/12/2026; ảnh chụp mới cập nhật khối `SNAPSHOT` đó. Quy tắc luôn đúng (giữ mọi `id` nguồn, không gộp theo tên, không suy ra pháp nhân khi thiếu xác nhận) được kiểm riêng, không phụ thuộc số lượng.

Chạy `bun test tests/features/hue-osm.test.ts scripts/hue/osm-import.test.ts`.

## Hạn chế

- Đếm theo ảnh chụp; thiếu đối tượng nghĩa là thiếu dữ liệu OSM, không chứng minh thiếu dịch vụ.
- Điểm đại diện của đối tượng vùng nằm trong vùng nhưng không phải vị trí cửa hay lối vào.
- `establishment` và `companies` là hai cách nhìn khác nhau: một bên là điểm thương mại có tên đường trong OSM, một bên là mẫu 772 điểm công ty (10 OSM + 762 Overture, trong đó 37 pháp nhân đã xác minh MST/trạng thái/phường qua VietQR API ngày 25/12/2026; tách riêng 179 điểm cần duyệt). Các điểm chưa gắn `verifiedBusiness=true` vẫn chưa xác nhận tư cách pháp nhân hay tình trạng hoạt động.
- 40 phường theo OCHA và mã danh mục 2025 là hai nguồn khác nhau; sai khác địa giới đã ghi trong [khảo sát thị trường](../../docs/research/hue-market-research.md).
- Không công bố bản ghi GIS Huế lớp 191; số đếm tổng hợp không phải số doanh nghiệp.
