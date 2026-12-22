# Huế V5 · Đối chiếu 21 lỗi QA production với mã nguồn tại base

- **Base:** `d4489a03a13541778c76ce1f1fa2a6c0ef1dd53b`.
- **Mốc production ban đầu để so trùng:** `60f0fdee4497c59af33ee85828cd24f76b3465c7` (`Huế V5: redesign six map workspaces, add 3D landmarks and fix desktop controls (#46)`).
- **Phương pháp:** đọc đặc tả 21 BUG trong tệp đính kèm, đối chiếu trực tiếp mã nguồn/CSS/test/dữ liệu tĩnh tại `d4489a0`; so `git diff` từ `60f0fde` tới `d4489a0` để xác định việc Task 1 đã làm. **Không chạy app/Playwright, không đo hình học runtime, không sửa mã, không gọi mạng/AI/API trả phí.**
- **Quy ước:** “Còn (mã)” = đọc được nguyên nhân/lỗi trong mã; “Chưa xác minh runtime” = mã phù hợp nhưng chưa đo lại; “Lệch đặc tả” = quan sát trong đặc tả không khớp mã tại base (có thể do deploy nhánh khác hoặc trạng thái runtime).

## Tóm tắt 21 BUG

| BUG | Mức | Tuyến | Trạng thái tại `d4489a0` | Task 1 (`60f0fde..d4489a0`) |
|---|---|---|---|---|
| BUG-01 | P0 | `/hue/heritage` | Còn (mã) | Không đụng |
| BUG-02 | P0 | `/hue/compare` → `/hue/fieldwork` | Còn một phần | Đã thống nhất href đầu trang/khối kết luận; URL vẫn cắt còn 2 điểm |
| BUG-03 | P1 | Shell 4/6 tuyến | Lệch đặc tả / chưa xác minh | Không đụng |
| BUG-04 | P1 | `/hue` | Còn một phần | Đã ẩn FAB khi cuộn qua bản đồ; chưa xử lý thẻ Tour/GeoJSON |
| BUG-05 | P1 | `/hue` | Lệch đặc tả / chưa xác minh | Không đụng |
| BUG-06 | P1 | `/hue/heritage` | Còn (mã) | Không đụng |
| BUG-07 | P1 | `/hue/compare` | Còn (mã) | Không đụng |
| BUG-08 | P1 | `/hue/customers` vs `/hue/compare` | Còn (mã) | Không đụng |
| BUG-09 | P1 | `/hue/fieldwork` | Còn (mã) | Không đụng |
| BUG-10 | P1 | `/hue/fieldwork` | Mã đã đúng mặc định OSM; triệu chứng khớp fallback tile | Không đụng |
| BUG-11 | P1 | `/hue/heritage` | Còn theo đặc tả; base là sight-only map | Không đụng |
| BUG-12 | P2 | `/hue` | Còn (mã) / chưa xác minh hình học | Không đụng |
| BUG-13 | P2 | `/hue/compare` | Còn phần nhãn trục; phần `B·—/C·—` lệch mã | Không đụng |
| BUG-14 | P2 | `/hue/compare` | Còn phần thiếu tên; chuỗi `—` lệch mã | Không đụng |
| BUG-15 | P2 | `/hue/heritage` | Còn (mã) | Không đụng |
| BUG-16 | P2 | `/hue/customers` | Còn (mã) | Không đụng |
| BUG-17 | P2 | `/hue` | Mã đã có fallback icon / chưa xác minh | Không đụng |
| BUG-18 | P3 | `/hue` | Còn (mã) | Không đụng |
| BUG-19 | P3 | `/hue/heritage` | Còn (mã) | Không đụng |
| BUG-20 | P3 | `/hue/fieldwork` | Còn (mã) | Không đụng |
| BUG-21 | P3 | `/hue` (EN) | Còn (mã), vị trí khác đặc tả | Không đụng |

## P0 — Critical

