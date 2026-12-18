# Cấu hình API Key & Kiểm chứng Sau khi Cấp Key — Bản đồ Huế (`API Key Configuration & Post-Key Verification Guide`)

Tài liệu vận hành cho hệ thống bản đồ đa engine tại `/hue` và 5 tuyến nghiên cứu (`/hue/atlas`, `/hue/customers`, `/hue/compare`, `/hue/fieldwork`, `/hue/heritage`).

> **Nguyên tắc cốt lõi:** Toàn bộ 6 tab Huế hoạt động ngay ở chế độ **Zero-Key Baseline** (không cần API key mới, không cần `GOOGLE_MAPS_BROWSER_KEY`, không phát sinh chi phí Google Billing). Các key bổ sung (`VIETMAP_*`, `WEMAP_*`, `ECOM_VALHALLA_URL`, `NEXT_PUBLIC_HUE_PMTILES_URL`) chỉ nâng cấp lớp nền hoặc định tuyến theo đường bộ thực tế và luôn có cơ chế fallback tự động.

Mã và cấu hình liên quan:
- [`.env.example`](../../.env.example) — danh sách biến môi trường mẫu
- [`next.config.ts`](../../next.config.ts) — `Permissions-Policy` và security headers
- [`src/middleware.ts`](../../src/middleware.ts) — Content Security Policy (CSP) theo tuyến
- [`src/features/site-visit/wemap-config.ts`](../../src/features/site-visit/wemap-config.ts) — đọc token WeMap lúc chạy
- [`src/features/hue/google-maps.ts`](../../src/features/hue/google-maps.ts) — cấu hình và `GOOGLE_MAPS_KILL_SWITCH`
- [`src/app/api/hue/route/route.ts`](../../src/app/api/hue/route/route.ts) & [`src/features/hue/hue-route-server.ts`](../../src/features/hue/hue-route-server.ts) — endpoint chỉ đường `POST /api/hue/route`
- [`google-maps-provider-runbook.md`](./google-maps-provider-runbook.md) — runbook riêng cho nền Google Maps tự chọn

---

## 1. Zero-Key Baseline (Hoạt động mặc định không cần API key)

Khi chưa cấu hình bất kỳ key nào (hoặc khi dịch vụ tile/routing từ xa lỗi/timeout), ứng dụng vẫn tải đủ dữ liệu địa phương từ `public/hue/` (`city.geojson`, `wards.geojson`, `roads.geojson`, `pois.geojson`, `companies.geojson`) và các thư viện đã đóng gói trong [`package.json`](../../package.json) (`maplibre-gl`, `ol`, `leaflet`, `pmtiles`, `proj4`, `wemap-gl-js`).

