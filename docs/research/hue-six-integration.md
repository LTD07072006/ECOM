# Sáu trang Huế: chỗ nối thực tế còn thiếu

Mốc đối chiếu: `1b4e478eace45c273e9c8bfd493e23aecbc67818` (`git rev-parse HEAD` trong worktree). Kiểm tra ngày **17/12/2026**. Ghi chú này chỉ đọc mã, dữ liệu và tài liệu; **không** gọi AI, định tuyến, dịch vụ WeMap thật hay cổng kiểm thử đầy đủ. Số liệu dưới đây đếm lại từ tệp trong kho, không lấy từ kết quả tìm kiếm.

Mục đích: đối chiếu đề xuất sáu trang ở `hue-nam-trang-chuyen-sau.md` với giao diện WeMap thật, giới hạn dữ liệu thật, chính sách AI đang chạy và các đường dẫn cũ phải giữ.

## 1. WeMap: ba giao diện đang dùng, không nhiều hơn

| Bề mặt | Mã thực tế | Ghi chú |
|---|---|---|
| Nền vector + ô `.pbf` | `src/app/api/site-visit/wemap/[...asset]/route.ts:16` ánh xạ `style.json` → `/v2/styles/osm-bright/style.json`; `:31` **loại ô khi `z > 14`** | Chỉ một kiểu nền được chuyển tiếp. `rewriteStyle` dựng lại `sources` thành đúng `openmaptiles` + `natural-earth`, nên source riêng của kiểu khác bị bỏ im lặng. |
| Định tuyến | `src/features/site-visit/wemap-route-provider.ts:23-30`: `weRoutingProvider({version:2})`, `getRoute([origin, target], {profile:"driving", language:"vi"})` | Hồ sơ và ngôn ngữ cố định phía máy chủ, một tuyến, hai điểm. Thiếu token thì ném `WeMap routing is unavailable` (`:27`) và trả về ước lượng đường thẳng. |
| Mã hóa địa chỉ | `src/features/site-visit/wemap-geocoder.ts:23-27`: `weGeoCoderProvider({version:1})`, `{language:"vi", countries:"vn", limit:5}` | Chỉ dùng cho tìm ứng viên khảo sát. |
| Đối tượng bản đồ | `wemap-gl-js` **0.0.4** (`package.json:62`), nạp qua `src/features/hue/hue-basemap.ts` | Bản trước 1.0. |

Tài liệu chính thức của cùng nhà cung cấp (`docs.wemap.asia`, đọc 17/12/2026) nói khác hai điểm quan trọng: ô vector nhận `{z}` **0–18** với ví dụ `maxzoom: 18`; và có **6 kiểu nền** (`osm-bright`, `carto`, `mapbox-bright`, `tomtom`, `tomtom-night`, `osm-liberty`). SDK khai `maxZoom` mặc định 22, phạm vi zoom 0–24.

**Hệ quả:** trần z14 là lựa chọn của proxy trong kho, không phải giới hạn của nhà cung cấp. Bốn trang mới hứa “phóng to thấy lối vào, thửa đất, tầng nhà” không thể dựa vào ô nền; phải vẽ bằng lớp chuyên đề cục bộ. `hue-basemap.ts:13` (`hueBasemapMaxZoom = 14`) và `:318` đã ghi rõ ô bị phóng đại ở z15–19, tức là ảnh mờ chứ không phải chi tiết mới.

Kiểm chứng ngược: `docs.wemap.asia` liệt kê nhà cung cấp định tuyến gồm WeMap API, GraphHopper, Valhalla, và plugin `WeRouting`/`WeGeocoder` trong SDK. Kho chỉ dùng nhánh WeMap. **Chưa xác minh** `weRoutingProvider v2` có nhận điểm dừng trung gian (`waypoints`) hay không — tài liệu mô tả `waypoints`/`optimizeWaypoints` cho lớp `Router` mới hơn, không phải cho lời gọi đang dùng. Vì vậy “lộ trình qua cầu → phố → kiệt” hiện chỉ là **thứ tự dự kiến**, không phải tuyến nhiều chặng.

**Không phải WeMap:** vùng thời gian 15 phút chạy trên **Valhalla** tự dựng (`src/features/isochrone/provider.ts:145,287`, biến `VALHALLA_URL`), có phương án dự phòng `simulated-speed-model`. Bất kỳ trang nào cam kết “vùng đi được” phụ thuộc dịch vụ này, không phụ thuộc WeMap.

CSP chỉ mở `apis.wemap.asia` và `alpha-api.wemap.asia` (`src/middleware.ts:31-33`). Thêm máy chủ WeMap khác cho ảnh sprite/font là phải sửa danh sách này trước.

## 2. Giới hạn dữ liệu: đếm lại, và một chi phí tải chưa tách

Đếm trực tiếp trên `public/hue/*.geojson`:

