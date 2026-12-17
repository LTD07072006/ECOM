# Bản đồ Huế: đường phố, địa giới và nguồn ảnh

## Bốn ảnh đã đưa vào bản đồ và Bản sắc Huế

Các ảnh dưới đây khác với bảy ứng viên khảo sát ở phần sau. [Hồ sơ ảnh](../../public/hue/sights/credits.json) ghi kích thước, tác giả, thay đổi và SHA-256; [danh mục](../../src/features/hue/sights-data.ts) ghi địa điểm và nguồn hình học. Các điểm này dùng để khám phá, không bổ sung vào số POI phân tích hoặc gắn với công ty.

- Chainwit., 31/07/2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): [Minh Lâu, lăng Minh Mạng](<https://commons.wikimedia.org/wiki/File:Lăng_Minh_Mạng_-_Minh_Lâu_(2024)_-_img_02.jpg>), [Cung An Định](<https://commons.wikimedia.org/wiki/File:An_Dinh_Palace_-_Cung_An_Định_(2024)_-_front_facade_-_img_04.jpg>), [Lăng Đồng Khánh](<https://commons.wikimedia.org/wiki/File:Mausoleum_of_Emperor_Dong_Khanh_(Hue)_-_Lăng_Đồng_Khánh_(2024_July)_-_img_06.jpg>).
- Lưu Ly, [Điện Hòn Chén](https://commons.wikimedia.org/wiki/File:Điện_Hòn_Chén1.jpg), [PD-self](https://commons.wikimedia.org/wiki/Template:PD-self). 10/06/2008 là ngày tải lên, không khẳng định ngày chụp.

## Khảo sát trước khi thay đổi (đường dẫn mã nguồn theo mốc dưới đây)

**Sau tích hợp:** [pilot](../../scripts/sprint4-smoke.ts) kiểm tra đích /hue và lớp hue-map-first thay vì tiêu đề cũ; [kiểm thử chuyển hướng](../../tests/e2e/retired-national-redirects.spec.ts) thay hành trình giao diện toàn quốc. Các số đếm kiểm thử và đường dẫn cũ phía dưới chỉ mô tả bản gốc.

Mốc đối chiếu: `22add4659cae17ff16f774df882a750a5f775c78`. Tài liệu này chỉ trả lời ba câu hỏi: (1) rút các route Next.js quốc gia thì cái gì gãy và cái gì phải giữ; (2) dữ liệu địa lý/đường, WeMap và MapLibre đứng trên giấy phép nào; (3) bảy địa danh Huế còn thiếu ảnh, kèm tệp/thư viện/tác giả/giấy phép/ngày trên Wikimedia Commons. Không có mã nào được sửa. Mọi con số dưới đây đếm từ tệp trong kho tại mốc trên, không phải số kết quả tìm kiếm.

## Phương pháp

Sáu phép kiểm, đúng thứ tự, mỗi phép một lượt trên một đường nối bị đụng tới:

1. Đếm route quốc gia còn lại, rồi lần theo từng phụ thuộc CI/pilot/e2e/unit vào chúng.
2. Ranh giới import: mô-đun quốc gia nào `/hue` đang gọi thật.
3. Phần phải giữ nguyên: admin/API/storage, đồng thuận, số đếm tập dữ liệu, cổng phát hành.
4. Địa lý/đường chính thức: nguồn, ngày hiệu lực, giấy phép, số đơn vị hành chính.
5. WeMap + MapLibre: dải zoom, giấy phép, ghi công.
6. Ảnh: bảy địa danh mới lấy từ API Commons, đối chiếu với 16 bản ghi ảnh đang có.

Tra ảnh dùng `commons.wikimedia.org/w/api.php` (`prop=imageinfo`, `iiprop=url|extmetadata|size`) — đọc thẳng `extmetadata` của tệp, không đọc trang HTML. Mỗi liên kết dưới đây được kiểm một lần bằng `curl -o /dev/null -w '%{http_code}'`.

## 1. Route quốc gia: 9 trang và 32 handler API

Đếm tại mốc: **9** `page.tsx` ngoài `/hue`, **32** `route.ts` ngoài `/api/hue`, **2** handler Huế (`/api/hue/route`, `/api/hue/study-ai`).

| Trang | Vai trò |
|---|---|
| [page.tsx](../../src/app/page.tsx) (`/`) | workspace thị trường quốc gia (province map + tìm địa danh) |
| [decision](../../src/app/decision/page.tsx) | bảng quyết định |
| [customer-research](../../src/app/customer-research/page.tsx) | khảo sát khách hàng |
| [investor-guide](../../src/app/investor-guide/page.tsx) | hướng dẫn nhà đầu tư |
| [site-visit](../../src/app/site-visit/page.tsx) | khảo sát mặt bằng |
| [credits](../../src/app/credits/page.tsx) | ghi công nguồn bản đồ |
| [admin/ai](../../src/app/admin/ai/page.tsx) | bảng quản trị AI |
| [inquiries/status](../../src/app/inquiries/status/page.tsx) | tra trạng thái yêu cầu |
| [privacy/inquiries](../../src/app/privacy/inquiries/page.tsx) | chính sách riêng tư cho yêu cầu |

API quốc gia theo nhóm: `geographies` (6), `map` (6), `decision` (4), `site-visit` (4), `ai` (2), `flood` (2), `inquiries` (2), `admin/ai`, `customer-research/surveys`, `fx`, `observability/journey`, `opportunities`, `health`.

`/api/health` nằm trong nhóm trên nhưng **không** phải route quốc gia: CI và smoke container đều chờ `status == "ok"` và `publicationStatus == "published"` ở [release-checks.yml:85](../../.github/workflows/release-checks.yml) (và `:100` cho container), nên nó phải ở lại.

### Phụ thuộc CI/pilot — chỗ gãy đầu tiên

[release-checks.yml:86](../../.github/workflows/release-checks.yml) chạy `bun run test:pilot "$E2E_BASE_URL" 5`, tức [sprint4-smoke.ts](../../scripts/sprint4-smoke.ts). Tệp này:

- đo `/` và **bắt buộc** chuỗi `"Vietnam Market Intelligence"` trong HTML ([sprint4-smoke.ts:52](../../scripts/sprint4-smoke.ts));
- đòi `/api/map/provinces` trả **≥ 20 tỉnh** ([sprint4-smoke.ts:60](../../scripts/sprint4-smoke.ts));
- đo 8 đường dẫn quốc gia ([sprint4-smoke.ts:63](../../scripts/sprint4-smoke.ts)): `/api/geographies?q=ha+noi&level=province`, `/api/geographies?q=ba+dinh&level=commune`, `/api/geographies/{id}`, `/api/geographies/compare`, `/api/geographies/export`, `/api/map/provinces`, `/api/map/layers`, `/api/health`,
- và giữ ngân sách thời gian/byte cho từng đường; `export` được 640 KB vì "Wave 2 + 3 derived market indicators across 20 exported provinces (~527 KB)".

Nghĩa là rút `/` hoặc `/api/geographies*` / `/api/map/*` làm `test:pilot` **đỏ ngay ở dòng 52**, trước cả khi tới bước đo. Đây là ràng buộc cứng, không phải cảnh báo.

Bằng chứng thứ hai, [sprint4-pilot.spec.ts](../../tests/e2e/sprint4-pilot.spec.ts) (chạy trong `test:release e2e`, [release-checks.yml:87](../../.github/workflows/release-checks.yml)) mở `/` và đòi: textbox tên `"Find a place"`, nút `"Hà Nội City centrally-governed city · Việt Nam"`, `data-testid="geo-profile"` chứa "Hà Nội", status `"Profile loaded for Hà Nội."`, status `"No matching places."`. Toàn bộ là UI quốc gia.

Số đếm phần còn lại: **32/44** spec e2e và **88/280** test unit nhắc tới đường dẫn quốc gia (`/api/geographies`, `/api/map/`, `/decision`, `/site-visit`, `/customer-research`, `/investor-guide`, `/inquiries`), chia theo thư mục: `tests/api` 11/23, `tests/db` 6/23, `tests/features` 71/224, `tests/smoke` 0/5.

Vì vậy "rút route quốc gia" không phải xoá thư mục. Nó là: giữ `/api/health`, quyết định số phận 32 handler, rồi sửa `test:pilot` cùng 32 spec e2e và 88 test unit trong cùng một lần đổi — nếu không, cổng phát hành không xanh được.

## 2. Ranh giới import: `/hue` đang gọi mô-đun quốc gia

Đây là chỗ dễ làm vỡ sản phẩm Huế nhất khi dọn dẹp.

- [hue/page.tsx:6](../../src/app/hue/page.tsx) và [hue/[study]/page.tsx:9](../../src/app/hue/[study]/page.tsx) import `wemapMapToken` từ `@/features/site-visit/wemap-config`.
- [hue-basemap.ts:1-4](../../src/features/hue/hue-basemap.ts) ghi rõ: nền WeMap đọc qua proxy cùng nguồn `/api/site-visit/wemap`.
- [hue-basemap.ts:124](../../src/features/hue/hue-basemap.ts) khớp đúng mẫu `/api/site-visit/wemap/data/(vietnam|natural-earth)/{z}/{x}/{y}.pbf`.
- [api/site-visit/wemap/[...asset]/route.ts:8](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts) mới là chỗ giữ `wemapMapToken`.

Ba tệp này (`wemap-config.ts`, route proxy, `map/wemap-basemap.ts`) thuộc nhóm quốc gia nhưng là hạ tầng sống của `/hue`. Xoá theo tên thư mục là `/hue` mất nền bản đồ. Phải **di trú**, không phải xoá.

## 3. Phần phải giữ nguyên

| Hạng mục | Bằng chứng |
|---|---|
| Quản trị | [admin/ai/page.tsx](../../src/app/admin/ai/page.tsx) + [api/admin/ai/route.ts](../../src/app/api/admin/ai/route.ts); CI đặt `ECOM_OPERATORS` với steward/reviewer |
| Lưu trữ | Postgres + Drizzle; `db:migrate`, `db:import --publish`, `db:import:wave2`, `db:seed:parcels`, `db:seed:flood`, `db:check` ([release-checks.yml:63-69](../../.github/workflows/release-checks.yml)) và bước chứng minh `drizzle/` không lệch ([release-checks.yml:73](../../.github/workflows/release-checks.yml)) |
| Cổng phát hành | [release-workflow.ts:8-16](../../src/db/release-workflow.ts) `assertLocalPublish`: chặn publish khi `NODE_ENV=production` hoặc `REQUIRE_RELEASE_APPROVAL=1`, buộc đi qua `db:release`; khoá advisory `market_entry:official_release` |
| Đồng thuận | `/privacy/inquiries`, `/api/inquiries{,/status}`; CI đặt `INQUIRY_PRIVACY_CONTROLLER`/`INQUIRY_PRIVACY_EMAIL` ([release-checks.yml:23-24](../../.github/workflows/release-checks.yml)). Rút nhầm là mất đường công bố chủ thể dữ liệu |
| Số đếm tập dữ liệu | [quality.py:171,663-671](../../scripts/hue/quality.py) đọc số đếm + ngày ảnh chụp từ [public/hue/OSM.md](../../public/hue/OSM.md) và **fail** nếu lệch; CI job `hue-quality` (HUE-25, [release-checks.yml:120-137](../../.github/workflows/release-checks.yml)) chạy `--check`, và job `required` phụ thuộc nó |

Số đếm phải khớp (đếm lại tại mốc, khớp `OSM.md`): `roads.geojson` **30.444** đoạn (**3.053** có tên, **259** kiệt/ngõ/ngách/hẻm); `pois.geojson` **2.935** điểm (**1.750** có tên); `companies.geojson` **970**; `wards.geojson` **40** đa giác; `city.geojson` **1**. Rút route mà lỡ dọn kèm tệp dữ liệu là cổng `hue-quality` đỏ trước cả e2e.

## 4. Địa lý/đường chính thức: nguồn, ngày, giấy phép

### Địa giới — OCHA COD-AB Việt Nam, bản 01

Đọc metadata gói qua `data.humdata.org/api/3/action/package_show?id=cod-ab-vnm`:

- `license_id: cc-by-igo`, `license_title: Creative Commons Attribution for Intergovernmental Organisations (CC BY-IGO)`, `license_url: http://creativecommons.org/licenses/by/3.0/igo/legalcode` ([legalcode](https://creativecommons.org/licenses/by/3.0/igo/legalcode), HTTP 200).
- `dataset_date: 2026-02-18`; "18 February 2026: valid for use by the humanitarian community"; "18 February 2026: boundaries created by the source".
- Nguồn gốc: "Vietnam Department of Surveying, Mapping and Geographic Information - Ministry of Agriculture and Environment, published by FAO, edge-matched to the FAO GAUL admin 0 layer".
- Cấu trúc: `Admin 1: 34`, `Admin 2: 3317`. P-code dạng `VNM.001.002`.
- Gói tải: [COD-AB Việt Nam](https://data.humdata.org/dataset/cod-ab-vnm) (HTTP 202 khi HEAD, 200 khi tải thật).

Trong lượt này tôi tải `vnm_admin_boundaries.xlsx` của chính gói đó và đọc trực tiếp: dòng `adm1_pcode = VNM.011` là **Huế**, `adm1_srcid` 3261, `area_sqkm` 4821.817, `level` 1; lọc `adm1_pcode = VNM.011` ở sheet adm2 được **đúng 40** đơn vị cấp xã. Vậy con số 40 trong `wards.geojson` khớp nguồn OCHA, không phải số tự đặt.

### Khung pháp lý — hai nghị quyết

- [Nghị quyết 175/2024/QH15](https://vanban.chinhphu.vn/?docid=211916&pageid=27160) (Quốc hội, 30/11/2024, hiệu lực 01/01/2025): thành lập thành phố Huế trực thuộc Trung ương.
- [Nghị quyết 1675/NQ-UBTVQH15](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm) (UBTVQH, 16/6/2025, chính quyền mới hoạt động 01/7/2025): sau sắp xếp, Huế có **40 đơn vị hành chính cấp xã — 21 phường, 19 xã**; 39 đơn vị thành lập mới, riêng phường Dương Nỗ giữ nguyên.

Ba nguồn độc lập (nghị quyết 1675, metadata COD-AB, tệp `wards.geojson`) cùng ra 40. Dùng được.

Lưu ý phạm vi: COD-AB tự khai là "edge-matched to FAO GAUL", tức lớp cắt hình học, **không** phải phân định pháp lý. `public/hue/OSM.md` đã ghi đúng điều này; giữ nguyên câu đó.

### Đường, điểm, cơ sở

- Đường và điểm: HOT Raw Data API của VNM (`roads.parquet`, `points_of_interest.parquet`), ảnh chụp 03/12/2026, qua [OSM](https://www.openstreetmap.org/copyright) — **ODbL 1.0** ([legalcode](https://opendatacommons.org/licenses/odbl/1-0/), HTTP 200).
- Trang bản quyền OSM (đọc một lần trong lượt này) nêu đúng hai nghĩa vụ: "Provide credit to OpenStreetMap by displaying our attribution notice" và "Make clear that the data is available under the Open Database License"; dữ liệu dẫn xuất phải phát hành lại theo cùng giấy phép. Ghi công phải nêu **cả hai**, không chỉ "© OpenStreetMap contributors".
- Cơ sở bổ sung: Overture Maps Places, **CDLA-Permissive-2.0**, nguyên văn trong [CDLA-Permissive-2.0.txt](../../public/hue/CDLA-Permissive-2.0.txt); hướng dẫn ở [docs.overturemaps.org/guides/places](https://docs.overturemaps.org/guides/places/) (HTTP 200).

Ghi chú công cụ: `curl` trần tới `www.openstreetmap.org/copyright` trả mã `000` (chặn TLS từ sandbox này) trong khi công cụ fetch đọc được 7.774 ký tự. Nội dung đã đọc; chỉ đường truyền là khác nhau.

## 5. WeMap và MapLibre

### Ô vector WeMap v2

[Tài liệu ô vector v2](https://docs.wemap.asia/api-docs/maps/v2/vector-tiles) (HTTP 200) tại mốc này ghi: `{z}` = "Tile zoom level (0 to 18)", mẫu `https://apis.wemap.asia/v2/data/vietnam/{z}/{x}/{y}.pbf?key=…`, và chính trang đó đưa snippet `minzoom: 0, maxzoom: 18` cho `map.addSource` của **MapLibre / Mapbox GL**.

Trong kho, dải zoom bị chặn ở 14 ở hai chỗ: `hueBasemapMaxZoom = 14` ([hue-basemap.ts:14](../../src/features/hue/hue-basemap.ts)) và proxy từ chối `z > 14` ([route.ts:31](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts)). Đây là chọn lựa của kho, không phải giới hạn của WeMap — chênh 4 mức zoom so với tài liệu nhà cung cấp, và là lý do đường/kiệt không thêm chi tiết khi phóng sâu.

### SDK WeMap

[Quickstart](https://docs.wemap.asia/web-sdk) (HTTP 200) ghi nguyên văn: "Built on Mapbox GL JS, it is fully compatible with standard `map.*` APIs". Trang này **không** có mục giấy phép, ghi công hay điều khoản. Dòng ghi công hiện tại trên `/hue` — "Nền: WeMap · © OpenStreetMap contributors", `href` trỏ `docs.wemap.asia/web-sdk` — là **tự đặt**: liên kết trỏ trang hướng dẫn SDK, không phải trang giấy phép. Đã đối chiếu chéo ở [hue-hybrid-map.md](hue-hybrid-map.md) mục 1 (quét sitemap docs.wemap.asia: 0 URL khớp `term|policy|legal|license|attribut`).

### MapLibre

`maplibre-gl` 6.19.0 khai `BSD-3-Clause`; bản LICENSE nằm trong kho tại [public/hue/maplibre-LICENSE.txt](../../public/hue/maplibre-LICENSE.txt), dòng đầu "Copyright (c) 2023, MapLibre contributors". BSD-3 chỉ buộc giữ thông báo bản quyền khi phát hành lại — không đòi logo hay dòng ghi công trên bản đồ. Theo [AttributionControl](https://maplibre.org/maplibre-gl-js/docs/API/classes/AttributionControl/) (HTTP 200), phần ghi công trên bản đồ là nghĩa vụ của **dữ liệu** và của nhà cung cấp ô, không phải của MapLibre.

Kết luận giấy phép cho một sản phẩm Huế-only: giữ ODbL (đường/điểm OSM), CC BY-IGO (địa giới), CDLA-Permissive-2.0 (Overture), BSD-3 (MapLibre), và **vẫn** chưa xác lập được quyền tái sử dụng ô WeMap vì nhà cung cấp không công bố điều khoản.

## 6. Bảy địa danh mới có ảnh xác thực

Đối chiếu với 16 bản ghi ảnh đang có (11 trong [public/hue/sights/credits.json](../../public/hue/sights/credits.json) + 5 địa danh trong [public/hue/media/credits.json](../../public/hue/media/credits.json)): Ngọ Môn, Kỳ Đài, Hải Vân Quan, Thiên Mụ, Trường Tiền, Điện Thái Hòa, Bảo tàng Cổ vật Cung đình, Từ Hiếu, Lăng Khải Định, Lăng Tự Đức, Chợ Đông Ba, Chùa Huyền Không, Phủ Cam, Ga Huế, Đồi Vọng Cảnh, Tam Giang. **Bảy địa danh dưới đây không trùng địa danh nào trong 16** — kể cả Từ Đàm (khác Từ Hiếu) và Thiệu Trị (khác Khải Định/Tự Đức).

Mọi trường lấy từ `imageinfo`/`extmetadata` của chính tệp, ngày là ngày chụp (`DateTimeOriginal`), không phải ngày tải lên.

| # | Địa danh | Tệp Commons | Trang | Tác giả | Giấy phép | Ngày chụp | Kích thước gốc |
|---|---|---|---|---|---|---|---|
| 1 | Cửu Đỉnh (Chín đỉnh đồng) | `File:Cửu Đỉnh nhà Nguyễn - Nine tripod cauldrons of the Nguyễn dynasty (2024) 01.jpg` | [trang](https://commons.wikimedia.org/wiki/File:C%E1%BB%ADu_%C4%90%E1%BB%89nh_nh%C3%A0_Nguy%E1%BB%85n_-_Nine_tripod_cauldrons_of_the_Nguy%E1%BB%85n_dynasty_(2024)_01.jpg) | Chainwit. | CC BY 4.0 · [by/4.0](https://creativecommons.org/licenses/by/4.0/) | 2024-07-31 | 4032×3024 |
| 2 | Đàn Nam Giao | `File:Dan Nam Giao Hue.jpg` | [trang](https://commons.wikimedia.org/wiki/File:Dan_Nam_Giao_Hue.jpg) | Lưu Ly | PD · [Template:PD-user-w](https://commons.wikimedia.org/wiki/Template:PD-user-w) | 2008-09-28 | 1936×1288 |
| 3 | Hồ Tịnh Tâm | `File:Hồ Tịnh Tâm3.jpg` | [trang](https://commons.wikimedia.org/wiki/File:H%E1%BB%93_T%E1%BB%8Bnh_T%C3%A2m3.jpg) | Lưu Ly | PD · [Template:PD-user-w](https://commons.wikimedia.org/wiki/Template:PD-user-w) | 2008-09-18 | 2816×1880 |
| 4 | Cầu ngói Thanh Toàn | `File:Hué Pont Thanh Toàn.jpg` | [trang](https://commons.wikimedia.org/wiki/File:Hu%C3%A9_Pont_Thanh_To%C3%A0n.jpg) | Contributeur2019 | CC BY-SA 4.0 · [by-sa/4.0](https://creativecommons.org/licenses/by-sa/4.0/) | 2019-03-16 | 4608×2592 |
| 5 | Chùa Từ Đàm | `File:2024 Huế - Tu Dam Temple (Chùa Từ Đàm) - img 01.jpg` | [trang](https://commons.wikimedia.org/wiki/File:2024_Hu%E1%BA%BF_-_Tu_Dam_Temple_(Ch%C3%B9a_T%E1%BB%AB_%C4%90%C3%A0m)_-_img_01.jpg) | Chainwit. | CC BY 4.0 · [by/4.0](https://creativecommons.org/licenses/by/4.0/) | 2024-07-30 | 1980×3520 |
| 6 | Lăng Thiệu Trị | `File:Lăng vua Thiệu Trị 2.JPG` | [trang](https://commons.wikimedia.org/wiki/File:L%C4%83ng_vua_Thi%E1%BB%87u_Tr%E1%BB%8B_2.JPG) | LÊ TẤN LỘC | CC BY-SA 3.0 · [by-sa/3.0](https://creativecommons.org/licenses/by-sa/3.0/) | 2012-05-08 | 1024×768 |
| 7 | Hiển Lâm Các | `File:Hiển Lâm các - Pavilion of Splendour (Citadel of Huế) (2024) 01.jpg` | [trang](https://commons.wikimedia.org/wiki/File:Hi%E1%BB%83n_L%C3%A2m_c%C3%A1c_-_Pavilion_of_Splendour_(Citadel_of_Hu%E1%BA%BF)_(2024)_01.jpg) | Chainwit. | CC BY 4.0 · [by/4.0](https://creativecommons.org/licenses/by/4.0/) | 2024-07-31 | 4032×3024 |

Cả bảy trang đều trả HTTP 200 khi kiểm.

### Hai điều bắt buộc khi ghi vào `credits.json`

**Giấy phép PD không phải `PD-self`.** Hai tệp Lưu Ly ở bảng trên dùng `{{PD-user-w|vi|wikipedia|Lưu Ly}}`, không phải `{{PD-self}}` như các tệp Lưu Ly đang có trong kho (`File:Cau Trang tien ve dem.jpg`, `File:Dien Thai Hoa.jpg`, `File:Tu Hieu Pagoda.jpg` — cả ba đúng là `{{PD-self}}`). Ghi `Template:PD-self` cho hai tệp mới là ghi sai nguồn giấy phép; phải là `Template:PD-user-w`.

**Bản ghi hạng mục phải trỏ đúng một, không chép bừa.** Đếm trong `pois.geojson` tại mốc:

| Địa danh | POI khớp | Kết luận |
|---|---|---|
| Cầu ngói Thanh Toàn | `node/13503143701` "Thanh Toan Bridge", `attraction`, ward 19969 | **neo được** |
| Cửu Đỉnh · Đàn Nam Giao · Chùa Từ Đàm · Lăng Thiệu Trị | không có | `anchorId = null` (đúng quy tắc trong [media.ts](../../src/features/hue/media.ts)) |
| Hiển Lâm Các | không có; gần nhất là `way/816359269` "Chùa Thiền Lâm" | `anchorId = null` — **không** gán Chùa Thiền Lâm |
| Hồ Tịnh Tâm | **không** có POI hồ; 5 POI tên "Tịnh Tâm" đều là quán: `node/4347048182` (Tinh Tâm Quán, cafe), `node/5036105022`, `way/731094983`, `node/12662335880`, `node/12901339626` (nhà hàng chay) | `anchorId = null` — ghép theo tên sẽ neo ảnh hồ lên quán cà phê |

## 7. Khoảng trống trong lượt này

- **Không tìm được** trang điều khoản/ghi công/giấy phép của WeMap. Đây là khoảng trống của nhà cung cấp, không phải của kho.
- Ô vector WeMap: chưa giải mã lại một ô để đếm đối tượng ở z14 trong lượt này; con số 2.113 đối tượng của [hue-hybrid-map.md](hue-hybrid-map.md) giữ nguyên giá trị cũ, không kiểm lại.
- Ảnh: chỉ kiểm bảy tệp trên. Chưa quét toàn bộ danh mục Commons của Huế để tìm ảnh tốt hơn cho Lăng Thiệu Trị — tệp được chọn chỉ 1024×768, thấp hơn các tệp Chainwit 2024 nhưng là bản duy nhất có giấy phép rõ và không phải ảnh lịch sử.
- Không chạy `build`, `lint`, `test`, `quality.py`; không dựng ứng dụng. Đây là tài liệu nghiên cứu, không phải thay đổi mã.

## Kết luận

Rút route quốc gia **không** phải xoá thư mục, và làm thẳng tay sẽ đỏ cổng phát hành ở ba tầng: `test:pilot` chết ở chuỗi `"Vietnam Market Intelligence"`, 32 spec e2e + 88 test unit gãy theo, và `/hue` mất nền bản đồ vì `wemap-config.ts` cùng proxy `/api/site-visit/wemap` nằm trong nhóm bị dọn. Dữ liệu địa lý đứng vững: COD-AB v01 (2026-02-18, CC BY-IGO) và nghị quyết 1675/NQ-UBTVQH15 cùng ra 40 đơn vị cấp xã. Bảy địa danh mới có đủ tệp/trang/tác giả/giấy phép/ngày và không trùng 16 bản ghi đang có; hai trong bảy mang `PD-user-w` chứ không phải `PD-self`, và năm trong bảy **không** có POI để neo.
