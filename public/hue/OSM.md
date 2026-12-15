# Lớp bản đồ Huế (46) từ OpenStreetMap

Ba tệp trong thư mục này: `roads.geojson`, `pois.geojson`, `companies.geojson`. Mỗi tệp là một `FeatureCollection` WGS84 (CRS84, kinh độ trước vĩ độ) theo đúng [hợp đồng lớp Huế](../../src/features/hue/model.ts). Đếm ở đây là số đối tượng trong tệp, không phải số phố duy nhất, số doanh nghiệp hay số dịch vụ đang hoạt động.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), dữ liệu lấy qua [HOT Raw Data API](https://export.hotosm.org/). Phần trích và biến đổi dữ liệu OSM trong ba tệp này được cung cấp theo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/): giữ thông báo nguồn này, liên kết giấy phép và tệp dữ liệu máy đọc được khi phát hành lại. Dữ liệu hành chính dùng để cắt có nguồn riêng, ghi bên dưới.

## Nguồn và giấy phép

- Đường: [HOT, `roads.parquet` của VNM](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/roads.parquet), ảnh chụp tệp 03/12/2026, CRS84.
- Địa điểm: [HOT, `points_of_interest.parquet` của VNM](https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/points_of_interest.parquet), cùng ảnh chụp.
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
uv run --with duckdb --with shapely scripts/hue/osm.py
```

Mặc định đọc tệp đệm trong thư mục tạm (`HUE46_CACHE`, `HUE46_ADMIN` để đổi chỗ), ghi đè ba tệp trong `public/hue/`. Không lấy mẫu, không cắt tỉa theo số lượng: mọi đoạn và điểm thỏa điều kiện đều có trong tệp. Tọa độ làm tròn 7 chữ số thập phân (khoảng 1 cm).

## Phương pháp

- **Ghép phường.** Chuẩn hóa tên OCHA và tên danh mục (bỏ dấu, chữ thường, bỏ tiền tố `Phường`/`Xã`/`Đặc khu`), được 40/40 mã. Hợp 40 đa giác thành đường bao thành phố để cắt; không thay hình học OCHA bằng tâm hay đa giác ước lượng.
- **Đường.** Giao từng đoạn với hợp 40 đa giác; 30.444 đoạn còn lại, trong đó 27.391 đoạn không tên vẫn giữ. 548 đoạn nằm ngoài thành phố mới và 54 đối tượng nguồn có hình dạng vùng (không phải tuyến) bị loại. `kind` lấy từ `highway`. Chỉ `LineString`/`MultiLineString` được ghi nên tệp không có hình vùng.
- **Kiệt, ngõ, ngách, hẻm.** `alley=true` khi tên có từ `kiệt`, `ngõ`, `ngách` hoặc `hẻm` (hoặc dạng không dấu `kiet`, `ngach`, `hem`). Phải có nội dung theo sau từ chỉ kiệt để tránh nhận nhầm các tên như Võ Văn Kiệt, Lý Thường Kiệt. So khớp giữ dấu vì `ngõ` và `Ngô` cùng thành `ngo` khi bỏ dấu. Cách này chỉ nhận diện theo tên: 259 đoạn được đánh dấu, còn lối đi không tên thì không; đường dân cư hay đường dịch vụ không mặc nhiên là kiệt.
- **Địa điểm.** Giữ 2.936 điểm nằm trong thành phố, kể cả điểm không tên (1.185). 34 node "Công ty" được tách riêng, không nằm trong tệp này. `kind` lấy lần lượt `amenity`, `shop`, `tourism`, `man_made`; `ward` là mã 5 chữ số của đa giác OCHA chứa điểm (38/40 phường có ít nhất một điểm). Nguồn có 542 đối tượng dạng vùng: mỗi vùng được thay bằng một điểm nằm **bên trong chính vùng đó** (`representative_point`, không phải tâm hình học); 43 đối tượng dạng tuyến và 20 đối tượng ngoài thành phố bị loại. `id` giữ nguyên `node/…`, `way/…`, `relation/…` để tra ngược OSM.
- **Công ty.** Lọc 34 đối tượng có tên bắt đầu "Công ty" (không phân biệt hoa thường), nhóm theo tên chuẩn hóa được 17 tên. Mỗi tên giữ **một node thật**: node có số OSM nhỏ nhất, tọa độ không đổi, `kind` từ `shop`/`man_made`, `ward` theo đa giác chứa node. Đây là mẫu địa điểm thiên về tôn thép, không phải danh bạ đầy đủ, không xác nhận trụ sở, tình trạng pháp lý hay hoạt động. Không gán tâm xã cho công ty.

| Lớp | Nguồn | Ngoài thành phố | Loại khác | Trong tệp |
| --- | --- | --- | --- | --- |
| Đường | 31.046 | 548 | 54 (hình vùng) | 30.444 (3.053 có tên, 259 kiệt/ngõ/ngách/hẻm) |
| Địa điểm | 3.033 | 20 | 43 (hình tuyến), 34 (công ty) | 2.936 (542 từ hình vùng, 1.185 không tên) |
| Công ty | 34 node | 0 | 17 node trùng tên | 17 |

## Thuộc tính

`roads.geojson`: `id` (chuỗi, `way/…`, duy nhất trong tệp), `name` (chuỗi, rỗng nếu không tên), `kind` (giá trị `highway`), `alley` (boolean).

`pois.geojson`, `companies.geojson`: `id` (`node/…`, `way/…`, `relation/…`), `name` (chuỗi, rỗng nếu không tên), `kind` (chuỗi, có thể rỗng), `ward` (mã 5 chữ số). Hình học là `Point`.

`id` không ổn định theo thời gian: OSM có thể sửa, gộp hoặc xóa đối tượng, nên chỉ dùng để tra cứu tại ảnh chụp 03/12/2026.

## Kiểm tra

`tests/features/hue-osm.test.ts` kiểm tra cấu trúc, kiểu thuộc tính, `id` duy nhất trong từng tệp, quan hệ giữa `alley` và tên, việc tách 17 công ty khỏi địa điểm, và khoảng tọa độ của Huế. Chạy `bun test tests/features/hue-osm.test.ts`.

## Hạn chế

- Đếm theo ảnh chụp; thiếu đối tượng nghĩa là thiếu dữ liệu OSM, không chứng minh thiếu dịch vụ.
- Điểm đại diện của đối tượng vùng nằm trong vùng nhưng không phải vị trí cửa hay lối vào.
- 40 phường theo OCHA và mã danh mục 2025 là hai nguồn khác nhau; sai khác địa giới đã ghi trong [khảo sát thị trường](../../docs/research/hue-market-research.md).
- Chưa đối chiếu lớp trụ sở doanh nghiệp của GIS Huế (lớp 191); không dùng số hiệu ở đó như số doanh nghiệp.
