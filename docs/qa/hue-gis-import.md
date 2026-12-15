# HUE-01 / HUE-25 · Bộ nhập GIS Huế lớp 191

`scripts/hue/gis191.py` nhập [GIS Huế lớp 191](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191) cho điểm doanh nghiệp, và `scripts/hue/gis191.test.ts` kiểm tra bộ nhập hoàn toàn ngoại tuyến. Bước này **không công bố** gì: kết quả chỉ nằm trong thư mục `--out` do người vận hành chọn, kèm một trang xem trước mở được tại chỗ.

## Quyền sử dụng: mặc định không gọi mạng

- Không có nhánh mạng nào chạy nếu thiếu `--live`. Mặc định là chế độ đọc các trang đã dựng sẵn (`--pages`).
- `--live` chỉ chạy khi có **đủ** `--authorization REF` (văn bản cho phép) và `--authorization-date YYYY-MM-DD`. Đây là khai báo của người vận hành, không phải kiểm chứng giấy phép: `report.json` ghi `source.rights = "operator-declared"` và nhắc lại điều đó.
- Endpoint cố định `https://gishue.hue.gov.vn/server/rest/services/.../MapServer/191`; `--source-url` chỉ nhận đúng URL truy vấn chuẩn (không khóa, không tham số lạ).
- `--fetch-plan N` in N URL trang (offset 0, 200, 400…) để người vận hành tự tải khi chưa dùng `--live`; không gọi mạng, không ghi gì.

```bash
# 1. Có văn bản cho phép: tải trực tiếp, có kiểm tra số lượng
python3 scripts/hue/gis191.py --live \
  --authorization 'CV-…' --authorization-date 2026-12-15 \
  --source-date 2026-12-15 --out /tmp/hue191-out

# Hoặc dựng trang ngoại tuyến rồi nhập
python3 scripts/hue/gis191.py --fetch-plan 3
python3 scripts/hue/gis191.py --pages /tmp/hue191 --out /tmp/hue191-out \
  --source-date 2026-12-15 --authorization 'CV-…'

# 2. Mở trang xem trước tại chỗ (không cần server, không mạng)
"$BROWSER" /tmp/hue191-out/preview.html
```

Một lần chạy đã xác nhận ngoài hệ thống trả **3.182 bản ghi** (2026-12-15). Con số đó **không được hard-code**: mỗi lần chạy đọc `returnCountOnly` của dịch vụ rồi đối chiếu với số bản ghi các trang thực sự chứa.

## Hợp đồng truy vấn

Mỗi trang là một payload ArcGIS (`features[].attributes`, `geometry.x`/`geometry.y`) với yêu cầu cố định:

| Tham số | Giá trị |
| --- | --- |
| `outFields` | `OBJECTID,ten,maDoanhNghiep,tenLoaiHinh,diaDiem` (tối thiểu, không có trường cá nhân) |
| `returnGeometry`, `outSR` | `true`, `4326` (chỉ hình học điểm) |
| `orderByFields` | `OBJECTID` |
| `resultRecordCount` | `200` |
| `where`, `f` | `1=1`, `json` |

`--live` đọc `returnCountOnly=true` trước, rồi tải đúng số trang mà count suy ra. Vì vậy thứ tự bản ghi là tất định và mọi bất thường thành một lần từ chối thay vì bị nuốt im lặng. Bảy kiểm tra trong `report.json` (mọi kiểm tra `pass` mới ghi tệp):

| Mã | Từ chối khi |
| --- | --- |
| `pagination-offsets` | Không có trang, hoặc dãy offset không phải `0, 200, 400 …` |
| `pagination-page-size` | Trang không phải trang cuối mà không đủ 200 bản ghi |
| `pagination-truncated` | Trang cuối vẫn báo `exceededTransferLimit` |
| `pagination-repeated` | Hai trang trùng danh sách id hoặc chia sẻ id |
| `pagination-record-ids` | Một `OBJECTID` xuất hiện nhiều lần |
| `pagination-records` | Không có bản ghi hoặc id không tăng dần |
| `pagination-count` | Chỉ ở `--live`: số bản ghi các trang ≠ count của dịch vụ |

