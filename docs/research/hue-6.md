# Huế (46): dữ liệu nền và cách dựng bản đồ WeMap không cần credential

Ngày kiểm tra: 15/12/2026. Mốc mã nguồn: `fd707c5dc5accd755af7f429ed1d8583f4a6ac62`. Gói đọc trực tiếp: `node_modules/wemap-gl-js` bản `0.0.4`. Bài này trả lời hai câu hỏi tách rời: (1) Huế có những số liệu nền nào dùng được cho bài market research, (2) có thể khởi tạo SDK WeMap thật trong trình duyệt mà không cần token hay không, và nếu được thì bằng cách nào, kèm ghi nguồn ra sao.

Mọi kết luận ở mục 3–5 đều có phép thử kèm lệnh. Chỗ nào chỉ đọc mã nguồn mà chưa chạy thì ghi rõ là suy ra từ mã.

## 1. Số liệu nền của Huế

| Chỉ tiêu | Giá trị | Nguồn trong repo | Ghi chú |
|---|---:|---|---|
| Mã địa phương | 46 | [`data/sprint1/administration.json`](../../data/sprint1/administration.json) | Bản ghi: `{"code":"46","name":"Thành phố Huế","parent":"VN"}` |
| Đơn vị cấp xã | 40 | [`data/communes/profiles.json`](../../data/communes/profiles.json), khóa `46` | 40 xã, phường, đặc khu theo mốc 2025 |
| Dân số tỉnh/thành | 1.190.336 | [`data/sprint1/population-2025.json`](../../data/sprint1/population-2025.json), `values[code=46]` | PX-Web `PL.V02.01`, đã đổi từ nghìn người sang người |
| Tổng diện tích | 4.947,1 km² | tổng `areaKm2` của 40 đơn vị trong `profiles.json` | Là tổng hình học cấp xã, không phải số công bố của thành phố |
| Mật độ suy ra | ~240,6 người/km² | 1.190.336 ÷ 4.947,1 | Tính lại từ hai dòng trên |
| Tỷ lệ đô thị hóa bình quân | 79,3 % | [`data/communes/urban.json`](../../data/communes/urban.json), khóa `46` | Bình quân 40 giá trị; 20/40 đơn vị ≥ 90 %, 5/40 dưới 50 % |
| Sân bay gần nhất | Phú Bài (VVPB / HUI) | [`data/communes/airports.json`](../../data/communes/airports.json) | Tọa độ 107,702494; 16,400683. 39/40 đơn vị cấp xã nhận VVPB là sân bay gần nhất, khoảng cách trung vị 23,1 km, xa nhất 59,5 km |

Ba điểm phải nói trước khi dùng bảng này:

1. **Hai con số dân số không khớp.** Cộng 40 hồ sơ cấp xã ra 1.432.986 người, tức cao hơn số PX-Web 1.190.336 là 242.650 người (20,4 %). Cùng hiện tượng đã ghi trong [`data/communes/README.md`](../../data/communes/README.md) với 617 trường hợp lệch trên toàn quốc. Dùng số PX-Web cho mọi phép chia bình quân; số cấp xã chỉ dùng để mô tả từng đơn vị.
2. **`urban.json` là tỷ lệ, không phải dân số đô thị.** Nhân bình quân 79,3 % với dân số cấp xã rồi cộng lại là phép tính sai vì mẫu số hai bên khác nhau. Nếu cần dân số đô thị, phải lấy từ nguồn thống kê riêng.
3. **Sân bay gần nhất không phải sân bay người ta dùng.** Trường `airport` là sân bay gần nhất theo khoảng cách, không phải lựa chọn của khách. Khách đến Huế thực tế còn dùng Đà Nẵng; bài không được suy ra lưu lượng khách từ trường này.

Xếp hạng so sánh với 33 địa phương còn lại đã có ở [`chon-dia-phuong-market-research-wemap.md`](./chon-dia-phuong-market-research-wemap.md): Huế đứng thứ 24/34 theo tổng hạng bốn cột (đường 31.046, ngõ 256, POI 3.033, doanh nghiệp đăng ký mới 1.042). Không lặp lại bảng đó ở đây.