| Tuyến (`Route`) | Tên tab | Engine chính (`Primary Engine`) | Công nghệ hỗ trợ (`Supporting Tech`) | Hoạt động ngay với Zero-Key | Cơ chế Fallback tự động khi tile/API lỗi |
|---|---|---|---|---|---|
| `/hue/atlas` | Địa bàn (`Areas`) | MapLibre GL (`maplibre-gl`) / WeMap GL hybrid | GeoJSON 40 phường/xã, `hueWardExtrusionHeight` (3D), `localStorage` shortlist | Tô màu phân vị 40 đơn vị hành chính, biểu đồ 3D theo mật độ/dân số, lọc & lưu shortlist hoàn toàn nội bộ. | Khi tile WeMap không khả dụng (`204`/`502`), canvas tự chuyển sang nền MapLibre nội bộ + lớp GeoJSON địa phương. |
| `/hue` | Bản đồ Huế (`Ward & commune map`) | MapLibre GL / WeMap GL hybrid | PMTiles (`pmtiles`), VIETMAP proxy tùy chọn (`/api/hue/vietmap/style.json`), `proj4` / coordinate tools, Google Maps opt-in (tắt mặc định) | Đủ 5 lớp GeoJSON Huế, chế độ Sáng/Tối/3D/Tối giản, tìm kiếm, nhảy tọa độ, tính tuyến đường thẳng fallback. | VIETMAP proxy trả `503` hoặc WeMap lỗi → tự động dùng MapLibre + OpenFreeMap/OSM hoặc GeoJSON nội bộ; `POST /api/hue/route` trả tuyến thẳng nét đứt (`estimate: true`). |
| `/hue/customers` | Khách hàng (`Customers`) | MapLibre GL / WeMap GL / Leaflet multi-engine | `proj4` (chuẩn hóa/đo tọa độ), heatmap & cluster POI/doanh nghiệp | Phân tích 2 tâm khảo sát theo bán kính (500 m, 1 km, 2 km, 5 km), heatmap cạnh tranh, bảng khoảng trống dịch vụ. | Lỗi tile từ xa → giữ nguyên toàn bộ lớp điểm GeoJSON, heatmap và bảng phân tích trên nền MapLibre/OSM nội bộ. |
| `/hue/compare` | Mặt bằng (`Compare sites`) | OpenLayers (`ol`) dual-pane / MapLibre / WeMap hybrid | `proj4` đồng bộ hệ quy chiếu, hình học phần giao vòng bán kính, Google Maps opt-in (tắt mặc định) | Hai khung bản đồ đồng tỷ lệ pan/zoom, tính phần giao POI/dịch vụ, bảng hòa vốn tài chính chạy 100% ở trình duyệt. | Tile thương mại hoặc provider key vắng mặt → tự động dùng OSM / OpenFreeMap / MapLibre nội bộ; khung số liệu và biểu đồ không gián đoạn. |
| `/hue/fieldwork` | Thực địa (`Fieldwork`) | Leaflet (`leaflet`) | OpenStreetMap / ESRI Satellite, `navigator.geolocation` (GPS tự chọn), `POST /api/hue/route`, Google Maps URL deep links | Khảo sát cầu & hành lang từ `roads.geojson`, bắt GPS hiện tại trên thiết bị (`geolocation=(self)`), phiếu thực địa (`localStorage`), link mở Google Maps không cần API key. | Lỗi tile vệ tinh/OSM/WeMap → chuyển nền cục bộ; thiếu `VIETMAP_SERVICES_KEY` & `WEMAP_SERVER_TOKEN` → `POST /api/hue/route` trả tuyến thẳng nét đứt (`data.estimate: true`). |
| `/hue/heritage` | Bản sắc Huế (`Huế heritage`) | MapLibre GL / Leaflet / WeMap hybrid | Danh mục di tích & làng nghề (`craft-atlas.ts`), lịch lễ hội, ảnh Wikimedia (`upload.wikimedia.org`) | Bản đồ di tích + vòng tham chiếu (1–3 km), lịch sự kiện theo mùa, bảng thủ tục xin phép. | Tile nền hoặc ảnh ngoài lỗi → bản đồ giữ nền MapLibre/GeoJSON nội bộ và toàn bộ bảng dữ liệu văn bản. |

---

## 2. Bảng Tham chiếu Biến Môi trường (`Environment Variables Reference`)

Mọi biến server được đọc lúc chạy (`process.env`), không cần nhúng vào Docker image lúc build (ngoại trừ các biến `NEXT_PUBLIC_*` được Next.js inline phía client).

### 2.1. Token WeMap hiện hữu (giữ nguyên tương thích ngược)

Đọc tại [`src/features/site-visit/wemap-config.ts`](../../src/features/site-visit/wemap-config.ts):