Lỗi tạm thời được thử lại **có giới hạn**: tối đa 3 lần, timeout 60 giây mỗi lần (`--timeout 5..300`), nghỉ 1s rồi 3s, chỉ cho timeout/`URLError`/HTTP 429/500/502/503/504. Lỗi 4xx khác, JSON hỏng và `error` của dịch vụ dừng ngay. Dịch vụ nguội có thể vẫn quá 3 lần; khi đó chạy lại sau, không có nhánh tự bịa dữ liệu.

Không có ghi một phần: mọi nội dung (`points.geojson`, `report.json`, `preview.html`) được dựng xong trong bộ nhớ, ghi vào thư mục tạm rồi đổi tên thành `--out`. `--out` phải là thư mục mới ngoài dự án, kể cả sau khi giải liên kết tượng trưng. Không ghi vào Git, máy chủ web hay ổ đồng bộ công khai.

## Tọa độ và gán phường, xã

- `x` là kinh độ, `y` là vĩ độ. Đường bao dùng đúng mốc của [`quality.py`](../../scripts/hue/quality.py): kinh độ 106,0–109,0, vĩ độ 15,5–17,0.
- Bản ghi thiếu hình học, giá trị không phải số/boolean → `coordinate_missing`; ngoài đường bao → `coordinate_out_of_range`.
- Gán phường bằng phép phủ điểm trong đa giác (ray casting) trên `wards.geojson`, xét `Polygon`/`MultiPolygon` kể cả lỗ; duyệt theo mã tăng dần nên điểm trên biên luôn về cùng một mã. Đa giác được chuẩn hóa sang số thực và lọc theo hộp bao trước khi phủ, nên 3.182 điểm chạy khoảng 2 giây thay vì hơn một phút. Điểm trong đường bao nhưng ngoài 40 đa giác → `outside_city`.
- Chỉ đọc `public/hue/wards.geojson`; không sửa tệp này.

## `tenLoaiHinh` là loại hình pháp lý, không phải ngành

`tenLoaiHinh` (TNHH, cổ phần, hộ kinh doanh…) đi vào trường `legalForm`. Trường `kind` (ngành) **không** lấy từ đó; lớp 191 không có trường ngành nên `kind` để chuỗi rỗng. Không suy đoán ngành từ tên doanh nghiệp.

## Mã trùng, chi nhánh và ứng viên

- Hai bản ghi trùng khít (cùng mã doanh nghiệp, tên, `kind`, `legalForm`, địa chỉ, tọa độ 7 chữ số) là **một điểm**: bản ghi sau bị loại với `reason: "duplicate_record"` và `duplicateOf`.
- Cùng mã doanh nghiệp nhưng khác tọa độ **không tự động là chi nhánh**. Mỗi điểm có `branchCandidate: true` khi mã của nó xuất hiện ở từ hai tọa độ trở lên.
- `branch: true` chỉ khi **nguồn tự khai báo** chi nhánh (trường khớp `LaChiNhanh`/`ChiNhanh`/`LoaiDiem`/`Branch` mang giá trị đúng). Bộ trường tối thiểu của `--live` không có trường này, nên chạy live luôn ghi `branch: false` và chỉ báo ứng viên.
- `report.counts` lượng hóa thay vì gộp: `enterpriseCodes` (mã khác nhau), `coordinates` (tọa độ khác nhau), `repeatedCodes`/`repeatedCodeRecords`, `candidateBranchGroups`/`candidateBranchRecords`, `sharedCoordinates`/`sharedCoordinateRecords` (một tọa độ có từ hai mã), `declaredBranches`, `declaredAndCandidate`.

## Trường công khai và nguồn từng điểm

`points.geojson` chỉ chứa các trường sau, đúng thứ tự này; mọi thuộc tính khác của nguồn (số điện thoại, chủ sở hữu, ghi chú) bị bỏ lại:

| Trường | Ý nghĩa |
| --- | --- |
| `id` | `gis191/<OBJECTID>`, duy nhất trong tệp |
| `name` | Tên điểm trong nguồn |
| `kind` | Ngành trong nguồn; rỗng khi nguồn không có (lớp 191 không có) |
| `legalForm` | `tenLoaiHinh` — loại hình doanh nghiệp, không phải ngành |
| `ward` | Mã phường, xã 5 chữ số gán bằng đa giác |
| `address` | Địa chỉ trong nguồn (`diaDiem`), `null` khi không có |
| `enterpriseCode` | Mã doanh nghiệp, `null` khi không có |
| `verification` | Luôn `unverified` |
| `branch` | `true` chỉ khi nguồn khai báo chi nhánh |
| `branchCandidate` | `true` khi mã doanh nghiệp có từ hai tọa độ |
| `source` | `gis-hue-layer-191` |
| `sourceUrl`, `sourceDate` | Nguồn và ngày nguồn của từng điểm |
| `sourceId` | `OBJECTID` gốc để tra ngược |

