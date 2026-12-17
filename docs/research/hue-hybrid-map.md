# Bản đồ hybrid /hue: nền, dữ liệu, ảnh và giới hạn quyền

Mốc đối chiếu: `6190a6ec25a670bdeb7eb3c9fefc91fdc85d69d2`. Tài liệu này chỉ trả lời câu hỏi "hybrid" có làm được bằng nguồn hiện có hay không; không có mã nào được sửa. Số liệu đếm từ tệp trong kho, không phải số kết quả tìm kiếm.

## Phương pháp

Sáu phép kiểm, đúng thứ tự yêu cầu, mỗi phép một lượt: (1) quyền ghi công `maplibre-gl` 6.19.0 so với `wemap-gl-js` 0.0.4; (2) giấy phép và độ chi tiết dữ liệu đường/kiệt/nhà/nước; (3) cải thiện nhẹ khả thi; (4) ảnh đúng cơ sở so với chỉ POI; (5) Maps URLs và quyền riêng tư khi tra ảnh; (6) giới hạn định tuyến khi production chỉ có `WEMAP_MAP_TOKEN`.

Mẫu: 9 tệp mã nguồn/cấu hình ([package.json](../../package.json), [bun.lock](../../bun.lock), [hue-basemap.ts](../../src/features/hue/hue-basemap.ts), [wemap-map.ts](../../src/features/hue/wemap-map.ts), [route.ts](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts), [wemap-config.ts](../../src/features/site-visit/wemap-config.ts), [wemap-route-provider.ts](../../src/features/site-visit/wemap-route-provider.ts), [next.config.ts](../../next.config.ts), [middleware.ts](../../src/middleware.ts)); 2 gói cài trong `node_modules` liên kết từ worktree lân cận (`maplibre-gl`, `wemap-gl-js`); 5 tệp GeoJSON trong `public/hue`; 2 tệp `credits.json`; 6 trang tài liệu chính thức (docs.wemap.asia ×4, OSMF ×2) và 3 trang Google. Nguồn không tra được thì ghi là khoảng trống, không suy diễn.

## 1. Quyền ghi công: `maplibre-gl` 6.19.0 và `wemap-gl-js` 0.0.4

Hai thư viện không cùng một loại quyền, và hai bản đồ khác nhau trong ứng dụng đang dùng hai thư viện khác nhau.