| Biến | Phạm vi | Mô tả & Hành vi |
|---|---|---|
| `NEXT_PUBLIC_WEMAP_TOKEN` | Browser-safe | Token WeMap công khai, phải giới hạn HTTP Origin/Referrer trên trang quản trị WeMap. Dùng làm fallback cho `wemapMapToken()` và `wemapRoutingToken()` nếu các token server để trống. |
| `WEMAP_MAP_TOKEN` | Server-only | Token WeMap ưu tiên cho proxy bản đồ `/api/site-visit/wemap/[...asset]`. Nếu trống, fallback về `NEXT_PUBLIC_WEMAP_TOKEN`. |
| `WEMAP_SERVER_TOKEN` | Server-only | Token WeMap ưu tiên cho định tuyến máy chủ (`requestWemapRoute`). Nếu trống, fallback về `NEXT_PUBLIC_WEMAP_TOKEN`. |

### 2.2. Khóa VIETMAP Server-only & Safe Gates

Proxy qua `/api/hue/vietmap` và `POST /api/hue/route` — **tuyệt đối không lộ key ra trình duyệt**:

| Biến | Mặc định (`.env.example`) | Cơ chế Safe Gate & Tác dụng |
|---|---|---|
| `VIETMAP_TILEMAP_KEY=` | *(trống)* | Key server-only cho VIETMAP Tilemap API (`/api/hue/vietmap/style.json` và vector/raster tiles). |
| `VIETMAP_SERVICES_KEY=` | *(trống)* | Key server-only cho VIETMAP Routing API (`POST /api/hue/route`). |
| `VIETMAP_ENABLED=true` | `true` | **Safe gate:** lớp nền VIETMAP **chỉ kích hoạt** khi `VIETMAP_ENABLED=true` **VÀ** `VIETMAP_TILEMAP_KEY` khác rỗng. Để tắt nhanh mà giữ nguyên key, đặt `VIETMAP_ENABLED=false`. |
| `VIETMAP_ROUTING_ENABLED=true` | `true` | **Safe gate:** định tuyến VIETMAP **chỉ kích hoạt** khi `VIETMAP_ROUTING_ENABLED=true` **VÀ** `VIETMAP_SERVICES_KEY` khác rỗng. Đặt `VIETMAP_ROUTING_ENABLED=false` để ép fallback ngay lập tức. |

### 2.3. Bảo vệ Chi phí Google Maps (`Google Billing Protection`)

Đọc tại [`src/features/hue/google-maps.ts`](../../src/features/hue/google-maps.ts) (xem chi tiết tại [`google-maps-provider-runbook.md`](./google-maps-provider-runbook.md)):

| Biến | Mặc định (`.env.example`) | Tác dụng |
|---|---|---|
| `GOOGLE_MAPS_KILL_SWITCH=true` | `true` | **Công tắc khóa mặc định.** Khi là `true` (`1`/`true`/`yes`/`on`), `googleMapsConfig()` luôn trả `{ available: false, reason: "kill-switch" }`: không render nút Google trên `/hue` và `/hue/compare`, CSP không mở miền Google, **0 request tới Google API** và **không bao giờ phát sinh Google Billing**. |
| `GOOGLE_MAPS_BROWSER_KEY=` | *(trống)* | Key trình duyệt cho Dynamic Maps (chỉ hoạt động khi key khác rỗng, `GOOGLE_MAPS_KILL_SWITCH=false`, và người dùng tự tick đồng ý trên `/hue` hoặc `/hue/compare`). |

> **Lưu ý về Deep Link trên `/hue/fieldwork` & Bảng Chỉ đường:** Các liên kết `"Mở bản đồ ngoài"` / `"Open in external map"` sử dụng URL chuẩn `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lon>` (định dạng bởi `hueRouteExternalUrl()`). Đây là liên kết điều hướng thuần túy, **miễn phí 100%, không cần API key** và vẫn hoạt động bình thường khi `GOOGLE_MAPS_KILL_SWITCH=true`.

### 2.4. Valhalla (Isochrone) & PMTiles Tùy chọn