| Tệp | Feature | Byte |
|---|---:|---:|
| `city` | 1 | 236.128 |
| `wards` | 40 | 2.924.282 |
| `pois` | 2.935 | 950.871 |
| `companies` | 970 | 456.541 |
| `roads` | 30.444 | **14.001.474** |

Khớp `public/hue/OSM.md`. Kiểm tra mẫu số của bài trước: lọc `properties.ward = "19789"` cho **977 POI (636 có tên)** và **235 cơ sở** — đúng như ghi chú sáu trang đã nêu. Đây là số dòng trong tệp, không phải pháp nhân đang hoạt động.

**Chi phí tải chưa tách.** `src/features/hue/HueWorkspace.tsx:231-243` nạp **cả năm** tệp khi mở trang; `roads` chỉ bị hoãn sau `city`+`wards` (`dataset-loading.ts` `datasetGates = { roads: ["wards","city"] }`), không phải nạp khi cần. Nghĩa là mọi trang dùng lại `HueWorkspace` đều trả 14 MB đường dù không vẽ đường. Đề xuất P1 “chỉ tải đường khi cần” chưa có cơ chế trong mã, và nhân lên năm trang thì đây là chi phí lớn nhất của cả phương án.

**Chưa có bản tổng hợp cấp phường lưu sẵn.** `ward-analysis.ts` tính trong trình duyệt. Thứ duy nhất mang tính phiên bản là `dataset-version.ts` — băm SHA-256 16 ký tự của năm tệp. Nó không phải bản ghi kỳ/nguồn/đơn vị/mẫu số. Năm trang mới cần cùng một con số thì hiện phải tính lại ở mỗi nơi.

## 3. AI: hợp đồng hiện tại không nhận bằng chứng bản đồ

- Thân yêu cầu `POST /api/ai/chat` chỉ có `{ messages ≤ 12, locale: "vi"|"en" }` (`src/app/api/ai/chat/route.ts:52-53`). Không có lựa chọn trên bản đồ, không có mã phường, không có số đếm.
- Gói bằng chứng là cấp **tỉnh / lô KCN / pháp lý / ưu đãi** (`src/features/ai/investor-chat-intent.ts`, `ChatEvidenceBundle`); không có kiểu nào cấp phường — cả tệp không nhắc `ward`.
- Che dữ liệu cá nhân: `redactPii` ẩn email, CCCD 12 số, di động Việt Nam, dẫn Luật 91/2025/QH15 (`investor-chat-intent.ts:158-174`), áp trước khi gửi ra ngoài (`investor-chat.ts:124-132`). Không có che tọa độ, nhưng cũng không có tọa độ nào được gửi.
- Quyền: khách ẩn danh chỉ dùng nhóm Z.ai; AI tắt trừ khi có danh tính, `ECOM_PUBLIC_AI_CHAT=1` hoặc GLM công khai (`route.ts:12-20`). Widget bị ẩn tại `/hue` (`src/components/SiteHeader.tsx:278`).
- Chính sách vận hành (`docs/ai-chat-provider-ops.md`): tối đa một mô hình mỗi lượt, 44 giây, tối đa ba mô hình dự phòng 22 giây mỗi lần, không gọi song song, không chuyển sang dịch vụ AI khác, hỏng thì rơi về `grounded-rules`.

**Ba thứ phải xây trước khi AI đứng cạnh bằng chứng:** (a) kiểu bằng chứng cấp phường, (b) tính lại phía máy chủ hoặc một bản tổng hợp đã duyệt, (c) màn hình xin phép trước khi gửi. Cả ba chưa có. Chỉ mở lại nút chat ở `/hue` thì mô hình vẫn không biết tập POI đang chọn — đúng như bài trước nhận định, và đây là lý do kỹ thuật: không có kênh nào trong hợp đồng.

Thêm ràng buộc: chat chỉ nhận `vi|en` trong khi giao diện có 6 ngôn ngữ. Câu trả lời AI cho bốn ngôn ngữ còn lại sẽ là tiếng Anh hoặc phải mở rộng hợp đồng.

## 4. Đường dẫn cũ: những chỗ sẽ gãy khi đổi menu

