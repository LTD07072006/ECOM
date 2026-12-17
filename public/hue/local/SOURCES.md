# Nền địa phương Huế · Huế local context

Hai tệp trong thư mục này là bản trích OpenStreetMap cho lớp nền địa phương
(`src/features/hue/local-context.ts`): nước thật và dấu chân công trình. Chúng
không thay `roads.geojson` đã phát hành, không chứa dữ liệu phân tích và không
được tải từ máy chủ bên thứ ba lúc chạy.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), dữ liệu
lấy qua [HOT Raw Data API](https://export.hotosm.org/), ảnh chụp **03/12/2026**.
Bản trích và biến đổi hình học trong hai tệp này được cung cấp theo
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/): giữ thông báo nguồn
này, liên kết giấy phép và tệp dữ liệu máy đọc được khi phát hành lại. Giao diện
phải hiện dòng ghi công `hueLocalContextAttribution` (vi/en) cạnh ghi công nền
bản đồ.

## Tệp

| Tệp | Nội dung | Đối tượng | Dung lượng | SHA-256 |
| --- | --- | --- | --- | --- |
| `water.geojson` | đa giác mặt nước + tuyến sông/kênh | 515 (307 đa giác, 208 tuyến, 71 có tên) | 306 KB | `57cd254247f862556db78c1c98a0dc3ad1039d3ec3f2a93cc0f2faea8aca6f1f` |
| `buildings.geojson` | dấu chân công trình khu lõi | 6.037 (59 có `building_levels`) | 1,27 MB | `1945cb926e0e65a23bed0e6a052d75db4f45dfeae4f262844c820fc103731e3c` |

Thuộc tính, đúng bằng những gì lớp bản đồ đọc:

- `water.geojson`: `name` (chuỗi, rỗng khi nguồn không tên), `kind` (giá trị
  `water=*` hoặc `natural=*` của nguồn, rỗng khi không có), `form` (`water` cho
  đa giác, `waterway` cho tuyến). Hình học `Polygon`/`MultiPolygon`/`LineString`
  /`MultiLineString`.
- `buildings.geojson`: `levels` (số nguyên từ `building_levels`, `null` khi nguồn
  không có). Hình học `Polygon`/`MultiPolygon`.

## Cửa sổ cắt và làm mảnh

| Lớp | Cửa sổ (kinh độ, vĩ độ) | Làm mảnh | Lọc thêm |
| --- | --- | --- | --- |
| Nước | 107,45–107,75 E · 16,35–16,60 N | đa giác 0,00004° (≈ 4 m), tuyến 0,00002° (≈ 2 m), giữ topology | chỉ đa giác/tuyến |
| Công trình | 107,55–107,62 E · 16,42–16,50 N | 0,00002° (≈ 2 m), giữ topology | bỏ đa giác dưới ≈ 12 m² |

Toạ độ làm tròn 6 chữ số thập phân (≈ 0,1 m). Không lấy mẫu, không cắt tỉa theo
số lượng, không nội suy hình học: mọi đối tượng nguồn nằm trong cửa sổ đều có
trong tệp.

## Truy vấn nguồn

Chạy bằng `uv`, đúng cách `public/hue/OSM.md` ghi cho các lớp OSM khác. Hai tệp
đệm `hue_waterways_vn411.parquet` / `hue_buildings_vn411.parquet` được tạo một
lần, sau đó mọi bước chạy lại trên tệp đệm:

```sql
-- Nước: đa giác và tuyến trong cửa sổ đô thị.
COPY (
  SELECT name_latin, water, natural_class, ST_GeometryType(geom) AS gt, geom
  FROM read_parquet('https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/waterways.parquet')
  WHERE adm1_pcode = 'VN411'
    AND bbox.xmin > 107.45 AND bbox.xmax < 107.75
    AND bbox.ymin > 16.35 AND bbox.ymax < 16.60
) TO '/tmp/hue_waterways.parquet' (FORMAT parquet);

-- Công trình: dấu chân khu lõi.
COPY (
  SELECT building_levels, geom
  FROM read_parquet('https://production-raw-data-api.s3.amazonaws.com/ISO3/VNM/_layers/osm/buildings.parquet')
  WHERE adm1_pcode = 'VN411'
    AND bbox.xmin > 107.55 AND bbox.xmax < 107.62
    AND bbox.ymin > 16.42 AND bbox.ymax < 16.50
    AND ST_Area(geom) > 0.000000001
) TO '/tmp/hue_buildings.parquet' (FORMAT parquet);
```

