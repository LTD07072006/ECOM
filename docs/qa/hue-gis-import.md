# HUE-01 / HUE-25 · Bộ nhập GIS Huế lớp 191

`scripts/hue/gis191.py` đọc [GIS Huế lớp 191](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191) để mở rộng điểm công ty có nguồn, và `scripts/hue/gis191.test.ts` kiểm tra bộ nhập đó hoàn toàn ngoại tuyến. Không có dữ liệu nào được công bố ở bước này: chỉ có tệp do người vận hành tự đặt vào một thư mục tạm.

## Quyền sử dụng: chưa có, nên mặc định không gọi mạng

Ghi nhận ngày 15/12/2026 tại `c0f767642edee8d685c9907f65b8a41f2ec34845` (xem [hue-site-scoring.md](../research/hue-site-scoring.md)):

- Metadata lớp và dịch vụ trả HTTP 200 nhưng `copyrightText` trống, không có điều khoản tái phân phối.
- Năm truy vấn trước đều hết thời gian chờ (25, 45, 30, 30, 30 giây), không trả bản ghi nào.
- Khả năng truy vấn không phải giấy phép.

Vì vậy bộ nhập **không mở kết nối mạng nào**. `--live` bị từ chối thẳng, `--fetch-plan N` chỉ in ra N địa chỉ trang để người vận hành tự tải khi đã có văn bản cho phép, rồi chạy lại ở chế độ đọc tệp. Không có mã mạng nào để lỡ tay gọi, và mọi lần chạy đều ghi `source.rights = "not-found"` cùng `source.authorization` (tham chiếu văn bản cho phép, do người vận hành điền).

```bash
# 1. In hợp đồng truy vấn từng trang (không gọi mạng)
python3 scripts/hue/gis191.py --fetch-plan 3

# 2. Sau khi có văn bản cho phép: tải đúng các URL đó, lưu thành page-0.json,
#    page-200.json, page-400.json trong một thư mục tạm.

# 3. Nhập ngoại tuyến; không ghi vào public/
python3 scripts/hue/gis191.py --pages /tmp/hue191 --out /tmp/hue191-out \
  --source-date 2026-12-15 --authorization 'CV-….'
```

## Hợp đồng phân trang và phát hiện trang lặp, trang cụt

Mỗi trang là một payload truy vấn ArcGIS (`features[].attributes`, `geometry.x`/`geometry.y`, `outSR=4326`). Yêu cầu cố định `resultOffset`, `resultRecordCount=200`, `orderByFields=OBJECTID`, `where=1=1`, `f=json`, nên thứ tự bản ghi là tất định và mọi bất thường hiện ra thành một lần từ chối thay vì bị nuốt im lặng. Sáu kiểm tra trong `report.json`:

| Mã | Từ chối khi |
| --- | --- |
| `pagination-offsets` | Không có trang, hoặc dãy offset không phải `0, 200, 400 …` (thiếu trang, đặt sai tên) |
| `pagination-page-size` | Trang không phải trang cuối mà không đủ 200 bản ghi (trang cụt giữa dòng) |
| `pagination-truncated` | Trang cuối vẫn báo `exceededTransferLimit` (nguồn còn bản ghi chưa tải) |
| `pagination-repeated` | Hai trang có cùng danh sách id, hoặc chia sẻ id (máy chủ trả lặp trang) |
| `pagination-record-ids` | Một `OBJECTID` xuất hiện nhiều lần trong toàn bộ các trang |
| `pagination-records` | Không có bản ghi nào |

Mọi kiểm tra ở trạng thái `pass` mới ghi tệp. Có một kiểm tra `fail` thì in lý do chi tiết, thoát mã 2 và **không ghi gì cả**. Không có nhánh nào tự lấp trang thiếu.

## Tọa độ và gán phường, xã

- `x` là kinh độ, `y` là vĩ độ. Đường bao dùng đúng mốc của [`quality.py`](../../scripts/hue/quality.py): kinh độ 106,0–109,0, vĩ độ 15,5–17,0 — đủ rộng cho khảo sát mới, đủ hẹp để lộ trục bị hoán đổi.
- Bản ghi thiếu hình học → `coordinate_missing`; giá trị không phải số hoặc boolean → `coordinate_missing`; ngoài đường bao (ví dụ `x=16.0`, `y=107.0` do hoán đổi) → `coordinate_out_of_range`.
- Gán phường bằng phép phủ điểm trong đa giác (ray casting) trên `wards.geojson`, xét `Polygon` và `MultiPolygon` kể cả lỗ, duyệt theo mã tăng dần nên điểm nằm trên biên luôn về cùng một mã giữa các lần chạy. Điểm trong đường bao nhưng ngoài 40 đa giác → `outside_city`.
- Chỉ đọc `public/hue/wards.geojson`; không sửa tệp này.

Từng trang phải khai báo `spatialReference.wkid` hoặc `latestWkid` = 4326. Thiếu hoặc sai hệ tọa độ thì dừng trước khi tạo tập điểm.

## Id trùng và chi nhánh

