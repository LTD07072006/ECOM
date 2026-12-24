# P1.2 — Xác minh nhóm đối thủ cà phê tại lõi TP. Huế

- **Ngày kiểm tra:** `24/12/2026`
- **Mốc dữ liệu repo:** nhánh `main`, commit `11c3a96` (`public/hue/pois.geojson` và `public/hue/companies.geojson`)
- **Phạm vi khảo sát:** Lõi **Phường Thuận Hóa** (mã `19789`, hợp nhất từ Phú Hội, Vĩnh Ninh, Phú Nhuận, Xuân Phú cũ), xoay quanh 2 cụm ứng viên chính:
  - **Cụm 1 (Nguyễn Công Trứ – Võ Thị Sáu – Phạm Ngũ Lão – Chu Văn An):** lấy tâm tại Mốc B `Mọt` (`107.5983449, 16.4695754`).
  - **Cụm 2 (Lê Lợi – Hùng Vương – Hai Bà Trưng – Nguyễn Huệ / quanh ĐH Khoa Học & ĐH Sư Phạm Huế):** lấy tâm đối chiếu là trung điểm giữa `Trường Đại học Khoa học` (`107.5926169, 16.4597874`) và `Trường Đại học Sư phạm` (`107.5920178, 16.4678549`), tức **`107.5923174, 16.4638212`**.
- **Ghi chú dữ liệu `companies.geojson`:** Toàn TP. Huế có `881` điểm, riêng Phường Thuận Hóa có `214` điểm (chủ yếu bán lẻ điện máy, dịch vụ chuyên môn, du lịch, ngân hàng, tài chính...). **Không có điểm cà phê/F&B nào** trong bán kính `1,5 km` quanh 2 cụm nằm trong `companies.geojson` — do đó đối thủ trực tiếp chỉ đối chiếu với `pois.geojson` (`kind="cafe"`) và thực tế công khai.
- **Nguyên tắc kiểm chứng:** Chỉ ghi nhận giá, giờ mở cửa và trạng thái từ nguồn công khai thật; mọi URL đều là đường dẫn đã phân giải trực tiếp từ kết quả tìm kiếm. Quán không công bố bảng giá thì ghi rõ `Chưa có giá công khai`.

---

## 1. Bảng 15 quán cà phê đối thủ thật đã xác minh (Cụm 1 & Cụm 2)

> Khoảng cách tính theo đường chim bay (Haversine) từ tọa độ OSM `pois.geojson`; với 2 quán thiếu trên OSM (`#9`, `#15`), khoảng cách ước tính từ mốc công trình sát cạnh trên OSM (`Vincom Plaza Huế` `way/749331141` và `Lam Cafè` `100 Nguyễn Huệ` `node/6448927585`).