## 2. SDK WeMap là gì, theo nguồn gốc

`node_modules/wemap-gl-js/package.json` khai báo `version 0.0.4`, `"type": "module"`, `main: dist/wemap-gl.js` (UMD), `exports "./esm"` trỏ `dist/esm/wemap-gl.js`, `style: dist/wemap-gl.css`, `types: dist/wemap-gl.d.ts` (~911 KB khai báo kiểu).

Đây là **bản fork đổi tên của Mapbox GL JS**, không phải MapLibre. Bằng chứng trong gói đã cài:

- CSS vẫn dùng tiền tố `mapboxgl-`: 26 lần `mapboxgl-ctrl-attrib` trong `dist/wemap-gl.css`, không có `wemapgl-ctrl-attrib`.
- Thông điệp lỗi khi thiếu token vẫn nguyên văn của Mapbox (xem mục 3, phép thử A).
- Giao diện `map.*`, event, control, sprite và glyphs theo đúng mô hình style spec v8 của Mapbox GL.

Tài liệu chính thức tại <https://docs.wemap.asia/web-sdk> xác nhận cùng điểm: *"Built on Mapbox GL JS, it is fully compatible with standard map.* APIs (addLayer, addSource, setStyle, flyTo, etc.)"* và ghi `accessToken` là *"Required for fetching tiles and styles"*, `style` nhận *"string | StyleSpecification"*. Trang ghi bản quyền *"Copyright © 2026 FIMO"*.

Mã nguồn mở tương ứng **không truy cập được**: `package.json` trỏ `git://github.com/1fimo/WeMap-GL-JS.git`, địa chỉ này trả 404 tại ngày kiểm tra. Không có `LICENSE.txt` trong gói đã cài dù `package.json` ghi `"license": "SEE LICENSE IN LICENSE.txt"` và `files` có liệt kê tệp đó.

## 3. Khởi tạo không cần credential: có, nhưng phải bỏ `wemap://`

Phép thử thật, Chromium headless (Playwright), nạp `dist/wemap-gl.js` qua `<script src>` từ một HTTP server cục bộ, đúng như tài liệu hướng dẫn cho bản UMD. Nội dung `probe.html` chỉ có `<div id="map">`, CSS của gói và thẻ script.

**Phép thử A — không token, để mặc định `wemap://osm-bright/style.json`:**

```js
new wemapgl.Map({ container: 'map', center: [107.5841, 16.4637], zoom: 10 });
// → throw: "Error: An API access token is required to use Mapbox GL.
//    See https://docs.mapbox.com/api/overview/#access-tokens-and-token-scopes"
```

SDK **ném lỗi ngay khi khởi tạo**, trước mọi request mạng (`REQUESTS: []`). Không có canvas nào được tạo. Tài liệu lại mô tả trường hợp này là *"tile/style requests will fail with 401"*, tức là mô tả sai cơ chế: không có request nào được gửi đi cả.

**Phép thử B — không token, style là object JSON cục bộ:**

```js
new wemapgl.Map({
  container: 'map',
  style: {
    version: 8,
    sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                       tileSize: 256, attribution: '© OpenStreetMap contributors' } },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  },
  center: [107.5841, 16.4637], zoom: 10,
});
```

Kết quả đo được:

| Kiểm tra | Kết quả |
|---|---|
| `map.on('load')` | bắn sự kiện `load` (không timeout, không lỗi) |
| `<canvas>` trong container | có |
| Text attribution hiển thị | `© OpenStreetMap contributors` — đúng chuỗi trong `source.attribution`, không thêm chữ nào khác |
| Request tới `apis.wemap.asia` | không có (`REQUESTS: []`) |
| API tương thích | `addLayer`, `addSource`, `setStyle`, `flyTo`, `queryRenderedFeatures`, `addControl` đều là function |
| Export toàn cục | `Map`, `NavigationControl`, `ScaleControl`, `AttributionControl`, `FullscreenControl`, `WeGeocoder`, `WeRouting`, `WeStyleSelector`, `weGeoCoderProvider`, `weRoutingProvider` |
| Lỗi console | chỉ favicon 404 và cảnh báo GPU stall của headless |

