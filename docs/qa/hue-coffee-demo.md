# Bảy phút, 500 triệu đồng: sáu trang Huế dẫn tới một quyết định

**Quyết định cần đưa ra:** đi khảo sát điểm nào trước. Chưa chốt thuê mặt bằng, chưa dự báo doanh thu. Bài toán dùng xuyên sáu trang: một nhà đầu tư có **500.000.000 ₫** muốn mở quán cà phê ở Huế.

Chuẩn bị trước buổi nói: dựng sẵn bản cục bộ và mở hai thẻ — `/hue` (tiếng Việt, không cô lập phường, không lọc nhóm điểm, nền tối giản) và thẻ dự phòng [`hue-demo.html`](hue-demo.html) bằng `file://`. Câu hỏi và câu trả lời dự phòng: [`hue-defense-qa.md`](hue-defense-qa.md). Số liệu nguồn và phần còn thiếu: [`../research/hue-market-evidence.md`](../research/hue-market-evidence.md).

## Sáu trang, bảy phút

Mỗi dòng là một phút nói. Cột “đọc số” là những con số phải khớp đúng; cột cuối là câu chốt, không phải dự báo.

| Phút | Trang · thao tác | Đọc số | Câu chốt |
|---|---|---|---|
| 0:00–0:40 | **Mở `/hue`**, đợi hàng thống kê hiện đủ, chỉ nguồn ở cuối trang. | 30.444 đoạn đường · 3.053 đoạn có tên · 259 đoạn kiệt/ngõ có tên (226 tên) · 2.935 POI (1.750 có tên, 1.185 không) · 968 điểm kinh doanh mẫu (951 Overture 18/11/2026 + 17 node OSM 03/12/2026, 2 điểm chờ duyệt ngoài mẫu) · 40 đơn vị (21 phường, 19 xã). | “Sáu lớp, một ảnh chụp, năm nguồn gốc. 968 là **điểm kinh doanh mẫu**, không phải danh bạ doanh nghiệp: không mã số thuế, không xác nhận trụ sở hay hoạt động.” |
| 0:40–1:50 | **Địa bàn**: đổi chỉ tiêu sang **Mật độ dân số**, rồi **Mật độ kiệt, ngõ**; thêm Thuận Hóa và Phú Xuân vào bảng so sánh. | Thuận Hóa 98.923 người · 7,57 km² · 13.068 người/km² · kiệt 1,50 km/km² · 977 POI · 235 điểm kinh doanh mẫu · hạng dân số 2/40. Phú Xuân 130.247 · 10,38 km² · 12.548 · kiệt 0,43 · 488 POI · 10/40. Vỹ Dạ 49.684 · 8,93 km² · 5.564 · kiệt 0,26. | “Phú Xuân đông hơn nhưng mật độ thấp hơn. Mật độ kiệt là **chiều dài đoạn kiệt chia diện tích**, không phải số kiệt — đừng đọc thành mức độ khó đi lại.” |
| 1:50–2:50 | **Bản đồ**: bật tắt sáu lớp, chuyển điểm sang **Bản đồ nhiệt**, chọn **Quán cà phê**. | Quán cà phê **235 hiện / 318 tính**; Nhà hàng 293 / 407; Khách sạn 127 / 151; Du lịch 109 / 262. | “Hai con số của hai phạm vi: bản đồ chỉ vẽ điểm có tên, phân tích đếm cả điểm không tên. 1.185 POI không tên vẫn được tính theo mã loại OSM.” |
| 2:50–4:00 | **Khách hàng**: mở **hai tâm khảo sát** mẫu, bán kính **1 km**. Đọc bảng đếm, rồi bật dần bốn nguồn trên bản đồ. | Bảng cộng bốn nguồn — Chân Cầu (107,5616013 / 16,4539007): **2 + 8 + 0 + 1 = 11**, 11/11 có tên. Mọt (107,5983449 / 16,4695754): **81 + 147 + 13 + 21 = 262**, 205/262 có tên. Bản đồ mặc định chỉ nguồn “cùng ngành”: **81** ghim quanh Mọt. Ở 500 m quanh Mọt: 41 + 97 + 3 + 11 = 152. | “Bảng luôn cộng bốn nguồn, bản đồ theo nguồn đang bật — cả hai đúng. Đây là **điểm ghi nhận**, không phải số khách.” |
| 4:00–5:20 | **Mặt bằng**: **So sánh 3 quán mẫu · Ăn uống · 1 km**. Rồi nhập giả định tài chính và đổi **90 → 60 → 120** đơn/ngày. | Mọt **64,21** (661 POI, 301 ăn uống, 1 + 136 điểm kinh doanh, 97,37 / 2,63 / 97,37). Highlands Coffee **64,61** (166 / 71 / 0 + 147, 92,11 / 7,89 / 100). Mr. Rado **63,95** (62 / 26 / 0 + 48, 92,11 / 7,89 / 97,37). Giả định: thuê 15 triệu, lương 20 triệu, điện nước 5 triệu, vận hành 5 triệu, **fit-out 300 triệu = 60% ngân sách 500 triệu**, giá 45.000 đ/đơn, biến phí 18.000 đ/đơn, 30 ngày. | “Ba điểm chênh **dưới 1 điểm**, nên kết luận là **ba tâm tương đương trong mẫu**, không phải ‘Mọt tốt nhất’. Cố định 45 triệu/tháng, lãi gộp 27.000 đ/đơn → **hòa vốn 56 đơn/ngày**; 90 đơn/ngày dư **27,9 triệu/tháng**, hoàn vốn fit-out sau **10,75 tháng**; 60 đơn/ngày chỉ dư 3,6 triệu; 120 đơn/ngày dư 52,2 triệu. Toàn bộ là **giả định tôi nhập**, trang không tự điền.” |
| 5:20–6:20 | **Thực địa**: chọn **cầu Trường Tiền**, đọc hai đầu cầu trong **250 m**, mở danh sách điểm dừng khảo sát. | Cầu dài **521 m**. Đầu bắc **24 điểm (17 có tên)**, đầu nam **48 (27)**. Năm cầu có tên: Trường Tiền, Phú Xuân, Dã Viên, Nguyễn Hoàng, Chợ Dinh. **Cầu Bạch Hổ chưa có hình học** nên không được vẽ. | “Bán kính không biết sông, cầu và một chiều. Trang này biết: cầu dài 521 m, hai đầu khác hẳn nhau. Chưa có vùng 5/10/15 phút — không đổi số đoạn đường thành phút.” |
| 6:20–7:00 | **Bản sắc Huế**: chọn **Ngọ Môn**, bán kính **2 km**, đọc sáu nhóm; kết bằng danh sách khảo sát. | Di tích **6** (tổng 12) · Du lịch **108** (262) · Lưu trú **156** (267) · Ăn uống **528** (880) · Làng nghề **1** (10) · Qua sông Hương **148** (172). 12 bản ghi làng nghề, 10 có điểm; 5 sự kiện, 4 có neo. | “Mùa vụ và giờ mở cửa quyết định doanh thu hơn một ngày đẹp trời. Đầu ra là **danh sách đi khảo sát**, kèm câu hỏi — không phải kết luận thuê.” |

