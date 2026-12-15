# Huế · Nguồn, quyền tái sử dụng và khả thi dữ liệu cho 25 đề xuất

> **Mốc lịch sử, không dùng số cũ cho slide.** [Bản đối soát 16/12/2026](hue-defense.md) cập nhật 2.935 POI (1.750 có tên), 17 điểm công ty OSM + 951 cơ sở Overture trong mẫu và 2 điểm chờ duyệt ngoài mẫu.

Kiểm tra ngày 15/12/2026 trên mốc `e9e34ace39412e4233959391cda7ce048bcaba3d`. Ghi chú này chỉ trả lời bốn câu hỏi chuẩn bị cho lộ trình cải tiến trang Huế: nguồn nào dùng được và với quyền gì, mốc 200–500 cơ sở thật có khả thi không, bản đồ nền WeMap thực tế lấy được qua proxy hiện có tới đâu, và những giới hạn không gian cần ghi trước khi hứa hẹn. Không có dữ liệu nào được nhập vào hệ thống bởi ghi chú này.

## Phương pháp

Mỗi yêu cầu được kiểm tra một lượt theo đúng thứ tự mã: HUE-01 (cơ sở), HUE-02 (nền bản đồ), HUE-24 (API không gian). Các phép đo ghi rõ đơn vị, thứ tự mẫu và số mẫu:

- HUE-01, đo trên hai nguồn: (a) lớp 191 GIS Huế, 3.182 bản ghi từ [truy vấn lớp 191](https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191/query) đối chiếu theo `OBJECTID` (không dùng số trang do nhật ký phân trang không đồng nhất), đơn vị là bản ghi và mã doanh nghiệp; (b) Overture Places bản `2026-11-18.0`, 41.483 đối tượng trong khung bao thành phố, đơn vị là place; đối chiếu thêm ảnh chụp OSM có sẵn trong kho, đơn vị là đối tượng GeoJSON.
- HUE-02, đọc mã nguồn proxy và trang Huế tại mốc trên, đối chiếu với tài liệu API chính thức của WeMap. Không gọi upstream bằng khóa, không dùng credential.
- HUE-24, đọc tài liệu PostGIS chính thức và mẫu đã có trong kho, cộng một phép đo hình học trên `public/hue/city.geojson`.

Lệnh tái lập phép đo hình học: `uv run --with shapely --with duckdb` trên tệp GeoJSON trong `public/hue/`.

## 1. Nguồn và quyền tái sử dụng