### BUG-01 · Menu “Nguồn bản đồ” (`Cố đô ▾`) bị `rightRail` đè
- **Còn (mã).** Menu nguồn nằm trong `HeritageMap.tsx:1837-1876` với `sourceDock` `z-index: 4` ([`HeritageMap.module.css:38-40`](../../src/features/hue/studies/HeritageMap.module.css#L38-L40)); `sourceMenu` chỉ `z-index: 6` ([`HeritageMap.module.css:111-125`](../../src/features/hue/studies/HeritageMap.module.css#L111-L125)) nhưng bị nhốt trong stacking context `z-index: 4` của `sourceDock`. Cụm nút phải (`Về trung tâm`/`Toàn Huế`/`Công cụ`) là `rightRail` `z-index: 12` ([`Heritage.module.css:622-631`](../../src/features/hue/studies/Heritage.module.css#L622-L631)) nên luôn vẽ đè lên menu nguồn; cụm zoom cũng `z-index: 4` ([`HeritageMap.module.css:188-196`](../../src/features/hue/studies/HeritageMap.module.css#L188-L196)).
- **Thêm:** hai menu dùng state riêng (`menuOpen` trong [`HeritageMap.tsx:1069`](../../src/features/hue/studies/HeritageMap.tsx#L1069), `toolsOpen` trong [`Heritage.tsx:273`](../../src/features/hue/studies/Heritage.tsx#L273)/[`636-663`](../../src/features/hue/studies/Heritage.tsx#L636-L663)); không có logic đóng chéo khi mở menu còn lại. Escape chỉ đóng cửa sổ nguồn đang mở ([`HeritageMap.tsx:1640-1660`](../../src/features/hue/studies/HeritageMap.tsx#L1640-L1660)).
- **Lệch đặc tả:** đặc tả ghi `Heritage.tsx` + `heritage.css`; tại base, trang Heritage dùng `Heritage.module.css` và `HeritageMap.module.css`; `heritage.css` là CSS của trang nghiên cứu cũ ([`heritage.css:1-12`](../../src/features/hue/studies/heritage.css#L1-L12)) không được `Heritage.tsx` import ([`Heritage.tsx:8-9`](../../src/features/hue/studies/Heritage.tsx#L8-L9)).

### BUG-02 · `survey=` bỏ điểm C khi chuyển Compare → Fieldwork
- **Còn một phần.** Payload Compare đã gồm toàn bộ `analysis.sites` (A/B/C) với tên, tọa độ, checklist ([`Compare.tsx:2636-2644`](../../src/features/hue/studies/Compare.tsx#L2636-L2644)); Task 1 đã hợp nhất href cho nút tiêu đề và hai nút kết luận qua `compareFieldworkAction` ([`Compare.tsx:2656-2677`](../../src/features/hue/studies/Compare.tsx#L2656-L2677), [`3048-3056`](../../src/features/hue/studies/Compare.tsx#L3048-L3056), [`4937-4946`](../../src/features/hue/studies/Compare.tsx#L4937-L4946); test [`tests/features/hue-compare-fieldwork-link.test.ts:44-65`](../../tests/features/hue-compare-fieldwork-link.test.ts#L44-L65)).
- **Nhưng URL vẫn cắt ở 2 cặp tọa độ:** vòng lặp dừng khi `surveyPairs.length >= 2` và chú thích nói rõ điểm thứ ba đi qua storage ([`fieldwork-plan.ts:2535-2547`](../../src/features/hue/studies/fieldwork-plan.ts#L2535-L2547)); storage mới là nơi lưu đủ A/B/C ([`fieldwork-plan.ts:2596-2620`](../../src/features/hue/studies/fieldwork-plan.ts#L2596-L2620)). Bộ parse URL fallback có thể đọc tối đa 3 slot ([`fieldwork-plan.ts:984-1027`](../../src/features/hue/studies/fieldwork-plan.ts#L984-L1027)) nhưng URL do Compare phát không bao giờ chứa điểm C, nên tab sạch/máy khác/không storage sẽ mất C (quan hệ runtime chưa chạy lại, nhưng tự đủ từ chuỗi URL).
- **Test hiện có** chỉ xây payload A/B ([`tests/features/hue-compare-fieldwork-link.test.ts:21-42`](../../tests/features/hue-compare-fieldwork-link.test.ts#L21-L42)), chưa có ca 3 điểm.

## P1 — High

### BUG-03 · Chuyển tab làm trang tụt dưới header dính
- **Lệch đặc tả / chưa xác minh runtime.** Trong mã base không có lời gọi `focus()`/`scrollTo()` khi đổi route; `main.focus()` chỉ nằm trong handler skip-link `focusMain` và không truyền `preventScroll` ([`SiteHeader.tsx:150-157`](../../src/components/SiteHeader.tsx#L150-L157), [`172`](../../src/components/SiteHeader.tsx#L172)). Header dính `position: sticky; top: 0; z-index: 40` ([`shell.css:50-60`](../../src/app/styles/shell.css#L50-L60)).
- `#main-content` của study có `tabIndex={-1}` ([`StudyWorkspace.tsx:138`](../../src/features/hue/studies/StudyWorkspace.tsx#L138)) nhưng không có `scroll-margin-top`; chỉ `section, footer` trong `.hue-study` có `scroll-margin-block-start: 10rem` ([`study.css:29-31`](../../src/features/hue/studies/study.css#L29-L31)). Đặc tả nêu nguyên nhân router/accessibility gọi `main.focus()` sau đổi route; tại base không tìm thấy lời gọi đó. Không xác minh được `scrollY=52,8` nếu chỉ đọc mã.

### BUG-04 · FAB “Trợ lý AI” đè thẻ Tour / GeoJSON / biểu đồ
- **Còn một phần.** Task 1 thêm `mapPassed` bằng `IntersectionObserver` (ẩn khi bản đồ đã cuộn qua) ([`HueWorkspace.tsx:382-395`](../../src/features/hue/HueWorkspace.tsx#L382-L395)) và truyền `launcherHidden` ([`HueWorkspace.tsx:2358-2371`](../../src/features/hue/HueWorkspace.tsx#L2358-L2371)); nút ẩn khi `open || launcherHidden` ([`HueAiDrawer.tsx:122-131`](../../src/features/hue/HueAiDrawer.tsx#L122-L131)). Phần che biểu đồ khi cuộn xuống deck đã có cơ chế ẩn.
- **Chưa xử lý Tour/GeoJSON:** FAB vẫn `position: fixed; inset-inline-end: 1rem; inset-block-end: 7.5rem; z-index: 25` ([`study-ai.css:365-372`](../../src/features/hue/studies/study-ai.css#L365-L372)); thẻ Tour được mount trong `.hue-route-tools` cùng góc phải dưới (`inset-inline-end: .5rem; inset-block-end: 3.5rem; z-index: 3`) ([`HueWorkspace.tsx:1978-2012`](../../src/features/hue/HueWorkspace.tsx#L1978-L2012), [`hue-workspace.css:342-350`](../../src/app/styles/hue-workspace.css#L342-L350)); thanh tọa độ `.hue-readout` cũng ở góc phải dưới ([`hue-workspace.css:724-728`](../../src/app/styles/hue-workspace.css#L724-L728)). Không có điều kiện ẩn/đổi vị trí FAB khi Tour đang mở hay khi chạm thanh tọa độ; đè nhau cụ thể chưa đo lại.

### BUG-05 · Panel “Đo và vẽ” đè thanh chọn nền / thanh tỷ lệ
- **Lệch đặc tả / chưa xác minh.** Tại base, khi toolbox mở thì `.hue-map-modes` bị ẩn ([`hue-map-modes.css:144-148`](../../src/app/styles/hue-map-modes.css#L144-L148)), nên không có cảnh thanh chọn nền nằm dưới panel trong mã hiện tại. Panel map-first đã neo `inset-block-end: 7.75rem` và giới hạn chiều cao ([`hue-tools.css:167-183`](../../src/app/styles/hue-tools.css#L167-L183)); thanh nền có lift `7.5rem` ([`hue-workspace.css:334-338`](../../src/app/styles/hue-workspace.css#L334-L338)).
- Thanh tỷ lệ “10 km” nằm trong thân panel là thành phần cố ý của `HueTools` (`scaleBar`, `.hue-tools-scale`) ([`HueTools.tsx:384-393`](../../src/features/hue/HueTools.tsx#L384-L393), [`95`](../../src/features/hue/HueTools.tsx#L95)); không phải control MapLibre/WeMap (chỉ `HeritageMap` thêm `ScaleControl`, [`1415-1418`](../../src/features/hue/studies/HeritageMap.tsx#L1415-L1418)). Không thấy nguồn “lọt” thanh tỷ lệ SDK trong mã `/hue`; vẫn chưa đo giao cắt với `.hue-search` ở 1280×720.

### BUG-06 · Nút “Công cụ” đè cụm `+`/`−` ở 1280×720, menu che zoom
- **Còn (mã).** `rightRail` (chứa `Về trung tâm`, `Toàn Huế`, `Công cụ`, `toolsMenu`) đặt độc lập ở `inset-block-start: 7rem`, `z-index: 12` ([`Heritage.module.css:622-631`](../../src/features/hue/studies/Heritage.module.css#L622-L631)); cụm zoom đặt độc lập giữa cạnh phải `top: 50%; transform: translateY(-50%); z-index: 4` ([`HeritageMap.module.css:188-196`](../../src/features/hue/studies/HeritageMap.module.css#L188-L196)), 4 nút 44px ([`198-206`](../../src/features/hue/studies/HeritageMap.module.css#L198-L206)). Hai cụm không cùng luồng flex nên có thể chồng dọc; `toolsMenu` (desktop không `position: absolute`) nằm trong rightRail z12 nên đè lên zoomDock z4 khi mở ([`Heritage.tsx:636-663`](../../src/features/hue/studies/Heritage.tsx#L636-L663), [`Heritage.module.css:669-682`](../../src/features/hue/studies/Heritage.module.css#L669-L682)). Đo 20px cụ thể chưa chạy lại. Đặc tả ghi `heritage.css`; mã thực dùng module nêu trên.

### BUG-07 · Toolbar OpenLayers tràn ngang, cắt nút
- **Còn (mã).** `.study-compare-map .ol-compare-toolbar` bị ép `flex-wrap: nowrap; overflow-x: auto`, và từng `.ol-compare-toolgroup` cũng `nowrap` ([`compare.css:1023-1039`](../../src/features/hue/studies/compare.css#L1023-L1039)). Toolbar render 3 nhóm/12 nút ([`OpenLayersCompareMap.tsx:2105-2210`](../../src/features/hue/engines/OpenLayersCompareMap.tsx#L2105-L2210)), gồm cả `Chỉ POI trong vùng`, `Dấu tâm`, `Toàn màn hình` ([`2168-2208`](../../src/features/hue/engines/OpenLayersCompareMap.tsx#L2168-L2208)). Không có wrap/dropdown; Task 1 chỉ thêm CSS cảnh báo mẫu mỏng vào `compare.css`, không sửa toolbar.

### BUG-08 · Chế độ đi bộ 5/10/15 phút bất nhất Customers vs Compare
- **Còn (mã).** Customers bật isochrone mặc định ([`Customers.tsx:398`](../../src/features/hue/studies/Customers.tsx#L398)), gọi endpoint không `strict=1` ([`450-459`](../../src/features/hue/studies/Customers.tsx#L450-L459)), chấp nhận cả `provider: "fallback"` và tự dựng vùng cục bộ `buildFallbackIsochrones` ([`432-439`](../../src/features/hue/studies/Customers.tsx#L432-L439), [`466-491`](../../src/features/hue/studies/Customers.tsx#L466-L491)); nhãn có “Mô hình vùng cục bộ”/“Key-free local catchment model” ([`186-189`](../../src/features/hue/studies/Customers.tsx#L186-L189), [`330-333`](../../src/features/hue/studies/Customers.tsx#L330-L333)).
- Compare lấy `onlineWalking = resolveValhallaConfig() !== null` từ server ([`[study]/page.tsx:41`](../../src/app/hue/%5Bstudy%5D/page.tsx#L41), [`49`](../../src/app/hue/%5Bstudy%5D/page.tsx#L49)), khi chưa cấu hình thì nút đi bộ bị `disabled` kèm “Chưa cấu hình Valhalla” ([`Compare.tsx:3137-3144`](../../src/features/hue/studies/Compare.tsx#L3137-L3144)); endpoint strict trả 503 và fetch strict chỉ nhận Valhalla ([`src/app/api/hue/isochrone/route.ts:86-103`](../../src/app/api/hue/isochrone/route.ts#L86-L103), [`compare-isochrone.ts:745-751`](../../src/features/hue/compare-isochrone.ts#L745-L751)). Cùng cấu hình server, hai trang thông báo/hành xử trái ngược.

### BUG-09 · Nút “Tuyến” ngược logic giữa điểm có tên và ghim tự đặt
- **Còn (mã).** Nút “Tuyến” của row `isCustom` chỉ phụ thuộc `busy`, còn row tên phải qua `canAskRoute` ([`Fieldwork.tsx:2096-2115`](../../src/features/hue/studies/Fieldwork.tsx#L2096-L2115)); `canAskRoute = consent || offline` ([`1384-1389`](../../src/features/hue/studies/Fieldwork.tsx#L1384-L1389)). Khi `onlineRouting` bật mà chưa tick consent, điểm tên A/B bị disabled trong khi ghim C mở vì C đi đường offline ([`1186-1190`](../../src/features/hue/studies/Fieldwork.tsx#L1186-L1190)); server còn chặn destination custom ([`fieldwork-plan.ts:2860-2868`](../../src/features/hue/studies/fieldwork-plan.ts#L2860-L2868)). Ghi chú UI lại nói chỉ điểm có tên mới thành điểm dừng/điểm đến ([`Fieldwork.tsx:331-337`](../../src/features/hue/studies/Fieldwork.tsx#L331-L337)).

### BUG-10 · `/hue/fieldwork` mặc định Vệ tinh thay vì OSM
- **Mã đã đúng mặc định OSM.** State khởi tạo là `"osm"` ([`LeafletFieldworkMap.tsx:544`](../../src/features/hue/engines/LeafletFieldworkMap.tsx#L544)), nút OSM có `aria-pressed` theo `basemap === "osm"` ([`1605-1625`](../../src/features/hue/engines/LeafletFieldworkMap.tsx#L1605-L1625)). Test cũng khẳng định mặc định `data-map-basemap="osm"` ([`tests/features/hue-fieldwork-leaflet.test.ts:171-176`](../../tests/features/hue-fieldwork-leaflet.test.ts#L171-L176)).
- **Triệu chứng “Vệ tinh pressed” khớp tự động fallback khi tile lỗi:** sau 3 `tileerror`, `nextLeafletBasemap("osm")` trả `"satellite"` và đổi state ([`LeafletFieldworkMap.tsx:225-240`](../../src/features/hue/engines/LeafletFieldworkMap.tsx#L225-L240), [`912-920`](../../src/features/hue/engines/LeafletFieldworkMap.tsx#L912-L920)). Không tự fallback sang WeMap; đặc tả đoán sai nguyên nhân state khởi tạo/trường hợp sandbox DNS OSM lỗi.

### BUG-11 · Menu “Công cụ” Heritage thiếu drawer nghiên cứu 10.3
- **Còn theo đặc tả; base là sight-only map.** Menu “Công cụ” chỉ có 3 mục: `Khám phá`, `Ẩm thực và làng nghề` (`/hue#discover-food`), `Thực địa` ([`Heritage.tsx:645-663`](../../src/features/hue/studies/Heritage.tsx#L645-L663)). Route heritage được tách riêng khỏi `Study` để không mount study hooks/AI/StudyScope ([`[study]/page.tsx:30-35`](../../src/app/hue/%5Bstudy%5D/page.tsx#L30-L35)); component nghiên cứu `FoodSurvey`/`CraftAtlas`/`HeritageCalendar` chỉ nằm trong `FieldPanel` của `/hue?mode=discover` ([`FieldPanel.tsx:144-160`](../../src/features/hue/FieldPanel.tsx#L144-L160), [`HueWorkspace.tsx:2120-2129`](../../src/features/hue/HueWorkspace.tsx#L2120-L2129)). Không có drawer, deep-link `#heritage-*` hay listener `hue:open-ai` trong Heritage; nút AI header còn bị ẩn riêng trên heritage ([`SiteHeader.tsx:298`](../../src/components/SiteHeader.tsx#L298)).

## P2 — Medium

### BUG-12 · Nhãn DMS trong Place Card vỡ dọc
- **Còn (mã) / chưa xác minh hình học.** Row DMS là `dt` + `dd` trong `.hue-coord-row` grid 2 cột `minmax(0,1fr) minmax(0,auto)` ([`CoordinateBadge.tsx:201-212`](../../src/features/hue/CoordinateBadge.tsx#L201-L212), [`hue-coordinates.css:34-58`](../../src/app/styles/hue-coordinates.css#L34-L58)); `dt` có `min-inline-size: 0; overflow-wrap: anywhere` trong khi `dd` chứa chuỗi DMS + nút copy, nên cột nhãn bị bóp và có thể vỡ từng ký tự. Chưa đo ở 1366×768; `hue-place-card.css` không override khối này.

### BUG-13 · Nhãn trục Y “11,2” vỡ dọc; tiêu đề khối tọa độ B/C thiếu tên
- **Phần trục Y còn (mã) / chưa đo lại.** `.matrix-y` là `small` absolute chỉ có `right: calc(100% + .35rem); top: 0`, không đặt width/nowrap ([`compare.css:277-285`](../../src/features/hue/studies/compare.css#L277-L285)); render giá trị `number(maxPer10k, 1)` ([`Compare.tsx:3696-3703`](../../src/features/hue/studies/Compare.tsx#L3696-L3703)). Thiếu `nowrap`/bề rộng tối thiểu khớp hiện tượng bóp chữ.
- **Phần `B · —`, `C · —` lệch mã:** tiêu đề khối chỉnh tọa độ hiện `letter · formatDdHemisphere(lat, lon)` ([`Compare.tsx:3429-3434`](../../src/features/hue/studies/Compare.tsx#L3429-L3434)); không dùng tên điểm, nhưng chỉ in `—` khi tọa độ không hợp lệ ([`coordinates.ts:323-333`](../../src/features/hue/coordinates.ts#L323-L333)), nên chuỗi `B · —` không tái hiện từ mã base với điểm hợp lệ. Thiếu tên điểm trong tiêu đề khối thì đúng.

### BUG-14 · Tab Báo cáo “Phạm vi đã dùng” thiếu tên điểm
- **Còn phần thiếu tên; chuỗi `A — · B —` lệch mã.** Khối `reportScope` in ngành · bán kính · danh sách `A/B/C <tọa độ DD>` bằng `formatDdHemisphere`, không dùng `site.name` ([`Compare.tsx:5804-5813`](../../src/features/hue/studies/Compare.tsx#L5804-L5813)); vì map trên `sites` nên đã tự gồm C nếu có, nhưng vẫn thiếu tên. Chuỗi `—` chỉ xảy ra nếu tọa độ không hợp lệ ([`coordinates.ts:323-333`](../../src/features/hue/coordinates.ts#L323-L333)); đặc tả quan sát `A — · B —` có thể do nhánh/trạng thái khác.

### BUG-15 · Dải chip Heritage bị cắt ở 352px
- **Còn (mã).** `.topLeft` cố định `inline-size: min(22rem, ...)` = 352px ([`Heritage.module.css:29-38`](../../src/features/hue/studies/Heritage.module.css#L29-L38)); dải `.filters` `display: flex`, `overflow-x: auto`, ẩn scrollbar ([`575-587`](../../src/features/hue/studies/Heritage.module.css#L575-L587)), chip `flex: 0 0 auto` ([`589-590`](../../src/features/hue/studies/Heritage.module.css#L589-L590)). Render 1 nút Khám phá + 4 nhóm đầu ([`Heritage.tsx:502-527`](../../src/features/hue/studies/Heritage.tsx#L502-L527)) nên 5 chip bị giới hạn bởi 352px ngay cả trên 1920, không có chỉ báo cuộn.

### BUG-16 · “Trợ lý AI” Customers mở khối inline cuối trang, Escape không đóng
- **Còn (mã).** Header phát `hue:open-ai`; `StudyAI` bắt sự kiện, `setOpen(true)` và `scrollIntoView` tới `#study-ai` ([`StudyAI.tsx:253-273`](../../src/features/hue/studies/StudyAI.tsx#L253-L273)), khối inline `<aside className="study-ai">` + nút toggle nằm trong section `#study-ai` cuối trang ([`StudyWorkspace.tsx:142-158`](../../src/features/hue/studies/StudyWorkspace.tsx#L142-L158), [`186-188`](../../src/features/hue/studies/StudyWorkspace.tsx#L186-L188), [`StudyAI.tsx:709-731`](../../src/features/hue/studies/StudyAI.tsx#L709-L731)). Trong `StudyAI` không có listener `Escape`/`keydown` nào; không có `triggerRef` trả focus về nút mở.

### BUG-17 · Thumbnail tìm kiếm `/hue` hiện ô xám trống
- **Mã đã có fallback icon / chưa xác minh runtime.** `photoForResult` trả `null` nếu entry đã lỗi hoặc không có ảnh ([`HueSearch.tsx:200-217`](../../src/features/hue/HueSearch.tsx#L200-L217)); `markPhotoFailed` loại ảnh lỗi ([`286-294`](../../src/features/hue/HueSearch.tsx#L286-L294)). Khi render, nếu không có ảnh thì hiện `.hue-search-icon` có glyph ngành; ảnh lỗi gọi `onError` để chuyển sang icon ([`1006-1025`](../../src/features/hue/HueSearch.tsx#L1006-L1025)); CSS cho cả icon/thumb cùng nền surface ([`hue-search.css:346-362`](../../src/app/styles/hue-search.css#L346-L362)). Quan sát ô xám có thể là trạng thái tải ảnh/chưa decode hoặc nhánh khác; không tái hiện được từ logic hiện tại.

### BUG-18 · Trùng 2 nút `×` trong ô tìm kiếm `/hue`
- **Còn (mã).** Input là `type="search"` ([`HueSearch.tsx:639-641`](../../src/features/hue/HueSearch.tsx#L639-L641)) lại có nút clear tùy biến `×` ([`668-682`](../../src/features/hue/HueSearch.tsx#L668-L682)); `hue-search.css` không có rule ẩn `::-webkit-search-cancel-button` ([`66-108`](../../src/app/styles/hue-search.css#L66-L108)). Trên Chromium, nút cancel native sẽ chồng cạnh nút tùy biến (chưa chạy lại trình duyệt).

### BUG-19 · Trùng 2 nút `×` trong ô tìm kiếm Heritage
- **Còn (mã).** Input Heritage là `type="search"` ([`Heritage.tsx:448-450`](../../src/features/hue/studies/Heritage.tsx#L448-L450)) kèm nút `.clear` `×` ([`490-499`](../../src/features/hue/studies/Heritage.tsx#L490-L499)); `.searchField input` và `.clear` không ẩn cancel-button native ([`Heritage.module.css:55-95`](../../src/features/hue/studies/Heritage.module.css#L55-L95)). Đặc tả chỉ dòng `heritage.css ~186`; CSS đang áp cho route Heritage là `Heritage.module.css`, còn `heritage.css` là trang study cũ.

### BUG-20 · Lặp “phường Phường Thuận Hóa” ở Fieldwork
- **Còn (mã), ở xuất phiếu thực địa.** Dữ liệu `wards.geojson` đã có tên dạng `Phường Thuận Hóa` (ví dụ mã `19789`); `wardNames` trả nguyên `props.name` ([`roads.ts:217-226`](../../src/features/hue/roads.ts#L217-L226)). Hàm dựng phiếu chèn thêm tiền tố `phường`/`ward` trước `row.wardName` ([`fieldwork-plan.ts:2730-2739`](../../src/features/hue/studies/fieldwork-plan.ts#L2730-L2739)), nên tiếng Việt thành “phường Phường Thuận Hóa”. Danh sách UI chỉ in `row.wardName` không ghép tiền tố ([`Fieldwork.tsx:2072-2075`](../../src/features/hue/studies/Fieldwork.tsx#L2072-L2075), [`2460`](../../src/features/hue/studies/Fieldwork.tsx#L2460)); `formatWardList` cũng ghép nguyên nhãn ([`Fieldwork.tsx:578-587`](../../src/features/hue/studies/Fieldwork.tsx#L578-L587)). Đặc tả ghi `Fieldwork.tsx`; helper thực nằm ở `fieldwork-plan.ts`.

## P3 — Polish

### BUG-21 · Sót “kiệt” trong bản EN
- **Còn (mã), vị trí khác đặc tả.** Chuỗi EN `"POI, business sites and kiệt follow the active filters..."` nằm ở `WardAnalysis.tsx:94-95` ([`src/features/hue/WardAnalysis.tsx:94-95`](../../src/features/hue/WardAnalysis.tsx#L94-L95)), không phải `HueAnalyticsDeck.tsx`/`HueWorkspace.tsx` như đặc tả đoán. Có thêm các nhãn EN khác còn “kiệt/ngõ”: `"Street density (kiệt/ngõ excluded)"` và `"Kiệt/ngõ density"` ([`atlas-data.ts:109-121`](../../src/features/hue/studies/atlas-data.ts#L109-L121)).

## Hạ tầng / sandbox (không tính 21 lỗi UI)

1. **Cloudflare Speed Brain 503:** không có mã nguồn/cấu hình Cloudflare trong repo để đối chiếu; mọi quan sát prefetch/503 chỉ từ đặc tả, **chưa xác minh** (không truy cập production/dashboard).
2. **WeMap sprite 502:** proxy có nhận `sprite(@2x)?.(json|png)` ([`wemap/[...asset]/route.ts:161-163`](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts#L161-L163)) và trả 502 khi upstream không có entry hoặc lỗi ([`204-207`](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts#L204-L207)); mã không chứa log upstream/cache fallback cho sprite lỗi. Quan sát 502 cụ thể chưa chạy lại.
3. **DNS `tile.openstreetmap.org`:** liên quan trực tiếp BUG-10 — lỗi tile OSM kích hoạt fallback sang Vệ tinh ([`LeafletFieldworkMap.tsx:912-920`](../../src/features/hue/engines/LeafletFieldworkMap.tsx#L912-L920)); mạng thật và thông báo “Thử lại” chưa kiểm chứng runtime.

## Đối chiếu Task 1 với `60f0fde`

- Các commit sau `60f0fde` chỉ chạm các tệp: `HueAiDrawer.tsx`, `HueMap.tsx`, `HueWorkspace.tsx`, `compare-analysis.ts`, `radius-focus.ts`, `Atlas.tsx`, `Compare.tsx`, `Customers.tsx`, `StudyMap.tsx`, `StudyWorkspace.tsx`, `atlas.css`, `compare.css`, `fieldwork-plan.ts`, `study.ts`, `wemap-map.ts`, test/tài liệu liên quan; không chạm phần lớn tệp của 21 BUG (Heritage/HeritageMap, SiteHeader/shell, HueTools, OpenLayersCompareMap, StudyAI, HueSearch, WardAnalysis, LeafletFieldworkMap, CoordinateBadge/hue-coordinates.css).
- **Trùng đã xử lý:** BUG-02 chỉ được hợp nhất href đầu trang/kết luận (phần `survey=` 2 điểm vẫn giữ nguyên); BUG-04 được ẩn FAB khi cuộn qua bản đồ (phần Tour/GeoJSON/readout chưa xử lý). Các BUG còn lại không bị sửa trùng bởi Task 1.

## Giới hạn

Không chạy browser/Playwright, không đo `getBoundingClientRect`, không kiểm tra production/deploy thực tế, không sửa mã hay dữ liệu. Các kết luận hình học/z-index/trạng thái UI cụ thể (đặc biệt BUG-01, 03, 04, 05, 06, 07, 12, 13, 17, 18, 19) cần chạy lại trên trình duyệt ở các viewport đặc tả để xác nhận; các điểm “lệch đặc tả” có thể phản ánh khác biệt giữa bản deploy và base `d4489a0`.