**Phép thử C — gọi thẳng hạ tầng không token:**

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://apis.wemap.asia/v2/styles/osm-bright/style.json
# 401
curl -s https://apis.wemap.asia/v2/styles/osm-bright/style.json
# {"Error":true,"Message":"Lỗi xác thực - Thiếu API key"}
```

Kết luận thao tác được: **đường an toàn để dựng bản đồ thật mà không cần credential là truyền `style` dạng object JSON trỏ tới nguồn tile công khai, và không bao giờ dùng URL `wemap://`.** Chỉ cần `style` là chuỗi `wemap://...` thì SDK đòi token ở bước khởi tạo.

## 4. Ghi nguồn: SDK không tự thêm credit nào

Đây là điểm dễ sai nhất. Khi style không khai báo `attribution`, đo được mảng attribution rỗng: `["", "", ""]`. SDK **không** tự chèn "Powered by WeMap", cũng không chèn "© OpenStreetMap" thay cho bạn. Nó chỉ hiển thị đúng chuỗi mà style khai báo, cộng `customAttribution` nếu có truyền vào `AttributionControl`.

Hệ quả: nếu bản đồ vẽ dữ liệu OpenStreetMap qua một style cục bộ, trách nhiệm ghi `© OpenStreetMap contributors` (ODbL) là của ứng dụng, và phải đặt ở nơi người xem thấy được, không phải trong comment.

Cách repo này đang làm, dùng lại được: [`src/features/map/map-attribution.ts`](../../src/features/map/map-attribution.ts) tách credit theo provider đang thực sự vẽ bản đồ — `wemap` → "Powered by WeMap" + "© OpenStreetMap", `openfreemap` → đúng ba credit bắt buộc của họ, `openstreetmap` → "© OpenStreetMap contributors". Nguyên tắc ghi trong tệp: *"A provider that is not drawing the map is never named."* Nếu bản đồ đang chạy style cục bộ với tile OSM thì credit đúng là nhánh `openstreetmap`, không phải `wemap`.

Lưu ý license: `WeStyleSelector` mặc định mở danh sách style `osm-bright`, `carto`, `mapbox-bright`, `tomtom`, `tomtom-night`, `osm-liberty` — đều tải qua `wemap://` nên vừa cần token vừa kéo điều khoản của bên cung cấp style. Không dùng selector này trong chế độ không credential.

## 5. Cách làm được ngay trong repo này

Đường đã kiểm chứng, không cần token ở trình duyệt, nằm ở ba tệp đang có:

1. **Trình duyệt vẽ bằng `maplibre-gl` 6.19.0, không phải `wemap-gl-js`.** `src/features/map/ProvinceMap.tsx` và `src/features/site-visit/SiteVisitMap.tsx` import `maplibre-gl` và CSS của nó. `wemap-gl-js` chỉ được nạp **phía server**: `src/features/site-visit/wemap-geocoder.ts` và `src/app/api/site-visit/route/route.ts`. Cách này giữ khóa ở server và tránh luôn ràng buộc token của SDK trình duyệt.
2. **Style đi qua proxy cùng origin.** [`src/features/map/wemap-basemap.ts`](../../src/features/map/wemap-basemap.ts) đặt `wemapStyleUrl = "/api/site-visit/wemap/style.json"`, timeout 8.000 ms, rồi viết lại `sprite`/`glyphs` về cùng origin trước khi SDK kịp parse.
3. **Proxy chỉ phục vụ thứ nằm trong allowlist.** [`src/app/api/site-visit/wemap/[...asset]/route.ts`](../../src/app/api/site-visit/wemap/[...asset]/route.ts) chỉ chấp nhận `style.json`, `data/vietnam.json`, `data/natural-earth.json`, `fonts/...`, và tile `z ≤ 14` với cột/hàng nằm trong `2^z`. Token lấy từ `wemapMapToken()` trong [`src/features/site-visit/wemap-config.ts`](../../src/features/site-visit/wemap-config.ts), đọc lúc chạy nên image Docker build được khi chưa có token.