Nếu bị hỏi “vậy chọn chỗ nào?”: **khảo sát Chân Cầu trước** (ít đối thủ nhất trong hai tâm, 2 quán trong 1 km), mang theo bốn câu hỏi của trang Khách hàng — khách đến từ đâu, khung giờ nào đông, lối vào và chỗ dừng xe ở đâu, giá thuê gồm những phí gì. Không nói “mở ở đây sẽ lãi”.

## Bảng số lặp lại

Cùng một bộ số với [bảng trên slide](hue-demo.html); `bun run scripts/check-hue-demo.ts` tính lại từ `public/hue/` và so từng ô. Không có số nào đọc từ ảnh chụp màn hình.

| Trang | Chỉ tiêu | Giá trị |
|---|---|---|
| Địa bàn | Đơn vị cấp xã | 40 (21 phường, 19 xã) |
| Địa bàn | Thuận Hóa: dân số · diện tích · mật độ · kiệt | 98.923 · 7,57 km² · 13.068 người/km² · 1,50 km/km² |
| Địa bàn | Phú Xuân: dân số · mật độ · kiệt | 130.247 · 12.548 người/km² · 0,43 km/km² |
| Địa bàn | Khoảng trống ăn uống: có số · 0 ghi nhận · thiếu | 29 · 9 · 2 |
| Bản đồ | POI · có tên · không tên | 2.935 · 1.750 · 1.185 |
| Bản đồ | Điểm kinh doanh mẫu | 968 = 951 + 17 (2 chờ duyệt) |
| Khách hàng | Chân Cầu 1 km, bốn nguồn | 2 + 8 + 0 + 1 = 11 |
| Khách hàng | Mọt 1 km, bốn nguồn | 81 + 147 + 13 + 21 = 262 |
| Khách hàng | Mọt 1 km, nguồn đang bật mặc định | 81 ghim |
| Mặt bằng | Mọt · Highlands · Mr. Rado | 64,21 · 64,61 · 63,95 |
| Mặt bằng | Hòa vốn với giả định đã nhập | 56 đơn/ngày |
| Mặt bằng | 90 đơn/ngày: dư · hoàn vốn | 27,9 triệu/tháng · 10,75 tháng |
| Thực địa | Cầu Trường Tiền: dài · bắc · nam | 521 m · 24 (17 tên) · 48 (27 tên) |
| Bản sắc | Ngọ Môn 2 km: di tích · du lịch · lưu trú · ăn uống · làng nghề | 6 · 108 · 156 · 528 · 1 |