Tên trường nguồn được dò theo danh sách ứng viên đã chuẩn hóa dấu (`TEN`, `MADN`, `DIACHI`/`DIADIEM`, `TENLOAIHINH`…). Không dò được trường bắt buộc (`objectId`, `name`) thì lần chạy dừng và in danh sách thuộc tính thật của trang.

## Xem trước tại chỗ: `preview.html`

Mỗi lần nhập đều sinh `preview.html` cạnh dữ liệu. Đây là một tệp HTML tự đứng, **không gọi mạng**: ranh giới 40 phường (đã lược điểm theo ~44 m), điểm, tìm kiếm theo tên/mã/địa chỉ/phường, kéo-thu phóng, bấm điểm để xem chi tiết, nhãn phường kèm số điểm, tổng số điểm, và nút chuyển **VI/EN**.

Chống đầu vào độc hại:

- Toàn bộ dữ liệu nhúng dưới dạng JSON đã thoát `<`, `>`, `&`, `U+2028/2029`; không có `</script>` nào từ dữ liệu.
- Mọi chữ từ nguồn được gán bằng `textContent`, không dựng HTML; tọa độ phải là số hữu hạn; chuỗi được làm sạch UTF-8 và giới hạn 300 ký tự.
- CSP `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'` chặn mọi tài nguyên mạng; không có liên kết nguồn bấm được.
- Trang chỉ đọc, không ghi và không công bố. Với 40 phường thật, tệp khoảng 0,9 MB; 3.182 điểm khoảng 1,6 MB.

## Kiểm thử ngoại tuyến

```bash
bun test scripts/hue/gis191.test.ts
```

25 trường hợp, 155 phép kiểm, chỉ Python 3 stdlib và `bun`, không cần mạng. Bao gồm: nhập 2 trang đầy + 1 trang ngắn; đúng bộ trường; `tenLoaiHinh` vào `legalForm` và `kind` rỗng; buộc quyền/ngày/URL và thư mục mới; `--live` thiếu ngày hoặc thiếu quyền bị từ chối; `--live` + `--pages` bị từ chối; không tự gọi mạng khi thiếu `--live`; `--fetch-plan` in URL tối thiểu; **transport giả** cho `--live` (không mở socket) kiểm tra endpoint cố định, trường tối thiểu, đối chiếu count, thử lại timeout + 504, dừng sau 3 lần và không ghi gì, count lệch bị từ chối; các kiểm tra trang lặp/cụt/thiếu offset/trường bắt buộc; loại trục hoán đổi và điểm ngoài địa giới; lượng hóa mã trùng/ứng viên/chi nhánh khai báo; không rò thuộc tính cá nhân; `preview.html` thoát tên độc hại, không tài nguyên ngoài, có VI/EN; từ chối ghi vào `public/` và những thư mục khác trong dự án.

Không có lần gọi thật nào trong bộ kiểm thử hay trong lần thay đổi này.

## Giới hạn

- Chưa chạy `--live` thật trong thay đổi này; tên trường và count 3.182 đến từ lần xác nhận bên ngoài, không hard-code. Dịch vụ nguội có thể quá 3 lần thử.
- Điểm trên biên đa giác gán theo ray casting, chưa phải quy tắc pháp lý; điểm chung biên hai phường không được đánh dấu riêng.
- `verification` luôn `unverified`; chưa đối chiếu cổng đăng ký doanh nghiệp, chưa tách pháp nhân khỏi cơ sở.
- Chế độ live chỉ thấy 5 trường tối thiểu nên không có khai báo chi nhánh: chỉ báo `branchCandidate`, không kết luận chi nhánh. Muốn có `branch` phải dựng trang ngoại tuyến có trường khai báo.
- Trang xem trước không có bản đồ nền tải mạng; chỉ ranh giới phường và điểm, đủ để rà nhanh chứ không thay bản đồ công bố.