Hai bản ghi trùng khít (cùng mã doanh nghiệp, tên, ngành, địa chỉ, tọa độ làm tròn 7 chữ số) là **một điểm**: bản ghi sau bị loại với `reason: "duplicate_record"` và `duplicateOf` trỏ về bản ghi giữ lại. Cùng mã doanh nghiệp nhưng khác tọa độ là **chi nhánh**: cả hai điểm được giữ, mỗi điểm có `branch: true`, và `counts.branches` đếm số điểm thuộc nhóm đó. Không gộp theo tên, không gộp theo mã doanh nghiệp.

## Trường công khai và nguồn từng điểm

`points.geojson` chỉ chứa các trường sau, đúng thứ tự này; mọi thuộc tính khác của nguồn (số điện thoại, chủ sở hữu, ghi chú) bị bỏ lại:

| Trường | Ý nghĩa |
| --- | --- |
| `id` | `gis191/<OBJECTID>`, duy nhất trong tệp |
| `name` | Tên điểm trong nguồn |
| `kind` | Ngành/loại hình trong nguồn, chuỗi rỗng khi nguồn không có |
| `ward` | Mã phường, xã 5 chữ số gán bằng đa giác |
| `address` | Địa chỉ trong nguồn, `null` khi không có |
| `enterpriseCode` | Mã doanh nghiệp trong nguồn, `null` khi không có |
| `verification` | Luôn `unverified`: chưa đối chiếu cổng đăng ký kinh doanh |
| `branch` | `true` khi mã doanh nghiệp có từ hai tọa độ |
| `source` | `gis-hue-layer-191` |
| `sourceUrl`, `sourceDate` | Nguồn và ngày nguồn của từng điểm |
| `sourceId` | `OBJECTID` gốc để tra ngược |

Tên trường nguồn được dò theo danh sách ứng viên đã chuẩn hóa dấu (`TEN`, `TENDOANHNGHIEP`, `MADN`, `MASOTHUE`, `DIACHI`, `NGANH`, `LOAIHINH`…). Không dò được trường bắt buộc (`objectId`, `name`) thì lần chạy dừng với danh sách thuộc tính thật của trang — không tự bịa giá trị, cũng không đoán mò.

Bắt buộc nhập tham chiếu văn bản cho phép xử lý (`--authorization`), ngày hợp lệ YYYY-MM-DD và thư mục đích mới. Đây là khai báo của người vận hành, không phải kiểm chứng giấy phép. Chỉ chấp nhận URL truy vấn chuẩn lớp 191, không kèm khóa. Trường `tenLoaiHinh` là loại hình doanh nghiệp, không dùng làm ngành kinh doanh.

## Không ghi đè tệp công bố

`--out` trỏ vào `public/` (kể cả qua `resolve()`) bị từ chối. Lớp công ty đã công bố vẫn nguyên 17 điểm mẫu cộng 2 điểm cần duyệt, và hợp đồng lớp trong `src/features/hue/model.ts` (`id`, `name`, `kind`, `ward`) không đổi. Bài kiểm thử đối chiếu byte của `public/hue/companies.geojson` trước và sau khi bị từ chối.

## Kiểm thử ngoại tuyến

```bash
bun test scripts/hue/gis191.test.ts
```

18 trường hợp, mỗi trường hợp tự dựng trang và địa giới hai phường trong thư mục tạm: nhập 2 trang đầy + 1 trang ngắn theo thứ tự `OBJECTID`, đúng bộ trường, ánh xạ tên trường theo metadata, buộc khai báo quyền/ngày/URL và thư mục đích mới, kiểm tra thứ tự ID kể cả bí danh, chạy hai lần cho ra tệp giống từng byte, `--live` bị từ chối, `--fetch-plan` in URL, từ chối trang lặp, trang cụt giữa dòng, trang cuối còn `exceededTransferLimit`, dãy offset thiếu, trường bắt buộc không dò được, loại điểm hoán đổi trục, loại điểm ngoài địa giới, giữ chi nhánh và gộp bản ghi trùng, không rò thuộc tính cá nhân, từ chối ghi vào `public/`.

Không cần `uv`, không cần `shapely`, không cần mạng: chỉ Python 3 stdlib và `bun`. Lần chạy gần nhất: **17/17 đạt, 75 lệnh kiểm tra**.

## Giới hạn

- Chưa có lần chạy thật nào trên lớp 191, nên tên trường, độ phủ và số bản ghi vẫn chưa được xác nhận; danh sách ứng viên trường là phỏng đoán có ghi chú, không phải dữ liệu.
- Điểm nằm đúng trên biên đa giác được gán theo quy tắc ray casting, chưa phải quy tắc pháp lý; điểm trùng biên giữa hai phường không được đánh dấu riêng.
- `verification` luôn `unverified`; chưa đối chiếu cổng đăng ký doanh nghiệp, chưa tách pháp nhân khỏi cơ sở.
- Chưa hiển thị `sourceUrl`/`sourceDate` trong `PointControls`: thẻ chi tiết đã hiện nguồn OSM, địa chỉ và mức xác minh, và chưa có dữ liệu công bố nào mang trường mới — thêm nút nguồn lúc này là mã chết.