## Ba câu dễ mất điểm, phải nói đúng

| Chủ đề | Nói đúng | Không nói |
|---|---|---|
| Dân số | Thành phố theo **niên giám 2025: 1.190.336 người**, 4.947,11 km², 240,6 người/km². Trang dùng **quy mô dân số hồ sơ sắp xếp 2025** theo từng phường (cộng lại 1.432.986 người, chênh +242.650 = +20,39%). | “Huế có 1.432.986 người.” Không cộng, không quy đổi, không trộn hai nguồn trong một phép chia (trộn sẽ ra 289,66 người/km², sai 20,4%). |
| Phạm vi đếm | Quanh Mọt 1 km: **21** điểm di tích theo *danh mục thị trường du lịch* (gồm museum), **20** theo *nhóm POI* du lịch. Hiệu đúng một điểm: `way/118540998` (Trung tâm Nghệ thuật Điềm Phùng Thị, museum, 979,49 m). Toàn thành phố 262 so với 236. | “Hai trang đếm lệch nhau” hoặc “lỗi làm tròn”. |
| Doanh nghiệp | **0 pháp nhân đã xác minh** được phát hành. Lớp GIS Huế 191 có `maDoanhNghiep` nhưng không `copyrightText`, không `accessInformation`, không Công bố mở → chưa có quyền tái phân phối. | “968 doanh nghiệp”, “1.042 doanh nghiệp đang hoạt động” (1.042 là **đăng ký mới** năm 2025). |

## Trước buổi nói, kiểm 5 phút

1. Cài và dựng trước khi còn mạng: `bun install --frozen-lockfile` rồi `bun run build`; chạy `bun run start --hostname 127.0.0.1 --port 3417`.
2. Mở `/hue`, xác nhận hàng thống kê hiện `30.444`, `2.935`, `968`; bật lớp Quán cà phê và đọc `235`.
3. Mở thẻ hai tâm đã chuẩn bị: `/hue?survey=107.5756567,16.4691946;107.5954703,16.4695871&radius=1&industry=cafe` — 56 và 96 quán, không phải 11/262 (cặp tâm này khác cặp mẫu của trang Khách hàng; đừng trộn).
4. Mở **Mặt bằng → So sánh 3 quán mẫu**, đọc ba điểm ở 1 km; nhập lại bộ giả định 500 triệu và xác nhận 56 đơn/ngày, 27,9 triệu, 10,75 tháng.
5. Mở `docs/qa/hue-demo.html` bằng `file://` trên máy không mạng, kiểm 14 slide in ra A4 và không có tài nguyên ngoài.

## Dự phòng

Thứ tự dự phòng, chọn cái đầu tiên còn dùng được:

1. **Trang sống** với nền tối giản (không cần token WeMap, không cần cơ sở dữ liệu).
2. **WebGL không dùng được** — đúng ca của bên phản biện: canvas hiện **một** thông báo “Trình duyệt này không hỗ trợ bản đồ WebGL.”, kèm hướng dẫn bật tăng tốc phần cứng và nút **Thử lại** (dựng lại canvas tại chỗ, không tải lại trang). Dòng “Đang tải nền WeMap…” **không** hiện cùng lúc nữa. Bảng điểm dưới canvas vẫn đọc được: chọn phường, xã, chọn điểm, đọc tọa độ, xuất CSV; chỗ thiếu hiện trống, không hiện 0.
3. **Tệp dữ liệu lỗi** (không phải WebGL): mở **Tệp dữ liệu → Thử lại**; đừng đọc số thiếu thành 0.
4. **Không dựng được trang**: dùng bộ slide offline và nói rõ đây là ảnh chụp dữ liệu tại một mốc mã nguồn.

