# HUE-24 · Kiểm chứng truy vấn không gian bằng PostGIS

Đã kiểm chứng [HUE-24](../…/../README.md) trên [bản đồ thị trường Huế](https://ecommerce-int3506e.tretrauit.me/hue) bằng SQL thật, chạy trên PostgreSQL 16 + PostGIS 3.4 dựng tạm tại `127.0.0.1`. Bài kiểm thử nằm ở `tests/db/hue-spatial.integration.test.ts`, chỉ tạo bảng tạm (`pg_temp`) trong một cơ sở dữ liệu dùng một lần; không sửa lược đồ, không chạy migration, không ghi vào dữ liệu đã công bố.

Kết quả lần chạy gần nhất: **7/7 đạt, 197 lệnh kiểm tra, 0,79 giây**, dưới mức 15 giây của bản phát hành.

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

**Chốt an toàn.** Bài kiểm thử chỉ chạy khi `RUN_DB_TESTS=1` **và** `DATABASE_URL` trỏ tới máy vòng lặp (`localhost`, `127.0.0.1`, `::1`) **và** tên cơ sở dữ liệu khớp `hue_spatial_test`. Mọi đích khác bị bỏ qua, không ghi gì. Ba trường hợp đã thử: thiếu `RUN_DB_TESTS` → 7 bỏ qua; tên cơ sở dữ liệu `postgres` → 7 bỏ qua; máy chủ ngoài vòng lặp → 7 bỏ qua. Bài kiểm thử cũng khẳng định cả năm bảng nó dùng đều có `relpersistence = 't'` (bảng tạm) và đặt `statement_timeout = '15s'` trước mọi truy vấn.

## Bằng chứng đo được

Dữ liệu ảnh chụp 03/12/2026: 2.936 POI, 40 phường/xã, 30.444 đoạn đường.

### Bán kính và thứ tự theo mét

Hai điểm mẫu có nguồn là quán cà phê. Đếm quán `kind = 'cafe'` trong 1.000 m, so với haversine phía trình duyệt:

| Tâm | Trình duyệt (haversine) | PostGIS `ST_DWithin(geography)` | Toàn bộ POI trong 1.000 m (trình duyệt / PostGIS) |
| --- | ---: | ---: | --- |
| `node/10612962605` | 56 | 56 | 310 / 310 |
| `node/10650977389` | 96 | 96 | 728 / 729 |

Thứ tự theo `order by geom::geography <-> tâm::geography` trùng khớp **toàn bộ** danh sách với thứ tự haversine, không chỉ 5 điểm đầu: 56/56 và 96/96 cùng thứ tự. Khoảng cách lệch tối đa **4,70 m** và **4,58 m**, tương đương **0,480%** ở mốc 1 km; bài kiểm thử dùng ngưỡng 0,5%.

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

Tổng chiều dài hình học của đoạn là 10.591,2 m và **tổng ba phần bằng đúng tổng đoạn** (chênh 0,00 m): cắt theo phường không nhân đôi cũng không bỏ mét nào. Tập mã phường hai bên trùng khít. Đường `way/717870013` lệch nhiều nhất **−0,38%**, `way/844126174` lệch **−0,18%**; mức lệch một chiều này là do `wardMeters` tính trên mặt cầu còn `geography` tính trên ellipsoid.

### Đường nằm dọc biên chung

Đây là ca đáng ghi lại. Đoạn thẳng chạy đúng trên biên chung của hai phường:

- `ST_Intersection(đoạn, đa giác)` trả về đoạn rỗng cho **cả hai** phường: 0 m mỗi bên. Không đếm trùng, nhưng **mất** toàn bộ 33.182,83 m nếu chỉ dùng phép giao.
- Phần còn lại sau khi trừ hợp các phần trong của mọi phường đúng bằng 33.182,83 m. Gán phần dư đó cho phường mã nhỏ nhất bao nó (`ST_Covers`) cho ra **một** lượt gán duy nhất, đúng chiều dài, không cộng dồn.

Vì vậy quy tắc đúng là hai bước: cắt phần trong theo từng phường để lấy chiều dài liên phường, rồi gán riêng phần dư nằm trên biên cho mã nhỏ nhất. Chỉ một bước `ST_Intersection` là đủ cho đường cắt ngang nhưng làm mất đường trùng biên.

## Việc còn lại

- Bài kiểm thử cần PostGIS; cụm PostgreSQL cục bộ của máy chưa có tiện ích này nên phải dùng container như trên. Trong `bun run test:db` bài kiểm thử tự bỏ qua khi `DATABASE_URL` không phải cơ sở dữ liệu dùng một lần.
- Các phép đo trên là ảnh chụp 03/12/2026. Khi phát hành dữ liệu mới, chạy lại: số đếm quán cà phê và số mét từng phường sẽ đổi, còn quy tắc biên và ngưỡng lệch thì giữ nguyên.
- Chưa đo `ST_Area`, `ST_Union`, `ST_IsValid`, `ST_AsMVT` và `ST_Buffer`; trang Huế hiện không cần chúng để trả lời câu hỏi nào đang mở.