| Biến | Mặc định | Tác dụng |
|---|---|---|
| `ECOM_VALHALLA_URL=` | *(trống)* | URL gốc của dịch vụ Valhalla (không kèm `/isochrone`) dùng cho vùng tiếp cận theo thời gian (`/api/site-visit/drive-time`). Production yêu cầu HTTPS quản lý riêng (không dùng demo công cộng). Đi kèm `ECOM_VALHALLA_TOKEN=` và `ECOM_VALHALLA_LIVE_TRAFFIC=0`. |
| `ISOCHRONE_URL=` | *(trống)* | URL tương thích Valhalla `/isochrone` cho luồng phân tích dự án. Khi để trống, hệ thống dùng vùng mô phỏng (`mode: "simulated"`). |
| `NEXT_PUBLIC_HUE_PMTILES_URL=` | *(trống)* | URL tùy chọn trỏ tới tệp `.pmtiles` (nền vector/tòa nhà Huế tự host hoặc CDN). Nếu để trống, bản đồ dùng bộ GeoJSON tĩnh trong `public/hue/` và các nguồn mặc định; nếu dùng domain ngoài khác `'self'`, cần khai báo chính xác origin HTTPS đó trong `connect-src` của [`src/middleware.ts`](../../src/middleware.ts). |

---

## 3. Hướng dẫn Cấu hình & Kiểm chứng VIETMAP Sau khi Có Key

### Bước 1: Lưu key an toàn (không lộ ra Git hoặc Browser)

1. **Môi trường phát triển cục bộ (`.env.local` hoặc `.env`):**
   Cả `.env` và `.env.*` (trừ `.env.example`) đã được chặn trong [`.gitignore`](../../.gitignore). Thêm key vào `.env.local` (hoặc `.env`):

   ```dotenv
   # Server-only VIETMAP keys — KHÔNG thêm tiền tố NEXT_PUBLIC_
   VIETMAP_TILEMAP_KEY=your_vietmap_tilemap_key_here
   VIETMAP_SERVICES_KEY=your_vietmap_services_key_here
   VIETMAP_ENABLED=true
   VIETMAP_ROUTING_ENABLED=true

   # Giữ nguyên khóa bảo vệ Google Billing
   GOOGLE_MAPS_KILL_SWITCH=true
   ```

   **Quy tắc bảo mật bắt buộc:**
   - **Không bao giờ** commit file `.env` / `.env.local` hay dán key thật vào commit, PR, log hoặc ảnh chụp màn hình.
   - **Không bao giờ** đặt tên `NEXT_PUBLIC_VIETMAP_TILEMAP_KEY` hay `NEXT_PUBLIC_VIETMAP_SERVICES_KEY` — key VIETMAP chỉ được đọc trên máy chủ Next.js.

2. **Môi trường Staging / Production:**
   - Nạp biến qua Secret Manager của nền tảng hoặc `--env-file` nằm ngoài thư mục repo khi chạy Docker Compose.
   - Khởi động lại server Next.js (`bun run dev` ở local, hoặc redeploy/restart container ở production) để tiến trình nhận biến môi trường mới.

---

### Bước 2: Kiểm chứng bằng `curl` và Trình duyệt (`Verification Checks`)

Thay `http://127.0.0.1:3000` bằng URL triển khai thực tế của bạn nếu kiểm tra trên staging/production.

#### Kiểm chứng A — VIETMAP Tilemap Proxy (`GET /api/hue/vietmap/style.json`)

1. **Trạng thái chưa cấu hình** (`VIETMAP_TILEMAP_KEY` rỗng hoặc `VIETMAP_ENABLED=false`):
   ```bash
   curl -i http://127.0.0.1:3000/api/hue/vietmap/style.json
   ```
   - **Kỳ vọng:** HTTP **`503`** (chỉ báo proxy chưa cấu hình).
   - **Trình duyệt (`/hue`):** Bản đồ tự động fallback sang WeMap (nếu có token) hoặc MapLibre nội bộ + GeoJSON, không có lỗi giao diện hay màn hình trắng.