- Menu đúng **6 mục**, khẳng định cứng trong `tests/e2e/shell-navigation.spec.ts:12-24` với nhãn VI **và** EN. Đổi nhãn hay `href` là hỏng bài kiểm thử này trước tiên.
- Nhãn `/decision` dùng khóa **`home.decisionLink`** (`src/components/SiteHeader.tsx:31`, `src/lib/i18n/vi.ts:208`), dùng chung với trang chủ và 6 tệp ngôn ngữ. Đổi tên mục menu phải tách khóa mới, không thì đổi luôn chữ ở trang chủ.
- `LOCALES = ["vi","en"]` nhưng `UI_LOCALES` có 6 (`src/lib/i18n/locale.ts:1-14`); chỉ vi/en nạp sẵn (`tests/features/i18n-shell-catalogue.test.ts`). Bản dịch mới cho năm trang là 6 tệp, không phải 2.
- `/hue` khớp **chính xác** `pathname === "/hue"` (`SiteHeader.tsx:23`), trong khi bốn mục kia dùng `startsWith`. Thêm `/hue/<quyết-định>` phải sửa phép khớp này, nếu không mục menu sáng sai.
- Hợp đồng URL dùng chung: `sel=wards:<mã>`, `survey=lng,lat;lng,lat`, `radius` 0,05–50 km, tối đa 2 tâm (`survey.ts:33`), dải tự lấy tâm 0,25–15 km (`share-state.ts:106-107,228`). Đổi đích URL là mất các liên kết đã phát.
- Các đường ghi phải sống: `/api/customer-research/surveys`, `/api/decision/{snapshots,evidence,incentives,market-actors}`, `/api/inquiries` + `/status`, `/api/site-visit/route`, `/api/hue/route` — tất cả đều tồn tại.

## 5. Bảng khoảng trống

| Mã | Khoảng trống | Bằng chứng | Ảnh hưởng |
|---|---|---|---|
| G1 | Trần ô z14 tự đặt, tài liệu nhà cung cấp ghi 0–18 | `wemap/[...asset]/route.ts:31`, `hue-basemap.ts:13` vs `docs.wemap.asia/api-docs/maps/v2/vector-tiles` | Trang 1, 2, 4 không được hứa chi tiết khi phóng to |
| G2 | Chỉ chuyển tiếp `osm-bright`; 5 kiểu nền khác bị bỏ | `route.ts:16` | Đổi kiểu nền cần sửa proxy, không phải cấu hình |
| G3 | Định tuyến một tuyến, hai điểm, hồ sơ `driving` | `wemap-route-provider.ts:12-13,23-30` | Trang 4 chỉ ra thứ tự, chưa ra lộ trình nhiều chặng |
| G4 | Vùng thời gian là Valhalla, không phải WeMap | `src/features/isochrone/provider.ts:145,287` | Trang 4 phụ thuộc dịch vụ tự dựng hoặc mô hình giả lập |
| G5 | Năm tệp nạp khi mở trang; đường 14 MB không tách | `HueWorkspace.tsx:231-243`, `dataset-loading.ts` `datasetGates` | Năm trang mới × 14 MB nếu dùng lại workspace |
| G6 | Không có bản tổng hợp cấp phường lưu sẵn; chỉ có băm nội dung | `dataset-version.ts` | Cùng một số phải tính lại, dễ lệch giữa trang |
| G7 | Hợp đồng chat không nhận lựa chọn hay số đếm | `ai/chat/route.ts:52-53` | AI không thể giải thích địa bàn bị loại |
| G8 | Không có kiểu bằng chứng cấp phường | `investor-chat-intent.ts` (không có `ward`) | Đề xuất “AI cạnh bằng chứng” cần hợp đồng mới |
| G9 | Không có bước xin phép gửi và không có tính lại phía máy chủ | `investor-chat.ts:124-132` (chỉ che PII) | Chưa đạt yêu cầu riêng tư của bài trước |
| G10 | Menu 6 mục khẳng định cứng VI/EN; nhãn `/decision` dùng chung | `shell-navigation.spec.ts:12-24`, `vi.ts:208` | Đổi menu hỏng kiểm thử và chữ trang chủ |
| G11 | `/hue` khớp chính xác, không `startsWith` | `SiteHeader.tsx:23` | Đường dẫn con `/hue/*` sáng sai mục menu |
| G12 | Chat nhận `vi|en`, giao diện có 6 ngôn ngữ | `ai/chat/route.ts:53`, `locale.ts:1-14` | Bốn ngôn ngữ còn lại rơi về tiếng Anh |

## 6. Phạm vi kiểm chứng

Đã làm: `git rev-parse HEAD`; đọc hai tài liệu nguồn; đếm feature trên năm tệp GeoJSON; đếm lại mẫu phường 19789; đọc mã proxy WeMap, nhà cung cấp định tuyến và mã hóa, `isochrone/provider.ts`, `HueWorkspace.tsx`, `dataset-loading.ts`, `dataset-version.ts`, `share-state.ts`, `survey.ts`, `SiteHeader.tsx`, `ai/chat/route.ts`, `investor-chat*.ts`, `locale.ts`, hai tệp kiểm thử e2e/i18n; tải ba trang `docs.wemap.asia` (vector-styles, vector-tiles, web-sdk).

Chưa làm: không gọi AI, định tuyến, hay dịch vụ WeMap thật; không chạy `bun test`, build, lint hay Playwright; không kiểm tra hợp đồng, hạn mức, quyền lưu ô và quyền in của WeMap; không xác minh `weRoutingProvider v2` có `waypoints`; không xác nhận cấu hình token trên production. Không sửa tệp nào ngoài ghi chú này.
