# Nghiên cứu WeMap SDK cho nâng cấp trực quan `/hue`

> **Nhánh nền:** `70bbeb9529ec2bdd744edde0dc493e5f14077d2b` (`origin/main`, sau PR #29 & #30)
> **Phạm vi:** chỉ đọc. Không gọi routing thật, không gọi production, không dùng khóa.
> **Câu hỏi cần trả lời:** bản đồ `/hue` hiện có thể làm gì với `wemap-gl-js` + proxy `/api/site-visit/wemap`, cái gì phải làm mới, và chỗ nào trong đặc tả trực quan không đúng với mã/dữ liệu thật.

Tài liệu này là khảo sát kỹ thuật cho đặc tả "Ưu tiên Ảnh thật & Trải nghiệm chuẩn Google Maps trên WeMap SDK". Mọi kết luận dưới đây đều kèm đường dẫn tệp hoặc tài liệu gốc; phần nào chưa xác minh được thì ghi rõ là **chưa xác minh** kèm cách xác minh, không suy diễn.

---

## 0. Phương pháp & môi trường

| Bước | Cách làm | Bằng chứng |
| --- | --- | --- |
| Xác minh nhánh nền | `git log`, `git rev-parse HEAD`, `git status` sạch | `70bbeb9…`, nhánh `t3/hue-wemap-visual-research` |
| Đọc mã bản đồ Huế | đọc trực tiếp `src/features/hue/*` | mục 4–8 |
| Đọc SDK đã cài | `node_modules/wemap-gl-js` trong checkout chính `/home/tretrauit/workspace/ECOM` (worktree nghiên cứu không có `node_modules`) | `wemap-gl-js@0.0.4`, khớp [`bun.lock`](../../bun.lock) |
| Đọc tài liệu WeMap | `docs.wemap.asia` — trang vector styles & vector tiles trả HTTP 200 | mục 2 |
| Kiểm kê dữ liệu thật | đếm trực tiếp `public/hue/*.geojson` | mục 5 |

Không có cuộc gọi nào tới `apis.wemap.asia`, không dùng `WEMAP_MAP_TOKEN`/`WEMAP_SERVER_TOKEN`, không gọi `/api/site-visit/route`. Vì vậy mọi khẳng định về *nội dung* ô vector WeMap (danh sách `vector_layers`, sự tồn tại của layer `building`) được đánh dấu là khoảng trống ở mục 5.4 và 11, không phải kết luận.

---

## 1. Kết luận ngắn (đọc trước khi lập kế hoạch)

**Làm được ngay, không cần đổi máy chủ:**

1. `symbol` layer với `icon-image` + `addImage` (pin theo ngành, sprite sinh bằng Canvas, Retina 2×) — SDK hỗ trợ đủ.
2. `pitch`/`bearing` và `fill-extrusion` (khối 3D 40 phường từ `wards.geojson`, có trường `population` thật).
3. Nhãn tự né chồng, halo trắng, hover mini-card, vòng chọn — đã có tiền lệ trong mã.
4. Tuyến chỉ đường vẽ trên bản đồ **nếu** dựng route handler mới theo mẫu `weRoutingProvider` sẵn có.

**Phải đổi máy chủ (không phải việc phía trình duyệt):**

5. Nền tối `tomtom-night` — proxy cố định `osm-bright` ([`route.ts`](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts)).
6. Ô vector trên `z14` — proxy trả 404 khi `z > 14` (cùng tệp, hàm `resolveAsset`).
7. Tòa nhà 3D từ vector WeMap ở `z15–z19` — **bất khả thi** khi còn giới hạn `z14`.

**Đặc tả đang sai so với mã/dữ liệu (phải sửa đặc tả, không sửa mã):**

8. `/api/site-visit/route` **không** chỉ đường được giữa hai POI bất kỳ. Nó chỉ nhận đích là 1 trong 25 POI hạ tầng canonical (`airport`, `seaport`, `icd`, `expressway_node`).
9. Số điểm kinh doanh là **970**, không phải 968.
10. Số POI theo chip trong đặc tả (235/293/127) không khớp dữ liệu (318/407/151).
11. "Bật nền tối không cần gọi style URL hay token mới" chỉ đúng nếu **tự ánh xạ lại màu từng layer** phía client; nền tối thật (`tomtom-night`) nằm sau allowlist của proxy.
12. Chỉ **259/30.444** đoạn đường được gắn cờ `alley`, và chỉ **3.053** đoạn có tên — nhãn "kiệt, ngõ, ngách" không thể phủ 30.444 đoạn như đặc tả hình dung.

---

## 2. WeMap: kiểu bản đồ, ô vector, giới hạn zoom (nguồn gốc)

Dẫn từ tài liệu chính thức, kiểm tra trực tiếp ngày khảo sát (HTTP 200):

- **Vector Styles API v2** — 6 kiểu: `osm-bright` (sáng, mặc định), `carto`, `mapbox-bright`, `tomtom`, `tomtom-night` (**tối**), `osm-liberty`. Mẫu URL `https://apis.wemap.asia/v2/styles/{id}/style.json?key=…`. Tài liệu ghi rõ "Font glyphs and sprite image resources are pre-configured to point directly to v2 infrastructure".
  Nguồn: <https://docs.wemap.asia/api-docs/maps/v2/vector-styles>
- **Vector Tiles (PBF) v2** — `https://apis.wemap.asia/v2/data/vietnam/{z}/{x}/{y}.pbf?key=…`, tham số ghi "{z} Tile zoom level (**0 to 18**)", ví dụ `addSource` trong tài liệu khai `maxzoom: 18`.
  Nguồn: <https://docs.wemap.asia/api-docs/maps/v2/vector-tiles>
- **SDK** — <https://docs.wemap.asia/web-sdk> và hướng dẫn style <https://docs.wemap.asia/web-sdk/guides/map-styles/set-a-style>.

**Hệ quả trực tiếp:** trần `z14` của proxy là **giới hạn của repo**, không phải của WeMap. Upstream phục vụ tới `z18`. Khảo sát trước đã ghi nhận điểm này trong [`hue-roadmap-sources.md`](hue-roadmap-sources.md) (mục "Giới hạn zoom ảnh hưởng trực tiếp HUE-03"), và mã vẫn giữ nguyên giới hạn đó.

---

## 3. SDK đã cài `wemap-gl-js@0.0.4`

Khóa phiên bản: [`package.json`](../../package.json) khai `"wemap-gl-js": "0.0.4"`, [`bun.lock`](../../bun.lock) ghim `wemap-gl-js@0.0.4`. Gói đã cài trong `node_modules/wemap-gl-js` của checkout chính; khai báo kiểu ở `dist/esm/wemap-gl.d.ts` (23.367 dòng). Gói dựng trên nền Mapbox GL JS — README của gói ghi "tương thích phần lớn API `map.*` quen thuộc (`addLayer`, `addSource`, `setStyle`, `flyTo`, ...)".

### 3.1 Năng lực cần cho đặc tả (đã đối chiếu khai báo kiểu)

| Nhu cầu trong đặc tả | API | Bằng chứng (`dist/esm/wemap-gl.d.ts`) | Kết luận |
| --- | --- | --- | --- |
| Pin sprite không cần CDN | `addImage(id, image, {...})` nhận `HTMLImageElement \| ImageBitmap \| ImageData \| StyleImageInterface` | `addImage` dòng 11604 / 15828 | **Có sẵn**; `ImageData` từ Canvas 2D đúng kiểu, không cần sprite sheet |
| 3D khối phường | `type: "fill-extrusion"` với đủ thuộc tính `fill-extrusion-height/color/base/opacity` | `FillExtrusionLayerSpecification` dòng 1895+, `"fill-extrusion-edge-radius"` 1910 | **Có sẵn** |
| Nghiêng bản đồ 52° | `pitch` trong `CameraOptions`/`EasingOptions`; `map.flyTo({pitch, bearing})`; `camera.setPitchBearing(80, 90)` | `flyTo` dòng 12950; `setPitchBearing` 4557 | **Có sẵn** |
| Đổi màu layer nền khi đã vẽ | `setPaintProperty` / `setLayoutProperty` (runtime styling) | dòng 11729 / 11739 | **Có sẵn** |
| Bóng đổ cho khối 3D | `light` trong `StyleSpecification`, `map.setLight` | `"light"?: LightSpecification` dòng 884; `setLight` 6699 | **Có sẵn** nhưng **style hiện tại không khai `light`** |
| Đổi cả style | `setStyle(StyleSpecification \| string \| null)` | dòng 15650 | Có sẵn |
| Chỉ đường | `weRoutingProvider({ version: 2, apiKey })` → `RoutingProvider.getRoute(waypoints, options)` | `interface RoutingProvider` 22910, `weRoutingProvider` 23333 | **Có sẵn**, và repo **đã dùng** ở server |
| Đổi backend routing | `weRoutingProvider({ apiUrl })`, `setBaseApiUrl(url)` | `weRoutingProvider` 23333, `setBaseApiUrl` 23342 | Có sẵn — hữu ích cho fallback |
| Font chữ không cần glyph server | `localFontFamily` — "locally overriding generation of **all** glyphs" | dòng 14528 | **Đang dùng** (`"Arial, sans-serif"`) |

Ngoài ra SDK còn xuất `setBuildingGenUrl` / `getBuildingGenUrl` (`dist/esm/wemap-gl.d.ts`), tức một tính năng "building gen" của Mapbox. **Chưa xác minh** nó có phục vụ được hình học tòa nhà Việt Nam hay cần dịch vụ ngoài; không nên đưa vào kế hoạch khi chưa thử.

### 3.2 Hai ràng buộc cấu hình đang bật

[`createWemapRenderer`](../../src/features/hue/wemap-map.ts) dựng map với:

```text
zoom: 10, dragRotate: false, pitchWithRotate: false, attributionControl: false, renderWorldCopies: false
```

- `dragRotate: false` **không** chặn `pitch` lập trình (`flyTo`/`easeTo`/`setPitchBearing` vẫn chạy), nhưng người dùng sẽ không tự xoay/nghiêng được bằng chuột. Nếu muốn "Google Maps feel" có nút la bàn 2D/3D, phải tự phát tín hiệu và vẫn giữ `dragRotate: false` — hoặc đổi cờ này và chấp nhận rủi ro thao tác nhầm khi kéo bản đồ.
- `localFontFamily` là lý do **mọi** symbol layer dùng `text-font: ["Arial"]` / `["Arial Bold"]` (xem `pointName`, `wardLabel`, `roadLabel` trong `wemap-map.ts`, và `fieldwork.ts`). Đây không phải sở thích thẩm mỹ: `public/hue/fonts/` **không tồn tại**, nên `glyphs: "/hue/fonts/{fontstack}/{range}.pbf"` trong style nội tuyến sẽ 404 nếu SDK cố tải glyph. Thêm symbol layer mới mà dùng fontstack lạ (vd `"Noto Sans Bold"`) sẽ ra chữ trắng/không chữ. **Quy tắc:** fontstack mới phải là `"Arial"` hoặc `"Arial Bold"`.

---

## 4. Proxy `/api/site-visit/wemap` — "public style capabilities" thực tế

Tệp: [`src/app/api/site-visit/wemap/[...asset]/route.ts`](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts). Đây là **toàn bộ** bề mặt màu nền mà trình duyệt nhìn thấy.

### 4.1 Allowlist đường dẫn

`resolveAsset()` chỉ chấp nhận:

- `style.json` → cố định `/v2/styles/osm-bright/style.json`
- `data/vietnam.json`, `data/natural-earth.json` (TileJSON, có viết lại `tiles`)
- `fonts/{fontstack}/{range}.pbf` (ràng buộc regex `[\w ,.-]{1,180}`)
- `data/{vietnam|natural-earth}/{z}/{x}/{y}.pbf` với `z ≤ 14`, `x < 2^z`, `y < 2^z`
- `sprite.json`, `sprite.png`, `sprite@2x.json`, `sprite@2x.png` → lấy từ `https://openmaptiles.github.io/osm-bright-gl-style/...` (**không** gắn khóa)

Mọi thứ khác trả 404. `new URL(request.url).search` khác rỗng cũng bị 404 — tức proxy **không** chuyển tiếp query của client.

### 4.2 `rewriteStyle()` — bản style bị "khử trùng" mạnh tay

Hàm này dựng lại style từ đúng 5 khóa: `version`, `layers`, `sprite`, `glyphs`, `sources`. Nó **bỏ** `name`, `metadata`, `center`, `zoom`, `transition`, `bearing`, `pitch`, `light`, `terrain`, `fog`, `snow`, `rain`.

`sources` bị thay bằng đúng hai nguồn vector trỏ về proxy:

```js
openmaptiles: { type: "vector", url: "/api/site-visit/wemap/data/vietnam.json" }
"natural-earth": { type: "vector", url: "/api/site-visit/wemap/data/natural-earth.json" }
```

**Hệ quả:** một layer trong style gốc chỉ sống sót nếu `layer.source` là `"openmaptiles"` hoặc `"natural-earth"`. `hueBasemapLayers` lọc thêm lần nữa bằng `Object.hasOwn(sources, layer.source)` ([`hue-basemap.ts`](../../src/features/hue/hue-basemap.ts)). Test đang khẳng định đúng hai tên nguồn này: [`tests/features/hue-map-view.test.ts`](../../tests/features/hue-map-view.test.ts) dòng 303–308.

### 4.3 `hue-basemap.ts` chỉ giữ hình học

- `hueBasemapLayers` **loại bỏ** mọi layer `symbol` và `background` (dòng 70–74). Lý do ghi trong chú thích: tránh nhãn trùng với nhãn phường/đường/POI tự vẽ, và một bản đồ không có symbol thì không cần sprite.
- `hueBasemapSources` ép `maxzoom = Math.min(14, upstream.maxzoom)` và loại bỏ mọi `undefined` ("SDK treats a present but undefined bounds property as an invalid tile extent").
- `loadHueBasemap` ném lỗi nếu không còn layer nào.

### 4.4 Hệ quả kiến trúc cho "nền tối" và "3D"

| Yêu cầu đặc tả | Thực tế |
| --- | --- |
| Nền tối `tomtom-night` | Phải thêm mục allowlist phía máy chủ. Không thể chọn từ trình duyệt. |
| "Nền tối không cần style URL hay token mới" | Đúng **chỉ** theo nghĩa: viết lại màu các layer đã lấy từ `osm-bright` bằng `hueBasemapLayers`/`setPaintProperty`. Đó là bảng màu tự chế, không phải nền tối của WeMap; phải ghi nhãn như vậy trong UI. |
| 3D tòa nhà WeMap ở `z15–z19` | Không thể: tile dừng ở `z14`. Ở `z14` hình học tòa nhà (nếu có trong `vietnam`) bị gộp/khái quát, không phải khối nhà riêng lẻ. |
| Nhãn tên đường/kiệt ở `z15+` | Vẫn được, nhưng **không** nhờ nền: nhãn đường do dữ liệu nội bộ vẽ (`hue-roads-label`, `minzoom = wemapLabelZoom.streets = 15`). Nền chỉ là hình học. |

---

## 5. Nguồn & trường dữ liệu thật (kiểm kê trực tiếp trên `public/hue/*.geojson`)

### 5.1 Số lượng

| Tệp | Feature | Có `name` | Ghi chú |
| --- | --- | ---: | --- |
| `wards.geojson` | 40 | 40 | `MultiPolygon`, trường `areaKm2, code, id, name, pcode, population`; tổng `population` = **1.432.986** |
| `roads.geojson` | 30.444 | **3.053** | cờ `alley: true` trên **259** đoạn |
| `pois.geojson` | 2.935 | 1.750 | **159** giá trị `kind` khác nhau |
| `companies.geojson` | **970** | 970 | đặc tả ghi 968 ở 4 chỗ |
| `city.geojson` | 1 | 1 | ranh giới thành phố |

→ Đặc tả đúng ở `40`, `1.432.986`, `30.444`, `2.935`, `1.750`; **sai ở "968 điểm kinh doanh"** (thực tế 970).

### 5.2 Phân bố `kind` của POI (16 giá trị đầu)

`restaurant 407`, `place_of_worship 328`, `cafe 318`, `hotel 151`, `fast_food 92`, `school 92`, `fuel 91`, `attraction 78`, `artwork 77`, `convenience 72`, `atm 70`, `toilets 69`, `bridge 63`, `guest_house 49`, `grave_yard 42`, `hostel 40`.

### 5.3 Hệ thống biểu tượng ngành bị chặn bởi `marketCategories`

[`market-categories.ts`](../../src/features/hue/market-categories.ts) chỉ định nghĩa **4** nhóm: `cafe` (`#7a3f10`), `restaurant` (`#b02b4b`), `hotel` (`#0f6b7a`), `tourism` (15 kind: `attraction, viewpoint, view, information, ticket, artwork, travel_agency, lighthouse, museum, gallery, monument, memorial, ceremonial_gate, obelisk, stupa`).

`wemapCategoryColorExpression()` dựng biểu thức `match` **từ chính mảng này**, và mọi `kind` ngoài 4 nhóm rơi về màu POI trung tính. Vì vậy:

- Đặc tả yêu cầu 10–11 icon (`pin-worship`, `pin-school`, `pin-health`, `pin-shop`, …) → phải **mở rộng `marketCategories` hoặc tách một bảng icon riêng**. Mở rộng `marketCategories` sẽ đổi luôn chú giải, đếm và phân tích thị trường (cùng mảng đó được `competition.ts`, `survey.ts`, `MarketAnalysis.tsx` dùng) — đây là thay đổi có tác động chéo, không phải thêm một hằng số.
- `place_of_worship` (**328**, lớn thứ hai) hiện **không** thuộc nhóm nào. Icon `pin-worship` cho Chùa Huyền Không Sơn Thượng đúng là hữu ích, nhưng nó đổi diện mạo 328 điểm và cần quyết định sản phẩm riêng.
- Số trên chip trong đặc tả (`Cà phê 235`, `Nhà hàng 293`, `Khách sạn 127`) **không khớp** dữ liệu (318/407/151). Chip phải đọc số đếm tại chỗ như `marketCategoryCount` đang làm, không hard-code.

### 5.4 Layer `building` trong ô vector `vietnam` — **chưa xác minh**

Không thể khẳng định có hay không: cần một lần GET có khóa tới `/api/site-visit/wemap/data/vietnam.json` rồi đọc `vector_layers`. Bản thân proxy viết lại TileJSON nhưng **giữ nguyên `vector_layers`** (`{ bounds, minzoom, maxzoom, vector_layers, tiles }`), nên đây là chỗ trả lời chắc chắn.

Cách xác minh (một lệnh, phía máy chủ, không lộ khóa ra client):

```bash
# chạy trên máy có WEMAP_MAP_TOKEN; chỉ đọc
curl -s "https://apis.wemap.asia/v2/data/vietnam.json?key=$WEMAP_MAP_TOKEN" \
  | jq -r '.vector_layers[].id' | sort | tr '\n' ' '
```

Kỳ vọng cần tìm: `building`, `water`, `transportation`, `place`, `boundary`, `landuse`, `landcover`. Nếu `building` **không** có trong danh sách, toàn bộ mục "3D tòa nhà WeMap" phải bỏ khỏi kế hoạch, không chỉ hoãn. Kèm theo nên đọc `minzoom`/`maxzoom` của `building` — nếu `building` bắt đầu ở `z13`/`z14` thì nó chỉ có ở mức khái quát.

---

## 6. Styling an toàn trên nền hiện có

Các điểm đã có tiền lệ trong mã, dùng lại thay vì phát minh:

- **Nhãn tự né chồng** — đã có: `pointName` đặt `text-allow-overlap: false`, `text-variable-anchor: ["top","bottom","left","right"]`, `text-radial-offset`, `text-halo-color: "#fff"`, `text-halo-width: 2`. `wardLabel` thêm `symbol-sort-key` để dân số lớn thắng khi chồng.
- **Collision xuyên nguồn:** mặc định SDK `crossSourceCollisions: true`, nên symbol layer mới (pin icon + tên) **sẽ** tranh chỗ với `hue-pois-name`, `hue-wards-label`, `hue-roads-label`. Đặt `symbol-sort-key` hoặc tách `minzoom` trước khi thêm, nếu không tên phường sẽ bị pin che.
- **Thứ tự vẽ:** nền được chèn trước `hue-wards-fill` (`basemapAnchor = "hue-wards-fill"`), nên tô phường luôn nằm trên nền. Layer mới phải chọn điểm chèn có chủ đích (dùng `map.addLayer(layer, beforeId)` như `setBasemap`).
- **Sprite không cần thiết:** style nội tuyến `wemapStyle()` **không** khai `sprite`, chỉ khai `glyphs`. Vì `hueBasemapLayers` bỏ hết symbol, sprite của `osm-bright` không được dùng ở đâu cả. Vậy `addImage` là con đường duy nhất và đủ.
- **`light` cho `fill-extrusion`:** style nội tuyến không khai `light`, nên khối 3D sẽ dùng đèn mặc định của SDK. Muốn khối phường "nổi khối" rõ, phải `map.setLight({...})` hoặc thêm `light` vào style — chưa có tiền lệ trong repo.
- **Màu đang dùng:** nền `#edf3f6` (`wemapBackground`), chọn vùng `colors.alley`, opacity tô phường mặc định `0.82`. Bảng màu tối tự chế phải kiểm tra tương phản với 4 màu ngành ở mục 5.3 (nâu `#7a3f10` trên nền tối gần như không đọc được — cần nhánh màu riêng cho dark).

---

## 7. Pitch và 3D: hiện trạng

- Toàn repo: `grep -rn "pitch" src/` chỉ trả **một** dòng — `pitchWithRotate: false` ([`wemap-map.ts`](../../src/features/hue/wemap-map.ts) dòng 960). Không có `pitch`, `bearing`, `fill-extrusion` nào khác. **3D là việc làm mới hoàn toàn.**
- `fit`/`fitBounds` hiện chỉ truyền `padding`, `offset`, `duration`, `maxZoom: 16.5` — chưa có `pitch`/`bearing`, nên thêm được mà không phá gì.
- Dữ liệu 3D khối phường đã sẵn sàng: `wards.geojson` là 40 `MultiPolygon` có `population` và `areaKm2` — chiều cao `fill-extrusion` suy ra được từ trường thật, không cần bịa số.
- `fill-extrusion` là layer của style, không phải của SDK, nên **không** phụ thuộc proxy. Nhưng lưu ý: mọi layer nằm trên nền tối tự chế sẽ cần `fill-extrusion-color` đọc được trên nền đó.

---

## 8. Routing: ràng buộc thật của mã hiện có

### 8.1 `/api/site-visit/route` **không** phải routing địa điểm tổng quát

[`src/app/api/site-visit/route/route.ts`](../../src/app/api/site-visit/route/route.ts):

- `GET` cần đúng ba tham số `lng`, `lat`, `destination`.
- `destination` phải là `poi.code` của một phần tử `canonicalInfrastructurePois` **và** `kind` thuộc `["airport", "seaport", "icd", "expressway_node"]`.
- `POST` (itinerary) còn chặt hơn: ngoài `destinationId` hợp lệ, tọa độ đích phải lệch không quá `0.0001` so với POI canonical, nếu không trả `400`.
- `canonicalInfrastructurePois` có **25** mục (`airport` 1, `seaport` 8, `industrial_park` 6, `icd` 3, `expressway_node` …) — **không có** POI nào ở trung tâm TP. Huế như Cầu Trường Tiền hay Ngọ Môn.

**Kết luận:** mục 2.5 của đặc tả ("bấm `Chỉ đường` trên bất kỳ Place Card … nối Cầu Trường Tiền → Ngọ Môn") **không** dùng lại được endpoint này. Cần route handler mới, hoặc mở rộng endpoint hiện có — và mở rộng thì phải chấp nhận nó thành một open routing proxy (xem 8.3).

### 8.2 Cơ chế gọi SDK đã có, dùng lại được nguyên vẹn

```js
const { default: wemap } = await import("wemap-gl-js");
const provider = wemap.weRoutingProvider({ version: 2, apiKey: token });
const routes = await provider.getRoute([origin, target], {
  profile: "driving", language: "vi", apiKey: token,
});
```

Kèm `ROUTING_TIMEOUT_MS = 12_000` và `Promise.race`. `getRoute` nhận `profile` thuộc `"driving" | "walking" | "cycling" | "motorcycle" | "motorbike" | string` (khai báo kiểu dòng 22905) — nên `motorcycle`/`motorbike` phục vụ ghi chú "xe máy/ô tô" trong đặc tả **nếu** backend hỗ trợ; chưa thử.

### 8.3 Fallback đã có — và đúng hình dạng đặc tả cần

[`resolveRouteAssessment`](../../src/features/site-visit/route-assessment.ts) trả ba chế độ:

| `mode` | `fallback` | `provider` | Hình học | Khi nào |
| --- | --- | --- | --- | --- |
| `live` | `false` | `wemap` (hoặc giá trị `route.provider`) | `LineString` thật từ WeMap | gọi thành công và qua `normalizeWemapRoute` |
| `baseline` | `true` | `dated-baseline` | **đường thẳng** `[origin, destination]` | gọi lỗi nhưng có baseline |
| `unavailable` | `false` | `none` | **đường thẳng** `[origin, destination]` | gọi lỗi và không có baseline |

`normalizeWemapRoute` kiểm tra rất chặt: `distance > 0`, `duration > 0`, `geometry.type === "LineString"`, `≥ 2` điểm, mọi tọa độ hữu hạn và trong khoảng hợp lệ; sai là ném lỗi và rơi vào baseline. Đây chính là "vẽ nét đứt ước lượng khoảng cách chim bay kèm ghi chú" mà đặc tả mô tả — nhưng hiện `geometry` của hai chế độ fallback là **đường thẳng liền**, không phải nét đứt; kiểu vẽ là việc của layer, không phải của assessment.

Đặc tả nên nói rõ: fallback **đã tồn tại ở tầng dữ liệu**, chỉ thiếu layer vẽ + nhãn "ước lượng".

### 8.4 Ranh giới token và CSP

- Token chỉ đọc phía máy chủ: [`wemap-config.ts`](../../src/features/site-visit/wemap-config.ts) — `WEMAP_SERVER_TOKEN` (routing) và `WEMAP_MAP_TOKEN` (proxy) đều fallback về `NEXT_PUBLIC_WEMAP_TOKEN`, đọc tại thời điểm request để image Docker build được mà không có token.
- **CSP đang cho phép trình duyệt gọi thẳng `apis.wemap.asia`** (`connect-src` — xem mục 9). Nghĩa là nếu ai đó viết `weRoutingProvider(...)` phía client, nó **sẽ chạy** và **sẽ lộ khóa trong bundle/network**. Đây là cái bẫy: CSP không chặn, nên phải tự giữ kỷ luật "routing chỉ ở route handler".
- Nếu thêm route handler mới cho chỉ đường POI→POI, nó trở thành proxy mở: cần giới hạn (chỉ tọa độ trong bbox Huế, cache, rate limit) — repo đã có mẫu `boundedQuery`, `observeApi`, `cacheHeaders` dùng trong chính route hiện tại.

---

## 9. CSP: chính sách chính xác và tác động lên bản đồ

Nguồn: [`src/middleware.ts`](../../src/middleware.ts), hàm `buildContentSecurityPolicy`. Matcher `/((?!api|_next/static|_next/image|favicon.ico).*)` — **`/api` không đi qua CSP**.

```text
default-src 'self'
script-src 'self' 'nonce-<nonce>'          (+ 'unsafe-eval' chỉ ở development)
style-src 'self' 'unsafe-inline'
img-src 'self' data: blob: https://tiles.openfreemap.org https://tile.openstreetmap.org https://apis.wemap.asia https://alpha-api.wemap.asia
font-src 'self' data: https://tiles.openfreemap.org https://apis.wemap.asia https://alpha-api.wemap.asia
connect-src 'self' https://tiles.openfreemap.org https://tile.openstreetmap.org https://apis.wemap.asia https://alpha-api.wemap.asia
worker-src 'self' blob:
object-src 'none'
base-uri 'self'
form-action 'self'
frame-ancestors 'none'   (hoặc danh sách embed)
```

Đối chiếu với các tính năng đặc tả muốn:

| Tính năng | CSP | Ghi chú |
| --- | --- | --- |
| Web worker của SDK | `worker-src 'self' blob:` | **Cho phép**; nếu thiếu `blob:` bản đồ sẽ chết ngay |
| Pin sprite sinh bằng Canvas (`ImageData` → `addImage`) | Không cần nguồn ngoài | `data:`/`blob:` có trong `img-src` nếu dùng `<img>`/`createImageBitmap(blob)` |
| Nền WeMap + sprite + glyph **qua proxy** | `'self'` | Đúng thiết kế; khóa không rời máy chủ |
| Nền WeMap gọi thẳng | Cho phép (`apis.wemap.asia`) | **Rủi ro lộ khóa** — xem 8.4 |
| Ảnh Wikimedia hotlink | **Bị chặn** | `img-src` không có `upload.wikimedia.org` → xác nhận quyết định "ảnh local `/hue/sights/*.webp`" của đặc tả là bắt buộc, không phải sở thích |
| Google Fonts / CSS ngoài | Bị chặn (`style-src 'self'`) | Giữ font hệ thống |
| Inline style của React/tailwind runtime | `'unsafe-inline'` | Cho phép |
| `eval` trong production | Bị chặn | Không dùng thư viện cần `eval` |

Ghi chú thêm: `script-src` cố ý **không** dùng `'strict-dynamic'`, vì nó làm trình duyệt bỏ qua `'self'` và Next.js phát `<link rel="preload" as="script">` không nonce cho chunk lazy. Đã có test giữ hành vi này: [`tests/features/middleware-csp.test.ts`](../../tests/features/middleware-csp.test.ts). Đừng "sửa" thành `strict-dynamic`.

---

## 10. Đối chiếu từng tuyên bố kỹ thuật của đặc tả

| # | Tuyên bố trong đặc tả | Kết quả | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Giữ 100% `wemap-gl-js` + proxy, không lộ token | **Đúng, khả thi** | mục 3, 4; `wemap-config.ts` |
| 2 | Sprite pin qua `addImage`, 0 CDN, CSP-safe | **Đúng** | d.ts 11604/15828; `img-src`/`style-src` |
| 3 | 3D khối 40 phường `fill-extrusion` từ `wards.geojson` | **Đúng, dữ liệu đủ** | d.ts 1895+; `wards.geojson` có `population` |
| 4 | 3D tòa nhà WeMap ở `z14.5–z19` | **Sai — bất khả thi** | proxy 404 khi `z > 14` |
| 5 | Nền tối không cần style URL/token mới | **Đúng một nửa** — chỉ khi tự ánh xạ màu | mục 4.2, 4.4 |
| 6 | Nhãn tự né nhau như Google Maps | **Đã có sẵn** cho tên điểm/phường/đường | `pointName`, `wardLabel` |
| 7 | `?sel=pois:…&radius=5` vẽ vòng bán kính | **Ngoài phạm vi khảo sát này** (slice khác); ràng buộc duy nhất đáng nêu: `fitBounds` chưa truyền `pitch` nên thêm được | `wemap-map.ts` `fit` |
| 8 | Chỉ đường WeMap tận dụng endpoint sẵn có | **Sai — endpoint chỉ phục vụ 25 POI hạ tầng** | mục 8.1 |
| 9 | Fallback nét đứt khi routing lỗi | **Đúng ở tầng dữ liệu**, thiếu tầng vẽ | mục 8.3 |
| 10 | 968 điểm kinh doanh | **Sai — 970** | mục 5.1 |
| 11 | Chip 235/293/127 POI | **Sai** — thật 318/407/151 | mục 5.3 |
| 12 | 30.444 đoạn đường/kiệt có nhãn kiệt | **Đúng số đoạn, sai kỳ vọng nhãn**: 259 cờ `alley`, 3.053 có tên | mục 5.1 |
| 13 | 10–11 icon ngành | **Cần mở rộng `marketCategories` (4 nhóm hiện tại)** — tác động chéo chú giải/đếm | mục 5.3 |
| 14 | Ảnh Wikimedia hotlink | **Bị CSP chặn** → ảnh local là bắt buộc | mục 9 |

---

## 11. Khoảng trống và cách đóng (không được hứa trước khi đóng)

1. **`vector_layers` của bộ `vietnam`** — chưa biết có `building` không, và `minzoom`/`maxzoom` của từng layer. Lệnh xác minh ở mục 5.4. **Chặn mọi cam kết "3D tòa nhà".**
2. **Nội dung `sprite.json` của `osm-bright`** — proxy có phục vụ, nhưng `hueBasemapLayers` bỏ hết symbol nên chưa từng được dùng. Chỉ cần biết nếu sau này muốn dùng icon sprite của WeMap thay cho `addImage`.
3. **`profile: "motorcycle"` có được backend WeMap hỗ trợ thật không** — khai báo kiểu cho phép mọi chuỗi (`string`), nên kiểu không phải bằng chứng. Cần một lần gọi thử có kiểm soát; nếu không, mặc định `driving` và ghi nhãn đúng.
4. **`setBuildingGenUrl` / building-gen của SDK** — tồn tại trong khai báo kiểu, chưa rõ nó cần dịch vụ ngoài nào và có phù hợp Việt Nam không. Không đưa vào kế hoạch.
5. **Đánh đổi khi nâng trần `z14 → z18`** — tăng tải và dung lượng cache phía proxy. Chính sách cache hiện tại: tile `30 phút` (`max-age=1800, stale-while-revalidate=86400`), font `24 giờ`, còn lại `10 phút`, giới hạn `maxEntries`/`maxTotalBytes` trong [`wemap-asset-cache.ts`](../../src/features/site-visit/wemap-asset-cache.ts). Cần đo trước khi đổi, và nhớ rằng nâng trần chỉ có ích cho hình học nền — nhãn vẫn do dữ liệu nội bộ vẽ.
6. **Chưa kiểm tra hiệu năng** `fill-extrusion` 40 `MultiPolygon` + 970 point symbol trên máy yếu. Không có số đo, không cam kết FPS.

---

## 12. Khuyến nghị thứ tự thực thi (theo mức rủi ro, không theo mức hào nhoáng)

1. **Không phụ thuộc gì:** sprite icon + `addImage`, pitch + khối 3D phường từ `wards.geojson`, layer tuyến đường + nhãn khoảng cách dùng lại `resolveRouteAssessment`, `light` cho khối 3D.
2. **Cần quyết định sản phẩm:** mở rộng `marketCategories` để có icon cho `place_of_worship` (328 điểm) và các nhóm ngoài 4 nhóm hiện tại.
3. **Cần sửa máy chủ, làm riêng một PR:** allowlist `tomtom-night`; route handler mới cho chỉ đường POI→POI (kèm giới hạn bbox/cache/rate-limit).
4. **Chỉ sau khi mục 11.1 có kết quả:** bất kỳ cam kết nào về tòa nhà 3D.
