# Huế · Tốc độ tải dữ liệu và dựng bản đồ

> Mốc đối chiếu: `b341b5895f681561cd64cf5b4444bbfc7b9b4472` (PR #32). Chỉ đọc mã và đếm tệp trong kho; không đo thời gian chạy, không gọi mạng có phí, không cài `node_modules`.

## Phương pháp

- Đọc mã tại mốc trên: [`wemap-map.ts`](../../src/features/hue/wemap-map.ts), [`hue-basemap.ts`](../../src/features/hue/hue-basemap.ts), [`dataset-loading.ts`](../../src/features/hue/dataset-loading.ts), [`HueWorkspace.tsx`](../../src/features/hue/HueWorkspace.tsx), [`roads.ts`](../../src/features/hue/roads.ts), [`site-index.ts`](../../src/features/hue/site-index.ts), [`site-score.ts`](../../src/features/hue/site-score.ts), [`studies/StudyWorkspace.tsx`](../../src/features/hue/studies/StudyWorkspace.tsx).
- Đếm trên chính tệp dữ liệu trong kho, đơn vị là byte, feature và đỉnh hình học; con số dưới đây tái lập được bằng `gzip -9` và một lượt `json.load` trên `public/hue/*.geojson`.
- SDK: `wemap-gl-js@0.0.4` ([`package.json`](../../package.json), khoá trong [`bun.lock`](../../bun.lock) dòng 2300). Khoá này liệt kê `geojson-vt`, `supercluster`, `earcut`, `@mapbox/vector-tile`: SDK cắt GeoJSON cục bộ thành tile phía client trong worker, và gom cụm bằng `supercluster`.
- **Chưa cài `node_modules`**: mã nguồn SDK không có trong cây làm việc, nên mọi phát biểu về hành vi bên trong SDK dưới đây dựa trên danh sách phụ thuộc ở `bun.lock` và tài liệu chính thức, không dựa trên mã SDK đã đọc.

## 1. Trạng thái đã tối ưu sẵn (đừng sửa lại)

- **Sáu tệp GeoJSON đi qua một bộ nạp dùng chung**: URL có `?v=<digest>` theo nội dung, khử trùng lặp theo `DatasetKey`, huỷ request cũ, và `retry=` mới buộc bỏ qua cache ([`dataset-loading.ts:26-49`](../../src/features/hue/dataset-loading.ts)).
- **Bản đồ không gọi mạng để dựng nền**: style nội tuyến, `sources: {}`, sprite sinh cục bộ trước lớp symbol đầu tiên, glyphs trỏ `/hue/fonts/{fontstack}/{range}.pbf` ([`wemap-map.ts:294-310`](../../src/features/hue/wemap-map.ts), [`map-icons.ts:674-688`](../../src/features/hue/map-icons.ts)). Nền WeMap chỉ được tải khi `wemapMapToken()` có giá trị ([`src/app/hue/page.tsx:26`](../../src/app/hue/page.tsx)).
- **`setData` đã so sánh theo tham chiếu từng dataset** và bỏ qua khi collection không đổi, nên một thay đổi bộ lọc điểm không tiling lại đường ([`wemap-map.ts:2098-2137`](../../src/features/hue/wemap-map.ts)).
- **Nguồn cập nhật nhanh đã tách khỏi nguồn lớn**: `selection`, `hover`, `poisCluster`, `companiesCluster` là source riêng, đúng khuyến nghị "use a separate GeoJSON source for data that needs to be updated rapidly" (xem §6).
- **`layerVersion()` băm 18,6 MB một lần cho mỗi tiến trình**, không phải mỗi request: kết quả giữ trong biến `shared` theo `size/mtime/ctime` ([`dataset-version.ts:16-53`](../../src/features/hue/dataset-version.ts)).
- **Đường dẫn nóng của chấm điểm đã có chỉ mục**: hộp bao int16 delta-code + mẫu tham chiếu tính sẵn, có cổng kiểm tra khớp số feature ([`site-index.ts:44-118`](../../src/features/hue/site-index.ts)).

## 2. Chi phí tải còn lại

Đo trên tệp trong kho (`public/hue/`):

| Tệp | Byte | gzip -9 | Feature | Đỉnh hình học | Số thập phân lớn nhất |
|---|---:|---:|---:|---:|---:|
| `roads.geojson` | 14.001.474 | 2.738.978 | 30.444 | 341.912 | 7 |
| `wards.geojson` | 2.924.282 | 767.015 | 40 | 122.787 | 15 |
| `pois.geojson` | 950.871 | 96.856 | 2.935 | 2.935 | 7 |
| `companies.geojson` | 456.541 | 64.116 | 970 | 970 | 7 |
| `city.geojson` | 236.128 | 69.406 | 1 | 9.366 | 15 |
| **Tổng** | **18.569.296** | **3.736.371** | 34.390 | 477.970 | |

Bản đồ tổng quan chỉ vẽ 1.821 đoạn đường trục: lọc theo đúng mảng `thoroughfares` của mã ([`wemap-map.ts:64-73`](../../src/features/hue/wemap-map.ts)) rồi tuần tự hoá lại cùng một script cho **1.204.823 B / 271.037 B gzip**, tức 8,6 % khối lượng tệp đường. Phần còn lại (28.623 đoạn, `residential` 18.636) chỉ hiện từ `streetZoom = 12` và `alleyZoom = 14` ([`roads.ts:16-18`](../../src/features/hue/roads.ts)).

Thuộc tính `wardMeters` chiếm 3.389.327 B trong tệp đường (24,2 %); bỏ nó đi còn 13.161.463 B / 2.594.559 B gzip.

## 3. Chi phí dựng hình

Theo mô hình của tài liệu Mapbox (§6), `render time` và `source update time` đều tỉ lệ với số nguồn, số lớp dùng nguồn đó và số đỉnh. Đếm trong [`wemapLayers`](../../src/features/hue/wemap-map.ts) (dòng 579-1010):

| Nguồn | Feature | Đỉnh | Lớp dùng nguồn |
|---|---:|---:|---:|
| `hue-roads` | 30.444 | 341.912 | 4 (`thoroughfare`, `street`, `alley`, `roads-label`) |
| `hue-wards` | 40 | 122.787 | 5 (`fill`, `hit`, `line`, `wards-label`, `selected-wards-line`) |
| `hue-wards-blocks` | 40 | 122.787 (dùng lại đối tượng geometry) | 1 (`fill-extrusion`) |
| `hue-pois` | 2.935 | 2.935 | 3 + 1 `heatmap` ([`competition.ts:514-533`](../../src/features/hue/competition.ts)) |
| `hue-companies` | 970 | 970 | 1 + nguồn cụm riêng |
| `hue-city` | 1 | 9.366 | 1 |

Tổng 23 mã lớp trong `wemapLayers` cộng 1 lớp nhiệt thêm lúc chạy, cộng các lớp của style nền WeMap khi nền online đang bật.

## 4. Lỗi đã chứng minh

**D1 — `roads.geojson` 14 MB luôn được tải, trong khi trang study đã hoãn đúng tệp đó sau một nút bấm.** `/hue` khởi động cả năm tệp khi mount; đường chỉ chờ ranh giới "settle", không chờ ý định người dùng: `datasetMayStart("roads", { city, wards })` ([`HueWorkspace.tsx:235-240`](../../src/features/hue/HueWorkspace.tsx), cổng ở [`dataset-loading.ts:33-41`](../../src/features/hue/dataset-loading.ts)). Cùng kho mã, `/hue/[study]` chỉ tải đường khi bấm "Tải lớp đường": `loadRoads = () => setRoads(true)` ([`studies/StudyWorkspace.tsx:53`](../../src/features/hue/studies/StudyWorkspace.tsx), subscribe ở dòng 88-100; nút ở [`Atlas.tsx:86`](../../src/features/hue/studies/Atlas.tsx), [`Heritage.tsx:67`](../../src/features/hue/studies/Heritage.tsx)). Hai chính sách trái nhau cho cùng một tệp và cùng một mục đích.

**D2 — Không nguồn GeoJSON nào đặt `maxzoom`, `tolerance` hay `buffer`.** Năm lệnh `addSource` chỉ có `type` và `data`; nguồn cụm chỉ thêm `cluster*` ([`wemap-map.ts:1616-1645`](../../src/features/hue/wemap-map.ts), [`wemapClusterSpec`](../../src/features/hue/wemap-map.ts) dòng 331-342). `grep -n "tolerance\|buffer\|maxzoom" src/features/hue/wemap-map.ts` chỉ trả về `minzoom` của lớp. Theo tài liệu chính thức (§6), mặc định `maxzoom` của nguồn GeoJSON là 18, trong khi proxy WeMap chặn tile ở z14 ([`hue-basemap.ts:10-24`](../../src/features/hue/hue-basemap.ts)) và nhãn chuyên sâu nhất của dữ liệu cục bộ là 15,5: phần tile dựng cho z15-18 không phục vụ thêm thông tin nào.

**D3 — Hình học 40 phường bị cắt tile hai lần.** `hue-wards-blocks` là source thứ hai chứa lại đúng 122.787 đỉnh của `hue-wards` (chỉ đổi `properties.hueHeight`; geometry dùng chung tham chiếu, xem [`hue-map-modes.ts:102-127`](../../src/features/hue/hue-map-modes.ts), lệnh `addSource` ở [`wemap-map.ts:1641-1644`](../../src/features/hue/wemap-map.ts)). Chi phí cắt tile và cập nhật nguồn vì thế nhân đôi cho cùng một hình học, trong khi lý do ghi trong mã ("a tile failure never removes the ward heights") không áp dụng: cả hai nguồn đều là GeoJSON cục bộ, không có tile từ xa.

**D4 — Gõ một ký tự trong ô lọc đường chạy quét đồng bộ toàn bộ 30.444 đoạn, không debounce.** `RoadControls` gọi `onChange({ ...filters, query: event.target.value })` trên từng `input` ([`RoadControls.tsx:204-209`](../../src/features/hue/RoadControls.tsx)). Không có `debounce`, `useDeferredValue` hay `startTransition` ở bất kỳ đâu trong `src` (`grep -rn "debounce\|useDeferredValue\|startTransition" src` không trả kết quả). Mỗi lần gõ: `filterRoads` dựng lại `roadProperties` cho cả 30.444 feature và chạy regex `/^\d{5}$/` cho 31.143 cặp `wardMeters` ([`roads.ts:155-176`](../../src/features/hue/roads.ts), [`roadProperties`](../../src/features/hue/roads.ts) dòng 65-80); collection trả về là một tham chiếu mới nên `RoadControls` tính lại thêm `groupRoutes`, `roadKindCounts`, `roadWardCounts`, `alleyArea` (bốn lượt quét nữa, [`RoadControls.tsx:157-162`](../../src/features/hue/RoadControls.tsx)) và bản đồ nhận `setData` mới cho `hue-roads`, tức cắt lại tile cho cả 4 lớp của nguồn đường. `roadProperties` không có cache theo feature, khác với `wardCells`/`gridOf` của [`site-score.ts:316-380`](../../src/features/hue/site-score.ts) đã dùng `WeakMap`.

**D5 — Chỉ mục hộp bao đường nằm trong bundle client của `/hue`.** `HueWorkspace.tsx:21` import tĩnh `FieldPanel`, `FieldPanel.tsx:10` import tĩnh `SiteComparison`, chuỗi này kéo `site-score` → `site-index` → `site-road-box.generated.ts` (**325.468 B nguồn, 324.736 ký tự base64, 77.579 B gzip**) và `site-reference.generated.ts` (32.564 B, 3.383 B gzip). `useFieldwork` cũng được gọi vô điều kiện ở [`HueWorkspace.tsx:275`](../../src/features/hue/HueWorkspace.tsx). Người xem chỉ mở bản đồ vẫn phải phân tích 358 KB mã nguồn này; phần giải mã base64 thì hoãn được (`roadBoxes()` chỉ chạy khi chấm điểm).

**D6 — Toạ độ vượt độ chính xác cần thiết.** `roads.geojson` có 615.189 giá trị ở 7 chữ số thập phân; tài liệu chính thức khuyến nghị tối đa 6. `wards.geojson` và `city.geojson` còn 17.380 + 3.332 + 15 giá trị ở 8-15 chữ số (rác dấu phẩy động trong đa giác), trong khi 6 chữ số đã tương đương ~11 cm.

## 5. Căn cứ tài liệu chính thức

- [Working with large GeoJSON sources in Mapbox GL JS](https://docs.mapbox.com/help/troubleshooting/working-with-large-geojson-data/) — nguồn GeoJSON được cắt tile **phía client**; khuyến nghị `buffer: 0` cho điểm, gom cụm ở zoom thấp, đặt `maxzoom` của nguồn **nhỏ hơn mặc định 18** ("for most point sources, a value of `12` is a good balance"), đặt `minzoom` cho lớp, **cắt bớt thuộc tính không dùng và giới hạn toạ độ ở 6 chữ số thập phân**, và tăng `tolerance` (Douglas–Peucker) để giảm số đỉnh. Áp dụng cho D2, D6 và bảng §2.
- [Improve the performance of Mapbox GL JS maps](https://docs.mapbox.com/help/troubleshooting/mapbox-gl-js-performance/) — nêu công thức `render time` = hằng + nguồn + lớp + đỉnh; `source update time` = hằng + **số lớp dùng nguồn** + đỉnh; "when using a GeoJSON source, any update to it requires Mapbox GL JS to reprocess the entire set of data"; khuyến nghị nguồn riêng cho dữ liệu cập nhật nhanh và `feature-state`/`setFilter` thay vì thay dữ liệu. Áp dụng cho §3 và D4.
- [WeMap Web SDK](https://docs.wemap.asia/web-sdk) — "Built on Mapbox GL JS, it is fully compatible with standard `map.*` APIs"; token chỉ cần cho tile và style từ `apis.wemap.asia`. Xác nhận style nội tuyến của trang chạy được mà không cần token và không phát sinh request nền.
- [Next.js `compress`](https://nextjs.org/docs/app/api-reference/config/next-config-js/compress) — gzip mặc định cho `next start`/custom server, và cảnh báo chỉ có hiệu lực ở "server target". `next.config.ts` không đặt `compress`; ảnh production chạy `bun server.js` từ `output: "standalone"` ([`Dockerfile`](../../Dockerfile)). Xem rủi ro R3.

## 6. Rủi ro

- **R1 — Đổi bất kỳ tệp nào trong năm tệp là đổi `?v=` cho tất cả.** `datasetVersion` băm cả bộ ([`dataset-version.ts:6-12`](../../src/features/hue/dataset-version.ts)), nên sửa `pois.geojson` khiến mọi client tải lại cả 18,6 MB. Thêm tệp mới (ví dụ `roads-lite.geojson`) thì không đổi hàm băm.
- **R2 — Cổng `usable()` gắn chỉ mục với số feature chính xác.** Đổi dữ liệu mà không chạy lại `bun run hue:sites:reference` sẽ âm thầm rơi khỏi đường nhanh sang đường trực tiếp ([`site-index.ts:52-62`](../../src/features/hue/site-index.ts), [`site-score.ts:555-570`](../../src/features/hue/site-score.ts)); không có cảnh báo nào cho người dùng.
- **R3 — Chưa xác nhận nén và cache cho `/hue/*.geojson`.** `next.config.ts` chỉ đặt header bảo mật, không có `Cache-Control` cho tệp tĩnh; không có reverse proxy trong `docker-compose.yml`. 14 MB không nén là khác biệt 5,1 lần so với 2,74 MB gzip. Kiểm tra bằng `curl -sI -H 'Accept-Encoding: gzip' https://<host>/hue/roads.geojson | grep -i 'content-encoding\|cache-control'` trước khi kết luận.
- **R4 — Hạ `maxzoom` nguồn có thể đổi vị trí nhãn.** Nhãn công ty hiện ở z15,5 ([`wemap-map.ts:201-235`](../../src/features/hue/wemap-map.ts)); đặt `maxzoom: 14` khiến toạ độ điểm được phóng từ tile z14 ở các mức zoom sau. Cần một lượt xem ở z16 trước khi chốt.
- **R5 — Bỏ nguồn `hue-wards-blocks` (D3) đổi đường dựng độ cao 3D.** `hueWardExtrusionFeatures` tính `hueHeight` từ dân số/mật độ khi dựng nguồn; gộp về một nguồn đòi hỏi ghi `hueHeight` vào properties trước `addSource`, tức chạm vào `wards.ts`/`hue-map-modes.ts`.

## 7. Khuyến nghị (theo thứ tự tác động trên mỗi đơn vị rủi ro)

1. **Hoãn 14 MB đường của `/hue` và chỉ gửi phần đường trục cho khung nhìn đầu** (D1, §2). Dùng lại đúng mẫu đã có ở trang study, và thêm tệp `roads-lite.geojson` riêng (1.204.823 B / 271.037 B gzip, 1.821 feature) để `?v=` của bộ cũ không đổi (R1). Khung nhìn đầu giảm từ 18,57 MB / 3,74 MB gzip xuống 5,77 MB / 1,27 MB gzip. Điều kiện kèm theo: tải tệp đầy đủ khi camera vượt `streetZoom = 12` hoặc khi mở bảng "Đường", để không mất lớp phố và kiệt.
2. **Đặt `maxzoom` và `tolerance` cho nguồn** (D2): `maxzoom` cho điểm 12-13, cho đường 14 (bằng giới hạn proxy), `tolerance` cho `hue-roads` và `hue-wards`. Kiểm tra z16 theo R4.
3. **Bỏ `setData` khỏi đường dẫn tìm kiếm đường**: debounce ô nhập, cache `roadProperties` bằng `WeakMap` theo feature, và khi chỉ đổi bộ lọc (loại đường, kiệt có tên, phường) thì dùng `map.setFilter` trên 4 lớp của `hue-roads` thay vì thay cả collection — đúng khuyến nghị "any update to a GeoJSON source requires reprocessing the entire set of data" (D4, §5).
4. **Gộp hình học phường về một nguồn** bằng `hueHeight` trong properties, hoặc chuyển sang `feature-state` (D3). Chỉ làm sau khi có một lượt xem 3D đối chiếu; đây là mục đổi hình học nhiều nhất.
5. **Nạp động `FieldPanel`/`SiteComparison`** để chỉ mục hộp bao đường không nằm trong bundle khung nhìn đầu (D5). 81 KB gzip và 358 KB cú pháp, không đổi dữ liệu.
6. **Làm tròn toạ độ về 6 chữ số** khi phát hành lại tệp, ưu tiên `wards.geojson`/`city.geojson` (giá trị 15 chữ số) rồi `roads.geojson` (615.189 giá trị thứ 7) (D6). Không cắt thuộc tính: `address`, `openingHours`, `sourceIds`, `verification`, `wardMeters` đều đang được panel và chấm điểm đọc, nên bước "prune properties" của tài liệu không áp dụng nguyên xi ở đây.
7. **Ghi lại hai phép đo trước khi coi là xong**: `curl -sI` cho nén/cache (R3) và một lượt `bun run bench:hue-sites`/Playwright xác nhận không hồi quy. Ghi chú này không đo thời gian.

## 8. Điều chưa kiểm chứng

- Hành vi bên trong `wemap-gl-js@0.0.4` (cắt tile, dựng chỉ mục `supercluster`): suy ra từ danh sách phụ thuộc trong `bun.lock` và tài liệu, không từ mã SDK, vì `node_modules` không có trong cây làm việc.
- Nén và header cache thực tế của máy chủ (R3) — cần một request thật.
- Không đo thời gian tải, thời gian cắt tile hay FPS: phạm vi ghi chú này là kiểm tra tĩnh.