- `maplibre-gl` 6.19.0: `license: "BSD-3-Clause"`, có `LICENSE.txt` ("Copyright (c) 2023, MapLibre contributors"). Điều kiện của BSD-3 là giữ thông báo bản quyền khi phát hành lại mã hoặc bản biên dịch — thoả bằng tệp `LICENSE.txt` đi kèm gói. Thư viện **không** tự đòi logo hay dòng ghi công riêng trên bản đồ; phần ghi công trên bản đồ là nghĩa vụ của dữ liệu (ODbL, CC BY) và của nhà cung cấp ô, không phải của MapLibre. Xem [LICENSE.txt](https://github.com/maplibre/maplibre-gl-js/blob/HEAD/LICENSE.txt) và [AttributionControl](https://maplibre.org/maplibre-gl-js/docs/API/classes/AttributionControl/). Dùng ở [ProvinceMap.tsx](../../src/features/map/ProvinceMap.tsx) và [SiteVisitMap.tsx](../../src/features/site-visit/SiteVisitMap.tsx).
- `wemap-gl-js` 0.0.4: `package.json` khai `license: "SEE LICENSE IN LICENSE.txt"` nhưng **gói phát hành không có `LICENSE.txt`** (chỉ `dist/`, `node_modules/`, `package.json`, `README.md`). Mục "Giấy phép" của README chỉ một dòng: "Bản quyền thuộc về WeMap." — không có điều khoản cấp phép, không có điều kiện ghi công. Vì vậy quyền dùng/ghi công của SDK này **chưa xác lập được từ gói**.
- Tệp biên dịch `dist/wemap-gl-dev.js` (20.196.774 byte) mở đầu bằng `/* Mapbox GL JS is Copyright © 2020 Mapbox and subject to the Mapbox Terms of Service ... */`; đếm trong tệp: `mapbox` 530 lần, `maplibre` 0 lần. Tài liệu [Quickstart](https://docs.wemap.asia/web-sdk) cũng ghi "Built on Mapbox GL JS". Nghĩa là /hue đang chạy một bản phái sinh Mapbox GL JS mang điều khoản Mapbox, không phải MapLibre.
- /hue chỉ dùng gói này: CSS ở [HueMap.tsx:3](../../src/features/hue/HueMap.tsx), SDK nạp động ở [wemap-map.ts:1831](../../src/features/hue/wemap-map.ts). `maplibre-gl` ở đây chỉ dùng cho **kiểu** (`import type`).

Trang tài liệu WeMap không có trang điều khoản/ghi công nào để đối chiếu: sitemap docs.wemap.asia có 49 URL ngoài blog, lọc `term|policy|legal|license|attribut` được 0 kết quả. Vì thế dòng ghi công hiện tại trên /hue ("Nền: WeMap · © OpenStreetMap contributors") là **tự đặt**, và liên kết của nó trỏ [docs.wemap.asia/web-sdk](https://docs.wemap.asia/web-sdk) — trang hướng dẫn SDK, không phải trang giấy phép.

## 2. Dữ liệu đường, kiệt, nhà, nước: giấy phép và độ chi tiết

| Lớp | Tệp / nguồn | Số lượng trong kho | Giấy phép |
|---|---|---:|---|
| Đường | `public/hue/roads.geojson` (HOT `roads.parquet`, ảnh chụp 03/12/2026) | 30.444 đoạn, **3.053 có tên**, 259 đoạn `alley: true` (cả 259 đều có tên) | ODbL 1.0, © OpenStreetMap contributors |
| Điểm dịch vụ | `pois.geojson` | 2.935 | ODbL 1.0 |
| Cơ sở | `companies.geojson` | 970 (951 Overture + 19 OSM, 2 chờ duyệt) | ODbL 1.0 + CDLA-Permissive-2.0 |
| Địa giới | `wards.geojson` (OCHA COD-AB, hiệu lực 18/02/2026) | 40 đa giác | CC BY 3.0 IGO |
| Đường bao thành phố | `city.geojson` | 1 polygon (đường bao, **không phải mặt nước**) | như trên |
| Nhà | **không có tệp cục bộ**; chỉ `building` của ô vector WeMap z13–14 | một ô z14 từng giải mã được 2.113 đối tượng kèm `render_height` | chưa xác minh quyền tái sử dụng ô WeMap |
| Nước (sông Hương) | **không có tệp cục bộ**; chỉ lớp `water` của style WeMap | — | như trên |

Quy tắc nguồn và biến đổi đã ghi ở [public/hue/OSM.md](../../public/hue/OSM.md); [CDLA-Permissive-2.0.txt](../../public/hue/CDLA-Permissive-2.0.txt) có trong kho. Độ chi tiết thật của dữ liệu cục bộ: `kind` nhiều nhất là `residential` 18.636, `service` 4.779, `track` 1.766, `footway` 1.178; `surface` trống 27.382/30.444, `asphalt` 1.381, `unpaved` 1.163. Kiệt chỉ nhận diện được qua trường `alley` do bộ nhập gán từ tên/loại — không bao gồm lối không tên.

Giới hạn phía ô: proxy chặn z>14 ([route.ts](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts), `hueBasemapMaxZoom = 14` ở [hue-basemap.ts:13](../../src/features/hue/hue-basemap.ts)), trong khi [tài liệu ô vector v2](https://docs.wemap.asia/api-docs/maps/v2/vector-tiles) ghi z0–18. Trên z14 bản đồ phóng đại ô cũ, nên nhà/đường không thêm chi tiết khi zoom sâu.

## 3. Hai bộ dựng bản đồ, không dùng chung ô nền

Dùng MapLibre trực tiếp trên /hue với dữ liệu cục bộ có giấy phép. Chỉ tải WeMap khi người dùng chuyển nền hoặc mở năm trang nghiên cứu. Giữ nguyên proxy, logo và ghi công của WeMap; chưa xác minh quyền đưa ô của họ vào SDK khác. Không cần ảnh vệ tinh hay tải ô công cộng từ [máy chủ OSM](https://operations.osmfoundation.org/policies/tiles/). Tránh gửi lịch sử xem bản đồ cho dịch vụ khác.

Đếm [roads.geojson](../../public/hue/roads.geojson): 1.065 đoạn có `yes`, 120 có `no`, 1 có `-1`, **29.258 thiếu** `oneway`; không đủ thông tin về quyền đi lại, nút giao và hạn chế rẽ để hướng dẫn từng chặng. Dùng tên và loại đường để đọc bản đồ, không dùng để hứa tuyến đi được hay ETA.

## 4. Ảnh đúng cơ sở so với chỉ POI

- Kệ ảnh mặt bằng: `public/hue/business-media/` 10 tệp WebP + `credits.json` 10 bản ghi, đúng 6 khoá `id, file, author, license, licenseUrl, source`; `id` là id hình học OSM của **đúng cơ sở** trong ảnh. Toàn bộ là CC BY 4.0/CC BY-SA/PD kèm liên kết giấy phép và trang tệp Commons ([media.ts](../../src/features/hue/media.ts)).
- Kệ địa danh: `public/hue/sights/` 11 tệp + `credits.json` 11 bản ghi (thêm `commons`, `page`, `sha256`, `width/height`, `subject`, `change`).
- Không có ảnh cho phần còn lại: 970 cơ sở [companies.geojson](../../public/hue/companies.geojson) và 2.935 POI không có trường ảnh; Overture Places không kèm ảnh. Ảnh hiển thị kèm dòng "Ảnh: tác giả · giấy phép" và liên kết giấy phép ([discovery-media.tsx:79](../../src/features/hue/discovery-media.tsx)).
- Trong mã **không có** lời gọi dịch vụ ảnh bên thứ ba nào (không Places Photos, không Street View, không Mapillary). Ảnh chỉ đến từ Commons, tải sẵn thành WebP cục bộ.

[Đối chiếu ID](hue-six-tabs-qa.md): cả 10 ảnh thuộc lớp POI (1.750 có tên trong 2.935 điểm phân tích), **không ảnh nào thuộc lớp công ty**. Giữ nguyên 968 điểm mẫu, 2 điểm chỉ rà soát. Không gán ảnh theo khoảng cách. Có thể mở tìm kiếm địa điểm theo yêu cầu, không đảm bảo kết quả có ảnh hay đúng cơ sở.

## 5. Maps URLs: chỉ đường và quyền riêng tư khi tra ảnh

Ba chỗ dựng liên kết, cùng một dạng `https://www.google.com/maps/dir/?api=1&destination=…` với 5–6 chữ số thập phân:

- [hue-routing.ts:155](../../src/features/hue/hue-routing.ts) (`hueRouteExternalUrl`, chỉ gửi **điểm đến**, không gửi điểm xuất phát);
- [sights-data.ts:928](../../src/features/hue/sights-data.ts) (`directionsUrl`);
- [points.ts:1023](../../src/features/hue/points.ts) (`mapHref`, dạng `?q=lat,lon`).

Đối chiếu [Maps URLs – Get Started](https://developers.google.com/maps/documentation/urls/get-started): không cần API key, `api=1` là bắt buộc, và Maps URLs chịu [Google Terms of Service](https://policies.google.com/terms) cùng [Google Maps Additional Terms](https://www.google.com/intl/en_US/help/terms_maps/). Tài liệu **khuyến khích** thêm `utm_source`/`utm_campaign` (ví dụ `directions_request`); hiện cả ba chỗ đều chưa có.

Quyền riêng tư: toạ độ chỉ vào URL khi người dùng bấm, không có yêu cầu nền — CSP chỉ cho `img/connect-src` tới `self`, OpenFreeMap, OSM và WeMap ([middleware.ts:31-33](../../src/middleware.ts)), và `Referrer-Policy: no-referrer` toàn cục ([next.config.ts:43](../../next.config.ts)) nên trang nguồn không bị gửi kèm. Tra ảnh qua Google là **không khả thi**: Place Photos cần API key + tính tiền, `photo_reference` không được cache và có thể hết hạn ([tài liệu](https://developers.google.com/maps/documentation/places/web-service/photos)). Muốn tra ảnh theo POI thì phải trả tiền hoặc dùng Commons như hiện tại.

## 6. Giới hạn định tuyến: production chỉ có `WEMAP_MAP_TOKEN`

[wemap-config.ts](../../src/features/site-visit/wemap-config.ts) tách ba quyền: `NEXT_PUBLIC_WEMAP_TOKEN` (trình duyệt), `WEMAP_MAP_TOKEN ?? NEXT_PUBLIC_WEMAP_TOKEN` (style/ô phía máy chủ), `WEMAP_SERVER_TOKEN ?? NEXT_PUBLIC_WEMAP_TOKEN` (định tuyến). Với production chỉ có `WEMAP_MAP_TOKEN`, `wemapRoutingToken()` trả `undefined`, [requestWemapRoute](../../src/features/site-visit/wemap-route-provider.ts) ném lỗi **trước** mọi lời gọi HTTP, và [hue-route-server.ts](../../src/features/hue/hue-route-server.ts) trả ước lượng đường chim bay có nhãn `estimate` — đúng thiết kế, không tiêu hạn mức, nhưng không có tuyến thật. Muốn có tuyến thật phải cấp `WEMAP_SERVER_TOKEN` có quyền routing; dùng khoá bản đồ cho routing là vượt phạm vi giấy phép.

Đối chiếu mã SDK đã cài [wemap-gl-js 0.0.4, dist/wemap-gl-dev.js](https://unpkg.com/wemap-gl-js@0.0.4/dist/wemap-gl-dev.js), dòng 110949–110977: `weRoutingProvider` chuyển `driving` thành `car` và `[lng, lat]` thành `point=lat,lng` đúng [Routing API v2](https://docs.wemap.asia/api-docs/routing/v2/routing). Không thay đổi plugin, không gọi thử dịch vụ tính phí. Chưa xác minh trực tiếp hợp đồng, ô hay tuyến có khoá. Dùng Maps URLs chỉ khi người dùng chủ động mở, không thêm mã theo dõi hoặc truyền điểm đi.