2. **Trạng thái đã cấu hình** (`VIETMAP_TILEMAP_KEY` hợp lệ & `VIETMAP_ENABLED=true`):
   ```bash
   curl -sS -D - http://127.0.0.1:3000/api/hue/vietmap/style.json -o /tmp/vietmap-style.json
   ```
   - **Kỳ vọng:** HTTP **`200`**, `Content-Type: application/json`, và nội dung `/tmp/vietmap-style.json` chỉ chứa URL proxy nội bộ (`/api/hue/vietmap/...`), **không chứa chuỗi `VIETMAP_TILEMAP_KEY`**.
   - **Kiểm tra nhanh rò rỉ key:**
     ```bash
     grep -F "$VIETMAP_TILEMAP_KEY" /tmp/vietmap-style.json && echo "LEAK!" || echo "OK: no key in style.json"
     ```
   - **Trình duyệt (`/hue`):** Mở DevTools → **Network**, tải lại `/hue`. Xác nhận các request tile đi qua `/api/hue/vietmap/...` với status `200`, đồng thời không có request trực tiếp mang `apikey=` từ trình duyệt ra ngoài.

#### Kiểm chứng B — VIETMAP Routing Hook (`POST /api/hue/route`) trên `/hue` và `/hue/fieldwork`

Endpoint `POST /api/hue/route` yêu cầu **same-origin** (`Origin` khớp với `Host`) và chỉ chấp nhận `destinationId` / `originId` thuộc danh mục đã công bố (ví dụ `truong-tien` → `cho-dong-ba`).

1. **Chạy `curl` kiểm tra API routing:**
   ```bash
   curl -sS -D - -X POST http://127.0.0.1:3000/api/hue/route \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"originId":"truong-tien","destinationId":"cho-dong-ba"}'
   ```
   - **Khi chưa cấu hình** (`VIETMAP_SERVICES_KEY` trống và không có token WeMap):
     - HTTP `200`, JSON trả về `data.estimate: true` và `data.geometry.coordinates` chỉ gồm **2 điểm** (đường thẳng nối trực tiếp, vẽ nét đứt). *(Lưu ý: `observeApi()` chủ động xóa header nội bộ `X-Api-Fallback`/`X-Api-Provider` khỏi response HTTP nên luôn kiểm tra trực tiếp trường JSON `data.estimate` và `data.provider`.)*
   - **Khi đã cấu hình** (`VIETMAP_SERVICES_KEY` hợp lệ & `VIETMAP_ROUTING_ENABLED=true`):
     - HTTP `200`, JSON trả về `data.estimate: false`, `data.provider: "vietmap"` (hoặc `"wemap"` nếu WeMap token ưu tiên), khoảng cách/thời gian thực tế và `data.geometry.coordinates` có **nhiều đỉnh bám theo đường bộ** (`length > 2`).

2. **Kiểm tra trên trình duyệt (`/hue` & `/hue/fieldwork`):**
   - Trên **`/hue`**: chọn một điểm trên bản đồ → mở bảng **Chỉ đường** → DevTools → Network thấy `POST /api/hue/route` trả về tuyến đường màu xanh liền nét bám theo phố/cầu.
   - Trên **`/hue/fieldwork`**: chọn hành lang/điểm dừng → kích hoạt tính tuyến tiếp cận → xác nhận tuyến bám đường bộ khi `VIETMAP_SERVICES_KEY` được bật, và tự chuyển về tuyến thẳng nét đứt khi tắt `VIETMAP_ROUTING_ENABLED=false`.

#### Kiểm chứng C — Xác nhận `GOOGLE_MAPS_KILL_SWITCH=true` giữ Google API Requests ở mức `0`

1. **Kiểm tra Header CSP trên `/hue` và `/hue/compare`:**
   ```bash
   for p in /hue /hue/compare /hue/fieldwork; do
     printf '%s -> google_csp_count=' "$p"
     curl -sI "http://127.0.0.1:3000$p" | grep -io "content-security-policy:.*" | grep -c "maps.googleapis.com" || true
   done
   ```
   - **Kỳ vọng:** `0` trên tất cả các tuyến (`maps.googleapis.com` không có mặt trong CSP, `'unsafe-eval'` không xuất hiện trong production CSP).

