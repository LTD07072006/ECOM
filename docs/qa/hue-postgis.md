# HUE-24 · Kiểm chứng truy vấn không gian bằng PostGIS

> **Mốc lịch sử, không dùng số cũ cho slide.** [Bản đối soát 16/12/2026](../research/hue-defense.md) cập nhật 2.935 POI (1.750 có tên), 17 điểm công ty OSM + 951 cơ sở Overture trong mẫu và 2 điểm chờ duyệt ngoài mẫu.

Đối chiếu các tệp Huế trong nhánh này bằng PostgreSQL 16 + PostGIS 3.4 trên máy cục bộ. `tests/db/hue-spatial.integration.test.ts` chỉ tạo năm bảng tạm trong phiên, không sửa dữ liệu công bố hay lược đồ ứng dụng.

Kết quả lần chạy gần nhất: **7/7 đạt, 194 lệnh kiểm tra, 0,822 giây**, dưới mức 15 giây của bản phát hành.

## Đơn vị và hệ tọa độ

| Lớp | CRS nạp vào | Đơn vị đọc | Cách lấy mét |
| --- | --- | --- | --- |
| `pois.geojson`, `wards.geojson`, `roads.geojson` | EPSG:4326 (độ kinh/vĩ, giữ nguyên như tệp công bố) | độ | `ST_Length(…::geography)`, `ST_Distance(…::geography, …)` |
| Vị từ và cắt hình học | mặt phẳng độ, giống `scripts/hue/roads.py` (shapely) | độ | chỉ dùng để chọn phần giao, không đọc ra mét |
| Khoảng cách, bán kính | `geography` (ellipsoid WGS84) | mét | `ST_DWithin(a::geography, b::geography, 1000)` |

Trình duyệt tính bằng haversine trên mặt cầu trung bình: bán kính 6.371 km trong `src/features/hue/points.ts`, 6.371.008,8 m trong `src/features/hue/roads.ts`. `geography` của PostGIS tính trên ellipsoid nên số mét luôn lệch một phần nhỏ; bài kiểm thử đo đúng độ lệch đó thay vì giả định hai bên bằng nhau. Không truy vấn nào dưới đây đọc độ kinh/vĩ thành mét.

## Cách chạy

Cụm PostgreSQL cục bộ của máy chưa cài PostGIS, nên cần một cơ sở dữ liệu dùng một lần. Ảnh `postgis/postgis:16-3.4` đã có sẵn trên máy:

```bash
docker run --rm -d --name hue-postgis-test \
  -e POSTGRES_PASSWORD='<mật khẩu tạm>' -e POSTGRES_DB=hue_spatial_test \
  -p 127.0.0.1:55433:5432 postgis/postgis:16-3.4

RUN_DB_TESTS=1 \
DATABASE_URL='postgres://postgres:<mật khẩu tạm>@127.0.0.1:55433/hue_spatial_test' \
bun test tests/db/hue-spatial.integration.test.ts
```

**Chốt an toàn.** Bài kiểm thử chỉ chạy khi `RUN_DB_TESTS=1` **và** `DATABASE_URL` trỏ tới máy vòng lặp (`localhost`, `127.0.0.1`, `::1`) **và** tên cơ sở dữ liệu là `hue_spatial_test` hoặc khớp `ecom_inquiry_it_[a-z0-9_]+` như cổng phát hành. URL chỉ nhận giao thức PostgreSQL và không nhận tham số truy vấn. Mọi đích khác bị bỏ qua, không ghi gì. Ba trường hợp đã thử: thiếu `RUN_DB_TESTS` → 7 bỏ qua; tên cơ sở dữ liệu `postgres` → 7 bỏ qua; máy chủ ngoài vòng lặp → 7 bỏ qua. Bài kiểm thử cũng khẳng định cả năm bảng nó dùng đều có `relpersistence = 't'` (bảng tạm) và đặt `statement_timeout = '15s'` trước mọi truy vấn.

## Bằng chứng đo được

Dữ liệu ảnh chụp 03/12/2026: 2.936 POI, 40 phường/xã, 30.444 đoạn đường.

### Bán kính và thứ tự theo mét

Hai điểm mẫu có nguồn là quán cà phê. Đếm quán `kind = 'cafe'` trong 1.000 m, so với haversine phía trình duyệt:

| Tâm | Trình duyệt (haversine) | PostGIS `ST_DWithin(geography)` | Toàn bộ POI trong 1.000 m (trình duyệt / PostGIS) |
| --- | ---: | ---: | --- |
| `node/10612962605` | 56 | 56 | 310 / 310 |
| `node/10650977389` | 96 | 96 | 728 / 729 |

