# /hue · WeMap SDK: phiên bản, khởi tạo, lớp, sự kiện, mạng và bản demo lỗi

Mốc kiểm tra: `12a57c6beda3003c68b24df755a6885395b1d4ba`. Mục đích: mỗi khẳng định về SDK trên `/hue` có một lệnh đọc lại được, và ba tình huống lỗi (không WebGL, chết gói SDK, chết proxy ô nền) có kết quả quan sát được thay vì suy đoán. Không gọi dịch vụ WeMap thật, không dùng khoá, không tải ô của họ: máy kiểm tra không có `NEXT_PUBLIC_WEMAP_TOKEN`, nên mọi lượt chạy đều là đường nội bộ.

## 0. Cách chạy

```bash
bun install --frozen-lockfile
bun --bun next dev -p 3199          # một cửa sổ
export E2E_BASE_URL=http://127.0.0.1:3199
export E2E_CHROMIUM_PATH=$HOME/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell
```

Mọi số đo dưới đây lấy trên Chromium headless (SwiftShader), `1366×768`, lần tải nguội, thang máy ảnh mặc định `z≈10,6`.

## 1. Phiên bản đang cài

```bash
grep -n '"wemap-gl-js"\|"maplibre-gl"' package.json
```

| Gói | Phiên bản | Dùng ở đâu |
|---|---|---|
| `wemap-gl-js` | 0.0.4 | SDK chính: `/hue` khi có khoá máy chủ, và năm tab nghiên cứu |
| `maplibre-gl` | 6.19.0 | Bộ dựng thứ hai trên `/hue` khi **không** có khoá, và CSS của nó |

`wemap-gl-js` khai `license: "SEE LICENSE IN LICENSE.txt"` nhưng gói phát hành không kèm `LICENSE.txt`; phần giấy phép đã ghi ở [hue-hybrid-map.md](../research/hue-hybrid-map.md) mục 1. Không suy ra quyền tái phân phối ô từ quyền hiển thị.

## 2. Khởi tạo

```bash
grep -n "export function wemapMapOptions" -A 20 src/features/hue/wemap-map.ts
grep -n "export async function createWemapRenderer" -A 30 src/features/hue/wemap-map.ts
```

Chuỗi khởi tạo, đúng thứ tự trong mã:

1. `hueMapEngine(hybrid, basemap)` chọn `"wemap"` hoặc `"maplibre"`; `hueInitialBasemap(online)` chọn nền mở đầu. Không có `NEXT_PUBLIC_WEMAP_TOKEN` thì trang chung mở bằng MapLibre, tab nghiên cứu vẫn dùng SDK.
2. `createWemapRenderer(container, options)` → `loadSdk(engine)` nạp động gói; huỷ giữa chừng thì ném lỗi trước khi tạo map.
3. `new sdk.Map({ container, ...wemapMapOptions(engine) })`. Style là **inline**, không URL style, không token: `wemapStyle()` trả `version: 8`, `sources: {}`, một lớp `hue-background`. SDK WeMap vẫn đòi mẫu `glyphs` (trỏ `/hue/fonts/{fontstack}/{range}.pbf`, tệp cục bộ) nên chỉ đường `wemap` khai `glyphs`.
4. `waitForLoad(map)` chờ sự kiện `load`, hết 10 000 ms thì ném "The map took too long to start".
5. `registerMapIcons(map)` sinh sprite cục bộ, rồi `addSource` cho 5 lớp dữ liệu + 4 nguồn phụ, cuối cùng `addLayer` cho toàn bộ `wemapLayers()`.

## 3. Lớp, theo thứ tự vẽ

```bash
grep -n 'id: "hue-' src/features/hue/wemap-map.ts
python3 - <<'PY'
import re
src = open('src/features/hue/wemap-map.ts').read()
print(re.findall(r'id:\s*"([a-z0-9-]+)"', src)[:40])
PY
```

| Nhóm | Mã lớp | Ghi chú |
|---|---|---|
| Nền | `hue-background` | một hình chữ nhật màu, không ô |
| Địa giới | `hue-wards-fill`, `hue-wards-hit`, `hue-wards-label` | tô theo dải dân số; nhãn phường, xã |
| Đường | `hue-roads-casing`, `hue-roads-thoroughfare`, `hue-roads-street`, `hue-roads-alley`, `hue-roads-label` | sơn, không phải dữ liệu: không nhận click. `hue-roads-label` bị `hueRoadLabelVisibility()` giữ **tắt** vì tên phố, kiệt do lớp ngữ cảnh cục bộ vẽ |
| Điểm | `hue-pois-pin`, `hue-pois-pin-featured`, `hue-pois-cluster-circle`, `hue-companies-cluster-circle`, `hue-pois-cluster-count`, `hue-companies-cluster-count`, `hue-pois-*-name` | sprite sinh cục bộ; cụm do SDK gộp, bán kính 48 px |
| Chọn | `hue-selected-fill`, `hue-selected-halo`, `hue-selected-point` | một hình chọn tại một thời điểm |

`wemapLayerDatasets()` (dòng ~1 199 trong `wemap-map.ts`) là bảng duy nhất nói lớp nào thuộc lớp dữ liệu nào; bật/tắt một lớp là bật/tắt theo đúng bảng đó.

## 4. Sự kiện

```bash
grep -n "map.on(\|map.once(\|map.off(" src/features/hue/wemap-map.ts
```