| Nguồn | Bộ dữ liệu và kỳ | Quyền tái sử dụng | Trạng thái |
|---|---|---|---|
| HOT Raw Data API | `roads.parquet`, `points_of_interest.parquet` VNM, ảnh chụp 03/12/2026 | ODbL 1.0 cho phần trích và biến đổi | Dùng được, đã có trong kho |
| OCHA COD-AB | `vnm_admin2.geojson`, bản 1 hiệu lực 18/02/2026 | CC BY 3.0 IGO | Dùng được, đã có trong kho |
| GIS Huế, lớp 191 | Trụ sở doanh nghiệp, 3.182 bản ghi | Không công bố | **Không nhập** |
| Overture Places | Bản `2026-11-18.0`, theme places | CDLA-Permissive-2.0 và Apache-2.0 tùy nguồn | Dùng được, chưa nhập |
| Cổng đăng ký doanh nghiệp | Tra cứu, bố cáo | Không phải dữ liệu mở; xem điều 1.5 | Không nhập hàng loạt |
| WeMap | Bản đồ nền v2 và raster v1 | Chưa xác định được | Cần xác nhận bằng văn bản |
| Cổng thông tin Huế, danh bạ lữ hành | Trang thông tin | Chưa xác định quyền tại [Huế](https://hue.gov.vn/) và [danh bạ](https://quanlyluhanh.vn/) | Không nhập |

Nguồn OSM đã dùng ở trang hiện tại được ghi đầy đủ tại [`public/hue/OSM.md`](../../public/hue/OSM.md), gồm ảnh chụp, mã băm tệp đệm và phép biến đổi. Nghĩa vụ ghi công theo ODbL là "reasonably calculated to make any Person … aware that Content was obtained from OpenStreetMap", chỉ bắt buộc khi Produced Work được dùng công khai ([OSMF, Licence/Attribution Guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)). Trang hiện tại đã ghi `© OpenStreetMap contributors` trong [`wemap-basemap.ts`](../../src/features/map/wemap-basemap.ts) và trang ghi nguồn trong [`map-attribution.ts`](../../src/features/map/map-attribution.ts).

Kho đã có sẵn cơ chế phân loại quyền: bảng `source_registry` với `license`, `access_right` nhận `public | internal | restricted`, `status` nhận `active | expired | revoked` ([`src/db/schema.ts`](../../src/db/schema.ts)). Dùng lại bảng này thay vì thêm cột mới; truy vấn gán điểm đã lọc `source.access_right = 'public'` trước khi dùng hình học ([`src/db/import-wave2.ts`](../../src/db/import-wave2.ts)).

### GIS Huế, lớp 191: không nhập được, dù đã lấy được số liệu

Roadmap ghi lớp này từng trả HTTP 403. Ở lần kiểm tra này dịch vụ trả HTTP 200 và số liệu lấy được đầy đủ, nhưng **không có tuyên bố quyền nào**:

- `returnIdsOnly=true` trả 3.182 `OBJECTID` liên tục từ 1 đến 3182.
- Metadata lớp 191 tên "Trụ sở doanh nghiệp", `geometryType` là điểm, trường gồm `maDoanhNghiep`, `ten`, `tenLoaiHinh`, `lat`, `long`, `diaDiem`, `district`, `province`. Dịch vụ `MapServer` khai `spatialReference` Web Mercator (`wkid 102100`) và `capabilities` = `Map,Query,Data`.
- Cả metadata lớp và metadata dịch vụ đều để `copyrightText` rỗng, không có `accessConstraints`, không có `description`. Không có giấy phép, không có điều khoản, không có thư điện tử liên hệ để xin phép.
- Một trang 2.000 bản ghi hết thời gian (HTTP 504). Truy vấn chia nhỏ thành công trong lần kiểm tra này; không suy ra nguyên nhân HTTP 403 trước đó.

Kết luận: số lượng lấy được, quyền thì không. Theo quy tắc của chính lộ trình ("Xác minh quyền tái sử dụng từng nguồn"), lớp này chỉ được dùng sau khi Huế trả lời bằng văn bản; trước đó ghi vào `source_registry` với `access_right = 'restricted'` và `status = 'active'`, không đưa vào tệp phát hành.

### Overture Places: dùng được, nhưng không phải OSM

Theme places của Overture được phát hành theo CDLA-Permissive-2.0 và Apache-2.0 tùy nguồn, và tài liệu khẳng định theme **không chứa dữ liệu OpenStreetMap** nên không mang nghĩa vụ chia sẻ tương tự của ODbL ([Overture, Places Guide](https://docs.overturemaps.org/guides/places/)). Cùng trang đó nêu rõ giới hạn: ghép dữ liệu CDLA-Permissive-2.0 với OSM được phép, nhưng kết quả có thể phải mang ODbL nếu là derivative database, theo [OSM Collective Database Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline). Vì vậy không trộn Overture với lớp POI ODbL trong cùng một tệp phát hành; giữ hai lớp riêng và ghi nguồn riêng.

### Cổng đăng ký doanh nghiệp: không phải dữ liệu mở

Điều khoản sử dụng của Cổng thông tin quốc gia về đăng ký doanh nghiệp, điều 1.5, quy định việc sử dụng lại thông tin để đăng tải trên phương tiện truyền thông "phải thực hiện theo quy định của pháp luật", và cấm kinh doanh thông tin đăng ký doanh nghiệp khi chưa có chấp thuận của cơ quan cung cấp thông tin; trang cũng ghi bản quyền thuộc Bộ Tài chính ([điều khoản sử dụng](https://dangkykinhdoanh.gov.vn/vn/gioi-thieu/1763/dieu-khoan-su-sung.aspx)). Đây là tra cứu từng doanh nghiệp để đối chiếu, không phải nguồn để tải hàng loạt.

## 2. HUE-01 · Mốc 200–500 cơ sở thật: khả thi, nhưng giới hạn nằm ở chất lượng chứ không ở số lượng

Roadmap đề nghị mở rộng lên 200–500 điểm có nguồn trước khi cân nhắc 500–1.500, và yêu cầu tách pháp nhân, cơ sở và điểm có tọa độ. Ba nguồn độc lập đều vượt mốc này, nên 200–500 phải hiểu là **mốc tuyển chọn theo mức xác minh**, không phải mốc giới hạn của nguồn.

### GIS Huế lớp 191: 3.180 mã doanh nghiệp có tọa độ trong địa giới mới

Đo trên toàn bộ 3.182 bản ghi, đơn vị là mã doanh nghiệp:

- 3.180 mã `maDoanhNghiep` khác nhau; 3.179 tên khác nhau; `lat`/`long` có nội dung ở 3.182/3.182 bản ghi; 3.026 vị trí khác nhau khi làm tròn 7 chữ số thập phân.
- `x`, `y`, `id`, `diaDiem`, `gioiThieu`, `moTa`, `districtID`, `loaiHinhIDoanhNghiep` không cung cấp giá trị hữu ích trong phần thuộc tính đã lấy. Nghĩa là nguồn này cho mã, tên, loại hình và tọa độ, **không cho địa chỉ, không cho mã xã, không cho ngành**.
- Đối chiếu với `public/hue/city.geojson` bằng `shapely.covers`: 3.182/3.182 bản ghi nằm trong địa giới thành phố mới; 0 điểm nằm trong nhiều hơn một đa giác phường, xã.
- 0 điểm trùng tâm hình học của bất kỳ phường, xã nào (làm tròn 5 chữ số thập phân), không đủ để kết luận tọa độ đúng trụ sở.
- Loại hình: 910 doanh nghiệp tư nhân, 830 trách nhiệm hữu hạn hai thành viên trở lên, 794 trách nhiệm hữu hạn một thành viên, 400 cổ phần, 3 địa điểm kinh doanh, 1 chi nhánh, 244 để trống.
- Khoảng tọa độ 16,1243763–16,7397575 vĩ độ và 107,214951–108,085686 kinh độ, nằm trong khung bao địa giới mới.

Vì vậy về mặt kỹ thuật, một lớp "cơ sở" 200–500 điểm có mã pháp nhân và tọa độ là khả thi ngay từ nguồn chính thức. Rào cản là quyền (mục 1) và việc nguồn thiếu địa chỉ, mã xã, ngành — ba trường mà HUE-01 bắt buộc phải có.

### Overture Places: 23.808 điểm trong địa giới, phủ 40/40 phường, xã

Đo trên bản `2026-11-18.0`, khung bao thành phố, đơn vị là place:

- 41.483 place trong khung bao, 7,5 giây cho một lượt đọc từ S3 công khai.
- Cắt theo `city.geojson`: **23.808 place trong địa giới**, 23.808 mã khác nhau, tất cả đều có `names.primary`.
- Theo `confidence`: 12.006 place đạt ≥ 0,6 và 5.211 đạt ≥ 0,8.
- Phủ **40/40** phường, xã — so với 38/40 của lớp POI hiện tại, tức hai xã trống của trang hiện tại có dữ liệu trong nguồn này.
- `operating_status` để trống ở 23.783/23.808 place trong địa giới, chỉ 25 place ghi `open`. Đây là lý do không được coi place là cơ sở đang hoạt động.
- Nguồn đầu tiên của mỗi điểm trong địa giới: `meta` 23.616, `Microsoft` 83, `AllThePlaces` 57, `Foursquare` 28, `Uberall` 23, `PinMeTo` 1. Giấy phép theo từng nguồn: CDLA-Permissive-2.0, CC0-1.0 và Apache-2.0.
- Nhóm phổ biến trong địa giới: `restaurant` 2.165, để trống 1.520, `coffee_shop` 1.394, `fashion_and_apparel_store` 1.385, `professional_service` 931, `hotel` 920, `personal_or_beauty_service` 891.

Phần lớn place đến từ nguồn `meta`, tức trang doanh nghiệp trên mạng xã hội, không phải hồ sơ đăng ký. Vì thế Overture bù đúng chỗ lớp POI OSM thiếu — nhóm dịch vụ chuyên môn và bất động sản — nhưng không thay được bước xác minh.

### Ảnh chụp OSM hiện có: 1.172 điểm thương mại có tên

Đo trên `public/hue/pois.geojson`, đơn vị là đối tượng GeoJSON:

- 2.936 POI, trong đó 1.751 có tên và 1.597 tên khác nhau sau khi chuẩn hóa; 1.185 điểm không tên.
- Lọc theo nhóm loại hình thương mại, dịch vụ và giáo dục, y tế: 1.693 điểm, trong đó **1.172 điểm có tên với 1.068 tên khác nhau**.
- Lớp này gần như không có cơ sở văn phòng: `post_office` 9, `register_office` 1, `office` 1. Đó chính là khoảng trống mà Overture lấp.
- 38/40 phường, xã có ít nhất một POI; hai mã trống là `20179` và `20182`. Lớp công ty chỉ phủ 13/40.

Ba nguồn cộng lại vượt xa 1.500, nên khuyến nghị đúng cho HUE-01 là giữ mốc 200–500 như **số điểm đã phân loại mức xác minh** (đã xác minh, tra theo địa chỉ, điểm đại diện, cần kiểm tra, chưa có tọa độ) và hiển thị riêng các điểm chưa xác minh có tọa độ gốc, không gắn tọa độ suy đoán. Không dùng số dòng của nguồn làm số cơ sở.

## 3. HUE-02 · Bản đồ nền WeMap qua proxy hiện có

Trang Huế hiện tại **không dùng bản đồ nền nào**: kiểu bản đồ là JSON nội tuyến chỉ có một lớp `background`, không nguồn, không mã truy cập, không ô bản đồ ([`src/features/hue/wemap-map.ts`](../../src/features/hue/wemap-map.ts)). Ghi chú trong tệp đó nói rõ ý đồ: "no WeMap style URL, no access token, no tiles". Vậy HUE-02 là thay đổi thật, không phải bật một cờ.

Proxy hiện có nằm ở `/api/site-visit/wemap` và chỉ phục vụ đúng một kiểu bản đồ:

| Đường dẫn proxy | Upstream thật | Ghi chú |
|---|---|---|
| `/api/site-visit/wemap/style.json` | `https://apis.wemap.asia/v2/styles/osm-bright/style.json?key=…` | Cố định `osm-bright` |
| `/api/site-visit/wemap/data/vietnam.json` | `https://apis.wemap.asia/v2/data/vietnam.json` | TileJSON, có viết lại `tiles` |
| `/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf` | `https://apis.wemap.asia/v2/data/vietnam/{z}/{x}/{y}.pbf` | **Chặn `z > 14`** |
| `/api/site-visit/wemap/data/natural-earth.json` | `https://apis.wemap.asia/v2/data/natural-earth.json` | Cùng allowlist |
| `/api/site-visit/wemap/fonts/{fontstack}/{range}.pbf` | `https://apis.wemap.asia/v2/fonts/…` | Glyph |
| `/api/site-visit/wemap/sprite@2x.{json,png}` | `https://openmaptiles.github.io/osm-bright-gl-style/…` | Không gắn khóa |

Nguồn: [`src/app/api/site-visit/wemap/[...asset]/route.ts`](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts) và [`src/features/map/wemap-basemap.ts`](../../src/features/map/wemap-basemap.ts). Allowlist chỉ có hai bộ `vietnam` và `natural-earth`, và khóa chỉ nằm phía máy chủ — đây là thiết kế đúng, giữ nguyên.

### Nền đường phố sáng: có sẵn, không cần sửa proxy

WeMap v2 cung cấp 6 kiểu vector: `osm-bright` (sáng, mặc định), `carto`, `mapbox-bright`, `tomtom`, `tomtom-night` (tối), `osm-liberty`, tất cả theo mẫu `https://apis.wemap.asia/v2/styles/{id}/style.json?key={key}` ([WeMap, Vector Stylesheets API v2](https://docs.wemap.asia/api-docs/maps/v2/vector-styles)). Proxy đã trỏ đúng `osm-bright`, nên **nền sáng theo yêu cầu HUE-02 có đường dẫn sẵn khi gói dịch vụ cho phép**, chỉ cần nối trang Huế vào proxy thay vì dựng kiểu nội tuyến.

### Nền tối: cần sửa proxy

`tomtom-night` có thật ở upstream nhưng proxy cố định đường dẫn `osm-bright`, nên đổi sang nền tối là thay đổi phía máy chủ (thêm một mục allowlist), không phải thay đổi phía trình duyệt. Ghi rõ việc này khi lên kế hoạch, tránh hứa "có nền tối" như một tùy chọn giao diện.

### Ảnh vệ tinh: không có qua proxy, và tài liệu không nói là vệ tinh

Upstream có một dịch vụ ô raster dạng XYZ `https://apis.wemap.asia/raster-tiles/{z}/{x}/{y}.png?key=…`, được mô tả là "standard XYZ raster tile service" ([WeMap, Raster Tiles v1](https://docs.wemap.asia/api-docs/maps/v1/raster-tiles)). Tài liệu **không nêu** nội dung là ảnh vệ tinh, và proxy hiện tại không có tuyến nào cho `raster-tiles`. Vì vậy:

- Không được ghi "nền ảnh vệ tinh" là chức năng đã có hoặc sắp có trong đợt 2.
- Nếu cần, phải xác nhận với WeMap cả hai điểm: nội dung ô raster là gì, và quyền dùng.

### Giới hạn zoom ảnh hưởng trực tiếp HUE-03

Dịch vụ ô vector v2 của WeMap nhận `z` từ 0 đến 18 ([Vector Tile URL API v2](https://docs.wemap.asia/api-docs/maps/v2/vector-tiles)), nhưng proxy trả 404 khi `z > 14`. HUE-03 yêu cầu mức zoom chi tiết hiện tên cơ sở, số nhà có nguồn; với proxy hiện tại, mức đó không có ô nền. Hai lựa chọn, cả hai đều là thay đổi có kiểm soát: nâng giới hạn zoom trong proxy, hoặc khai báo `maxzoom` của nguồn và để SDK phóng to ô mức 14 — lựa chọn thứ hai không cần sửa máy chủ và không bổ sung độ chi tiết của hình học.

### Ghi công và giấy phép: chưa xác định được

- Gói SDK đang khóa trong dự án là `wemap-gl-js` `0.0.4` ([`package.json`](../../package.json)). Sau `bun install --frozen-lockfile`, `package.json` của gói khai `license: "SEE LICENSE IN LICENSE.txt"` và `files` có `LICENSE.txt`, nhưng **tệp đó không có trong gói đã phát hành**. Không đọc được điều khoản, không xác nhận được quyền phân phối lại.
- Trang chủ `wemap.vn` không có trang điều khoản sử dụng trong sitemap; đường dẫn `https://wemap.vn/dieu-khoan-su-dung` và `https://wemap.vn/pricetable/pricetable-1/` đều trả 404 khi kiểm tra.
- Phía giao diện, kho đã ghi công sẵn: `© OpenStreetMap contributors · WeMap` trong [`wemap-basemap.ts`](../../src/features/map/wemap-basemap.ts), và trang ghi nguồn dựng nhãn "Powered by WeMap" cùng dòng ODbL trong [`map-attribution.ts`](../../src/features/map/map-attribution.ts). Kiểu `osm-bright` vẽ dữ liệu OSM nên ghi công OSM là bắt buộc theo ODbL, độc lập với điều khoản WeMap.

Vì vậy HUE-02 chỉ nên tiến hành phần kỹ thuật (nối nền sáng qua proxy, giữ nền tối giản làm dự phòng) và song song gửi văn bản hỏi WeMap về điều khoản SDK, quyền dùng nền trả phí và yêu cầu ghi công. Không suy diễn quyền từ việc "gói đã nằm trong dependency".

### Một điểm cần thử trước khi hứa

Proxy trả kiểu bản đồ tương thích MapLibre với `sprite`/`glyphs` đã viết lại theo cùng nguồn gốc. Trang Huế dùng `wemap-gl-js` (bản dựng từ Mapbox GL JS), không phải `maplibre-gl` như `wemap-basemap.ts`. Tài liệu SDK nói `style` nhận URL hoặc đối tượng JSON ([WeMap, Set a style](https://docs.wemap.asia/web-sdk/guides/map-styles/set-a-style)), nhưng chưa có bằng chứng trong kho rằng `wemap-gl-js` `0.0.4` chấp nhận URL cùng nguồn gốc thay cho giao thức `wemap://`. Đây là việc phải thử, không phải kết luận.

## 4. HUE-24 · Giới hạn không gian và API cần dùng

### Hệ tọa độ: đừng tính mét bằng độ

Địa giới thành phố trong kho có khung bao 107,03449–108,19470 kinh độ và 15,99468–16,74223 vĩ độ, diện tích 0,40778 độ vuông. Địa giới **vắt qua kinh tuyến 108°E**: khoảng 2,82% diện tích nằm phía đông 108°E. Múi UTM 48N (EPSG:32648) phủ 102–108°E, nên phần đông này nằm ngoài múi. Với phép đo trong vài km quanh trung tâm, dùng `geography` hoặc một hệ chiếu địa phương là đủ; chỉ khi tính trên toàn thành phố mới cần ghi rõ méo hình học ở phần đông.

PostGIS nói thẳng hai chế độ: `ST_DWithin(geometry, geometry, khoảng_cách)` dùng đơn vị của hệ tọa độ, còn `ST_DWithin(geography, geography, mét)` dùng mét và mặc định đo trên ellipsoid ([PostGIS, ST_DWithin](https://postgis.net/docs/ST_DWithin.html)). Vì dữ liệu trong kho là `geometry(4326)`, muốn bán kính theo mét phải ép `::geography` hoặc chuyển hệ chiếu — không được truyền 1000 vào cột độ.

### Quy tắc điểm trên biên

[`ST_Covers`](https://postgis.net/docs/ST_Covers.html) tính cả biên, nên một điểm nằm đúng trên đường chung của hai phường sẽ khớp cả hai. Phép đo trên dữ liệu hiện tại cho 0 điểm như vậy, không phải bảo đảm của thuật toán. Khi nhập nguồn mới, phải đếm riêng số điểm khớp nhiều hơn một đa giác và ghi vào báo cáo nhập, đúng như HUE-25 yêu cầu.

### Mẫu đã có trong kho, dùng lại thay vì viết mới

- Gán điểm vào đơn vị hành chính: `ST_Covers(candidates.geom, location.geom)` cho trường hợp thường, cộng nhánh `union all` dùng `ST_DWithin(...::geography, ...::geography, mét)` cho điểm ven biển ([`src/db/import-wave2.ts`](../../src/db/import-wave2.ts)). Đây đúng là mẫu cho HUE-18 và HUE-19.
- Kiểm tra hình học trước khi nhận: `ST_IsValid`, `ST_IsEmpty`, `ST_SRID` trong [`src/db/register-park.ts`](../../src/db/register-park.ts) — mẫu cho HUE-25.
- Hạ tầng đã có PostGIS, không cần thêm dịch vụ: ảnh `postgis/postgis:16-3.4` trong [`docker-compose.yml`](../../docker-compose.yml).
- Ô bản đồ vector phía máy chủ, nếu HUE-23 cần: `ST_AsMVT` ([PostGIS, ST_AsMVT](https://postgis.net/docs/ST_AsMVT.html)).

### Giới hạn độ phủ phải nói trước khi hứa hẹn

- POI OSM phủ 38/40 phường, xã; lớp công ty phủ 13/40. Hai xã trống là `20179` và `20182`. Câu "chưa có điểm trong mẫu" của EC-05 và EC-06 là cách diễn đạt đúng.
- Overture phủ 40/40 nhưng `operating_status` gần như trống và phần lớn đến từ nguồn `meta`; không được dùng để khẳng định một cơ sở đang hoạt động.
- Tổng diện tích hồ sơ sắp xếp 4.947,14 km² khác khoảng 4.848 km² suy ra từ địa giới OCHA (0,40778 độ vuông quy đổi tại vĩ độ 16,4). Không suy mật độ dân số bằng cách chia dân số hồ sơ cho diện tích OCHA — sai khác này đã ghi trong [`hue-market-research.md`](./hue-market-research.md) và HUE-05 phải giữ nguyên quy tắc "dân số hồ sơ / diện tích hồ sơ".
- Điểm đại diện của đối tượng dạng vùng nằm trong vùng nhưng không phải cửa vào, đã ghi ở [`public/hue/OSM.md`](../../public/hue/OSM.md); HUE-12 và HUE-07 phải giữ cách đánh dấu này.

## 5. Những gì chưa kiểm chứng được

Ghi rõ để không ai đọc ghi chú này thành bảo đảm:

- Quyền tái sử dụng lớp 191 GIS Huế: không có tuyên bố nào trên dịch vụ. Số liệu lấy được không đồng nghĩa được phép dùng.
- Điều khoản của WeMap: tệp `LICENSE.txt` thiếu trong gói, không có trang điều khoản công khai tìm thấy. Cần hỏi trực tiếp nhà cung cấp.
- Nội dung và quyền của dịch vụ ô raster `raster-tiles`: tài liệu chỉ mô tả định dạng XYZ, không nói là ảnh vệ tinh.
- `wemap-gl-js` `0.0.4` có nhận URL kiểu bản đồ cùng nguồn gốc hay không: cần thử một lần trong môi trường phát triển.
- Địa chỉ, mã xã, ngành của từng doanh nghiệp trong lớp 191: nguồn không có các trường này, nên HUE-01 vẫn phải đối chiếu cổng đăng ký doanh nghiệp hoặc website chính thức cho từng bản ghi.

## 6. Việc nên làm ngay, theo thứ tự

1. Ghi ba nguồn mới vào `source_registry` với đúng `access_right`: GIS Huế lớp 191 là `restricted` cho tới khi có văn bản; Overture Places là `public` theo CDLA-Permissive-2.0, ghi rõ từng nguồn con; WeMap là `restricted` cho tới khi có điều khoản.
2. Nối trang Huế vào `/api/site-visit/wemap/style.json` để có nền sáng, giữ nguyên kiểu nội tuyến làm dự phòng theo HUE-02 và EC-24.
3. Chọn 200–500 cơ sở theo mức xác minh từ hai nguồn có quyền rõ (OSM ODbL và Overture CDLA-Permissive-2.0), không chờ lớp 191.
4. Trước khi hứa HUE-03 ở mức zoom chi tiết, quyết định nâng giới hạn zoom trong proxy hay khai báo `maxzoom` nguồn.
