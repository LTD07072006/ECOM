# Huế · Sáu tab: ảnh mặt bằng công khai (QA-01) và khóa định tuyến (QA-03)

Đối chiếu ngày 16/12/2026 tại `fc9a3dced2f06d2c3a9ea7fe29418eae1bae0231`. Nghiên cứu chỉ đọc: không dùng khóa bí mật, không gọi dịch vụ định tuyến, không triển khai. Mọi kết luận dưới đây đứng trên một tệp hoặc một trang nguồn có thể mở lại.

Phần việc này giao hai thứ: **10 ảnh WebP có ghi công** trong [public/hue/business-media](../../public/hue/business-media) và **ranh giới khóa bản đồ / khóa định tuyến** của WeMap. Không đổi UI, không đổi [media.ts](../../src/features/hue/media.ts).

## 1. QA-01 · Ảnh mặt bằng cho thẻ địa điểm

### 1.1 Không gian id được phép gắn ảnh

Thẻ địa điểm lấy ảnh theo id điểm, không theo tên: [PointMedia](../../src/features/hue/IndustryArt.tsx#L198-L210) đọc `pointProperties(feature).id` rồi tra ảnh; nếu không có mới rơi về thẻ minh họa ngành. Vì vậy một ảnh chỉ được gắn vào id thật trong hai lớp đã công bố:

| Lớp | Bản ghi | Khóa | Ghi chú |
|---|---:|---|---|
| [companies.geojson](../../public/hue/companies.geojson) | 970 | `overture/<uuid>` hoặc `node/<id>` | 951 Overture + 19 điểm OSM; 968 dòng `sample: true`, 2 dòng chỉ để duyệt |
| [pois.geojson](../../public/hue/pois.geojson) | 2.935 | `node/`, `way/`, `relation/` | toàn bộ là Point |

Loại hình thương mại trong POI: `restaurant` 407, `cafe` 318, `hotel` 151, `fast_food` 92, `convenience` 72, `guest_house` 49, `hostel` 40, `bank` 34, `marketplace` 32, `bar` 30, `supermarket` 18, `motel` 15, `gift` 14, `travel_agency` 13, `theatre` 6, `mall` 5, `cinema` 3, `books` 2, `boutique` 2, `electronics` 5 — tổng 1.308 điểm. Không có bản ghi nhà ga, sân bay hay bến xe có ảnh.

### 1.2 Cách tìm (đủ để lặp lại)

1. **Lưới geosearch Commons**: `/w/api.php?action=query&list=geosearch&gscoord=<lat>|<lon>&gsradius=300&gsnamespace=6` trên lưới 16,440–16,490 × 107,555–107,610 (132 tâm). Gom 1.137 tệp có tọa độ, rồi lấy `prop=imageinfo&iiprop=url|size|mime|extmetadata` cho cả 1.137 để đọc `LicenseShortName`, `Artist`, `GPSLatitude/Longitude`, `Categories`.
2. **Cây thể loại**: Hotels/Restaurants/Markets/Buildings in Huế, `Vincom Plaza Huế`, `Pilgrimage Village`, `Meliá Vinpearl Huế`, `Hue Station`, `Huong River Opera House`, `Le Cercle Sportif de Huế`, `2011 in Huế`, `2024 in Huế`, `Files by Wikivoyage user Shoestring`, `Files moved from wts.wikivoyage to Commons requiring review`.
3. **prefixsearch theo tên cơ sở**: `list=prefixsearch&pssearch=File:<tên>&psnamespace=6` cho từng tên thương mại trong hai lớp (không phụ thuộc CirrusSearch, vốn trả `cirrussearch-too-busy-error` liên tục trong ngày khảo sát).
4. **Wikidata SPARQL**: item có `P18` trong hộp 16,38–16,52 × 107,45–107,66 → 91 dòng; chỉ ba địa điểm thương mại có ảnh: `Chợ Đông Ba`, `Ga Huế`, `Nhà hát Sông Hương`.
5. **Overpass**: `nwr["wikimedia_commons"]` trong hộp trung tâm trả 2 phần tử (một `drinking_water`, một tháp mộ); hộp rộng hơn quá thời gian chờ. Không dùng.
6. **Sàng**: chỉ CC0 / PD / CC BY / CC BY-SA, tệp JPEG/PNG ≥ 1000 px, rồi mở từng ảnh đọc bảng hiệu và đối chiếu tên + tọa độ bản ghi. Ảnh dưới 640 px bị loại vì không được phóng to.

### 1.3 Mười bản ghi đã nhận

`file` là tên tệp trong `/hue/business-media/`; toàn bộ ảnh đã chuyển WebP q72, chiều rộng 800 px (ba ảnh 640 px giữ nguyên vì bản gốc chỉ 640).

| id | Tên trong dữ liệu | Lớp | `file` | px | byte | sha256 (16 ký tự đầu) | Giấy phép | Tác giả |
|---|---|---|---|---:|---:|---|---|---|
| `way/239566031` | Hotel Saigon Morin | poi | `hotel-saigon-morin.webp` | 800×600 | 105.700 | `a48504d72b5c1594` | CC BY 4.0 | Chainwit. |
| `way/749331141` | Vincom Plaza Huế | poi | `vincom-plaza-hue.webp` | 800×600 | 62.672 | `dc86d5c383a49cda` | CC BY 4.0 | Chainwit. |
| `way/251616147` | Silk Path Grand Hue Hotel | poi | `silk-path-grand-hotel.webp` | 800×600 | 90.410 | `b843423b4d67ce34` | CC BY-SA 4.0 | Tttrung |
| `node/697249882` | Pilgrimage Village | poi | `pilgrimage-village.webp` | 800×600 | 126.308 | `1f26b6eafa8c7e04` | CC BY 3.0 | Gfcva85 |
| `way/1167997485` | Nhà hàng nổi Sông Hương | poi | `song-huong-floating-restaurant.webp` | 800×600 | 89.762 | `a4e29287a4f5cc8c` | CC BY 4.0 | Chainwit. |
| `way/1033684220` | Nhà hát Sông Hương | poi | `nha-hat-song-huong.webp` | 800×600 | 129.672 | `88ccb95a2e08b073` | CC BY-SA 4.0 | Nhiếp ảnh gia Ropin Nguyễn |
| `way/161714451` | Chợ Đông Ba | poi | `cho-dong-ba.webp` | 800×600 | 114.064 | `08d40d7bce00e1d2` | CC BY 4.0 | Chainwit. |
| `node/2264793596` | Mandarin Cafe | poi | `mandarin-cafe.webp` | 640×480 | 44.626 | `3726e555b9b9f990` | Public domain (PD-author) | Shoestring (Wikivoyage) |
| `node/2264793625` | Omar Khayyam | poi | `omar-khayyam.webp` | 640×480 | 54.724 | `9ce1834d69f69ac9` | Public domain (PD-author) | Shoestring (Wikivoyage) |
| `node/1497215449` | Xuan Trang | poi | `xuan-trang.webp` | 640×480 | 46.666 | `7787a072e67a88f4` | Public domain (PD-author) | Shoestring (Wikivoyage) |

Trang nguồn (cột `source` trong `credits.json`, đúng một trang mỗi ảnh):

- [Hotel Saigon Morin, Hue (2024) 01.jpg](https://commons.wikimedia.org/wiki/File:Hotel_Saigon_Morin,_Hue_(2024)_01.jpg) — GPS 16,466714/107,589731, cách bản ghi 58 m.
- [Huế 2024 - Vincom Plaza - img 02.jpg](https://commons.wikimedia.org/wiki/File:Huế_2024_-_Vincom_Plaza_-_img_02.jpg) — GPS 16,463183/107,594444, cách bản ghi 49 m; `Category:Vincom Plaza Huế`.
- [Silk Path Grand Hotel and Spa Huế.jpg](https://commons.wikimedia.org/wiki/File:Silk_Path_Grand_Hotel_and_Spa_Huế.jpg) — GPS 16,458242/107,579849, cách bản ghi 62 m.
- [Pilgrimage Village Boutique Resort Spa (65352593).jpeg](https://commons.wikimedia.org/wiki/File:Pilgrimage_Village_Boutique_Resort_Spa_(65352593).jpeg) — xem 1.4: tọa độ trên Commons sai, chỉ dựa vào tiêu đề và thể loại.
- [Nhà Hàng Nổi Sông Hương (Sông Hương Floating Restaurant) Hue (2024).jpg](https://commons.wikimedia.org/wiki/File:Nhà_Hàng_Nổi_Sông_Hương_(Sông_Hương_Floating_Restaurant)_Hue_(2024).jpg) — GPS 16,468619/107,590844, cách 57 m.
- [Nhà hát Sông Hương.jpg](https://commons.wikimedia.org/wiki/File:Nhà_hát_Sông_Hương.jpg) — `Category:Huong River Opera House`, giấy phép có xác nhận VRTS.
- [Dong Ba Market (Hue) - Chợ Đông Ba Huế (July 2024) - img 01.jpg](https://commons.wikimedia.org/wiki/File:Dong_Ba_Market_(Hue)_-_Chợ_Đông_Ba_Huế_(July_2024)_-_img_01.jpg) — GPS 16,472911/107,588386, cách 62 m.
- [Mandarin Café Hue.JPG](https://commons.wikimedia.org/wiki/File:Mandarin_Café_Hue.JPG) — `{{PD-author}}`, 2005.
- [Omar Indian Restaurant Hue.JPG](https://commons.wikimedia.org/wiki/File:Omar_Indian_Restaurant_Hue.JPG) — `{{PD-author}}`, 2007.
- [Restaurant Xuan Tran Hue.JPG](https://commons.wikimedia.org/wiki/File:Restaurant_Xuan_Tran_Hue.JPG) — `{{PD-author}}`, 2007.

### 1.4 Ảnh khớp bản ghi vì lý do gì

- **Saigon Morin**: bảng hiệu `HOTEL SAIGON MORIN` trên mặt tiền, cùng dãy cửa sổ vòm của bản ghi `Hotel Saigon Morin` (30 Lê Lợi).
- **Vincom Plaza Huế**: ảnh chụp bên trong trung tâm (sàn gạch, thang cuốn, `EXULL MODE`, `ANTA`); thể loại Commons đúng tên trung tâm. Không có ảnh mặt tiền ngang ≥ 1000 px — ảnh `img 01` (3024×4032, dọc) là phương án hai nếu cần thấy bảng hiệu.
- **Silk Path**: bảng hiệu `Silk Path Grand Hotel & Spa Hue` đọc được trên mặt tiền.
- **Pilgrimage Village**: hồ bơi và nhà gỗ của khu nghỉ; tiêu đề tệp và `Category:Pilgrimage Village` cùng chỉ một cơ sở. Tọa độ EXIF trên Commons là 16,4663/107,5781 (trong thành phố, sai 4,5 km), nên **không** dùng tọa độ này làm bằng chứng khớp; ghi rõ để người sau không tưởng là đã đối chiếu GPS.
- **Nhà hàng nổi Sông Hương**: thuyền nhà hàng nhiều tầng neo trên sông, đúng mô tả bản ghi `way/1167997485`.
- **Nhà hát Sông Hương**: ảnh từ trên cao, toà nhà mái vòm trên cồn tại ngã ba sông; đúng `way/1033684220` (`theatre`).
- **Chợ Đông Ba**: khung chợ phía trong, khác hẳn khung cổng `img 02` mà `/hue/sights` đã dùng, nên hai tab không lặp ảnh.
- **Mandarin Cafe**: bảng hiệu `MANDARIN CAFE` + `FOOD & DRUGS · TOURIST INFORMATION`, biển `QUÁN SỐ 3 NGUYÊN VƯƠNG`; bản ghi `node/2264793596`.
- **Omar Khayyam**: bảng `NHÀ HÀNG AN ĐỘ INDIAN Restaurant`, mô tả Commons ghi “Omar Indian Restaurant, also known as “An Do””. Hàng xóm trong ảnh là `BINH DUONG II Hotel`, và bản ghi `Binh Duong 1 hotel` (`node/2984199038`) nằm cách bản ghi `Omar Khayyam` 20 m — đúng cụm góc phố đó.
- **Xuan Trang**: bảng hiệu đọc rõ `XUAN TRANG RESTAURANT` / `QUÁN ĂN XUÂN TRANG`. Người tải đặt tên tệp là “Xuan Tran”; bản ghi là `Xuan Trang` (`node/1497215449`), nên tên tệp trên Commons sai chính tả, không phải khác cơ sở.

### 1.5 Loại, và vì sao

| Ứng viên | Kết luận | Bằng chứng |
|---|---|---|
| Huong Giang Tourist JSC (`overture/2332cccb…`) | loại | Không có ảnh nào trên Commons; `prefixsearch File:Huong Giang Tourist` rỗng |
| AEON Mall Huế | loại | Không có bản ghi mặt bằng trong cả hai lớp; chỉ hai quán ăn bên trong tại 08 Võ Nguyên Giáp (`node/12234491447`, `node/12234512028`) — gắn ảnh trung tâm cho quán là sai |
| Ga Huế | loại | 35 ảnh trên Commons nhưng **không** có id nào trong `pois.geojson`/`companies.geojson`; không được bịa id |
| Co.opmart Huế (`node/3564728889`) | loại | Chỉ có `Co.opmart Biên Hòa.jpg`; geosearch 150 m quanh bản ghi không có ảnh cơ sở |
| Go! Supermarket (`way/218439300`) | loại | Không ảnh; ảnh gần nhất là cảnh giao thông |
| Century Riverside Hotel (`node/2264793591`) | loại | Chỉ có loạt “Restaurants & bars at nighttime in Huế”, mô tả chung, không nêu cơ sở nào |
| Khách sạn Indochine Palace (`way/240131252`) | loại | `prefixsearch` rỗng; geosearch 150 m chỉ thấy ảnh đường phố |
| La Résidence / Azerai (`way/240266283`) | loại | Ảnh duy nhất 448×173 px — phóng to là bịa chi tiết, vi phạm quy tắc của shelf |
| Canary Boutique Hotel (`node/2990958977`) | loại | Ảnh bảng hiệu ghi `CANARY HOTEL, 37 NGUYEN CONG TRU`; bản ghi ghi `8/43 Nguyễn Công Trứ` — khác số nhà, không đủ chắc |
| Vina Hotel Hue / Vina Spa Hotel (`node/3561439983`, `node/4413083292`) | loại | Ảnh là cảnh phố có `HT MEDIA` hoặc nội thất phòng; ba cơ sở “Vina” nằm sát nhau, không phân biệt được |
| Binh Duong | loại | Ảnh ghi `BINH DUONG II Hotel`; bản ghi là `Binh Duong 1` |
| Meliá Vinpearl Huế (`node/12458392994`) | loại | Thể loại `Meliá Vinpearl Huế` chỉ chứa ảnh Vincom và ảnh vườn sau Cung An Định; không có ảnh toà Meliá |
| Trường Tiền Plaza (`way/39413728`) | loại | Không có ảnh cơ sở; các ảnh “Trường Tiền” là cầu |
| Khách sạn Hương Giang (`node/4401172306`) | loại | “Hương Giang” trên Commons là tên sông, không phải khách sạn |
| Khách sạn Mường Thanh ở Huế | loại | 4 ảnh CC BY-SA 4.0 nhưng **không** có bản ghi trong dữ liệu |
| Phú Xuân Hotel | loại | 1 ảnh PD 640×480 nhưng không có bản ghi |
| Minh Giang Guest House (60 Chu Văn An) | loại | Ảnh `Hotelo en Hue.jpg` đọc được bảng `NHÀ NGHỈ MINH GIANG`; không có bản ghi ở số 60 (chỉ có 58, 62) |
| Le Cercle Sportif de Huế | loại | 8 ảnh CC BY 4.0 đẹp, nhưng điểm gần nhất trong dữ liệu là một `restaurant` **không tên** cách 26 m — không có id đúng để gắn |
| ICHueMarkt01–19, “Night market in Huế”, “HUE BUS STATION” | loại | Ảnh chợ/bến xe nhưng không nêu cơ sở cụ thể trong bán kính tin cậy |
| Trường học, bảo tàng, chùa, cung điện | loại | Không phải mặt bằng thương mại; bảo tàng Cổ vật đã nằm trong shelf `/hue/sights` |

### 1.6 Vì sao 10, không phải 12–15

Đếm được 1.308 điểm thương mại và 970 công ty, nhưng **chỉ 10 mặt bằng có một ảnh tự do trên Commons nhận diện được đúng cơ sở**. Đây là giới hạn của nguồn, không phải của việc tìm: ba đường tìm độc lập (geosearch có toạ độ, cây thể loại, prefixsearch theo tên) cho cùng một tập. Hai nhóm còn thiếu:

- **Có ảnh, thiếu id**: Ga Huế (35 ảnh, trong đó 4 ảnh CC BY-SA của Clay Gilliland và 1 ảnh CC BY-SA 4.0 của Christophe95), Mường Thanh Huế (4), Phú Xuân Hotel (1), Minh Giang (1), Binh Duong II (1). Nếu dữ liệu công bố thêm các điểm này, ảnh đã sẵn sàng, chỉ cần thêm dòng `credits.json`.
- **Có id, thiếu ảnh**: Co.opmart, Go!, Century Riverside, Indochine Palace, Meliá Vinpearl, Trường Tiền Plaza, Hương Giang, toàn bộ 970 công ty Overture và 17 công ty OSM.

Hệ quả cho QA-01: các thẻ còn lại buộc phải dùng tầng hai (thẻ minh họa ngành), đúng như tiêu chí nghiệm thu đã cho phép (“hoặc thẻ ngành giàu màu sắc”). Không thêm ảnh giả, không gắn ảnh của cơ sở bên cạnh.

### 1.7 Hợp đồng và ranh giới giấy phép

- `credits.json` là mảng phẳng, **đúng sáu khóa**: `id`, `file` (tên tệp, không phải đường dẫn), `author`, `license`, `source` (trang tệp Commons, không phải thumbnail), `licenseUrl`. Đường dẫn đầy đủ do bên dùng ghép: `/hue/business-media/<file>`.
- Giấy phép dùng: CC BY 4.0, CC BY-SA 4.0, CC BY 3.0 và `Public domain (PD-author)` với `licenseUrl` = <https://commons.wikimedia.org/wiki/Template:PD-author>. Không dùng NC/ND/GFDL-only.
- Ba ảnh Wikivoyage là PD thật (tác giả tự phát hành), nhưng **không** phải `PD-self`: nếu [check-media-credits.ts](../../scripts/hue/check-media-credits.ts) được mở rộng cho shelf này thì phải thêm cặp `Public domain (PD-author)` → `commons.wikimedia.org/wiki/template:pd-author`, nếu không script sẽ từ chối cả shelf.
- Không phóng to ảnh: ba tệp 640×480 giữ nguyên 640 (thẻ hiển thị ~328 CSS px, đủ nét ở 1×, hơi mềm ở 2×). Ảnh 448×173 của La Résidence bị loại vì lý do này.
- Không dùng ảnh món ăn/sản phẩm làm ảnh mặt bằng, không dùng ảnh có chủ thể là cơ sở khác trong cùng khung.

## 2. QA-03 · Khóa bản đồ và khóa định tuyến là hai quyền khác nhau

Ba biến, đọc tại thời điểm gọi, trong [wemap-config.ts](../../src/features/site-visit/wemap-config.ts):

```ts
wemapBrowserToken()  → NEXT_PUBLIC_WEMAP_TOKEN
wemapRoutingToken()  → WEMAP_SERVER_TOKEN ?? NEXT_PUBLIC_WEMAP_TOKEN
wemapMapToken()      → WEMAP_MAP_TOKEN ?? NEXT_PUBLIC_WEMAP_TOKEN
```

Nơi dùng:

- Bản đồ nền: [page.tsx](../../src/app/hue/page.tsx#L45) và [[study]/page.tsx](../../src/app/hue/[study]/page.tsx#L30) truyền `onlineBasemap={Boolean(wemapMapToken())}`; tile/style đi qua proxy [/api/site-visit/wemap/[...asset]](../../src/app/api/site-visit/wemap/[...asset]/route.ts#L165) với `wemapMapToken()` phía máy chủ.
- Định tuyến: [requestWemapRoute](../../src/features/site-visit/wemap-route-provider.ts#L20-L30) lấy `wemapRoutingToken()`; nếu rỗng thì ném lỗi ngay, **trước** mọi lời gọi HTTP. [resolveHueRoute](../../src/features/hue/hue-route-server.ts#L112-L140) bắt lỗi đó và trả về ước lượng đường chim bay.

Vì vậy với production hiện tại — chỉ có `WEMAP_MAP_TOKEN`, không có `WEMAP_SERVER_TOKEN`, không có `NEXT_PUBLIC_WEMAP_TOKEN` — `POST /api/hue/route` trả `mode: "estimate"`, `provider: "straight-line"` một cách **đúng thiết kế**: không có yêu cầu định tuyến nào rời máy chủ, không tiêu hạn mức. Không phải lỗi của khóa bản đồ, và cũng không phải lỗi mã.

Điều **không** được làm: dùng `WEMAP_MAP_TOKEN` (hoặc token trình duyệt) cho định tuyến. Hai tài liệu của dự án đã tách quyền này: [HUONG-DAN-ECOM-A-Z.md](../../docs/HUONG-DAN-ECOM-A-Z.md#L308) (“`WEMAP_MAP_TOKEN` dùng khi tải style/tile phía máy chủ, `WEMAP_SERVER_TOKEN` cho định tuyến”) và [staging-deployment-runbook.md](../../docs/uat/phase4-staging/staging-deployment-runbook.md#L14); [staging-preflight.ts](../../src/lib/staging-preflight.ts#L239-L243) bắt buộc cả hai biến; [docker-compose.staging.yml](../../docker-compose.staging.yml#L31-L33) khai báo cả ba. Gọi định tuyến bằng khóa bản đồ là vượt phạm vi giấy phép, không phải một mẹo kỹ thuật.

Sửa đúng là việc cấu hình, không phải việc mã: cấp `WEMAP_SERVER_TOKEN` có quyền routing và giới hạn origin/referrer, rồi kiểm tra lại. Rủi ro cần biết trước khi bật: nếu chỉ có `NEXT_PUBLIC_WEMAP_TOKEN` mà token đó không có quyền routing, mỗi lượt “Chỉ đường” sẽ trả giá một lời gọi thất bại, chờ tới `ROUTING_TIMEOUT_MS = 12.000` ms trước khi rơi về ước lượng — chậm hơn hiện tại (trả ngay). Chưa kiểm chứng hành vi của provider khi có khóa routing thật: không có khóa, không gọi dịch vụ trả phí.

## 3. Kiểm chứng trong mã

- [tests/features/hue-business-media.test.ts](../../tests/features/hue-business-media.test.ts): 8 phép kiểm, 186 `expect`. Kiểm: đúng sáu khóa; `id` tồn tại trong một trong hai lớp **và** loại hình thuộc danh sách mặt bằng thương mại (chặn đúng lỗi “gắn khách sạn cho công ty du lịch”); không trùng id/tệp; giấy phép tự do kèm đúng `licenseUrl`; `source` là trang tệp Commons, không phải thumbnail, không percent-encoding; tệp có mặt, giải mã được header WebP, rộng 640–800 px, dưới 400 kB; không tệp `.webp` nào thiếu dòng ghi công.
- `bun test tests/features/hue-business-media.test.ts`: 8 pass, 0 fail.
- Phép kiểm có “răng”: sửa thử ba chỗ (id → `overture/2332cccb…` của Huong Giang Tourist JSC; `licenseUrl` CC BY 4.0 → 3.0; `source` → thumbnail `upload.wikimedia.org`) thì ba phép kiểm đỏ đúng thông điệp, khôi phục lại thì xanh. Thứ tự TDD bị đảo ở đây vì phải có tệp mới kiểm được tệp; bù lại bằng phép thử đột biến này.
- `bunx tsc --noEmit`: 0 lỗi (với `node_modules` liên kết từ worktree lân cận). Không chạy lint/format/build toàn bộ theo phạm vi lát cắt.

## 4. Khoảng trống

- 10 ảnh, không phải 12–15; lý do và danh sách chờ ở 1.5–1.6. Muốn đủ 12 cần thêm bản ghi cho Ga Huế / Mường Thanh / Phú Xuân / Binh Duong II, hoặc chấp nhận thẻ minh họa ngành.
- Ba ảnh PD chỉ 640×480; Vincom chỉ có ảnh nội thất ngang.
- Chưa xem ảnh trên trình duyệt và chưa nối vào UI (`media.ts`) — ngoài phạm vi lát cắt này.
- Chưa xác minh được `Meliá Vinpearl`, `Century Riverside`, `Indochine Palace`, `Co.opmart`, `Go!`, `Trường Tiền Plaza` có tồn tại ảnh tự do ở nguồn khác Commons hay không; chỉ kết luận trong Commons.