Bộ slide `docs/qa/hue-demo.html` không có script, ảnh, biểu định kiểu ngoài hay phông tải từ mạng: mở bằng `file://` là đủ. Gói lại bằng một lệnh; lệnh từ chối đóng gói nếu ai đó thêm script hoặc tài nguyên ngoài:

```bash
bun run scripts/hue-demo-package.ts        # -> dist/hue-demo/index.html (dist/ bị gitignore)
xdg-open dist/hue-demo/index.html          # trình duyệt đọc trực tiếp, không cần mạng
```

Fallback trên localhost khi máy đã có Node/Python nhưng không có Next, không có cơ sở dữ liệu, không có mạng:

```bash
cd dist/hue-demo && python3 -m http.server 8791 --bind 127.0.0.1
# mở http://127.0.0.1:8791/ ; chọn cổng khác nếu 8791 đang bận
```

Phép đo offline trước đây (Chromium 1248, `offline: true`, chặn mọi yêu cầu ngoài `file://`) là của bộ chín slide: 0 yêu cầu ngoài, 0 script, 0 ảnh, phông và màu nền vẫn áp dụng. Bộ hiện tại có 14 slide và 3 bảng, **chưa** đo lại trong trình duyệt; lệnh `bun run scripts/hue-demo-package.ts` đã từ chối đóng gói nếu có script, ảnh hay CSS ngoài, và `bun run scripts/check-hue-demo.ts` đã so lại toàn bộ số liệu trên máy này. Đo lại offline trước khi trình bày.

## Chụp lại bản demo sau khi triển khai

`scripts/hue-demo-capture.ts` chỉ đọc: đặt cookie ngôn ngữ `vi`, không đăng nhập, không gửi bí mật, không ghi gì lên máy chủ. Màn hình lưu vào `dist/hue-demo-capture/` (bị gitignore). Mặc định trỏ vào bản dựng cục bộ; sau khi triển khai, thêm `--base`:

```bash
bun run scripts/hue-demo-capture.ts --base https://ecommerce-int3506e.tretrauit.me
```

Lệnh mở `/hue?industry=cafe&poimode=heat&survey=107.5756567,16.4691946;107.5954703,16.4695871&radius=1`, đợi hàng thống kê hiện `30.444`, `2.935`, `968`, kiểm chế độ nhiệt báo `235` điểm có tên và hai tâm trong liên kết báo `56`/`96` quán, rồi mở slide bằng `file://` để chụp. Trình duyệt lấy từ `E2E_CHROMIUM_PATH` hoặc mặc định `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`; đổi bằng `--chromium`. Bất kỳ chỉ tiêu nào lệch thì lệnh thoát mã 1, nên ảnh chụp chỉ được coi là bằng chứng khi lệnh PASS.

Con số ba quán trong [bộ slide](hue-demo.html) không lấy từ ảnh chụp mà tính lại từ `public/hue/`: `bun run scripts/check-hue-demo.ts` so từng ô của bảng với `scoreSites`, so các chỉ tiêu lớp dữ liệu (gồm `951` điểm Overture, `17` node OSM, `35/40` địa bàn có điểm kinh doanh, `27` nhóm ngành), và so bảng số lặp lại của sáu trang với các hàm của từng trang.

## Những gì không được hứa

Không dự báo doanh thu, lợi nhuận, giá thuê, lưu lượng hay lượng khách. Không kết luận pháp lý về đất đai, giấy phép, bảo tồn hay quy hoạch. Không chấm điểm an toàn hay rủi ro cá nhân. Toàn bộ số tài chính là **giả định người dùng nhập**; trang không điền hộ giá thuê hay giá bán. Ba quán mẫu là **tâm khảo sát**, không phải mặt bằng gợi ý thuê. Bộ kiểm thử không có WebGL nên chưa xác nhận dịch vụ WeMap thật, hiệu năng zoom hay render nền; chưa chạy trên thiết bị vật lý thứ hai.