| Sự kiện | Nghe ở đâu | Làm gì |
|---|---|---|
| `load` | `waitForLoad` | mở khoá chuỗi dựng nguồn/lớp; quá 10 s thì lỗi |
| `click` | `map.on("click")` | tra đối tượng trong bán kính điểm ảnh, mở thẻ hoặc danh sách chọn khi nhiều điểm cùng chỗ |
| `mousemove` | `map.on("mousemove")` | thẻ hover phường/xã (một nút DOM, chỉ ghi `transform`) |
| `mouseleave` | `map.on("mouseleave")` | ẩn thẻ hover |
| `moveend`, `idle` | `fitLabel` | đặt lại nhãn phường sau khi máy ảnh dừng |
| `error` | `map.on("error")` | chỉ một số lỗi là "nền chết": xem mục 5 |

`resize` không tự đăng ký trong SDK: `HueMap.tsx` gắn một `ResizeObserver` lên khung và gọi `renderer.resize()`; sự kiện `resize` của SDK chỉ được `HueTools` nghe để vẽ lại thước tỉ lệ.

## 5. Mạng: trang chung không gọi máy chủ ngoài

Đo bằng cách ghi toàn bộ request của một lượt tải `/hue` (không có khoá):

```bash
cat > /tmp/net.mjs <<'JS'
import pw from "<repo>/node_modules/playwright-core/index.js";
const { chromium } = pw;
const b = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const hosts = {};
p.on("request", (r) => { const h = new URL(r.url()).host; hosts[h] = (hosts[h] ?? 0) + 1; });
await p.goto("http://127.0.0.1:3199/hue", { waitUntil: "domcontentloaded" });
await p.waitForTimeout(30000);
console.log(hosts, await p.evaluate(() => document.querySelector("[data-map-engine]")?.dataset.mapEngine));
await b.close();
JS
node /tmp/net.mjs
```

Kết quả đo: **35 request, tất cả tới `127.0.0.1:3199`**, `data-map-engine="maplibre"`, canvas có mặt. Không có request style, ô vector, glyph hay sprite nào ra ngoài: kiểu inline ở mục 2 không trỏ tới đâu cả, còn glyph đọc từ `/hue/fonts` cục bộ. `middleware.ts` khai `connect-src`/`img-src` cho OpenFreeMap, OSM và WeMap, nhưng đường nội bộ không dùng tới các host đó.

Đường có khoá (`engine="wemap"`, nền `wemap`) đi qua proxy `/api/site-visit/wemap/[...asset]`, chặn `z>14` theo `hueBasemapMaxZoom`. **Chưa đo** đường này: máy kiểm tra không có khoá và không được gọi dịch vụ thật.

## 6. Bản demo lỗi

### 6.1 Không có WebGL

```bash
"$E2E_CHROMIUM_PATH" --disable-webgl --disable-webgl2 --disable-3d-apis --disable-gpu ...
# hoặc trong Playwright:
chromium.launch({ args: ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis", "--disable-gpu"] })
```

Quan sát trên `1366×768`: `data-map-status="unsupported"`, **không** có `canvas`, và khung bản đồ giữ một thẻ nội dung thật (`.hue-map-fallback`) thay cho một dòng báo lỗi:

- tiêu đề "Trình duyệt này không vẽ được bản đồ WebGL";
- bốn con số của **chính dữ liệu bản đồ đang dùng**: Phường, xã 40 · Đoạn đường 30.444 · Điểm dịch vụ 1.750 · Điểm kinh doanh (mẫu) 968. 1.750 là số điểm **có tên** trong 2.935 điểm phân tích, đúng tập mà bản đồ sẽ vẽ nếu WebGL chạy; thẻ ghi rõ "Dữ liệu bản đồ đang dùng", không gọi đây là toàn bộ tệp;
- một liên kết tới `#hue-point-table-heading`, tức bảng điểm vẫn dùng được mà không cần canvas.

Đây là hành vi mới của #37: trước đó cùng tình huống chỉ hiện một câu "Trình duyệt này không hỗ trợ bản đồ WebGL." và bỏ trống phần còn lại của khung.

### 6.2 Gói SDK/engine chết

```js
await context.route("**/*maplibre*", (route) => route.abort());
```

Quan sát: `data-map-status="error"`, không có `canvas`, và thẻ nội dung hiện tiêu đề "Bản đồ không khởi động được" (không đổ lỗi cho trình duyệt) cùng bốn dòng số liệu và liên kết bảng điểm; ô tìm kiếm phía trên vẫn hoạt động. Trước #37 tình huống này cũng chỉ có một câu.

### 6.3 Nền WeMap chết trên trang chung

Hành vi có sẵn, không thuộc phạm vi #37 và chưa đo được trên máy này: `onBasemapError` gọi `fallBackToLocal()`; nếu trang là trang chung (`hybrid`) thì canvas chuyển sang MapLibre nội bộ, giữ máy ảnh và lựa chọn, kèm dòng "Chưa tải được WeMap…" và nút "Thử WeMap"; trang nghiên cứu không hạ cấp, chỉ báo lỗi. Muốn đo phải có khoá hợp lệ và cắt proxy — ngoài quyền của lượt kiểm tra này.

## 7. Điều đã kiểm và điều chưa

- **Đã kiểm:** phiên bản cài, chuỗi khởi tạo, danh sách lớp theo thứ tự vẽ, bảng lớp↔dữ liệu, các sự kiện được đăng ký, số request và host của một lượt tải không khoá, ba tình huống lỗi 6.1–6.2 bằng trình duyệt thật.
- **Chưa kiểm:** đường có khoá (style, ô, glyph của WeMap), proxy `/api/site-visit/wemap/...`, tình huống 6.3, và mọi hành vi của SDK trên trình duyệt thật có WebGL tăng tốc. Không suy ra kết quả của đường có khoá từ đường nội bộ.