Sau đó, với `duckdb` + extension `spatial` đã nạp:

```sql
SELECT json_group_array(json_object(
  'type', 'Feature',
  'properties', json_object('name', coalesce(name_latin,''),
    'kind', coalesce(water, natural_class, ''),
    'form', CASE WHEN gt IN ('POLYGON','MULTIPOLYGON') THEN 'water' ELSE 'waterway' END),
  'geometry', CAST(ST_AsGeoJSON(
    CASE WHEN gt IN ('POLYGON','MULTIPOLYGON')
      THEN ST_SimplifyPreserveTopology(geom, 0.00004)
      ELSE ST_Simplify(geom, 0.00002) END) AS JSON)
)) FROM /tmp/hue_waterways.parquet;

SELECT json_group_array(json_object(
  'type', 'Feature',
  'properties', json_object('levels', try_cast(building_levels AS INTEGER)),
  'geometry', CAST(ST_AsGeoJSON(
    ST_SimplifyPreserveTopology(geom, 0.00002)) AS JSON)
)) FROM /tmp/hue_buildings.parquet;
```

Ghi kết quả thành `FeatureCollection` với dấu phẩy phân cách, làm tròn toạ độ 6
chữ số, sắp xếp theo thứ tự nguồn trả về. Chạy lại trên cùng ảnh chụp cho ra tệp
giống từng byte.

## Vì sao chỉ có hai lớp này

- **Nước.** `waterways.parquet` của HOT chứa cả `natural=water` dạng vùng (sông
  Hương, hồ, hào thành, đầm) và `waterway=*` dạng tuyến (kênh, suối). Không suy
  ra vùng nước từ tuyến, không vẽ thêm ao không có trong nguồn.
- **Công trình.** `buildings.parquet` có dấu chân nhưng **không** có chiều cao;
  chỉ 59/6.037 dấu chân có `building_levels`. Vì vậy 3D chỉ dựng đúng 59 khối đã
  đo, cao `levels × 3,2 m` (một tầng 3,2 m là quy ước vẽ, không phải số đo);
  phần còn lại nằm phẳng. Không dùng `height`/`num_floors` của Overture: đó là
  trường do mô hình suy ra, không phải dữ liệu đã kiểm chứng.
- **Tên phố.** Lấy từ `public/hue/roads.geojson` đã phát hành (3.053 đoạn có tên,
  259 kiệt/ngõ/ngách/hẻm), không trích lại ở đây.
- **Không có dữ liệu Overture** trong hai tệp này.

## Hạn chế

- Chỉ phủ cửa sổ ở trên. Ngoài cửa sổ, nước và công trình là của nền bản đồ
  WeMap (khi bật nền trực tuyến) hoặc không có (nền cục bộ).
- Tên nước lấy `name_latin` của HOT nên **không dấu** (`Song Huong`); tên phố
  trong `roads.geojson` giữ đủ dấu.
- `levels` là số tầng tại nguồn, không phải chiều cao đã đo; 5.978 dấu chân không
  có số tầng nên không dựng khối.
- Ảnh chụp 03/12/2026: thiếu một con kênh nghĩa là thiếu trong OSM tại thời điểm
  đó, không chứng minh kênh không tồn tại. `id` OSM không được giữ trong bản
  trích, nên muốn tra ngược phải đối chiếu theo hình học và ảnh chụp.
- Bản trích chỉ để vẽ nền: không dùng để đo diện tích, đếm công trình hay kết
  luận về xây dựng.

## Kiểm tra

`tests/features/hue-local-context.test.ts` kiểm tra số lượng, kiểu hình học,
khoảng toạ độ, quan hệ `levels`/`null`, màu từng chế độ, cờ chống chồng nhãn,
ngưỡng zoom và tính idempotent của `installLocalContext`.

```bash
bun test tests/features/hue-local-context.test.ts
```