| # | Tên quán | Địa chỉ thực tế (P. Thuận Hóa) | Cụm & khoảng cách ước tính | Khớp OSM `pois.geojson` (`osm_id`, tọa độ) | Tình trạng & giờ mở cửa | Phân khúc / mô hình | Khung giá đồ uống thực tế (VNĐ) | Nguồn trích dẫn |
|---:|---|---|---|---|---|---|---|---|
| 1 | **Mọt** *(Mọt Inspiration – Coffee & Book)* | 13 Kiệt 64 Nguyễn Công Trứ *(Phú Hội cũ)* | Cụm 1: **0 m** *(tâm)*<br>Cụm 2: 907 m *(ĐH SP: 701 m)* | **Có OSM** — `node/9852477504`<br>`107.5983449, 16.4695754`<br>*(thiếu `openingHours`)* | Đang mở<br>`07:00–22:00` | Học tập / đọc sách, kiệt yên tĩnh | **24.000–45.000** | [Huenime](https://hueni.me/details/mot) |
| 2 | **Hanok Cafe** | 14A Kiệt 64 Nguyễn Công Trứ *(Phú Hội cũ)* | Cụm 1: **15 m**<br>Cụm 2: 894 m *(ĐH SP: 687 m)* | **Có OSM** — `node/12632081307`<br>`107.5982113, 16.4695401`<br>*(thiếu `openingHours`)* | Đang mở<br>`07:00–22:00` | Concept / check-in nhà cổ Hàn Quốc (kiệt) | **25.000–45.000** | [Mia.vn](https://mia.vn/cam-nang-du-lich/hanok-cafe-tiem-ca-phe-co-mang-dam-phong-cach-truyen-thong-han-quoc-2497) |
| 3 | **Machine Café** | 7 Kiệt 64 Nguyễn Công Trứ *(Phú Hội cũ)* | Cụm 1: **44 m**<br>Cụm 2: 942 m *(ĐH SP: 719 m)* | **Có OSM** — `node/6163688791`<br>`107.5983961, 16.4699654`<br>*(thiếu `openingHours`)* | Chưa xác nhận được giờ/trạng thái mới nhất | Cà phê kiệt nhỏ địa phương | **Chưa có giá công khai** | [Queolua](https://queolua.vn/dia-diem/machine-cafe-nguyen-cong-tru-to-16) |
| 4 | **Gạo Coffee** *(& Bakery)* | 73 Nguyễn Công Trứ *(Phú Hội cũ)* | Cụm 1: **128 m**<br>Cụm 2: 1.021 m *(ĐH SP: 777 m)* | **Có OSM** — `node/12165787501`<br>`107.5986852, 16.4706761`<br>*(có `openingHours`)* | Đang mở<br>`07:00–22:00` | Quán trẻ / view sông, mặt phố | **18.000–38.000** *(đồ uống cơ bản trên Grab; bài review gồm pha máy/bánh ghi 35.000–65.000)* | [GrabFood](https://food.grab.com/vn/vi/restaurant/g%E1%BA%A1o-coffee-food-delivery/5-C3A2DCCBRUMFDA), [Vietnam Craft Coffee](https://www.vietnamcraftcoffee.com/vi/cafes/gao-coffee-nguyen-cong-tru) |
| 5 | **đa:mê** *(Đa:mê Café)* | 34 Chu Văn An *(Phú Hội cũ)* | Cụm 1: **307 m**<br>Cụm 2: 724 m *(ĐH SP: 415 m)* | **Có OSM** — `node/10650977389`<br>`107.5954703, 16.4695871`<br>*(OSM ghi `06:30–21:30`)* | Đang mở<br>`06:30–21:30 / 22:00` | Specialty / brunch & làm việc (phố Tây) | **30.000–50.000** *(riêng brunch & bánh ngọt 49.000–95.000)* | [damecafe.vn](https://www.damecafe.vn/) |
| 6 | **TA Café & Bakery** *(Ta Gallery)* | Tầng 2–3, 44 Phạm Ngũ Lão *(Phú Hội cũ)* | Cụm 1: **388 m**<br>Cụm 2: 619 m *(ĐH SP: 315 m)* | **Có OSM** — `node/6200116217`<br>`107.5947805, 16.4688630`<br>*(thiếu `openingHours`)* | Đang mở<br>`06:30/07:00–22:00` | Bánh ngọt / học tập & gặp gỡ (phố Tây) | **20.000–60.000** | [ShopeeFood](https://shopeefood.vn/hue/ta-cafe-bakery), [Địa chỉ Ẩm thực](https://diachiamthuc.vn/cafe-hue/) |
| 7 | **Katinat (Lê Lợi Huế)** | 112 Lê Lợi *(cụm 106–114 Lê Lợi, Phú Hội cũ)* | Cụm 1: **420 m**<br>Cụm 2: 921 m *(ĐH SP: 535 m)* | **Có OSM** — `node/12386701765`<br>`107.5950694, 16.4716702`<br>*(thiếu `openingHours`)* | Đang mở<br>`07:00–22:00 / 23:00` | Chuỗi thương hiệu nội địa (ven sông) | **35.000–70.000** | [ShopeeFood](https://shopeefood.vn/hue/katinat-le-loi-hue) |
| 8 | **Highlands Coffee (38 Lê Lợi)** | 38 Lê Lợi *(Khách sạn Mường Thanh, Phú Hội cũ)* | Cụm 1: **534 m**<br>Cụm 2: 640 m *(ĐH SP: **230 m**)* | **Có OSM** — `node/7127627927`<br>`107.5933372, 16.4694958`<br>*(OSM ghi `06:30–22:30`)* | Đang mở<br>`06:30–22:30` *(review: 07:00–22:00)* | Chuỗi thương hiệu quốc gia | **29.000–65.000** *(theo bảng giá review riêng tại cơ sở 38 Lê Lợi)* | [Cố Trang](https://www.cotrang.org/highlands-coffee-hue-38-le-loi-view-song-huong-cuc-chill-menu-review-n59.html), [Mia.vn](https://mia.vn/cam-nang-du-lich/goi-y-top-9-quan-cafe-duong-le-loi-hue-de-nghi-ngoi-cho-chuyen-di-dai-2455), [ShopeeFood](https://shopeefood.vn/thuong-hieu/highlands-coffee-hue) |
| 9 | **Highlands Coffee (Vincom Plaza Huế)** | Tầng 1, Vincom Plaza, 50A Hùng Vương *(Phú Nhuận cũ)* | Cụm 1: ~860 m<br>Cụm 2: **~235 m** *(từ `way/749331141`)* | **THIẾU trên OSM** *(không có Highlands nào trong bán kính 250 m quanh Vincom; `node/13408558602` cách 604 m thực chất là GO! Huế 174 Bà Triệu)* | Đang mở *(theo khung TTTM)* | Chuỗi thương hiệu quốc gia (trong TTTM) | **32.000–80.000** *(khung menu chuỗi 2025–2026 tùy size S/M/L)* | [ShopeeFood](https://shopeefood.vn/hue/highlands-coffee-tra-ca-phe-banh-vincom-hue?source_url=foody_ordernow_pc) |
| 10 | **Phê La (30 Lê Lợi)** | 30 Lê Lợi *(Phú Hội cũ, đối diện cầu Trường Tiền)* | Cụm 1: 869 m<br>Cụm 2: **406 m** *(ĐH SP: **172 m**)* | **Có OSM nhưng thiếu `address`** — `node/13427921565` *(tên `'Phê-La'`, `address: null`)*<br>`107.5906155, 16.4670921` *(cách VIB 30 Lê Lợi 7 m)* | Đang mở *(khai trương cuối tháng 12/2025)* | Chuỗi trà ô long & cà phê đặc sản | **45.000–75.000** *(topping thêm 10.000–15.000)* | [phela.vn](https://phela.vn/nt_Location/so-30-le-loi-phuong-thuan-hoa-hue/) |
| 11 | **Starbucks Sông Hương** | Công viên 3/2, tầng trệt Nhà hàng Nổi Sông Hương, Lê Lợi *(Phú Hội cũ)* | Cụm 1: 794 m<br>Cụm 2: **618 m** *(ĐH SP: **192 m**)* | **Có OSM nhưng thiếu `address`** — `node/12622178801`<br>`107.5909041, 16.4692099` *(cách Nhà hàng Nổi 13 m)* | Đang mở<br>`07:00–22:00 / 23:00` | Chuỗi quốc tế cao cấp | **50.000–120.000+** *(tùy size Tall / Grande / Venti)* | [ShopeeFood](https://shopeefood.vn/hue/starbucks-coffee-song-huong), [Cố Trang](https://www.cotrang.org/starbucks-hue-chiec-view-sieu-cuon-tai-nha-hang-noi-song-huong-menu-review-n955.html) |
| 12 | **Cộng Cà Phê (22 Bến Nghé)** | 22 Bến Nghé *(Phú Hội cũ)* | Cụm 1: **568 m**<br>Cụm 2: **339 m** *(ĐH SP: 337 m)* | **Có OSM nhưng thiếu `address`** — `node/5750474822`<br>`107.5945304, 16.4660102`<br>*(OSM ghi `07:00–23:30`)* | Đang mở<br>`07:00–23:30` | Chuỗi concept retro bao cấp | **35.000–75.000** | [ShopeeFood](https://shopeefood.vn/hue/cong-ca-phe?source_url=foody_ordernow_mobile) |
| 13 | **PhinHolic** *(2 cơ sở lõi)* | 38 Nguyễn Tri Phương & 65 Bến Nghé *(Phú Hội cũ)* | Cụm 1: 661–782 m<br>Cụm 2: **137–281 m** | **Có OSM (2 node) nhưng sai giờ mở cửa** — `node/12631846150` (`107.5928099, 16.4649588`) & `node/10677707584` (`107.5947886, 16.4647037`)<br>*(OSM ghi `08:00–17:30`)* | Đang mở<br>`06:30–22:00` *(lệch giờ so với OSM)* | Specialty / cà phê phin đặc sản A Lưới | **29.000–60.000** *(phin 29k, phin muối 35k, latte 45k)* | [Cổng TTĐT Huế](https://hue.gov.vn/Du-khach/Thong-tin-du-khach/Thong-tin-can-biet/tb/PhinHolic-Ca-phe-dac-san-va-van-hoa-Hue-699357) |
| 14 | **Cà phê muối (10 Nguyễn Lương Bằng)** | 10 Nguyễn Lương Bằng *(Phú Nhuận / Phú Hội cũ)* | Cụm 1: 761 m<br>Cụm 2: **711 m** *(ĐH KH: 746 m)* | **Có OSM** — `node/6305298885`<br>`107.5988923, 16.4627520`<br>*(OSM ghi `06:30–11:15, 14:00–22:00`)* | Đang mở<br>`06:30–22:00` | Cà phê muối truyền thống *(đặc sản gốc Huế)* | **20.000–35.000** | [ShopeeFood](https://shopeefood.vn/hue/cafe-muoi-gia-vi-cho-tinh-yeu), [TrustLoka](http://trustloka.com/places/ca-phe-muoi-nguyen-luong-bang) |
| 15 | **July Coffee** | 109 Nguyễn Huệ *(Phú Nhuận cũ)* | Cụm 1: ~1.500 m<br>Cụm 2: **~650 m** *(ước tính sát `100 Nguyễn Huệ`, ĐH KH: ~250 m)* | **THIẾU trên OSM** *(không có node nào cho `July Coffee` hay `109 Nguyễn Huệ` trong `pois.geojson`)* | Đang mở *(vẫn ghi nhận trong danh sách 2025–2026)*<br>`06:00–22:00` | Học tập / đọc sách sinh viên bình dân | **10.000–35.000** | [Mia.vn](https://mia.vn/cam-nang-du-lich/july-coffee-goc-nho-yen-tinh-giua-nhip-song-hien-dai-2500), [Mytour](https://mytour.vn/vi/blog/bai-viet/july-coffee-manh-dat-yen-tinh-giua-thanh-pho-hien-dai.html) |

*Lưu ý về giá tham chiếu:* Khoảng giá của `Gạo Coffee`, `Highlands 38 Lê Lợi`, `đa:mê`, `PhinHolic`, `Cà phê muối` được ghi trực tiếp từ menu/nền tảng giao hàng hoặc cổng thông tin chính thức; riêng `Highlands Vincom` ghi theo khung menu chuỗi Highlands 2025–2026 do chưa trích xuất được bảng giá riêng tại cửa hàng này.

---

## 2. Điểm đối chứng bổ sung về trạng thái hoạt động & độ lệch OSM

Bảng này tách riêng 5 điểm có giá trị kiểm chứng trực tiếp cho Case Study (điểm đã đóng cửa, điểm thiếu trên OSM, điểm lệch tên/địa chỉ, và Điểm C trong `p1-gis-scoring-baseline.md`):

| Tên điểm | Địa chỉ thực tế | Trạng thái (`24/12/2026`) | Hiện trạng trên `pois.geojson` | Giá tham khảo & nguồn |
|---|---|---|---|---|
| **The Coffee House (Võ Thị Sáu)** | 61 Võ Thị Sáu, P. Thuận Hóa *(Phú Hội cũ)* | **Đã đóng cửa** *(tái cơ cấu chuỗi 2024–2025, rút khỏi nhiều tỉnh)* | **Thiếu ở Võ Thị Sáu**; OSM chỉ còn `node/7160006250` ở P. Phú Xuân (`19753`, `107.5705662, 16.4704297`, `address: null`) | Ngừng hoạt động — [Tuổi Trẻ](https://tuoitre.vn/plo/sep-the-coffee-house-noi-gi-ve-viec-dong-cua-loat-chi-nhanh-tai-cac-tinh-thanh-pho-109804445.htm) |
| **Highlands Coffee VTV Huế** | 02 Lý Thường Kiệt *(tòa nhà VTV Huế)* | **Đang mở** (`06:30–22:00`) | **THIẾU trên OSM** (`0` node tại 02 Lý Thường Kiệt) | Theo khung chuỗi — [ShopeeFood](https://shopeefood.vn/thuong-hieu/highlands-coffee-hue) |
| **Phúc Long Coffee & Tea** | Công viên Kim Đồng, số 0 Hà Nội *(lưu ý: `43 Nguyễn Công Trứ` là `WinMart+` cùng hệ sinh thái Masan)* | **Đang mở** *(có thêm cơ sở tại AEON Mall Huế)* | **Có OSM nhưng thiếu số nhà** (`way/118542893`, `107.5874765, 16.4634529`, `address: "Hà Nội"`) | Chưa trích bảng giá riêng trong lượt này |
| **HÚE Cafe** | Hẻm 10 Bến Nghé *(Phú Hội cũ)* | **Đang mở** | **Có OSM nhưng đặt trộn tên** (`node/10677443709`, tên `'HÚE T.Roaster'` dễ nhầm với xưởng rang `T Roaster` ở 7 Sư Vạn Hạnh) | **29.000–45.000 đ** — [Thanhphohue.net](https://thanhphohue.net/dia-diem-hue/hue-cafe) |
| **Lam Cafè** *(Điểm C trong P1.1)* | 100 Nguyễn Huệ *(cách ĐH KH 249 m)* | **Đang mở** (`06:30/07:00–22:00`) | **Có OSM** (`node/6448927585`, `107.5909898, 16.4581855`, `openingHours: null`) | **12.000–35.000 đ** — [Mia.vn](https://mia.vn/cam-nang-du-lich/de-lam-cafe-thoi-vao-co-do-than-yeu-lan-gio-gian-di-2452) |

*(Tham chiếu phụ về specialty quanh ĐH Khoa Học: **Nhà Quìn Coffee Roastery** tại `29A Lê Hồng Phong`, `node/11581255369`, cách ĐH KH `188 m`, nguồn [WordPress chính thức](https://nhaquin75.wordpress.com/chi-dan-duong-den-quan-ne/), khung giá ~30.000–60.000 đ).*

---

## 3. Tổng hợp giá bán theo phân khúc tại lõi TP. Huế

Tính trên **14 / 15** quán trong bảng chính có giá công khai *(loại trừ `Machine Café` do `Chưa có giá công khai`)*:

| Phân khúc / mô hình | Số quán (`n`) | Đại diện trong bảng chính | Dải giá min–max (VNĐ) | Trung vị cận dưới (VNĐ) | Trung vị cận trên (VNĐ) | Trung vị điểm giữa (VNĐ) |
|---|---:|---|---|---|---|---:|
| **Cà phê muối / truyền thống** | 1 | Cà phê muối (10 Nguyễn Lương Bằng) | 20.000–35.000 | 20.000 | 35.000 | **27.500** |
| **Học tập / đọc sách / địa phương** | 4 | Mọt, Hanok, Gạo, July Coffee | 10.000–45.000 | 21.000 | 41.500 | **31.250** |
| **Specialty / brunch & bakery** | 3 | đa:mê, TA Café & Bakery, PhinHolic | 20.000–60.000 | 29.000 | 60.000 | **40.000** |
| **Chuỗi nội địa & trà/cà phê đặc sản** | 5 | Katinat, Highlands (×2), Phê La, Cộng | 29.000–80.000 | 35.000 | 75.000 | **55.000** |
| **Chuỗi quốc tế cao cấp** | 1 | Starbucks Sông Hương | 50.000–120.000+ | 50.000 | 120.000 | **85.000** |
| **Toàn mẫu có giá công khai** | **14** | *(không tính `Machine Café`)* | **10.000–120.000+** | — | — | **42.250** |

**Gợi ý đầu vào giá bán trung bình (AOV) cho kịch bản tài chính Case Study (P1.1):**
- Nếu mở **quán học tập / làm việc độc lập** (cùng phân khúc với `Mọt`, `July`, `Gạo`), mức giá ly nước hợp lý để cạnh tranh tại lõi Thuận Hóa là **`25.000–42.000 đ/ly`** (trung vị **`~31.000–35.000 đ`**).
- Nếu nâng cấp lên **specialty / bánh ngọt & brunch** (`đa:mê`, `PhinHolic`, `TA Café`), khung giá khả thi là **`35.000–55.000 đ/ly`** (cần mặt tiền/decor đủ mạnh để không thua `Katinat` hay `Phê La` trên trục Lê Lợi).

---

## 4. Đánh giá độ phủ & độ lệch của OSM `public/hue/pois.geojson`

### 4.1 Thống kê độ đầy đủ trường dữ liệu (`kind="cafe"`)

| Chỉ số | Toàn TP. Huế | Phường Thuận Hóa (`19789`) | Hợp vùng bán kính `1,0 km` quanh Cụm 1 hoặc Cụm 2 |
|---|---:|---:|---:|
| Tổng số điểm `kind="cafe"` | `318` | `139` | **`122`** *(Cụm 1: `81`; Cụm 2: `105`)* |
| Điểm **không tên** (`name: ""`) | `83` (`26,1%`) | `23` (`16,5%`) | `20` *(chỉ tính trong P. Thuận Hóa)* |
| Điểm **thiếu địa chỉ** (`address: null`) | `182` (`57,2%`) | `62` (`44,6%`) | — |
| Điểm **thiếu giờ mở cửa** (`openingHours: null`) | `220` (`69,2%`) | `84` (`60,4%`) | — |
| Điểm có `verification: "verified"` | `0` (`0%`) | `0` (`0%`) | `0` (`0%`) |

### 4.2 Độ khớp trên nhóm 15 quán đối thủ chính + 5 điểm đối chứng

- **Bảng chính (`15` quán):**
  - **Khớp trên OSM:** **`13 / 15` (`86,7%`)**, nhưng chỉ **`9 / 15` (`60,0%`)** có địa chỉ rõ; `3` chuỗi lớn (`Phê La`, `Starbucks Sông Hương`, `Cộng Cà Phê`) đều bị `address: null`; `PhinHolic` lệch giờ mở cửa (`08:00–17:30` trên OSM so với `06:30–22:00` thực tế).
  - **Thiếu hẳn trên OSM:** **`2 / 15` (`13,3%`)** — gồm 1 cửa hàng chuỗi lớn trong TTTM (`Highlands Coffee Vincom Plaza Huế, 50A Hùng Vương`) và 1 quán học tập lâu năm của sinh viên (`July Coffee, 109 Nguyễn Huệ`).
- **Điểm đối chứng bổ sung phát hiện thêm lỗi thực tế:**
  - `Highlands Coffee VTV Huế (02 Lý Thường Kiệt)` **thiếu** trên OSM.
  - `Highlands Coffee GO! Huế (174 Bà Triệu)` trên OSM (`node/13408558602`) không ghi tên/địa chỉ TTTM, dễ bị nhầm với Vincom Plaza (`50A Hùng Vương`, cách đó **`604 m`**).
  - `The Coffee House (61 Võ Thị Sáu)` đã đóng cửa; OSM chỉ còn node cũ `node/7160006250` ở P. Phú Xuân (`19753`).
  - `HÚE Cafe (10 Bến Nghé)` bị ghi trộn tên thành `'HÚE T.Roaster'`.
- **Lỗi gắn nhãn sai `kind="cafe"` ngay trong bán kính `1,0 km` quanh 2 cụm:**
  - `node/9921286565` — `Cơm Tấm Thúng` *(quán cơm, không phải cà phê)*
  - `node/12662571223` — `Bưu Điện` *(bưu điện)*
  - `node/7575035488` — `Quần cháy` *(tên bất thường/không rõ loại hình cà phê)*
  - `node/9878274422` — `Binancians` *(không phải tên quán cà phê phổ thông)*
  - `node/13691386901` — `Không gian sáng tạo tuổi thơ` *(không gian trẻ em)*
  - `node/4658714790` — `Ding tea` *(quán trà sữa, thực tế thuộc P. Vỹ Dạ `19777`)*

### 4.3 Kết luận thực tế cho mô hình chấm điểm

`pois.geojson` đủ tốt để phản ánh **mật độ tương đối** tại lõi Phường Thuận Hóa (`86,7%` độ phủ trên mẫu 15 quán lớn/tiêu biểu), nhưng **không đủ sạch để dùng nguyên xi cho đếm đối thủ tuyệt đối**: cùng lúc có quán lớn bị thiếu (`Highlands Vincom`, `Highlands VTV`, `July Coffee`), có `16,5%` node không tên, và có ít nhất 5–6 điểm không phải cà phê bị đếm nhầm vào chỉ số cạnh tranh. Vì vậy, mọi so sánh cạnh tranh trong báo cáo Case Study cần đi kèm bước rà soát thực địa thủ công (bán kính 500 m quanh mặt bằng chốt).