Thứ tự theo `order by geom::geography <-> tâm::geography` trùng khớp **toàn bộ** danh sách với thứ tự haversine, không chỉ 5 điểm đầu: 56/56 và 96/96 cùng thứ tự. Khoảng cách lệch tối đa **4,70 m** và **4,58 m**, sai lệch tương đối tối đa quan sát được **0,480%**; ngưỡng kiểm thử là giá trị lớn hơn giữa 1 m và 0,5%. Toán tử `<->` sắp thứ tự theo mặt cầu; `ST_Distance` và `ST_DWithin` mặc định dùng ellipsoid.

Một điểm khác biệt có thật: tổng số POI (không lọc loại) quanh `node/10650977389` là **728 theo trình duyệt, 729 theo PostGIS**. Điểm chênh nằm sát mốc 1.000 m, nơi mặt cầu và ellipsoid lệch nhau vài mét. Đây là lý do phải ghi rõ phép đo dùng mặt cầu hay ellipsoid, không phải lỗi của một bên.

### Chỉ mục không gian

Chỉ mục `create index … using gist ((geom::geography))` là dạng cần thiết: chỉ mục trên `geom` đơn thuần **không** phục vụ được `ST_DWithin(geom::geography, …)` vì biểu thức không khớp. Sau `analyze`, kế hoạch thực thi dùng `Bitmap Index Scan` trên `hue_pois_geography_gix` ngay với 2.936 dòng, không cần tắt `seqscan`:

```text
Aggregate → Bitmap Heap Scan → Bitmap Index Scan (hue_pois_geography_gix)
```

### Gán điểm vào phường, xã khi điểm nằm trên biên

Hai ô vuông thử chia nhau đường kinh tuyến 101. Một điểm đặt đúng trên đường đó cho kết quả:

- `ST_Within` trả `false` cho **cả hai** phường, vì biên không thuộc phần trong. Dùng `ST_Within` sẽ mất điểm chứ không gán sai.
- `ST_Covers` trả `true` cho **cả hai**, nên vòng lặp "mỗi phường mà `ST_Covers`" sẽ đếm hai lần.
- Quy tắc chọn mã nhỏ nhất cho đúng **một** kết quả. Với ba điểm mẫu (một trên biên, một trong mỗi phường): 3 điểm → 3 lượt gán, `00001` nhận 2, `00002` nhận 1. Không trùng, không mất.

### Cắt đoạn đường qua nhiều phường

Đường tổng hợp cắt ba ô vuông: tổng 306.751,69 m, ba phần 98.599,04 / 109.554,48 / 98.599,04 m, tổng các phần bằng 1,000003 lần tổng đoạn (chênh 0,86 m trên 306 km do điểm cắt được chèn trên mặt phẳng độ, không nằm trên vòng tròn lớn). Nếu không cắt, mỗi phường nhận cả 306.751,69 m và tổng thành ba lần. Bài kiểm thử khẳng định tổng các phần bằng tổng đoạn trong 0,01% và **không** phường nào nhận trọn chiều dài.

Đường thật `way/242927538` (Đường tỉnh 25) có `wardMeters` ở ba phường:

| Mã phường | PostGIS cắt theo đa giác | `wardMeters` công bố | Lệch |
| --- | ---: | ---: | ---: |
| 19813 | 8.531,2 m | 8.548,5 m | −17,3 m (−0,20%) |
| 19960 | 1.934,4 m | 1.940,2 m | −5,8 m (−0,30%) |
| 19969 | 125,6 m | 125,7 m | −0,1 m (−0,09%) |
| **Tổng** | **10.591,2 m** | **10.614,4 m** | — |

Tổng chiều dài hình học của đoạn là 10.591,2 m và **tổng ba phần bằng đúng tổng đoạn** (chênh 0,00 m): cắt theo phường không nhân đôi cũng không bỏ mét nào. Tập mã phường hai bên trùng khít.

### Đường dọc biên chung

Đoạn thử dài 33.182,83 m nằm hoàn toàn trên kinh tuyến 101° giữa hai ô. Cả hai ô cùng thỏa `ST_Covers`. Chọn mã nhỏ nhất (`00001`) trước khi đo cho một lượt gán, không mất hoặc nhân đôi chiều dài. Không giả định kết quả phép giao trùng biên của mọi phiên bản GEOS: trên ảnh PostGIS 3.4 đã chạy, phép giao với từng ô trả về đường rỗng. Phép thử này chỉ xét đoạn nằm trọn trên biên; với đường hỗn hợp, bộ nhập cắt đường ra từng phần trước khi gán.

### Phạm vi sử dụng

Cổng `test:release db` phát hiện tệp kiểm thử trong `tests/db` và không chấp nhận bỏ qua. Đây là đối chiếu ngoại tuyến, không phải API bản đồ mới. Hai tâm và một đường thật là mốc riêng của ảnh chụp 03/12/2026, cần chọn lại khi đổi nguồn. Giao diện vẫn tính trực tiếp trong trình duyệt; chưa chuyển dữ liệu sang dịch vụ không gian hay tạo vector tiles.