Với Huế, quy trình đề xuất: đọc `style.json` qua proxy, giữ nguyên `sources` vector, đặt `center: [107,5841, 16,4637]` và `zoom` 10–12 cho toàn thành phố, 14–15 cho một phường cụ thể; tô dữ liệu Huế bằng layer riêng thay vì sửa style nền; và chọn credit theo provider thực tế đang vẽ.

## 6. Hạn chế và lỗ hổng đã gặp

1. **Chưa kiểm chứng được đường có credential.** Không có token hợp lệ trong phạm vi nghiên cứu này, nên toàn bộ luồng `wemap://`, tile vector, sprite, glyphs và bốn style trong `WeStyleSelector` chỉ được đọc từ mã và tài liệu. Chưa xác nhận được chất lượng nhãn tiếng Việt, độ phủ đường/ngõ của Huế, hay giới hạn zoom thực tế.
2. **Tài liệu sai về cơ chế thiếu token.** Trang docs nói 401; thực tế SDK ném lỗi trước khi gửi request. Ai viết `try/catch` theo mô tả tài liệu sẽ bắt sai chỗ.
3. **License không đọc được.** Không có `LICENSE.txt` trong gói; repo khai báo trả 404. Không xác định được điều kiện dùng lại, chỉ biết README ghi *"Bản quyền thuộc về WeMap"*.
4. **Không có mã nguồn để đối chiếu.** Không kiểm được SDK có gửi telemetry hay không. Trong `dist/esm/shared.js` có nhánh `postEvent` gửi tới `EVENTS_URL` và `getSession` tới `API_URL`; cả hai chỉ chạy khi biến cấu hình được nhúng khác rỗng, nhưng không xác minh được bằng đọc tay. Đây là lý do nữa để không nạp SDK này ở trình duyệt.
5. **Chênh lệch dân số chưa giải thích.** 20,4 % giữa hồ sơ cấp xã và PX-Web là số đo, chưa phải nguyên nhân. Không dùng số nào trong hai số đó để suy ra quy mô thị trường.
6. **`Profiles` không có trường đô thị riêng** cho Huế; tỷ lệ đô thị hóa lấy từ `urban.json` khóa riêng nên phải nối thủ công bằng mã đơn vị, không nối bằng tên.
7. **Bản đồ nền không phải dữ liệu phân tích.** Cả ba đường (WeMap, OpenFreeMap, OSM) đều chỉ để nhìn. Số liệu trong bài phải đến từ `data/`, không đọc từ bản đồ.

## 7. Nguồn

- Gói đã cài: `node_modules/wemap-gl-js@{README.md,package.json,dist/wemap-gl.js,dist/wemap-gl.css,dist/wemap-gl.d.ts}`, ngày 07/12/2026.
- Tài liệu chính thức: <https://docs.wemap.asia/web-sdk>, truy cập 15/12/2026.
- Kho khai báo (không truy cập được, 404): <https://github.com/1fimo/WeMap-GL-JS>.
- Hạ tầng: `https://apis.wemap.asia/v2/styles/osm-bright/style.json` (401 khi không token).
- Dữ liệu Huế: `data/sprint1/administration.json`, `data/sprint1/population-2025.json` (PX-Web `PL.V02.01`), `data/communes/{profiles,urban,airports}.json`, `data/communes/README.md`.
- Tile OSM dùng trong phép thử B: <https://tile.openstreetmap.org>, theo [chính sách sử dụng](https://operations.osmfoundation.org/policies/tiles/). Chỉ một request thử nghiệm; không dùng cho lưu lượng thật.
- Ghi công dữ liệu OpenStreetMap: [© OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright).