2. **Kiểm tra DevTools → Network:**
   - Mở `/hue`, `/hue/compare`, `/hue/fieldwork`, lọc Network theo `googleapis.com` và `gstatic.com` → **0 requests**.
   - Bấm nút **Mở bản đồ ngoài / Open in external map** trên `/hue/fieldwork` hoặc bảng Chỉ đường → mở tab tới `https://www.google.com/maps/dir/?api=1&destination=...` (deep link thuần túy, không gọi Google Maps JS API, không tính phí Billing).

---

## 4. Ghi chú Bảo mật CSP & `Permissions-Policy` (`Security Notes`)

### 4.1. `Permissions-Policy` trong [`next.config.ts`](../../next.config.ts)

Header áp dụng chặt theo từng tuyến (nguyên tắc đặc quyền tối thiểu):
```text
# Mặc định trên toàn bộ các tuyến khác (/hue, /hue/atlas, /hue/customers, /credits, ...):
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()

# Riêng tuyến khảo sát thực địa (/hue/fieldwork):
Permissions-Policy: camera=(), microphone=(), geolocation=(self), payment=(), usb=()
```
- Chỉ riêng `/hue/fieldwork` bật `geolocation=(self)` để phục vụ tính năng bắt tọa độ GPS thực địa khi người dùng chủ động bấm nút lấy vị trí.
- Mọi tuyến khác và mọi iframe bên thứ ba đều bị chặn hoàn toàn `geolocation=()`, cùng `camera=()`, `microphone=()`, `payment=()`, `usb=()`.
- Bảng Chỉ đường chung trên `/hue` vẫn tuân thủ nguyên tắc không tự đọc vị trí thiết bị.

### 4.2. Content Security Policy (CSP) trong [`src/middleware.ts`](../../src/middleware.ts)

- **Chính sách mặc định nghiêm ngặt:**
  - `script-src`: chỉ `'self'` + cryptographic `'nonce-<uuid>'` sinh mới cho mỗi request. **Không có `'unsafe-eval'` ở môi trường production** (chỉ bật `'unsafe-eval'` khi `NODE_ENV === "development"`, hoặc **chỉ** trên `/hue` và `/hue/compare` nếu operator chủ động cấu hình `GOOGLE_MAPS_BROWSER_KEY` **và** đặt `GOOGLE_MAPS_KILL_SWITCH=false`).
  - `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'` (trừ `/embed/*` có token HMAC hoặc origin cho phép).
- **Allowlist tường minh — Không dùng wildcard (`*`):**
  Các domain tile/font/API ngoài được liệt kê rõ từng host trong `img-src`, `font-src` và `connect-src` của `buildContentSecurityPolicy()`:
  - OpenFreeMap: `https://tiles.openfreemap.org`
  - OpenStreetMap tiles: `https://tile.openstreetmap.org`, `https://a.tile.openstreetmap.org`, `https://b.tile.openstreetmap.org`, `https://c.tile.openstreetmap.org`
  - ESRI / ArcGIS (nền vệ tinh thực địa): `https://server.arcgisonline.com`, `https://services.arcgisonline.com`
  - Wikimedia Commons (ảnh di tích): `https://upload.wikimedia.org`
  - WeMap API: `https://apis.wemap.asia`, `https://alpha-api.wemap.asia`
- **Tác dụng bảo mật khi proxy VIETMAP qua máy chủ:** Vì trình duyệt chỉ gọi same-origin (`/api/hue/vietmap/...` và `/api/hue/route`), CSP mặc định không phải mở thêm host VIETMAP hay `'unsafe-eval'`, đồng thời mọi API key VIETMAP đều nằm an toàn phía server.
