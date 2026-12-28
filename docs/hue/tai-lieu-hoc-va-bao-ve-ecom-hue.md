# CẨM NANG HỌC TẬP, PHÂN TÍCH HỆ THỐNG & HƯỚNG DẪN DEMO BẢO VỆ — ECOM HUẾ (`INT3506E`)

- **Học phần:** `INT3506E - Thương mại điện tử` · **Giảng viên hướng dẫn:** `Bùi Quang Hưng` · **Nhóm thực hiện:** `Nhóm 5`
- **Phiên bản đối chiếu:** Kho mã nguồn `D:\ECOM-main`, nhánh `main`, commit **`8b9b153`** (`27/12/2026` — toàn bộ pipeline CI/CD trên GitHub Actions run `#52144115263` đạt **`success` 100%**, vượt qua `HUE-25`, `typecheck`, `lint`, `format`, `i18n`, `3.397+` unit/feature/API/PostGIS tests, `202/202` E2E trình duyệt, quét bảo mật Trivy và đóng gói Docker `< 128 MiB`).
- **Tóm tắt 1 câu về sản phẩm:** *Từ 6 lớp dữ liệu mở thật của TP. Huế (`40` phường/xã, `4.947,14 km²`) hiển thị trực quan trên **WeMap SDK**, hệ thống ECOM Huế dẫn người dùng đi trọn một vòng nghiên cứu thị trường mở **quán cà phê học tập đa kênh (O2O)**: thu hẹp phễu từ 40 địa bàn về 3 phường lõi, kiểm chứng 5 đối thủ sát vách và khoảng trống thị trường, chấm điểm GIS có chống méo vùng ít dữ liệu, mô phỏng tác động phí sàn giao đồ ăn `30%` online cộng cú sốc `7` ngày mưa lũ Huế, lập vùng đi bộ thực địa `5/10/15` phút không cắt ngang sông Hương và xuất báo cáo quyết định **1 trang PDF A4**.*

---

## MỤC LỤC & HƯỚNG DẪN HỌC NHANH THEO VAI TRÒ

- **Phần 1 — Kiến trúc tổng thể & Luồng xử lý toàn hệ thống:** Sơ đồ 5 tầng, quá trình thu thập – làm sạch – kiểm định 6 lớp dữ liệu, cách proxy WeMap bảo vệ token trên cả 6 bản đồ, 4 bước chống bịa số của Trợ lý AI và cơ chế đồng bộ `Kịch bản tổng` 1-click.
- **Phần 2 — Phân tích chuyên sâu từng trang (đủ 6/6 trang):** Mục tiêu nghiệp vụ, luồng xử lý nội bộ, ý nghĩa kinh doanh của từng con số, bài toán tính tay minh họa cho GIS Scoring `40/35/25`, thuật toán `v3-smoothed`, tài chính đa kênh O2O & ngập lụt `30 → 23` ngày trên điểm C (`Lam Cafè`), cùng chi tiết toàn bộ 20 kịch bản JSON và 4 mô hình 3D di sản.
- **Phần 3 — Cẩm nang chuyên sâu những điều cần nhớ để Live Demo thành công:** Checklist chuẩn bị 10 phút trước giờ G, kịch bản thao tác & lời thoại toàn văn từng trang (6 phút liền mạch), phân tích **8 cái bẫy hay làm hỏng buổi demo**, cách ứng biến khi thầy hỏi tình huống đột xuất và phân vai cho 5 thành viên Nhóm 5.
- **Phần 4 — Bảng "tủ" ôn tập nhanh:** 15 con số vàng bắt buộc thuộc lòng, 5 công thức cốt lõi giải thích bằng lời, 7 nguyên tắc trung thực dữ liệu, lộ trình ôn 2 giờ và 10 câu Mini Quiz tự kiểm tra kèm giải thích.
- **Phần 5 — Dự đoán 22 câu hỏi phản biện của thầy (kèm câu hỏi bồi Follow-up):** Đáp án mẫu toàn văn theo 6 nhóm chủ đề và đường dẫn màn hình/tệp mở chứng minh ngay.

> [!TIP]
> **Cách học hiệu quả nhất cho Nhóm 5:** Bạn không cần mỗi người học thuộc hết mọi chi tiết kỹ thuật. **Thành viên mở màn** nắm chắc Phần 1.2 & 1.3 (6 lớp dữ liệu + WeMap proxy). **Thành viên trình bày phương pháp & tài chính** nắm chắc Phần 2 (Trang 4 `/hue/compare` và bài toán tính tay). **Người bấm chuột & người dẫn Live Demo** học thuộc lòng **Phần 3** và chạy thử đúng 2 lần trên `http://localhost:3000/hue`. **Người chốt kết luận & điều phối Q&A** nắm kỹ Phần 4 & Phần 5 để nhảy thẳng tới câu trả lời chuẩn khi hội đồng đặt câu hỏi.

---

## PHẦN 1: KIẾN TRÚC TỔNG THỂ & LUỒNG XỬ LÝ TOÀN HỆ THỐNG

### 1.1 Bức tranh tổng thể & Sơ đồ kiến trúc 5 tầng

Hệ thống ECOM Huế được thiết kế theo triết lý **"tách bạch dữ liệu tĩnh đã kiểm định với khóa bảo mật máy chủ"**. Toàn bộ 6 lớp dữ liệu không gian của TP. Huế là những tệp GeoJSON tĩnh đã được làm sạch, kiểm chứng và đóng gói sẵn trong thư mục `public/hue/`. Nhờ cách tổ chức này, mọi phép tính phân tích (tô màu địa bàn, đếm POI trong vòng tròn, chấm điểm mặt bằng `40/35/25`, làm trơn `v3-smoothed`, tính tài chính đa kênh O2O, tìm vùng đi bộ `5/10/15` phút bằng Dijkstra và xuất PDF A4) đều chạy **ngay trên trình duyệt** với tốc độ phản hồi tức thì và dễ dàng truy vết từng bản ghi. Trong khi đó, máy chủ **Next.js 15** đóng vai trò "người gác cổng": giữ bí mật token WeMap, kiểm duyệt đầu vào AI, tự đếm lại bằng chứng số liệu trước khi gọi mô hình ngôn ngữ và chỉ cho phép định tuyến tới các mã địa điểm công bố.

```mermaid
flowchart TD
    subgraph S1["1. Nguồn dữ liệu công bố & thực tế"]
        A1["OCHA COD-AB (18/02/2026) · 40 ĐVHC"]
        A2["HOT OpenStreetMap (03/12/2026) · Đường & POI"]
        A3["Overture Places (18/11/2026) · Cơ sở KD"]
        A4["Hồ sơ sắp xếp ĐVHC (2025) & Niên giám TP. Huế"]
        A5["VietQR / GDT · Đối chiếu MST hoạt động"]
    end

    subgraph S2["2. Pipeline làm sạch & Kiểm định Python"]
        B1["admin.py · Ghép 1 TP + 40 xã/phường"]
        B2["osm.py + roads.py · Cắt biên, kiệt/ngõ, wardMeters"]
        B3["businesses.py · Lọc confidence >= 0.75, khử trùng 150 m"]
        B4["quality.py · Cổng CI HUE-25 (14 luật: 13 fail + 1 warn)"]
    end

    subgraph S3["3. Dữ liệu tĩnh public/hue/ (WGS84, 7 chữ số)"]
        C1["city.geojson · 1 đa giác"]
        C2["wards.geojson · 40 xã/phường + Lớp 6 dân số"]
        C3["roads.geojson · 30.444 đoạn (259 kiệt/ngõ)"]
        C4["pois.geojson · 2.935 điểm (1.754 có tên)"]
        C5["companies.geojson · 951 dòng (772 mẫu + 179 rà soát)"]
    end

    subgraph S4["4. Máy chủ Next.js 15 (Bảo vệ khóa & Xác minh)"]
        D1["Proxy /api/site-visit/wemap/* (LRU 512 / 24 MiB, z <= 14)"]
        D2["Grounded AI /api/hue/study-ai (Đếm lại + 4 kiểm tra)"]
        D3["Routing /api/hue/route (Chỉ nhận OSM ID công bố)"]
        D4["Isochrone /api/hue/isochrone (Valhalla tùy chọn)"]
    end

    subgraph S5["5. Trình duyệt (6 trang Huế · WeMap SDK mặc định)"]
        E1["/hue · Bản đồ 6 lớp (F01)"]
        E2["/hue/atlas · Địa bàn & Shortlist"]
        E3["/hue/customers · F06, F08 & Phiếu sơ cấp"]
        E4["/hue/compare · GIS 40/35/25, F02–F04, F07, F09, PDF F10"]
        E5["/hue/fieldwork · Đi bộ F05, Cầu 250 m, UTM 48N"]
        E6["/hue/heritage · Bản sắc 3D & Nối kịch bản lũ F09"]
    end

    A1 --> B1
    A2 --> B2
    A3 --> B3
    A4 --> B1
    A5 --> B3
    B1 --> B4
    B2 --> B4
    B3 --> B4
    B4 --> C1
    B4 --> C2
    B4 --> C3
    B4 --> C4
    B4 --> C5
    C1 --> E1
    C2 --> E1
    C3 --> E1
    C4 --> E1
    C5 --> E1
    D1 --> E1
    D1 --> E2
    D1 --> E3
    D1 --> E4
    D1 --> E5
    D1 --> E6
    D2 --> E1
    D3 --> E5
    D4 --> E3
    E1 --> E2
    E2 --> E3
    E3 --> E4
    E4 --> E5
    E6 --> E4
```

Quy trình cập nhật dữ liệu được thực thi **nguyên tử** qua kịch bản `scripts/hue/import.sh`: toàn bộ ba script `osm.py` → `roads.py` → `quality.py` chạy trong một thư mục tạm riêng biệt; chỉ khi vượt qua kiểm định thì dữ liệu mới được phép ghi đè vào `public/hue/*.geojson` và cập nhật báo cáo `docs/qa/hue-quality.json`. Nhờ đó, một lỗi nhỏ ở nguồn thô không bao giờ có thể làm hỏng bản đồ đang chạy.

Trên GitHub Actions, job kiểm định **`HUE-25` (`scripts/hue/quality.py --check`)** chạy tự động mỗi lần push code và rà soát **14 bất biến dữ liệu**. Trong đó có **13 luật nghiêm ngặt (mức `fail`, đạt đủ 13/13)** gồm: kiểm tra danh mục tệp (`catalogue`), tính duy nhất mã hành chính (`codes-unique`), tính hợp lệ hình học (`geometry-valid`), đúng thứ tự tọa độ kinh độ trước – vĩ độ sau (`coordinate-order` trong khung `lon 106–109`, `lat 15.5–17`), diện tích dương (`area-positive`), dân số không âm (`population-non-negative`), phân hoạch thành phố (`city-partition`), kiểm tra điểm nằm đúng trong ranh giới phường bằng cây không gian `STRtree` (`containment` — không có điểm nào rơi ngoài biên hay gắn sai xã), phân hoạch đường (`road-partition`), chiều dài từng đoạn theo phường (`ward-meters`), cờ phân loại (`flags`), loại hình cơ sở thương mại (`establishment-kind`) và đối chiếu nguồn gốc/hash với `OSM.md` (`provenance`). Luật thứ 14 là mức **cảnh báo (`warn`)** mang tên `area-drift`, phát hiện **2 xã/phường** có diện tích đa giác lệch quá `5%` so với hồ sơ công bố: **`20101` Xã A Lưới 4** (đa giác `139,6124 km²` vs hồ sơ `233,65 km²`, lệch **`+67,36%`**) và **`20050`** (lệch **`5,07%`**). Quy tắc của hệ thống là **luôn giữ mẫu số diện tích hồ sơ chính thức** khi tính mật độ dân số để không làm sai lệch số liệu thống kê nhà nước.

---

### 1.2 Quy trình thu thập, làm sạch và kiểm định 6 lớp dữ liệu

Toàn bộ tọa độ trong hệ thống được chuẩn hóa theo hệ quy chiếu quốc tế **WGS84 / CRS84** (kinh độ trước, vĩ độ sau `[lon, lat]`), làm tròn **7 chữ số thập phân** (tương đương độ chính xác khoảng `1 cm` trên mặt đất). Năm tệp GeoJSON nằm tại `public/hue/` kết hợp với thuộc tính `population` trên ranh giới phường tạo thành đủ **6 lớp dữ liệu** theo yêu cầu của bài tập lớn:

1. **Lớp 1 — Địa giới TP. Huế (`city.geojson`, `236.128 B`):** Được dựng bởi `scripts/hue/admin.py` thông qua hàm `dissolve()` (`shapely.union_all`) ghép chính xác 40 đa giác xã/phường lại thành 1 đường bao duy nhất (`id = "46"`, `"Thành phố Huế"`). Diện tích đa giác tính trên hệ chiếu bằng diện tích `EPSG:6933` là **`4.821,8168 km²`**, trong khi tổng diện tích hồ sơ hành chính là **`4.947,14 km²`**.
2. **Lớp 2 — 40 xã/phường trực thuộc (`wards.geojson`, `2.924.282 B`):** Lọc từ bộ ranh giới **OCHA COD-AB VNM** (`adm1_pcode = "VNM.011"`, phiên bản hiệu lực **`18/02/2026`**, giấy phép CC BY 3.0 IGO). Đường vòng đa giác được chuẩn hóa và khép kín mà không đơn giản hóa tọa độ để giữ độ chính xác biên. Quá trình ghép mã (`join`) đạt độ khớp tuyệt đối **40/40** với danh mục hành chính `data/sprint1/administration.json` và hồ sơ `data/communes/profiles.json`, gồm đúng **`21` phường và `19` xã**.
3. **Lớp 3 — Hệ thống đường phố & kiệt/ngõ (`roads.geojson`, `14.001.474 B`):** Lấy từ ảnh chụp **HOT OpenStreetMap `roads.parquet` (`VN411`, ngày `03/12/2026`, giấy phép ODbL 1.0)**. Từ **`31.046` đoạn đường gốc**, `scripts/hue/osm.py` cắt theo đường biên 40 xã/phường, loại bỏ **`548` đoạn nằm ngoài TP. Huế** và **`54` đối tượng dạng vùng**, giữ lại chính xác **`30.444` đoạn đường** (trong đó **`3.053` đoạn có tên** và **`27.391` đoạn không tên**). Riêng lớp kiệt/ngõ được nhận diện bằng biểu thức chính quy phân biệt dấu tiếng Việt (`(?:^|\s)(?:kiệt|ngõ|ngách|hẻm|kiet|ngach|hem)\s+\S`) để không bắt nhầm tên đường như *"Võ Văn Kiệt"* hay họ *"Ngô"*, thu được **`259` đoạn kiệt/ngõ có tên**. Tiếp đó `scripts/hue/roads.py` tính chiều dài thực từng đoạn nằm trong mỗi phường (`wardMeters`) bằng công thức mặt cầu Haversine (`R = 6.371.008,8 m`), xử lý **`679` đoạn đường chạy vắt qua ranh giới hai phường** (đoạn nằm đúng trên biên chỉ tính một lần cho phường có mã nhỏ hơn). Tổng chiều dài toàn mạng đường là **`8.906,28 km`**.
4. **Lớp 4 — Điểm dịch vụ POI (`pois.geojson`, `955.115 B`):** Lấy từ **HOT OpenStreetMap `points_of_interest.parquet` (`VN411`, ngày `03/12/2026`)**. Từ **`3.033` đối tượng gốc**, pipeline loại bỏ `20` điểm ngoài biên, `43` đối tượng dạng đường, chuyển **`34` node `"Công ty"`** sang tệp `companies.geojson` và loại `1` điểm rủi ro an toàn (`node/12622178803`), giữ lại **`2.935` POI** phủ **`38/40` xã/phường** (còn `2` xã vùng cao chưa có bản ghi POI là `Nam Đông` và `Long Quảng`). Trong `2.935` điểm này có **`1.754` POI có tên** (được vẽ ghim trên bản đồ) và **`1.181` POI thiếu tên** (vẫn giữ trong số đếm phân tích để tránh thiếu hụt cạnh tranh). Riêng ngành cà phê có **`318` tổng bản ghi**, gồm **`235` quán có tên** và **`83` quán thiếu tên**. Có **`542` POI dạng vùng** (như chợ, trường học, bệnh viện) được chuyển thành điểm bằng `representative_point()` — đảm bảo điểm đại diện luôn nằm bên trong đa giác thay vì văng ra ngoài như `centroid` với các đa giác chữ U hoặc chữ L. Cuối cùng, hệ thống gắn nhãn `establishment = true` cho **`456` cơ sở thương mại** đủ tiêu chuẩn (có tên + địa chỉ đường + mã loại thương mại, gồm `130` cà phê, `127` nhà hàng, `64` khách sạn...), `591` điểm có địa chỉ và `292` điểm có giờ mở cửa.
5. **Lớp 5 — Dân số phân bố theo phường/xã (thuộc tính trên `wards.geojson`):** Đủ **`40/40`** đơn vị hành chính. Điểm quan trọng nhất sinh viên phải hiểu rõ là TP. Huế hiện có **hai con số dân số đều là số chính thức nhưng khác phương pháp thống kê**:
   - **`1.432.986` người** (`4.947,14 km²`): tổng quy mô dân số cộng từ **40 hồ sơ sắp xếp đơn vị hành chính** theo Nghị quyết `1675/NQ-UBTVQH15` (vận hành từ `01/07/2025`), theo quy định gồm cả **dân số thường trú và dân số tạm trú quy đổi** (sinh viên, người lao động, khách lưu trú). Vì đây là bộ số liệu duy nhất có chi tiết tới từng phường/xã mới, hệ thống dùng bộ này để tô màu bản đồ 40 đơn vị.
   - **`1.190.336` người** (`4.947,11 km²`, mật độ **`240,6 người/km²`**): **dân số trung bình** cấp thành phố theo Niên giám Thống kê TP. Huế. Chênh lệch **`242.650` người** hoàn toàn do khác định nghĩa thống kê; mã nguồn (`src/features/hue/legal-subset.ts`) đã khóa cứng cờ `convertible: false` để không cho phép cộng trừ hay quy đổi hai con số này.
6. **Lớp 6 — Công ty & cơ sở kinh doanh (`companies.geojson`, `480.610 B`):** Phủ **`35/40` xã/phường** với tổng cộng **`951` bản ghi**, được tách rạch ròi thành **`772` điểm mẫu phân tích** (`sample = true`) và **`179` điểm nghi ngờ cần rà soát** (`sample = false`, `verification = "review"` — loại hoàn toàn khỏi công thức chấm điểm). Quy trình ghép hai nguồn diễn ra chặt chẽ:
   - **Nguồn Overture Places (`18/11/2026`, `CDLA-Permissive-2.0`):** `scripts/hue/businesses.py` lọc các bản ghi có nguồn `['meta', 'Overture']`, trạng thái đang mở hoặc chưa ghi đóng, độ tin cậy **`confidence >= 0.75`**, xóa sạch SĐT/Zalo/URL/spam, lọc trùng cùng tên trong vòng **`150 m`** để ra `992` ứng viên (`data/hue/places.json`). Sau đó `osm.py` loại thêm `15` bản trùng với OSM (`≤ 50 m`), `44` bản ghi phi doanh nghiệp (`NON_BUSINESS_CONFLICT`) và `1` bản trùng `≤ 150 m` còn sót, giữ lại `932` dòng (các trường hợp trùng tên cách `150–500 m` hoặc nghi vấn chi nhánh được gắn nhãn `review`; các chuỗi lớn cách nhau `> 500 m` như Điện máy XANH, Viettel Store, FPT Shop được giữ lại đầy đủ). Sau khi áp kiểm chứng `company-curation.json`: còn **`762` mẫu (gồm `29` DN xác minh VietQR/GDT)** và **`170` dòng rà soát**.
   - **Nguồn OpenStreetMap (`03/12/2026`):** Từ `34` node `"Công ty"` (17 tên chuẩn hóa), thuật toán chọn node có địa chỉ khớp đúng phường (có bảng đối chiếu tên phường/xã cũ sang mới, ví dụ `Lộc Bổn → 20131 Hưng Lộc`), đẩy các node lệch xã sang `review`. Kết quả còn **`10` mẫu (gồm `9` DN xác minh VietQR/GDT)** và **`9` dòng rà soát**.
   - **Tổng hợp cuối cùng:** `762 + 10 =` **`772` cơ sở mẫu phân tích** (trong đó `29 + 9 =` **`38` doanh nghiệp đã xác minh MST hoạt động qua VietQR/GDT**) và `170 + 9 =` **`179` điểm rà soát**.
   - **Vì sao lớp pháp nhân chính thức (`legalSubset`) có `0` dòng?** Hàm `legalSubset()` bắt buộc bản ghi phải có giấy phép công khai cho phép tái phân phối (`redistribution: true`). Trên cổng GIS TP. Huế có lớp **191 (`3.182` dòng)**, nhưng theo **Điều 26 Nghị định `194/2025/NĐ-CP`**, dữ liệu này chưa có giấy phép tái phân phối mở (`noLicence`), nên hệ thống chủ động giữ **`0` dòng pháp nhân** thay vì lấy bừa điểm OSM/Overture gán nhãn thành danh bạ doanh nghiệp.

**Bảng tóm tắt nhanh 6 lớp dữ liệu & Bối cảnh vĩ mô 2026:**

| # | Lớp dữ liệu | Tệp / Nguồn chính | Kỳ dữ liệu | Số liệu kiểm chứng |
|---|---|---|---|---|
| 1 | Địa giới TP. Huế | `city.geojson` / OCHA COD-AB | `18/02/2026` | `1` đa giác (`4.821,82 km²` vs hồ sơ `4.947,14 km²`) |
| 2 | 40 xã/phường | `wards.geojson` / OCHA COD-AB | `18/02/2026` | **`40` = `21` phường + `19` xã** (khớp 40/40 mã GSO) |
| 3 | Đường phố & kiệt | `roads.geojson` / HOT OSM | `03/12/2026` | **`30.444` đoạn** (`3.053` có tên, **`259` kiệt/ngõ**), `8.906,28 km` |
| 4 | Điểm dịch vụ POI | `pois.geojson` / HOT OSM | `03/12/2026` | **`2.935` POI** ở `38/40` ĐV (`1.754` có tên; **`318` cf / `235` có tên**) |
| 5 | Dân số phường/xã | Thuộc tính `wards.geojson` | Hồ sơ ĐVHC `2025` | **`1.432.986` người** (`40/40` ĐV); Niên giám TP `1.190.336` |
| 6 | Công ty & CSKD | `companies.geojson` / Overture + OSM | `18/11–03/12/2026` | **`951` = `772` mẫu (`38` MST) + `179` rà soát** (`35/40` ĐV) |

Ngoài 6 lớp bản đồ, tệp `src/features/hue/hue-ward-context.ts` còn cung cấp **bối cảnh vĩ mô TP. Huế ước tính năm 2026** (chỉ để tham khảo khi đọc kết quả, tuyệt đối **không** cộng vào điểm chấm mặt bằng): tăng trưởng GRDP **`+10,02%`** (quý 4 đạt **`+13,39%`**), quy mô GRDP **`101.052 tỷ đồng`**, GRDP bình quân đầu người **`~3.500 USD (+14%)`**, tổng mức bán lẻ và dịch vụ tiêu dùng **`78.702 tỷ đồng (+20,9%)`**, **`800` doanh nghiệp thành lập mới** trong 9 tháng đầu năm (vốn **`11.252 tỷ đồng`**), lực lượng lao động **`628,52 nghìn người`** (tỷ lệ qua đào tạo **`35,6%`**), khách du lịch ước đạt **`7,66 triệu lượt`** (doanh thu **`20.000 tỷ đồng`**), mẫu số doanh nghiệp hoạt động toàn TP **`~7.300` DN** (cạnh `53.751` cơ sở cá thể TĐTKT 2021 và `> 20.300` HKD thuế trực tiếp), và quy mô **Đại học Huế `53.745` sinh viên chính quy** (tuyển mới 2026–2027 gần **`16.500` sinh viên**).

---

### 1.3 Cơ chế tích hợp & bảo mật WeMap SDK trên cả 6 bản đồ

Một trong những yêu cầu bắt buộc nặng điểm nhất của đề bài là **hiển thị trực quan trên bản đồ sử dụng WeMap SDK**. Hệ thống không chỉ đáp ứng yêu cầu đó mà còn giải quyết triệt để bài toán bảo mật khóa API và độ tin cậy khi mạng gặp sự cố thông qua 4 lớp bảo vệ:

1. **Giấu hoàn toàn token ở máy chủ:** Hàm `wemapMapToken()` (`src/features/site-visit/wemap-config.ts`) chỉ đọc biến môi trường `WEMAP_MAP_TOKEN` phía server. Các trang Next.js chỉ truyền xuống trình duyệt đúng **một giá trị boolean `onlineBasemap={Boolean(wemapMapToken())}`**. Dù có mở DevTools kiểm tra mã nguồn HTML hay tab Network, không ai có thể đọc được token WeMap hay địa chỉ gốc `apis.wemap.asia`.
2. **Proxy cùng nguồn có kiểm duyệt (`/api/site-visit/wemap/[...asset]/route.ts`):** Mọi yêu cầu tải `style.json`, `sprite`, `TileJSON`, `fonts` và tile vector `.pbf` đều đi qua proxy của ứng dụng. Proxy kiểm tra danh sách trắng (allowlist), chặn mọi query string và kỹ thuật path traversal (`404`), khóa mức zoom tối đa **`z <= 14`** (tránh lạm dụng tải tile hàng loạt), đồng thời dùng hàm `rewriteStyle()` viết lại toàn bộ đường dẫn bên trong `style.json` để trỏ ngược về proxy cùng nguồn. Token chỉ được gắn vào request từ server gọi lên upstream (timeout `12 s`, `redirect: "error"`). Ngoài ra, proxy dùng bộ nhớ đệm **LRU giới hạn `512` mục / `24 MiB`** kèm gộp request trùng (`coalesceWemapAsset()`): font/sprite giữ `24h`, tile `30m`, style/TileJSON `10m`.
3. **Nạp động (Lazy Import) SDK & CSS (`hue-wemap-css.ts`, `wemap-map.ts`):** Nhóm không `import` tĩnh gói `wemap-gl-js` hay file CSS của nó vào bundle chính để giữ tốc độ tải trang nhanh. Khi WeMap được kích hoạt, hệ thống nạp động SDK, chờ `.mapboxgl-canary` đạt màu `rgb(250, 128, 114)` (tối đa `2.000 ms`) rồi mới khởi tạo bản đồ. Hàm `hueBasemapLayers()` cũng tự động loại bỏ lớp chữ gốc của WeMap để tránh **hiện tượng đè nhãn đôi** với nhãn đường/phường tiếng Việt của hệ thống.
4. **Chính sách fallback tự động thông minh (`evaluateBasemapError()`):** Hệ thống bỏ qua mã `204`, lập tức hạ cấp nếu gặp lỗi nghiêm trọng (`401/403`, lỗi `style.json`), và đối với lỗi tile mạng chập chờn thì yêu cầu đủ **3 lỗi tile liên tiếp** mới tự động chuyển sang nền dự phòng mà không làm gián đoạn thao tác.

| # | Trang & Component | Mặc định khi CÓ token (`onlineBasemap = true`) | Dự phòng khi KHÔNG có token (`false`) | Hành vi khi WeMap lỗi lúc chạy |
|---|---|---|---|---|
| 1 | `/hue` (`HueMap.tsx`) | **WeMap SDK** | MapLibre GL nền nội bộ (`local`) | Tự hạ cấp về MapLibre `local`, hiện nút thử lại |
| 2 | `/hue/atlas` (`StudyMap.tsx`) | **WeMap SDK** | MapLibre GL nền nội bộ (`local`) | Tự hạ cấp về MapLibre `local`, giữ nguyên 3D/tô màu |
| 3 | `/hue/customers` (`StudyMap.tsx`) | **WeMap SDK** | MapLibre GL (`openfreemap` → `local`) | Tự hạ cấp về MapLibre `local` |
| 4 | `/hue/compare` (`Compare.tsx`, 2 khung) | **WeMap SDK** cả 2 khung | **OpenLayers** cả 2 khung (vệ tinh/OSM) | `compareEngineReducer` chuyển khung lỗi về **OpenLayers** |
| 5 | `/hue/fieldwork` (`LeafletFieldworkMap.tsx`) | **WeMap SDK** (timeout `15 s`) | **Leaflet** (OSM / Vệ tinh / Cục bộ) | Giữ nguyên vùng nhìn (`±1` zoom cho tile `256` vs `512 px`), về **Leaflet** |
| 6 | `/hue/heritage` (`HeritageMap.tsx`) | **WeMap SDK (2D)** | MapLibre GL **Cố đô** (2D/3D + Vệ tinh Esri 3D) | Timeout `10 s`, đóng SDK và về **Cố đô** |

---

### 1.4 Luồng Trợ lý AI có căn cứ — 4 bước chống ảo giác số liệu

Trợ lý AI được đặt trong ngăn kéo nổi (`HueAiDrawer.tsx`) trên trang `/hue` và nhúng gọn ở 5 trang nghiên cứu, gọi về endpoint `/api/hue/study-ai`. Điểm khác biệt lớn nhất so với chatbot thông thường là AI **chỉ được phép diễn đạt lại sự thật**, tuyệt đối không có quyền tự nghĩ ra hay nội suy bất kỳ con số nào nhờ 4 bước kiểm soát nối tiếp:

1. **Làm sạch đầu vào, che PII và khóa định danh công bố:** Dung lượng body bị khóa tối đa `8.192 B` qua schema Zod (cắt bỏ mọi trường lạ), câu hỏi tối đa `500` ký tự, tối đa `3` phường và `3` tâm khảo sát. Cả client lẫn server đều chạy hàm `sanitizeStudyQuestion()` để tự động che email, số điện thoại, CCCD và tọa độ cá nhân thành `[location]`. Trình duyệt chỉ gửi **mã địa điểm công bố** (`node/...`, `overture/...`) — nếu có bất kỳ ghim riêng tư nào thì bỏ toàn bộ danh sách tâm để không làm lệch thứ tự A/B.
2. **Máy chủ tự đếm lại bằng chứng (`buildStudyEvidence`):** Server hoàn toàn **không tin con số do trình duyệt gửi lên**. Nó tự đọc lại ba tệp `wards.geojson`, `pois.geojson`, `companies.geojson` trên đĩa, tự đếm lại số POI, POI có tên, đối thủ cùng ngành, số cơ sở mẫu (loại `179` dòng rà soát) và chỉ tính lại tài chính khi người dùng đã tích vào ô **đồng ý (`consent = true`)**.
3. **Gọi mô hình LLM với Prompt kỷ luật cao (`systemPrompt`):** Hướng dẫn hệ thống nghiêm cấm AI bịa/nội suy số liệu, cấm dự báo doanh thu/giá thuê, cấm suy diễn số liệu vĩ mô cấp thành phố xuống cấp phường, giới hạn độ dài **`< 160` từ** và bắt buộc trả về JSON cấu trúc (`answer`, `citationIds`).
4. **4 bộ lọc cơ học sau khi AI sinh chữ (`checkStudyAnswer`) + Fallback bảng quy tắc:** Trước khi câu trả lời được phép hiện lên màn hình, server quét qua 4 bài kiểm tra bằng code thuần:
   - `empty`: câu trả lời sau khi cắt khoảng trắng không được rỗng.
   - `scope`: câu trả lời không được nhắc tên **bất kỳ phường/xã nào nằm ngoài phạm vi đang chọn**.
   - `links`: mọi đường dẫn `http(s)://` phải nằm đúng trong danh sách `evidence.citations`.
   - `numbers`: **mọi con số** bóc tách được từ văn bản phải khớp với tập `evidenceNumbers(evidence)` trong sai số `1e-6`. Chỉ cần AI tự viết lệch dù chỉ 1 con số (ví dụ `2.935` viết thành `3.000`), câu trả lời sẽ bị **vứt bỏ ngay lập tức** và thay bằng bảng quy tắc **`grounded-rules`** (`composeStudyReply()`) luôn đảm bảo chính xác 100%.

---

### 1.5 Cơ chế nút `Kịch bản` 1-click & Đồng bộ `Kịch bản tổng` xuyên 5 trang

Để giải quyết nỗi lo lớn nhất của sinh viên khi bảo vệ — thao tác chuột rối, quên tọa độ, nhập sai số tài chính hay lỡ nhịp chuyển trang — hệ thống tích hợp bộ **`DemoCaseBar`** (`src/features/hue/demo-cases/`) gọn gàng trên cả 5 trang nghiên cứu đầu tiên (`/hue`, `/hue/atlas`, `/hue/customers`, `/hue/compare`, `/hue/fieldwork`; riêng trang `/hue/heritage` để người trình bày tự xoay 3D trực tiếp).

Khi người dùng bấm nút **`Kịch bản`** rồi chọn **`Kịch bản tổng · Cà phê Huế (5 trang)`** (tệp `master-hue-cafe-market-research.json`, `page: "all"`), hàm `runMaster()` xác thực cấu trúc JSON qua `parseMasterDemoCaseJson()`, ghi toàn bộ cấu hình của cả 5 trang vào **`window.sessionStorage`** dưới khóa `hue.demo.master.v1`, phát sự kiện `CustomEvent("hue:master-demo-change")` để đồng bộ giao diện nút, và áp ngay phần cấu hình của trang hiện tại. Sau đó, hễ người trình bày bấm thanh menu chuyển sang trang kế tiếp, hook **`useMasterDemoAutoApply(page, onApply)`** trên trang đó sẽ tự động đọc `sessionStorage` và nạp đúng trạng thái đã thiết kế sẵn (chỉ chạy một lần khi trang mount nhờ cờ `appliedRef`).

> [!IMPORTANT]
> **Nguyên tắc vàng khi dùng `Kịch bản tổng`:** Vì dữ liệu đồng bộ nằm trong **`sessionStorage`**, bạn **BẮT BUỘC phải chuyển trang trong CÙNG 1 tab trình duyệt**. Nếu mở sẵn 5 tab trình duyệt riêng biệt rồi chỉ bấm `Kịch bản tổng` ở tab `/hue`, 4 tab còn lại sẽ không thể nhìn thấy khóa `hue.demo.master.v1` của tab đầu tiên!

---

## PHẦN 2: PHÂN TÍCH CHUYÊN SÂU TỪNG TRANG (ĐỦ 6/6 TRANG)

### Trang 1: `/hue` — Bản đồ Huế (`HueWorkspace.tsx`)

**Vai trò trong phễu Market Research:** Đây là màn hình mở màn, trả lời câu hỏi nền tảng của đề bài: *“TP. Huế có đủ 6 lớp dữ liệu không gian theo yêu cầu hay không, dữ liệu phân bố dày mỏng ở đâu và độ phủ thực tế đến mức nào?”*

**Cấu trúc & Luồng xử lý bên trong:** Thanh tiêu đề trên cùng (`40 px`) ghim sẵn 4 con số toàn tệp đồng bộ trực tiếp với GeoJSON (`40` phường/xã, `30.444` đoạn đường, `2.935` POI, `772` cơ sở kinh doanh mẫu), đi kèm 3 chế độ làm việc: **Bản đồ** (`map`), **Chấm vị trí** (`sites` — thả nhanh tối đa 3 ghim A/B/C kèm lớp khoảng trống) và **Khám phá Huế** (`discover`). Bên trái là thanh điều khiển gập gọn bắt đầu bằng nút **`Lớp (on/6)`**. Khi mở ra, khối **F01 Tổng quan 6 lớp** hiển thị đủ 6 công tắc, ký hiệu màu, nguồn/kỳ dữ liệu, trạng thái trung thực (`active`, `loading`, `failed`, `missing`, `hidden`, `zoom-gated` — dữ liệu thiếu luôn hiện dấu `—`, tuyệt đối không ép thành `0`) và mục mở rộng **Đối chiếu số liệu** tính động từ tệp gốc. Hai câu hỏi gây thắc mắc nhất của người chấm được giải thích ngay tại đây:
- *Vì sao bản đồ vẽ `235` quán cà phê nhưng bảng phân tích lại ghi `318`?* Vì `318` là toàn bộ bản ghi OSM có nhãn `kind = "cafe"`, trong đó có **`235` quán có tên** (được vẽ ghim) và **`83` quán thiếu tên** (ẩn ghim để tránh rác bản đồ, nhưng vẫn giữ trong phép đếm để không đánh giá thấp áp lực cạnh tranh).
- *Cơ cấu `951` bản ghi công ty là gì?* Đó là **`772` mẫu phân tích** (`10` OSM + `762` Overture; trong đó có **`38` DN đã xác minh MST VietQR/GDT** và `734` điểm tham chiếu) cộng với **`179` điểm rà soát** (`9` OSM + `170` Overture, bị loại khỏi mọi phép chấm điểm).

Để bản đồ mượt và không rối mắt ở góc nhìn rộng, `wemap-map.ts` áp dụng các **ngưỡng phóng to (zoom threshold)** chặt chẽ: nhãn phường hiện từ `z8`; mạng đường phố và ghim POI hiện từ `z12`; cụm công ty gom tròn (`radius 42 px`) xuất hiện ở `z13–z14`; nhãn POI hiện ở `z13` (nhãn phụ `z13.5`); kiệt/ngõ có tên hiện từ `z14`; ghim công ty riêng lẻ tách ra từ `z14.5`; nhãn tên đường từ `z15` và nhãn tên công ty từ `z15.5`. Ở chế độ **`3D`**, máy ảnh tự nghiêng `pitch = 52°`, `bearing = -18°`, dựng khối phường (`z7–z14.5`, cao `24–80 m` theo căn bậc hai mật độ dân số) và khối tòa nhà 3D từ `z14.5+`. Ngoài ra người dùng có thể chuyển giữa 3 kiểu hiển thị POI (**Từng điểm**, **Gom cụm** bán kính `48 px` đến `z13`, và **Bản đồ nhiệt** `radius 28` chỉ tính riêng POI đã lọc, không trộn công ty) và 4 tông nền (`light`, `dark`, `3d`, `minimal`).

Góc dưới phải bản đồ là **thanh tọa độ `HueMapReadout`** ưu tiên hiển thị theo thứ tự `điểm đang chọn` → `vị trí con trỏ` → `tâm bản đồ` với 5 chữ số thập phân (dấu chấm), hỗ trợ chuyển DD/DMS/UTM 48N và copy GeoJSON. Kéo xuống dưới bản đồ là bộ **4 thẻ phân tích (`HueAnalyticsDeck`)** và **`ScopeStats`** (tách rõ 3 phạm vi: *Toàn tệp / Sau lọc / Đơn vị đang chọn*, không bao giờ nội suy dân số theo khung nhìn): Top 12 phường theo 7 chỉ tiêu, Cơ cấu POI & Top 10 ngành KD, Ma trận bong bóng 40 phường (Mật độ dân số × POI/10k dân) và Biểu đồ Hai bờ Sông Hương & phân bố theo bán kính.

**4 kịch bản JSON dựng sẵn trên `/hue`:**
1. **`01` Toàn cảnh 6 lớp & mật độ lõi đô thị** *(khuyên dùng nếu demo lẻ)*: Mở góc nhìn 3D, bật đủ 6 lớp, gom cụm, chọn 4 phường lõi (`Thuận Hóa` đứng #1 mật độ `13.068 người/km²`, `977` POI, `189` CSKD; `Phú Xuân` đứng #1 dân số `130.247` người, `488` POI).
2. **`02` Bản đồ nhiệt cà phê & quét bán kính A/B:** Chuyển nền tối (`dark`) + heatmap, quét 1 km quanh `Mọt` (`81` cà phê, `661` POI, `111` CSKD) so với `Highlands` An Cựu (`27` cà phê — ít hơn 3 lần, `166` POI, `119` CSKD).
3. **`03` Hai bờ sông Hương & kiệt, ngõ có tên:** Lọc riêng **`259` đoạn kiệt/ngõ có tên** (`Thuận Hóa 94`, `Phú Xuân 41`); đối chiếu Bờ Nam (`1.158` POI, `353` CSKD, mật độ `9.006/km²` — gấp **`~1,8×`** Bờ Bắc `650` POI, `159` CSKD). Quét 1 km quanh Cầu Trường Tiền ghi nhận `783` POI và `103` cà phê.
4. **`04` Chấm vị trí 3 mặt bằng & khoảng trống F&B:** Vào chế độ `sites`, ngành ăn uống 1 km (`Highlands An Cựu 64,61` với `71` đối thủ > `Mọt 64,21` với `301` đối thủ > `Mr. Rado 63,95` với `26` đối thủ); đánh dấu `9` đơn vị có `0` POI ăn uống (nhấn mạnh phải kiểm chứng khoảng trống dữ liệu).

---

### Trang 2: `/hue/atlas` — Địa bàn Huế (`Atlas.tsx`)

**Vai trò trong phễu Market Research:** Thu hẹp phạm vi nghiên cứu từ **`40` phường/xã rộng gần `5.000 km²`** xuống còn **`2–3` phường lõi** đáng đầu tư thời gian đi khảo sát nhất, kèm lý do định lượng minh bạch.

**Luồng xử lý & Ngưỡng quan trọng:** Trang Atlas cho phép tô màu 40 xã/phường theo **9 chỉ tiêu** (chia 5 bậc phân vị giữ hạng `quantile`, khoảng 8 đơn vị mỗi bậc): *dân số hồ sơ* (`population`), *mật độ dân số* (`density` — mặc định), *cơ sở KD mẫu* (`companies`), *POI/km²* (`poiDensity`), *nhóm dịch vụ trội* (`sector`), *mật độ đường chính* (`streetDensity`, tự nạp đường theo nhu cầu), *mật độ kiệt/ngõ* (`alleyDensity`), *độ phủ nhóm POI* (`coverage` trên tổng `13` nhóm) và *số nhóm dịch vụ thiếu* (`gaps`). Chế độ **3D** dựng cột từng phường theo căn bậc hai giá trị chỉ tiêu đang chọn (`8–80 m`, có thanh kéo `pitch 0°–60°` và `bearing -180°–180°`) — tài liệu luôn chú thích rõ chiều cao cột chỉ thể hiện tương đối chỉ tiêu đang xem, **không phải độ cao địa hình**.

Điểm rất tinh tế của Atlas nằm ở **bộ lọc loại trừ trung thực (`applyExclusions`)**: người dùng đặt được 4 ngưỡng số tối thiểu (`population`, `density`, `poiDensity`, `coverage`). Tuy nhiên, một xã/phường đang bị thiếu dữ liệu (`null`) **không bao giờ bị ngưỡng số loại nhầm** — nó chỉ bị loại khi người dùng chủ động bật công tắc **`requireData`** (*“Loại đơn vị chưa có số liệu”*). Điều này ngăn lỗi biến một địa bàn thiếu lớp dữ liệu thành "địa bàn yếu kém nhất". Các đơn vị bị loại chuyển sang màu xám `#b8b1a2` và được liệt kê rõ từng lý do.

Atlas cũng tách biệt rõ **Phạm vi bản đồ (`scope.wards`, tối đa 3 đơn vị)** và **Shortlist có lý do (`localStorage`, tối thiểu 2 – tối đa 3 đơn vị)**: bảng so sánh 9 chỉ tiêu của Shortlist chỉ mở khóa khi có ít nhất 2 phường và **mỗi phường đều được viết lý do rõ ràng**. Ngoài ra có bảng **Hai bờ Sông Hương** (quy ước nghiên cứu 2 phường mỗi bờ: **Bờ Bắc** gồm `Phú Xuân` + `Kim Long` và **Bờ Nam** gồm `Vỹ Dạ` + `Thuận Hóa`, kèm 6 cây cầu chính) và **Thẻ Bối cảnh vĩ mô 2026** (4 cụm cơ sở ĐH Huế, số liệu kinh tế 2026, mùa vụ du lịch & lũ lụt 2025 — chỉ mang tính tham khảo).

**4 kịch bản JSON dựng sẵn trên `/hue/atlas`:**
1. **`01` Toàn cảnh 3D & mật độ dân số lõi:** Chốt Shortlist 3 phường: `Thuận Hóa` (`#1` mật độ `13.068/km²`), `Phú Xuân` (`#1` dân số `130.247`), `An Cựu` (`#3` dân số `55.305`).
2. **`02` Sàng lọc phường nội đô cho F&B** *(hay nhất khi demo lẻ)*: Áp ngưỡng `density >= 1.000 người/km²` và `coverage >= 60%` → **giữ đúng `6` phường nội đô, loại `34` đơn vị** kèm lý do. `Thuận Hóa` dẫn đầu `231` điểm KD (F&B `42,2%`), kế đến `Vỹ Dạ` `122` điểm (`42,5%`).
3. **`03` So sánh hai bờ & mật độ kiệt, ngõ:** Nạp lớp đường → mật độ đường phố hai bờ gần ngang nhau (`Thuận Hóa 20,44` vs `Phú Xuân 20,33 km/km²`), nhưng mật độ kiệt/ngõ của `Thuận Hóa` đạt **`1,50 km/km²`** (`#1` toàn TP), cao gấp **`3,5` lần** `Phú Xuân` (`0,43 km/km²`).
4. **`04` Kiểm toán khoảng trống dữ liệu:** Nền tối theo `gaps`: `Long Quảng` (`20182`) thiếu **`13/13` nhóm** (`0` POI); `A Lưới 4` (`20101`) thiếu **`10/13` nhóm** (`6` POI, `0` CSKD, cảnh báo lệch diện tích `+67,36%`).

---

### Trang 3: `/hue/customers` — Khách hàng (`Customers.tsx`)

**Vai trò trong phễu Market Research:** Đi sâu vào cấp độ vi mô quanh **2 tâm khảo sát A/B** (có thể kéo thả trực tiếp trên bản đồ ở các bán kính `0,5 / 1 / 2 / 5 km`), để phân tích cơ cấu khách hàng tiềm năng, phát hiện **khoảng trống thị trường (F06)**, chỉ đích danh **5 đối thủ gần nhất (F08)** và thu thập **khảo sát sơ cấp**.

**Luồng xử lý & Ngưỡng quan trọng:** Hệ thống phân loại POI thành **4 nguồn hoàn toàn tách rời (`sourceBucket`)** theo thứ tự ưu tiên `industry` (cùng ngành) → `lodging` (lưu trú khác khi chọn khách sạn) → `education` (nhóm giáo dục rộng gồm ĐH/CĐ/mẫu giáo/thư viện) → `heritage` (di tích/tham quan). Nhờ cơ chế này, mỗi POI chỉ được tính **đúng 1 lần**, đảm bảo tổng bảng luôn bằng chính xác 4 nguồn cộng lại (không bao giờ đếm trùng khách sạn vào cả cột cùng ngành lẫn cột lưu trú). Khi một vòng có dưới **`10` đối thủ cùng ngành** (`competitorSampleMinimum = 10`), hệ thống gắn cờ mẫu mỏng (`sparse`).

Hai tính năng mới cực mạnh của trang Khách hàng là **F06 Khoảng trống thị trường** (`market-gaps.ts`) và **F08 Top 5 đối thủ gần nhất** (`nearestCompetitors`):
- **F06 Khoảng trống thị trường:** So sánh 40 xã/phường theo hai trục *Mật độ dân số* và *Số đối thủ cùng ngành trên 10.000 dân*. Hệ thống đặt ngưỡng cứng **`thinThreshold = 3`**: bất kỳ đơn vị nào (1) thiếu lớp POI, (2) có **`0` đối thủ ghi nhận** (*nguyên tắc vàng: số 0 trên OSM KHÔNG BAO GIỜ là cơ hội!*), (3) chỉ có **`1–2` đối thủ**, hoặc (4) thiếu dân số/diện tích đều bị khóa chặt vào nhóm **`Cần xác minh` (`needs-verification`)**. Hai đường trung vị chia 4 góc phần tư chỉ được tính trên nhóm phường **đã đủ bằng chứng**. Chính nhờ chốt chặn này, ở ngành cà phê có tới **`28/40` xã/phường** được khóa vào `Cần xác minh` (kể cả những phường khá đông dân như `Hương An` `1.847/km²` nhưng `0` cà phê OSM, hay `Mỹ Thượng` `1.552/km²` nhưng chỉ có `2` quán).
- **F08 Top 5 đối thủ gần nhất:** Quét tối đa **`5`** điểm cùng ngành quanh tâm đang chọn, khử trùng theo `properties.id`, tự loại chính điểm tâm (`distKm < 0,005 km = 5 m`), sắp xếp tăng dần theo **đường chim bay**, ghi rõ nguồn và ngày ảnh chụp (`03/12/2026`). Điểm thiếu tên được ghi rõ `Địa điểm chưa đặt tên` thay vì bịa tên. Khi người dùng bấm vào một dòng, bản đồ tự bật chế độ `points` và bay thẳng tới đúng vị trí ở `zoom = 16`.

Ngoài ra, trang tích hợp **Isochrone `5/10/15` phút** (`valhalla-hue.ts`: ô tô `24 km/h`, xe đạp `12 km/h`, đi bộ `4,5 km/h`; có fallback đường vòng hệ số `1,25` khi không bật Valhalla) và ngăn **Khảo sát sơ cấp (`PrimarySurveyPanel.tsx`)**. Ngăn này chỉ lưu cục bộ (`localStorage`) khi người dùng bật `consent`, tách bạch **3 tab độc lập không cộng chéo**: (1) *Khảo sát khách* (bộ 4 câu chuẩn phỏng vấn dưới 60 giây, **zero PII** — không thu tên, SĐT, email, GPS cá nhân), (2) *Giá đối thủ* (menu tại quán & hồ sơ định vị), (3) *Đếm lưu lượng* (bắt buộc nhập thời lượng phút `> 0` để quy ra `lượt/giờ`, không đồng nhất với đơn hàng). Kế hoạch mẫu chuẩn là **`2 điểm × 2 loại ngày × 3 khung giờ × 5 phiếu = 60 phiếu`** (`30` phiếu/điểm), có ngưỡng tối thiểu hiển thị `5` phiếu và tính năng **Xuất/Nhập JSON** có bước xem trước xung đột (mặc định giữ bản cũ `keep_existing`).

**4 kịch bản JSON dựng sẵn trên `/hue/customers`:**
1. **`01` So sánh A/B lõi trung tâm & top 5 đối thủ:** Vòng `500 m`, `A` Thuận Hóa (`152` POI, `41` cà phê; 5 quán gần nhất: **`Hanok Cafe 15 m`**, `Machine Café 44 m`, `Tiệm Kiết 88 m`, `OLD MONEY 103 m`, `Gạo Coffee 128 m`) vs `B` Phú Xuân (`78` POI, `18` cà phê).
2. **`02` Khoảng trống thị trường F06 (Nhà hàng)** *(rất hay khi demo lẻ để chứng minh hệ thống đa ngành)*: Trung vị `1.183/km²` & `2,12` nhà hàng/10k dân → phát hiện đúng **`4` phường cơ hội** (`An Cựu 11 quán`, `Mỹ Thượng`, `Thuận An`, `Hóa Châu`).
3. **`03` Khách sạn & chống đếm trùng lưu trú:** Tại `1 km`, `A` Thuận Hóa = `101` khách sạn + `46` lưu trú khác = `147` (không trùng); `B` Phú Xuân là phường cơ hội duy nhất (`0,31/10k`).
4. **`04` Kiểm toán dữ liệu thưa & nhóm Cần xác minh:** Phơi bày `28/40` đơn vị cà phê bị khóa `Cần xác minh`; vòng `2 km` ở Thuận An chỉ có `3` quán không tên (`sparse`).

---

### Trang 4: `/hue/compare` — Mặt bằng (`Compare.tsx` — TRỌNG TÂM QUYẾT ĐỊNH)

**Vai trò trong phễu Market Research:** Đây là "trái tim" của toàn bộ hệ thống và là nơi ghi điểm cao nhất cho môn **Thương mại điện tử (`INT3506E`)**. Trang này giải quyết trọn vẹn 3 bài toán: chấm điểm và kiểm chứng độ nhạy giữa 2–3 ứng viên (`A/B/C`), mô phỏng tác động **bán hàng đa kênh O2O + cú sốc ngập lụt Huế** lên dòng tiền 24 tháng, và đóng gói thành **báo cáo PDF 1 trang A4** cho người ra quyết định.

#### 2.4.1 Công thức chấm điểm GIS (`hue-site-score.v2`) & Bài toán tính tay điểm C (`Lam Cafè`)

Mỗi điểm ứng viên được đánh giá trên 3 trụ dữ liệu thô trong cùng bán kính `radiusKm`:
- **Trụ Cầu (`demandRaw = proxy + companies`):** Hệ thống phủ một **lưới `25×25` (`489` điểm mẫu)** bên trong vòng tròn để tính tỷ trọng diện tích giao cắt với từng phường (`share_w`), rồi suy ra dân số trong vòng tròn `proxy = Σ(share_w × mật độ phường) × πr²` (tự động cho `0` ở phần văng ra ngoài biên TP. Huế). Cộng thêm số cơ sở KD mẫu (`772` điểm sạch, đã bỏ `179` dòng rà soát).
- **Trụ Cạnh tranh (`competitionRaw`, đảo dấu — ít đối thủ điểm cao):** Số POI cùng ngành trong vòng tròn (đã khử trùng; ghim tự do **không tự loại điểm gần nhất**).
- **Trụ Tiếp cận (`accessRaw = main + local`):** Số đoạn đường chính (`motorway`→`tertiary`) và đường nội bộ (`residential`/`alley`) nằm trong vòng tròn.

Sau đó, mỗi trụ được đổi sang **thang bách phân vị `0–100` (midrank)** bằng cách so sánh với tập **38 phường đại diện** (mỗi phường có POI chọn 1 điểm đại diện gần tâm POI nhất; ở bán kính `250 m` còn **36 phường** vì 2 phường không có đường trong vòng). Trọng số mặc định của ngành cà phê/nhà hàng/trường học/du lịch là **`40 / 35 / 25`** (khách sạn là **`35 / 40 / 25`**):

$$\text{Điểm tổng} = \frac{w_{\text{Cầu}} \cdot P_{\text{Cầu}} + w_{\text{Cạnh tranh}} \cdot P_{\text{Cạnh tranh}} + w_{\text{Tiếp cận}} \cdot P_{\text{Tiếp cận}}}{100}$$

**Ví dụ tính tay từng bước cho Điểm C — `Lam Cafè` (`100 Nguyễn Huệ`) ở bán kính `500 m`:**
- Trụ Cầu đạt bách phân vị **`97,37%`** (dân số vòng `10.169` người + `37` CSKD) → `97,37 × 0,40 =` **`38,95` điểm**.
- Trụ Cạnh tranh đạt bách phân vị **`5,26%`** (có `14` quán cà phê, thấp hơn nhiều so với `41–43` quán ở A và B nhưng vẫn rất đông so với trung bình TP) → `5,26 × 0,35 =` **`1,84` điểm**.
- Trụ Tiếp cận đạt bách phân vị **`84,21%`** (`1` trục chính + `56` đường nội bộ) → `84,21 × 0,25 =` **`21,05` điểm**.
- **Tổng điểm (tính trên số chưa làm tròn):** `38,9474 + 1,8421 + 21,0526 =` **`61,84` điểm** (dẫn đầu!).

Hệ thống còn cung cấp thêm **2 bản xem trước P1.3** (không ghi đè điểm `v2`): **`v3-norm-preview`** chuẩn hóa riêng bách phân vị dân số và cơ sở KD (`70/30`, `50/50`, `30/70`) để số dân hàng chục nghìn không lấn át số công ty; và **`dasymetric-pop.v1-preview`** dồn dân số từng phường về các ô có đường lớn (`2.0`), đường nhỏ (`1.0`) và POI (`1.5`) thay vì giả định dân cư trải đều khắp phường.

#### 2.4.2 Thuật toán chống méo "vách đá cạnh tranh `0 → 1`" (`v3-smoothed`)

Ở phiên bản `v2` cũ, khi chạy tìm **Top 5 toàn thành phố**, các điểm vùng ven bị thiếu dữ liệu OSM (`0` quán cà phê) nhận điểm cạnh tranh rất cao (`65,79%`). Chỉ cần có `1` quán đầu tiên (`0 → 1`), điểm cạnh tranh rơi thẳng xuống `22,37%` — làm tụt **`−15,20` điểm tổng** ở `500 m` (và **`−12,89`** điểm ở `1 km`). Hậu quả là **10/10 điểm Top 5 toàn TP** ở `v2` rơi vào chùa chiền, tạp hóa, trường học vùng ven (`P.K Home` `85,92`).

Để khắc phục triệt để, **`hue-top-ranking.v3-smoothed`** áp dụng công thức **làm trơn Bayes thận trọng** (`k = 5`, trần `prior ≤ 20%`):

$$w = \frac{n}{n + 5}, \quad P_{\text{mới}} = w \cdot P_{\text{gốc}} + (1 - w) \cdot \min(P_{\text{gốc}}, 20\%)$$

Nhờ công thức này, khi chuyển từ `0 → 1` quán, điểm tổng chỉ đổi **`+0,14` điểm** ở `500 m` (và `+0,75` ở `1 km`) thay vì rơi thẳng đứng `-15,20` điểm! Đồng thời thuật toán phân loại 3 hạng bằng chứng (`high`: `n ≥ 10` & `mẫu ≥ 15`; `medium`; `low`: `n < 5` hoặc `mẫu < 10`). Top 5 chính chỉ lấy từ nhóm **`high`** (5/5 quán thật), còn toàn bộ các điểm bằng chứng mỏng (`308` điểm ở `500 m`, `227` ở `1 km`) bị tách riêng sang danh sách **`lowEvidenceSites`**.

#### 2.4.3 Bảng so sánh Case Study A / B / C qua 4 bán kính (`cafe`, `40/35/25`, HEAD `8b9b153`)

| Bán kính (Ref) | A — Mọt *(Kiệt 64 NCT)* | B — Highlands *(38 Lê Lợi)* | C — Lam Cafè *(100 Nguyễn Huệ)* | Dẫn đầu & Biên chênh |
|---|---|---|---|---|
| **250 m** (`36`) | **`57,15`** (`94,4 / 2,8 / 73,6` · `14` cf · `10` co) | `51,32` (`97,2 / 2,8 / 45,8` · `11` cf · `8` co) | `56,18` (`97,2 / 2,8 / 65,3` · `5` cf · `14` co) | **A** (`+0,97` so với C) |
| **500 m** (`38`) | `59,87` (`94,7 / 2,6 / 84,2` · `41` cf · `36` co) | `53,29` (`94,7 / 2,6 / 57,9` · `43` cf · `26` co) | **`61,84`** (`97,4 / 5,3 / 84,2` · `14` cf · `37` co) | **C** (`+1,97` vs A; `+8,55` vs B) |
| **750 m** (`38`) | `62,50` (`94,7 / 2,6 / 94,7` · `59` cf · `63` co) | `59,28` (`94,7 / 0,0 / 85,5` · `79` cf · `71` co) | **`63,88`** (`94,7 / 6,6 / 94,7` · `37` cf · `81` co) | **C** (`+1,38` so với A) |
| **1 km** (`38`) | **`63,16`** (`94,7 / 2,6 / 97,4` · `81` cf · `111` co) | `62,70` (`94,7 / 1,3 / 97,4` · `100` cf · `115` co) | `62,50` (`94,7 / 2,6 / 94,7` · `73` cf · `122` co) | **A** (biên 3 điểm **`0,66 < 1,0`**) |

Điều làm kết quả này đặc biệt thuyết phục là **ma trận độ nhạy 4 bán kính × 5 bộ trọng số = `20` cấu hình**: **C (`Lam Cafè`) thắng `10/20`**, **A (`Mọt`) thắng `9/20`** (`+1` hòa ở `250 m`) và **B (`Highlands`) thắng `0/20`**. Ở `500 m`, C thắng tuyệt đối `8/8` bộ trọng số nhờ cạnh tranh thấp hơn gần 3 lần (`14` vs `41–43`). Nhưng khi mở rộng lên **`1 km`**, vòng tròn của C lấn sâu vào lõi cạnh tranh (`73` quán), làm hai trụ Cầu và Cạnh tranh hòa nhau với A; A đảo lên dẫn đầu nhờ nhỉnh hơn về Tiếp cận (`97,4` vs `94,7`). Đúng lúc này, **F02 Top 3 & giải thích lựa chọn** tự động bật cảnh báo đỏ: *3 ứng viên chỉ cách nhau **`0,66` điểm (`< 1,0` điểm)** — biên quá hẹp, tuyệt đối không chốt chỉ bằng điểm GIS*. Ngoài ra ở `1 km`, vòng tròn của A và B **chồng lấn tới `66,4%`** (chỉ cách nhau `0,53 km`), còn A và C chỉ chồng `14,9%`.

#### 2.4.4 Bài toán tính tay Tài chính Đa kênh O2O (`F07`), Lũ lụt (`F09`) & Dòng tiền 24 tháng — Điểm C (`Lam Cafè`)

Đây là điểm sáng lớn nhất kết nối **nghiên cứu thị trường với Thương mại điện tử (`INT3506E`)**. Giả định nền cho **Điểm C (`Lam Cafè`)** trong `Master Case` (neo giá ly và khung thuê vào bằng chứng P1.2): tiền thuê **`18.000.000 đ`**, lương `25.000.000 đ`, điện nước `3.000.000 đ`, vận hành khác `2.000.000 đ` → **tổng định phí `48.000.000 đ/tháng`**; vốn đầu tư ban đầu (`fitOut`) **`300.000.000 đ`**; giá bán trung bình **`35.000 đ/ly`**; biến phí nguyên liệu gốc **`12.000 đ/ly`**; sản lượng **`100` ly/ngày**; công suất tối đa **`130` ly/ngày**; mở **`30` ngày/tháng**.

$$\text{Biên TB} = \text{Giá} - \text{Biến phí} - s_{\text{online}} \cdot (\text{Giá} \times \text{Phí sàn} + \text{Đóng gói})$$

- **Kịch bản 1 — Bán tại chỗ `0%` online (`dine_in`):** Doanh thu = `100 × 30 × 35.000` = **`105.000.000 đ`**. Biên lãi mỗi ly = `35.000 − 12.000` = **`23.000 đ`**. Lãi vận hành tháng = `3.000 × 23.000 − 48.000.000` = **`+21.000.000 đ`**. Điểm hòa vốn = `ceil(48.000.000 / (23.000 × 30))` = **`70` ly/ngày**. Hoàn vốn đơn giản = `300 / 21` = **`14,3` tháng**. Nếu cộng phẳng 24 tháng (`−300 + 24 × 21`), lãi lũy kế đạt **`+204.000.000 đ`**; còn nếu bật kịch bản **động** *(ramp-up `[0.4, 0.7, 1.0]` trong 3 tháng đầu + mùa vụ 12 tháng + `7` ngày lũ/năm)*, cuối tháng 24 còn **`+117.750.000 đ`**, chạm đáy **`−321.780.000 đ`** ở tháng 1 (nghĩa là chủ quán cần chuẩn bị thêm **`21,78 triệu`** vốn lưu động dự phòng ngoài `300 triệu` đầu tư!).
- **Kịch bản 2 — Bán đa kênh `30%` online (`hybrid`, phí sàn `25%` = `8.750 đ` + đóng gói `3.000 đ` = `11.750 đ/đơn online`):** Doanh thu vẫn giữ nguyên **`105.000.000 đ`** (`2.100` ly tại chỗ + `900` ly online), nhưng mỗi tháng bị trừ **`7.875.000 đ`** phí sàn và **`2.700.000 đ`** bao bì (tổng `10.575.000 đ`). Biên bình quân tụt từ `23.000 đ` xuống `35.000 − 12.000 − 0,3 × 11.750` = **`19.475 đ/ly`**. Lãi vận hành **bị cắt một nửa**, chỉ còn **`+10.425.000 đ/tháng`**! Hòa vốn tăng từ `70` lên **`83` ly/ngày**; thời gian hoàn vốn kéo dài gấp đôi lên **`28,8` tháng**. Tiền thuê trần tối đa để hòa vốn (`target = 0`) là `28.425.000 đ`.
- **Kịch bản 3 — `30%` online + `7` ngày ngập lụt Huế (`30 → 23` ngày mở cửa, tiền thuê `18 tr` & định phí `48 tr` KHÔNG ĐỔI):** Doanh thu tụt từ `105 tr` xuống `100 × 23 × 35.000` = **`80.500.000 đ`** (`2.300` ly, gồm `690` ly online bị trừ `6.037.500 đ` phí sàn + `2.070.000 đ` bao bì). Lãi vận hành đảo chiều sang **lỗ `−3.207.500 đ/tháng`** (`2.300 × 19.475 − 48.000.000`), và điểm hòa vốn vọt lên **`108` ly/ngày** (áp sát trần công suất `130` ly/ngày)!

*(Đối chiếu thêm trong Master Case: Điểm **A `Mọt`** thuê `12 tr`, định phí `42 tr`, `90` ly/ngày → hòa vốn `61` ly, lãi `+20,1 tr`, hoàn vốn `14,9` tháng; Điểm **B `Highlands`** thuê `28 tr`, định phí `58 tr`, `105` ly/ngày → hòa vốn `85` ly, lãi `+14,45 tr`, hoàn vốn `20,8` tháng.)*

#### 2.4.5 Sáu thẻ luồng nghiên cứu (`TC1–TC6`) & Báo cáo PDF 1 trang A4 (`F10`)

Phía dưới bảng so sánh là 6 thẻ chuẩn quy trình Market Research: **`ResearchBriefCard`** (TC1 — khóa đề cương, tự vô hiệu kết luận cũ khi lệch phạm vi), **`ExecutiveSummaryCard`** (TC1/TC2 — tóm tắt 30 giây & 6 câu hỏi chung, khóa `canDeclareRentReady: false`), **`EvidenceDrawer`** (TC2 — bảng căn cứ 4 phía, tách 4 tầng *Công bố / Quan sát / Giả định / Tính toán*), **`MarketDepthPanel`** (TC3 — mô hình `TAM / SAM / SOM` chặn lỗi `SAM > TAM` + kiểm tra công suất), **`VerificationPanel`** (TC4/TC5 — giữ **3 trục độc lập** *GIS / Bằng chứng / Vận hành* kèm 5 mục kiểm tra *hiện diện, giá, thuê, lối vào/ngập, pháp lý*, không gộp thành % tin cậy tự bịa), và **`DecisionHistoryPanel`** (TC6 — chụp snapshot trước/sau, diff thay đổi, phân loại *Giữ / Hoãn / Loại*).

Cuối cùng, hộp thoại **`Tải PDF`** cung cấp tùy chọn **`Bản tóm tắt 1 trang A4` (`F10`, `export-pdf.ts`)** dùng `pdf-lib` + `fontkit` nhúng font **BeVietnamPro** (đầy đủ dấu tiếng Việt), cố định đúng **1 trang với 6 dải**: Header → Câu hỏi & Phạm vi → Top 3 ứng viên → Hòa vốn *(tự ẩn toàn bộ khi tắt `includeFinance` — mặc định luôn là **`false`** để bảo mật tài chính)* → Rủi ro chính & Hành động kế tiếp → Footer bảo mật (không rò ghi chú riêng, nháp thực địa, SĐT, ảnh local hay lịch sử AI).

**4 kịch bản JSON dựng sẵn trên `/hue/compare`:** `01` *Case study A/B/C 500 m & Top 3* (`C 61,84 > A 59,87 > B 53,29`), `02` *Độ nhạy 1 km, đảo hạng (< 1 điểm) & Radar/Giao vùng* (`A 63,16`, chồng lấn `66,4%`), `03` *Tài chính đa kênh (F03/F04/F07), Lũ lụt 30 → 23 ngày (F09) & Dòng tiền 24 tháng* *(ăn điểm TMĐT cao nhất!)*, `04` *Cảnh báo mẫu mỏng & PDF 1 trang A4* (`Cà phê Chân Cầu` `70,07` nhưng chỉ có `1` quán cà phê OSM `< 10`).

---

### Trang 5: `/hue/fieldwork` — Thực địa (`Fieldwork.tsx`)

**Vai trò trong phễu Market Research:** Chuyển kết luận từ bản đồ sang **kế hoạch đi thực địa thực tế**: đo lại vùng khách đi bộ thật mà không bị sông Hương đánh lừa, rà soát hành lang đầu cầu, dịch ghim theo mét về đúng mặt tiền và ghi chép 6 mục kiểm tra tại chỗ.

**Luồng xử lý & Ngưỡng quan trọng:** Điểm nổi bật nhất là **F05 Vùng phục vụ đi bộ `5 / 10 / 15` phút** (`local-walking-isochrone.ts`). Thay vì phụ thuộc vào container Valhalla đắt đỏ bên ngoài, hệ thống tự cắt đồ thị đường cục bộ từ `roads.geojson`, loại các đường cấm đi bộ (`motorway`, `construction`), gắn điểm xuất phát vào cạnh đường gần nhất (`≤ 250 m`), giả định tốc độ **`4,5 km/h` (`75 m/phút`)** tương ứng `375 / 750 / 1.125 m`, chạy thuật toán **Dijkstra** rồi vẽ vùng hành lang mượt bằng **Marching Squares** (`buffer 45 m`, ô `18 m`). Mỗi đối thủ, trường học hay cơ sở kinh doanh chỉ được đếm vào **vành trong cùng duy nhất (`innermostRingIndex`)** nên tuyệt đối không cộng trùng. Nếu thiếu lớp đường, hệ thống tự fallback về vòng tròn mét và thông báo rõ giới hạn.

Kết quả thực tế đã chứng minh cực rõ **hiệu ứng rào cản sông Hương**:
- **Bờ Nam (`Lam Cafè`, 100 Nguyễn Huệ):** đi bộ `≤ 15` phút phủ **`67` cà phê · `4` trường · `115` CSKD** *(so với `92` quán nếu vẽ vòng tròn thẳng)*.
- **Bờ Bắc (`Highlands`, đầu bắc Cầu Trường Tiền):** đi bộ `≤ 15` phút chỉ phủ **`64` cà phê · `2` trường · `57` CSKD** *(so với `107` quán nếu vẽ vòng tròn thẳng — chênh lệch hơn `40%` vì sông Hương và tường thành nội chắn đường đi bộ!)*.

Bên cạnh F05, công cụ **quét hành lang đầu cầu `250 m`** (`fieldwork-corridor.ts`) chỉ ra đầu Nam **Cầu Trường Tiền** (`Thuận Hóa`, nhịp `0,52 km`) có **`48` POI (`27` có tên)** — gấp đôi đầu Bắc (`Phú Xuân`, `24` POI / `17` có tên); **Cầu Nguyễn Hoàng** (`0,55 km`) nối trực tiếp `Kiệt 254` và `Kiệt 257 Bùi Thị Xuân` (lưu ý nhãn kiệt không nói được tải trọng xe tải); còn `Cầu Bạch Hổ` báo minh bạch chưa có hình học mạng đường. Người dùng có thể dịch ghim theo **`5 / 10 / 25 m`** bốn hướng (tính trên ellipsoid WGS84), tự động đổi qua lại **`WGS84 ↔ UTM 48N` (`proj4`, `EPSG:32648`)** — ví dụ `Lam Cafè` dịch `+10 m Bắc, +25 m Đông` (`+27 m`) sang `16.4582759, 107.5912239`.

Mỗi bản kế hoạch lưu tối đa **`6` điểm dừng** trong `localStorage` với **phiếu kiểm tra 6 mục** (*lối vào, chỗ đỗ xe, khung giờ giao hàng, mặt tiền m, lưu lượng 3 buổi, ghi chú*; kèm *ngày khảo sát, hướng tiếp cận, tình trạng ngập* khi nhận từ `/hue/compare`). Về **bảo mật định tuyến**: mặc định `consent = false` (chỉ đo đường thẳng offline trên thiết bị, ví dụ Cầu Trường Tiền → `Lam Cafè` **`1,22 km`**). API `/api/hue/route` **chỉ chấp nhận `OSM ID` công bố** sau khi bật đồng ý; mọi ghim tự đặt (`custom:...`) bị chặn hoàn toàn. Khi xuất **CSV (23 cột, chống formula-injection) / GeoJSON**, hệ thống đồng bộ tọa độ đã dịch và **tuyệt đối không xuất** tiền thuê, `fitOut`, lương, điểm GIS hay ảnh local.

**4 kịch bản JSON dựng sẵn trên `/hue/fieldwork`:** `01` *Vùng đi bộ F05 Bờ Nam vs Bờ Bắc* *(dễ hiểu nhất)*, `02` *Hành lang Cầu Trường Tiền `250 m` hai đầu cầu*, `03` *Kiệt Cầu Nguyễn Hoàng, phiếu khảo sát & CSV/GeoJSON*, `04` *Tinh chỉnh ghim WGS84/UTM 48N & ranh giới định tuyến*.

---

### Trang 6: `/hue/heritage` — Bản sắc Huế (`Heritage.tsx`, `HeritageMap.tsx`)

**Vai trò trong phễu Market Research:** Đưa **bối cảnh văn hóa di sản, mùa vụ Festival và lịch sử ngập lụt đặc thù Huế** thành đầu vào định lượng cho mô hình kinh doanh, đồng thời mang lại **phút kết màn ấn tượng thị giác nhất** của buổi demo.

Trang hỗ trợ **3 nguồn bản đồ**: **`WeMap · 2D`** (mặc định khi có token), **`Cố đô` (MapLibre 3D)** tông giấy cổ Huế, và **`Vệ tinh` (Esri World Imagery 3D)** kết hợp **4 mô hình kiến trúc 3D WebGL dựng thủ công (`HeritageLandmarkLayer`, chi tiết cao từ `zoom ≥ 16`)**: **`Ngọ Môn`** (`58×28×19 m`), **`Kỳ Đài`** (`24×24×55 m`), **`Cầu Trường Tiền`** (`403×8×6 m`) và **`Trường THPT Chuyên Quốc Học – Huế`** (`64×46×14 m`, `way/695775622`, `12 Lê Lợi`). Danh mục gồm đủ **21 di sản thuộc 5 nhóm** (mở đầu 6 điểm trung tâm: 4 Kinh thành + Cầu Trường Tiền + Chợ Đông Ba; mở rộng đủ 4 Kinh thành, 5 Sông Hương & phố Huế [có Quốc Học Huế], 5 Chùa/nhà thờ, 4 Lăng tẩm, 3 Cảnh quan).

Ngăn **`HeritageTools`** gồm 5 mục, nổi bật nhất là **Lịch Festival Huế 2026** (5 sự kiện theo KH `500/KH-UBND` & Sở VHTTDL: Khai mạc `25/04`, Hoàng Cung Huyễn Dạ `25–28/04`, Tuần lễ nghệ thuật `13–18/06`, Tuần lễ Áo dài trước Quốc Học `03/07` & Phước Tích `11/07`) và **Dữ liệu lũ lịch sử (`FLOOD_RISK_NOTES`)**: trận lũ **`10/2025`** tại trạm Kim Long đạt đỉnh **`5,05 m`** (`27/10/2025`, cao thứ 2 lịch sử sau 1999 `5,81 m`), đỉnh 2 **`4,93 m`** (`29/10/2025`), mưa `> 1.300 mm` làm ngập `32` phường/xã; trận lũ **`11/2023`** đạt **`4,34 m`** (`15/11/2023`). Đặc biệt, ngay bên dưới bảng lũ có widget **Mô phỏng kịch bản mưa lũ** (mặc định **`floodDays = 7`**, `30 → 23` ngày): bấm **"Mở kịch bản trong Tài chính so sánh"** sẽ chuyển thẳng sang **`/hue/compare?tab=finance&floodDays=7`**, tự động kích hoạt tab Tài chính và chạy hàm `applyFloodDisruption` (F09) ngay trước mắt hội đồng!

*(Ghi chú: Trang `/hue/heritage` cố tình không gắn nút `Kịch bản` để người trình bày chủ động xoay 3D Vệ tinh tự nhiên và gây ấn tượng trực tiếp.)*

---

## PHẦN 3: CẨM NANG CHUYÊN SÂU NHỮNG ĐIỀU CẦN NHỚ ĐỂ LIVE DEMO THÀNH CÔNG

### 3.1 Checklist chuẩn bị 10 phút trước khi bước lên sân khấu

Một buổi demo mượt mà thường được quyết định từ **10 phút chuẩn bị** chứ không phải ở lúc đứng trên bục. Trước khi đến lượt Nhóm 5, người điều khiển máy tính hãy kiểm tra lần lượt đủ 6 mục sau:

1. **Ưu tiên chạy bản local `http://localhost:3000/hue` làm Phương án A** (đã có token WeMap thật trong `.env`), thay vì phụ thuộc hoàn toàn vào mạng Wi-Fi hội trường hay đường hầm Cloudflare (tránh tuyệt đối sự cố lỗi `1033`). Đường link online chỉ để làm Phương án B dự phòng.
2. **Chỉ mở ĐÚNG 1 tab trình duyệt duy nhất** để dùng cho toàn bộ màn Live Demo, tắt hết các tab mạng xã hội, thông báo Zalo/Messenger và đặt độ phân giải `1366×768` hoặc `1440×900` ở mức **zoom `100%`**.
3. **Bấm kiểm tra trước nút `Kịch bản` → `Kịch bản tổng · Cà phê Huế (5 trang)`** rồi chuyển thử qua lại `/hue → /hue/atlas → /hue/customers → /hue/compare → /hue/fieldwork` để chắc chắn cache trình duyệt đã nóng, ảnh tile WeMap tải nhanh và mọi lớp GeoJSON không bị lag lần đầu.
4. **Chuẩn bị sẵn 1 bản PDF 1 trang A4 (`F10`) xuất từ điểm C (`Lam Cafè`)** lưu ngay ngoài Desktop hoặc mở sẵn ở một cửa sổ PDF viewer riêng — đề phòng khi trình diễn máy chiếu chậm hoặc mạng đứt không kịp xuất file.
5. **Quay sẵn 1 video quay màn hình dài 90 giây (Full HD)** chạy đúng mạch 6 trang trên để làm phương án bảo hiểm cuối cùng nếu máy chiếu gặp sự cố WebGL.
6. **Ghim sẵn đường dẫn thư mục `docs/demo-cases/`** ở Desktop phòng trường hợp thầy yêu cầu thử một tình huống bất ngờ (ngành Nhà hàng, Khách sạn hoặc kiểm toán xã vùng cao A Lưới).

---

### 3.2 Kịch bản Live Demo 6 phút — Chi tiết từng bước & Lời thoại toàn văn

Nguyên tắc vàng của phần Live Demo là **đi đúng 1 đường thẳng duy nhất qua 6 trang trong cùng 1 tab trình duyệt**, không nhảy ngược lại trang cũ, không gõ tay tọa độ và không dừng lại đọc các dòng chú thích nhỏ trên giao diện.

#### Bước 1 (`0:00 – 1:00`) · Trang `/hue` — Mở màn 6 lớp trên WeMap 3D
- **Thao tác chuột:**
  1. Đang ở `http://localhost:3000/hue`, chỉ con trỏ vào chấm xanh **`● WeMap`**.
  2. Bấm nút **`Kịch bản`** → bấm chọn ô **`Kịch bản tổng · Cà phê Huế`** (1 cú bấm nạp đồng bộ cả 5 trang).
  3. Bấm nút **`Lớp (6/6)`** ở góc trái bản đồ, lướt chuột qua danh sách 6 lớp, tắt rồi bật nhanh lớp *Đường phố* hoặc *Cơ sở kinh doanh* để chứng minh tương tác thời gian thực. Bấm mở nhanh dòng *Đối chiếu số liệu*.
- **Lời thoại mẫu (nói tự nhiên):**
  > *"Thưa thầy và các bạn, đây là bản đồ TP. Huế chạy mặc định trên **WeMap SDK** qua proxy máy chủ để bảo vệ API token. Để toàn bộ buổi demo đi trên một câu chuyện thống nhất là mở một quán cà phê học tập đa kênh tại lõi Huế, em bấm đúng 1 nút **Kịch bản tổng**. Ở bảng **Lớp (6/6)**, hệ thống hiển thị đủ 6 lớp dữ liệu theo yêu cầu đề bài trên 40 phường/xã: địa giới thành phố, 40 xã/phường, 30.444 đoạn đường (có 259 kiệt/ngõ), 2.935 POI, dân số hồ sơ và 772 cơ sở kinh doanh mẫu đã loại bỏ 179 điểm nghi ngờ. Các con số này đều tính động trực tiếp từ dữ liệu gốc."*
- **Con số phải bật ra miệng:** `WeMap SDK`, `40` phường/xã, `30.444` đường, `2.935` POI, `772` mẫu sạch (`38` MST) trong `951` bản ghi.

#### Bước 2 (`1:00 – 1:45`) · Trang `/hue/atlas` — Thu hẹp phễu về 3 phường lõi
- **Thao tác chuột:**
  1. Bấm menu trên cùng chuyển sang **`Địa bàn Huế`** (`/hue/atlas`) trong cùng 1 tab. (Dữ liệu 3D mật độ + Shortlist 3 phường tự động xuất hiện).
  2. Nghiêng nhẹ bản đồ 3D nếu cần, sau đó cuộn xuống chỉ nhanh vào **3 thẻ Shortlist** (`Thuận Hóa`, `Phú Xuân`, `An Cựu`) và bảng đối chiếu Hai bờ sông Hương.
- **Lời thoại mẫu:**
  > *"Bước đầu tiên của nghiên cứu thị trường là thu hẹp phễu, bởi không ai có thể đi khảo sát thủ công hết gần 5.000 km². Trang Địa bàn Huế tự động tô màu và dựng cột 3D theo mật độ dân số để chốt Shortlist 3 phường lõi kèm lý do định lượng: **Thuận Hóa** đứng số 1 mật độ với hơn **13.068 người/km²** và 977 POI; **Phú Xuân** đứng số 1 tổng dân số với **130.247 người**; và **An Cựu** đứng số 3 dân số, ngay sát cụm các trường Đại học Huế."*
- **Con số phải bật ra miệng:** `Thuận Hóa` `13.068/km²`, `Phú Xuân` `130.247` dân, `An Cựu` `55.305` dân.

#### Bước 3 (`1:45 – 2:45`) · Trang `/hue/customers` — Đối thủ sát vách & Chốt chặn `F06`
- **Thao tác chuột:**
  1. Bấm menu sang **`Khách hàng`** (`/hue/customers`).
  2. Chỉ bảng đối chiếu hai tâm **A (`Thuận Hóa`)** và **B (`Phú Xuân`)**.
  3. Cuộn tới khối **F08 · Top 5 đối thủ gần nhất** và bấm vào dòng **`Hanok Cafe (15 m)`** để bản đồ tự phóng tới đúng vị trí ở `zoom 16`.
  4. Cuộn xuống **F06 · Khoảng trống thị trường**, chỉ vào cột nhóm **`Cần xác minh` (`28/40` đơn vị)**.
- **Lời thoại mẫu:**
  > *"Sau khi chọn phường lõi, chúng em đối chiếu hai tâm khảo sát trong bán kính 500 m. Ở tâm A thuộc Thuận Hóa có tới **41 quán cà phê** trong 152 POI theo dõi. Hệ thống liệt kê đích danh **5 đối thủ sát vách** — em bấm vào **Hanok Cafe cách 15 m** thì bản đồ tự bay tới tận cửa quán để nhóm đi khảo sát menu thực tế. Quan trọng hơn cả là ma trận **Khoảng trống thị trường F06**: có tới **28/40 xã/phường** dưới 3 quán cà phê trên OSM đều bị khóa vào nhãn **Cần xác minh**, giúp nhà đầu tư không mắc sai lầm kinh điển là thấy 0 đối thủ trên bản đồ liền tưởng là đại dương xanh."*
- **Con số phải bật ra miệng:** `41` cà phê quanh A, `Hanok Cafe 15 m`, **`28/40`** xã/phường `Cần xác minh`.

#### Bước 4 (`2:45 – 4:30`) · Trang `/hue/compare` — TRỌNG TÂM ĂN ĐIỂM CAO NHẤT
- **Thao tác chuột:**
  1. Bấm menu sang **`Mặt bằng`** (`/hue/compare`).
  2. Chỉ vào khối **F02 · Top 3 & giải thích lựa chọn** ngay đầu trang (`C 61,84 > A 59,87 > B 53,29`).
  3. Bấm nút đổi bán kính **`500 m → 1 km`**, chờ 1 giây để hội đồng thấy thứ hạng **đảo sang A (`63,16`)** kèm cảnh báo đỏ **biên hẹp `< 1` điểm (`0,66`)** → bấm quay lại **`500 m`**.
  4. Cuộn xuống (hoặc bấm tab **`Tài chính`**) tới mô hình điểm **C (`Lam Cafè`, thuê `18 tr`, `100` ly/ngày)** và kéo minh họa lần lượt 3 mốc: **`0%` online** → **`30%` online** → **`7` ngày ngập lụt (`30 → 23` ngày)**.
  5. Bấm nút **`Tải PDF`** → chọn **`Bản tóm tắt 1 trang A4`** (chỉ nhanh công tắc ẩn/hiện tài chính) → mở xem nhanh file PDF mẫu.
- **Lời thoại mẫu:**
  > *"Đây là phần cốt lõi kết nối **GIS với Thương mại điện tử**. Theo công thức **40/35/25** ở bán kính **500 m**, điểm **C (Lam Cafè)** dẫn đầu với **61,84 điểm**, theo sau là A (**59,87**) và B (**53,29**). Nhưng em thử đổi lên **1 km**: thứ hạng lập tức đảo sang A (**63,16**) và hệ thống tự bật cảnh báo rằng cả 3 điểm chỉ cách nhau **0,66 điểm** — tức dưới 1 điểm nên không thể chốt chỉ bằng bản đồ. Giờ ta đưa bài toán **bán hàng đa kênh O2O** vào chính điểm C (thuê 18 tr, 100 ly/ngày, 35.000đ/ly): nếu bán tại chỗ 100%, mỗi tháng lãi **+21 triệu** và hòa vốn ở **70 ly/ngày**; nhưng nếu chuyển **30% đơn qua app giao đồ ăn** (phí sàn 25% cộng 3.000đ đóng gói), doanh thu không đổi mà lãi tụt một nửa còn **+10,43 triệu** (hòa vốn nhảy lên **83 ly**). Nếu gặp thêm **7 ngày ngập lụt đặc thù Huế** (còn 23 ngày mở cửa nhưng tiền thuê 18 triệu vẫn phải trả đủ), tháng đó **đảo sang lỗ −3,21 triệu** và hòa vốn vọt lên **108 ly/ngày**. Toàn bộ kết luận được gói gọn vào **1 trang PDF A4** có công tắc ẩn/hiện tài chính để gửi chủ đầu tư."*
- **Con số phải bật ra miệng:** `61,84 > 59,87 > 53,29`, đảo hạng `1 km` biên `0,66`, **`+21,0 tr → +10,43 tr → −3,21 tr`**, hòa vốn **`70 → 83 → 108` ly/ngày**.

#### Bước 5 (`4:30 – 5:20`) · Trang `/hue/fieldwork` — Vùng đi bộ thực tế `F05` & Cầu Trường Tiền
- **Thao tác chuột:**
  1. Bấm menu sang **`Thực địa`** (`/hue/fieldwork`).
  2. Chỉ thẳng vào **3 vành vùng đi bộ `5 / 10 / 15` phút** quanh điểm C (`Lam Cafè` Bờ Nam) và số đối chứng Bờ Bắc.
  3. Cuộn lướt qua hành lang đầu cầu **`250 m` Cầu Trường Tiền**, ghim dịch mặt tiền **`+27 m` (tọa độ UTM 48N)** và nút xuất **CSV / GeoJSON**.
- **Lời thoại mẫu:**
  > *"Trang Thực địa giải quyết một lỗi rất phổ biến của bản đồ kinh doanh: vẽ vòng tròn thẳng cắt ngang sông Hương. Với tính năng **F05**, hệ thống tự chạy thuật toán **Dijkstra** trên mạng đường cục bộ ở tốc độ đi bộ `4,5 km/h`. Nhờ đó ta thấy ở đầu bắc Cầu Trường Tiền, vòng tròn thẳng đếm tới **107** quán cà phê, nhưng đi bộ thật 15 phút chỉ tới được **64** quán vì sông Hương và thành nội chắn. Ngoài ra nhóm có sẵn phiếu kiểm tra 6 mục, dịch ghim theo mét chuẩn UTM 48N và xuất CSV/GeoJSON không rò rỉ dữ liệu tài chính."*
- **Con số phải bật ra miệng:** `4,5 km/h`, Bờ Nam `67` vs `92`, Bờ Bắc **`64` vs `107`**, `Cầu Trường Tiền 250 m`, cách cầu `1,22 km`.

#### Bước 6 (`5:20 – 6:00`) · Trang `/hue/heritage` — Kết màn ấn tượng với 3D Vệ tinh & Quốc Học Huế
- **Thao tác chuột:**
  1. Bấm menu sang **`Bản sắc Huế`** (`/hue/heritage`).
  2. Đổi nguồn bản đồ sang **`Vệ tinh` (Esri 3D)**, giữ chuột phải (hoặc `Ctrl + kéo`) xoay nghiêng qua **Đại Nội, sông Hương, Cầu Trường Tiền** và phóng gần vào **Quốc Học Huế 3D**.
  3. Mở nhanh ngăn công cụ chỉ vào mốc **lũ lịch sử `10/2025` (`5,05 m` tại Kim Long)** và nút **"Mở kịch bản trong Tài chính so sánh"**.
- **Lời thoại mẫu:**
  > *"Chúng em xin khép lại phần demo bằng **Bản sắc Huế 3D Vệ tinh**, nơi hiện rõ ảnh vệ tinh thật cùng mô hình 3D của Đại Nội, Cầu Trường Tiền và **Quốc Học Huế**. Không chỉ để trình diễn đẹp, dữ liệu **lũ lịch sử 5,05 m tháng 10/2025** tại đây nối thẳng một cú bấm sang kịch bản mô phỏng 7 ngày ngập lụt trên trang Mặt bằng, khép kín trọn vẹn câu chuyện nghiên cứu thị trường gắn với thực tiễn TP. Huế ạ!"*

---

### 3.3 Phân tích 8 "cái bẫy" hay làm hỏng buổi Demo & Cách xử lý trong 3 giây

1. **Bẫy 1 — Mở sẵn 5 tab trình duyệt riêng lẻ:** Vì `Kịch bản tổng` lưu trong `sessionStorage`, nếu mở sẵn 5 tab rồi chỉ bấm ở tab `/hue`, 4 tab còn lại sẽ không nhận dữ liệu. → *Cách tránh:* **Chỉ dùng đúng 1 tab duy nhất** và bấm thanh menu phía trên để chuyển trang.
2. **Bẫy 2 — Vô tình bấm vào 1 kịch bản lẻ giữa chừng:** Bấm kịch bản lẻ sẽ tự động xóa `hue.demo.master.v1` trong `sessionStorage`, làm các trang sau không tự nạp tiếp nữa. → *Cách xử lý trong 3 giây:* Mở lại nút **`Kịch bản`** → bấm lại **`Kịch bản tổng`** là khôi phục ngay toàn bộ 5 trang.
3. **Bẫy 3 — Đứng ở tab Tổng quan `/hue/compare` mà quên cuộn/bấm xuống Tài chính O2O & Lũ:** Đây là lỗi đáng tiếc nhất vì phần Tài chính O2O `0% → 30% → lũ` mới là điểm cộng cực lớn cho môn Thương mại điện tử. → *Cách tránh:* Người bấm chuột ghi nhớ thành phản xạ: *xem Top 3 → đổi 1 km → về 500 m → cuộn/bấm ngay sang Tài chính*.
4. **Bẫy 4 — Lỡ miệng nói "Hệ thống kết luận nên ký thuê Lam Cafè luôn":** Giảng viên sẽ vặn ngay: *"Chưa khảo sát khách thực tế, chưa gặp chủ nhà mà dám bảo ký thuê à?"*. → *Cách nói chuẩn:* *"Hệ thống dừng đúng ở trạng thái **`priority_survey` (Ưu tiên khảo sát)**: xếp #1 Cụm C (nhắm mức thuê 15–18 tr), #2 Cụm A, tạm hoãn B."*
5. **Bẫy 5 — Nói nhầm quán `Mọt` vẫn đang mở cửa:** Thực tế kiểm chứng `25/12/2026` cho thấy `Mọt` đã đóng cửa từ `07/2026` (quán Cheo thay thế). → *Cách biến nguy thành cơ:* Chủ động nói luôn: *"Quán Mọt đã đóng cửa hồi tháng 7/2026, nhóm cố tình giữ làm mốc đối chiếu OSM 03/12/2026 — đây chính là bằng chứng sống vì sao bản đồ số không bao giờ thay thế được thực địa!"*
6. **Bẫy 6 — Nhầm lẫn 3 cặp số nhạy cảm (`235 / 318`, `772 / 951`, `1,43M / 1,19M`):** Khi nói vội rất dễ đọc lẫn số. → *Cách nhớ gọn 1 dòng:*
   - Cà phê: **`318`** tổng OSM / **`235`** có tên (vẽ ghim).
   - Công ty: **`951`** gốc = **`772`** mẫu sạch (**`38`** MST) + **`179`** rà soát.
   - Dân số: **`1.432.986`** (hồ sơ 40 ĐVHC mới) vs **`1.190.336`** (Niên giám cấp TP).
7. **Bẫy 7 — Lệ thuộc mạng Wi-Fi hội trường hoặc domain online bị lỗi `1033`:** Mạng trường yếu sẽ khiến WeMap/Esri load chậm. → *Cách tránh:* Luôn demo trên **`http://localhost:3000/hue`** và để sẵn video 90 giây dự phòng.
8. **Bẫy 8 — Sa đà vào các tính năng phụ không liên quan rubric:** Mở quá lâu bảng mã nguồn, AI drawer hoặc bảng kiểm thử CI sẽ ăn mất thời gian của phần Market Research và Tài chính. → *Cách tránh:* Để dành các phần đó ở Phụ lục, **chỉ mở khi thầy hỏi trực tiếp**.

---

### 3.4 Bảng ứng biến nhanh khi thầy yêu cầu thử tình huống đột xuất lúc Demo

| Yêu cầu đột xuất của thầy | Thao tác nhanh nhất (trong 3 giây) | Ý chốt nói kèm |
|---|---|---|
| *"Thử ngành khác ngoài Cà phê đi em?"* | Vào `/hue/customers` → `Kịch bản` → **`02 · Khoảng trống thị trường F06 (Nhà hàng)`** | Phát hiện ngay **`4` phường cơ hội** (trung vị `1.183/km²`, `2,12` nhà hàng/10k dân) |
| *"Kiểm tra ngành Khách sạn xem có đếm trùng với Nhà nghỉ không?"* | Vào `/hue/customers` → `Kịch bản` → **`03 · Khách sạn & chống đếm trùng lưu trú`** | `101` khách sạn + `46` lưu trú khác = `147` (mỗi điểm chỉ tính 1 lần) |
| *"Ở vùng núi A Lưới dữ liệu có bị trống không?"* | Vào `/hue/atlas` → `Kịch bản` → **`04 · Kiểm toán khoảng trống dữ liệu`** | `Long Quảng` `0` POI (`13/13` thiếu), `A Lưới 4` `6` POI (lệch diện tích `+67,36%`) |
| *"Đổi bán kính hoặc trọng số có làm kết quả đổi không?"* | Vào `/hue/compare` → `Kịch bản` → **`02 · Độ nhạy 1 km, đảo hạng & Radar`** | Đảo từ C → A (`63,16`), biên `0,66 < 1` điểm; A–B chồng **`66,4%`** |
| *"Hệ thống có bị đề xuất nhầm quán ở vùng ít dữ liệu không?"* | Vào `/hue/compare` → `Kịch bản` → **`04 · Cảnh báo mẫu mỏng & PDF A4`** | `Cà phê Chân Cầu` `70,07` nhưng chỉ `1` quán cà phê (`< 10`) → bị tách riêng cảnh báo |
| *"AI trong hệ thống có tự bịa số liệu không?"* | Mở nút **Trợ lý AI** ở góc màn hình, hỏi tổng POI | Máy chủ tự đếm lại từ GeoJSON và kiểm tra cơ học mọi con số (`1e-6`) |

---

### 3.5 Đề xuất phân vai cho 5 thành viên Nhóm 5 & Nhịp chuyển mic

- **Thành viên 1 (Mở màn & Dữ liệu — `2 phút`):** Trình bày bối cảnh, đối chiếu 7/7 yêu cầu đề bài (6 lớp + WeMap mặc định 6/6 trang) và pipeline làm sạch `951 → 772` công ty (`38` MST). Chuyển mic: *"Phần công thức chấm điểm và bài toán tài chính TMĐT em xin mời bạn [Tên TV2] trình bày."*
- **Thành viên 2 (Phương pháp & Kết quả TMĐT — `2,5 phút`):** Giải thích `40/35/25`, thuật toán `v3-smoothed`, đảo hạng `500 m → 1 km`, bài toán O2O `0% → 30%` online + `7` ngày lũ Huế trên điểm C và bảng đối chiếu 15 đối thủ / 6 mặt bằng. Chuyển mic: *"Để thầy thấy rõ mọi con số chạy trực tiếp trên bản đồ WeMap, bạn [Tên TV3] sẽ điều khiển máy và bạn [Tên TV4] thuyết minh Live Demo ạ."*
- **Thành viên 3 (Điều khiển chuột Live Demo — không nói, tập trung 100% thao tác):** Luyện đúng 6 bước mục 3.2 mượt như phản xạ, giữ chuột không lắc nhanh để hội đồng kịp nhìn.
- **Thành viên 4 (Thuyết minh Live Demo — `5,5–6 phút`):** Đứng hướng mặt về hội đồng, nói đúng nhịp thao tác của Thành viên 3, chốt trọn câu chuyện kinh doanh trên 6 màn hình.
- **Thành viên 5 (Chốt kết luận & Điều phối Q&A — `1 phút` + Q&A):** Trình bày khuyến nghị Shortlist (`C > A`, hoãn `B`), nêu trung thực các giới hạn hiện tại và chủ động mời các bạn đúng mảng trả lời khi hội đồng hỏi sâu.

---

## PHẦN 4: BẢNG "TỦ" ÔN TẬP NHANH

### 4.1 Mười lăm con số vàng bắt buộc thuộc lòng

| Nhóm | Con số phải nhớ | Ý nghĩa / Chỗ hay bị hỏi |
|---|---|---|
| **Địa giới** | **`40` = `21` phường + `19` xã** | Hồ sơ `4.947,14 km²` (đa giác `4.821,82 km²`; A Lưới 4 lệch `+67,36%`) |
| **Đường & POI** | **`30.444`** đoạn (`259` kiệt) · **`2.935`** POI (`1.754` có tên) | `3.053` đường có tên; `8.906,28 km`; `38/40` xã có POI (`Nam Đông`, `Long Quảng` = 0) |
| **Cà phê** | **`318`** tổng / **`235`** có tên | `83` quán thiếu tên ẩn ghim nhưng vẫn giữ trong số đếm phân tích |
| **Dân số** | **`1.432.986`** vs **`1.190.336`** | Hồ sơ ĐVHC (gồm tạm trú quy đổi) vs Niên giám TP — **không quy đổi** |
| **Công ty** | **`951` = `772` mẫu + `179` rà soát** | Trong `772` có **`38` DN MST** (`29` Overture + `9` OSM); mẫu số TP `~7.300` DN |
| **Lớp 191** | **`3.182`** dòng → **`legalSubset = 0`** | Chưa mở giấy phép tái phân phối (Điều 26 NĐ `194/2025/NĐ-CP`) |
| **Phường lõi** | **`Thuận Hóa`** `#1` mật độ (`13.068/km²`) | **`Phú Xuân`** `#1` dân số (`130.247`); `An Cựu` `#3` dân số (`55.305`) |
| **F06 Cà phê** | **`28/40`** đơn vị **`Cần xác minh`** | Ngưỡng `< 3` đối thủ ghi nhận (không biến `0` đối thủ thành cơ hội) |
| **Chấm điểm** | **`40 / 35 / 25`** (khách sạn `35/40/25`) | Tham chiếu `38` phường (`36` ở `250 m`); làm trơn `k = 5`, `prior ≤ 20%` |
| **Đảo hạng** | `500 m`: **C `61,84` > A `59,87` > B `53,29`** | `1 km`: **A `63,16` > B `62,70` > C `62,50`** (biên **`0,66 < 1` điểm**) |
| **Ma trận 4×5** | **C `10/20` · A `9/20` · B `0/20`** | A–B chồng **`66,4%`** ở `1 km`; A–C chồng **`14,9%`** |
| **Điểm C (`0%`)** | BE **`70`** ly · lãi **`+21,0 tr`** · HV **`14,3` th** | Thuê `18 tr`, định phí `48 tr`, `100` ly/ngày, 24th phẳng **`+204 tr`** |
| **Điểm C (`30%` + lũ)** | `30%`: **`+10,43 tr`** (BE `83`) · `+7` lũ: **`−3,21 tr`** (BE `108`) | Phí sàn `25%` (`8,75k`) + gói `3k`; `30 → 23` ngày nhưng thuê `18 tr` giữ nguyên |
| **Đi bộ F05** | Nam **`67` / `92`** · Bắc **`64` / `107`** | `4,5 km/h` (`5/10/15` phút); chênh lớn vì sông Hương & thành nội chắn |
| **Lũ lịch sử** | **`5,05 m`** (`27/10/2025`, Kim Long) | Cao thứ 2 lịch sử sau `1999` (`5,81 m`); `32` phường/xã ngập; `11/2023` là `4,34 m` |

### 4.2 Năm công thức cốt lõi cần giải thích trôi chảy bằng lời

1. **Điểm GIS `v2`:** Lấy `40%` Cầu cộng `35%` Cạnh tranh cộng `25%` Tiếp cận; mỗi trụ đều đổi sang thang bách phân vị `0–100` so với tập `38` phường đại diện để không bị lệch đơn vị đo.
2. **Làm trơn `v3-smoothed`:** Kéo điểm cạnh tranh của các vùng thiếu dữ liệu về mức thận trọng tối đa `20%` với trọng số `n / (n + 5)` — càng ít dữ liệu thì càng không được thưởng điểm "ít cạnh tranh" ảo.
3. **Biên gộp đa kênh (`F07`):** Lấy giá bán trừ biến phí nguyên liệu gốc, rồi trừ tiếp phần tỷ trọng đơn online nhân với tổng *(phí sàn + chi phí đóng gói)*.
4. **Hòa vốn theo ngày (`F03/F09`):** Lấy tổng định phí tháng chia cho *(biên gộp × số ngày mở cửa)*. Khi lũ làm giảm số ngày mở cửa từ `30 → 23`, mẫu số co lại trong khi tử số (`48 tr`) giữ nguyên, làm điểm hòa vốn vọt từ `83 → 108` ly/ngày.
5. **Vùng đi bộ `F05`:** Chạy thuật toán tìm đường ngắn nhất Dijkstra trên mạng đường đi bộ thật (`4,5 km/h`) rồi bao hành lang bằng Marching Squares, nên không bao giờ đi xuyên qua sông Hương; chỉ khi thiếu lớp đường mới quay về vòng tròn mét làm dự phòng.

### 4.3 Bảy nguyên tắc trung thực dữ liệu ("vùng an toàn" không bao giờ bị vặn)

1. Hai con số dân số (`1.432.986` vs `1.190.336`) đều có thật nhưng khác phương pháp thống kê (có vs không tính tạm trú quy đổi) — **không quy đổi lẫn nhau**.
2. Số `0` POI hay `0` đối thủ trên OSM luôn được đọc là **khoảng trống dữ liệu** (`Cần xác minh`), tuyệt đối không suy diễn thành thị trường bỏ ngỏ.
3. Lưu lượng người đi qua đường (`90 người / 15 phút = 360 lượt/giờ`) chỉ đo độ nhộn nhịp, **không phải số đơn hàng hay doanh thu**.
4. Điểm GIS cao chỉ có nghĩa là **đáng đi khảo sát trước (`priority_survey`)**, chưa đủ để tuyên bố sẵn sàng ký hợp đồng thuê.
5. Quán **`Mọt` (Điểm A)** đã đóng cửa từ `07/2026` (quán Cheo thay thế) và chỉ giữ làm mốc đối chiếu lịch sử ảnh chụp OSM `03/12/2026`.
6. Nhóm luôn tách bạch **`951 = 772 + 179`** và giữ **`legalSubset = 0`** do lớp 191 chưa mở giấy phép — thà ít mà sạch nguồn, không gộp điểm rà soát.
7. Số liệu vĩ mô TP. Huế 2026 (`GRDP`, lượt khách, sinh viên) chỉ dùng để đọc bối cảnh chung toàn thành phố, **không cộng vào điểm chấm của từng phường hay từng mặt bằng**.

### 4.4 Lộ trình ôn tập 2 giờ & 10 câu Mini Quiz tự kiểm tra

- **Chặng 1 (`30 phút`):** Đọc kỹ Phần 1 (sơ đồ 5 tầng, bảng 6 lớp, WeMap proxy giấu token, 4 bước kiểm soát AI).
- **Chặng 2 (`30 phút`):** Mở `http://localhost:3000/hue`, thực hành liền mạch **6 bước Live Demo ở mục 3.2** trong đúng 1 tab trình duyệt, bấm giờ chuẩn `5,5–6 phút`.
- **Chặng 3 (`30 phút`):** Học thuộc bảng **15 con số vàng**, đọc thành tiếng 5 công thức và nhớ rõ 3 kịch bản điểm C (`+21,0 → +10,43 → −3,21 tr`).
- **Chặng 4 (`30 phút`):** Tự trả lời **10 câu Mini Quiz** dưới đây rồi chia cặp hỏi – đáp **22 câu phản biện ở Phần 5**.

**10 câu Mini Quiz tự kiểm tra:**
1. *Vì sao số quán cà phê có tên là `235` nhưng tổng bản ghi là `318`?* → Vì `83` bản ghi OSM thiếu tên (không vẽ ghim để sạch bản đồ nhưng vẫn giữ trong số đếm phân tích).
2. *Lớp dữ liệu nào trong 6 lớp có độ phủ 100% và lớp nào thấp nhất?* → Địa giới & Dân số đạt `100%` (`40/40`); Công ty có tọa độ thấp nhất (`772` mẫu sạch so với `~7.300` DN toàn TP, phủ `35/40` đơn vị).
3. *WeMap API token được bảo vệ bằng cách nào?* → Giữ hoàn toàn phía server (`WEMAP_MAP_TOKEN`); trình duyệt chỉ nhận boolean `onlineBasemap` và gọi proxy cùng nguồn `/api/site-visit/wemap/*`.
4. *Vì sao không dùng `centroid` cho 542 POI dạng vùng mà dùng `representative_point()`?* → Vì `representative_point()` đảm bảo điểm luôn nằm bên trong đa giác, không bị văng ra ngoài với hình chữ U/L.
5. *Vì sao ở `500 m` chọn `C`, còn ở `1 km` lại bật cảnh báo?* → Ở `500 m` C dẫn đầu `61,84` (`+1,97` điểm, thắng `8/8` trọng số); ở `1 km` A đảo lên `63,16` nhưng cả 3 điểm chỉ cách nhau **`0,66 < 1` điểm**.
6. *Thuật toán `v3-smoothed` giải quyết lỗi gì của `v2`?* → Xóa "vách đá cạnh tranh `0 → 1`" (giảm cú rơi `-15,20` điểm còn `+0,14`), đẩy 308 điểm bằng chứng mỏng ra khỏi Top 5 chính.
7. *Khi bán `30%` online (phí sàn `25%`, gói `3k`), lãi điểm C thay đổi ra sao?* → Doanh thu giữ nguyên `105 tr`, nhưng mất `10,575 tr` phí sàn + bao bì nên lãi tụt một nửa từ `+21,0` xuống **`+10,425 tr`**, hòa vốn từ `70 → 83` ly/ngày.
8. *Thêm `7` ngày lũ (`30 → 23` ngày), vì sao lãi biến thành lỗ?* → Doanh thu giảm còn `80,5 tr`, nhưng tiền thuê `18 tr` và định phí `48 tr` không đổi → **lỗ `−3,2075 tr`**, hòa vốn vọt lên **`108` ly/ngày**.
9. *Hiệu ứng rào cản sông Hương được chứng minh bằng con số nào trên trang Thực địa?* → Đầu bắc Cầu Trường Tiền (`Phú Xuân`): vòng tròn thẳng đếm **`107`** quán cà phê nhưng đi bộ thật 15 phút (`4,5 km/h`) chỉ tới **`64`** quán.
10. *Vì sao phải chuyển trang trong CÙNG 1 tab khi demo `Kịch bản tổng`?* → Vì `Kịch bản tổng` đồng bộ qua `sessionStorage` (`hue.demo.master.v1`), vốn tách biệt giữa các tab trình duyệt.

---

## PHẦN 5: DỰ ĐOÁN 22 CÂU HỎI PHẢN BIỆN CỦA THẦY (TOÀN VĂN + FOLLOW-UP)

### Nhóm 1 — Đề bài & WeMap SDK (4 câu)

**Câu 1: Các em có thực sự dùng WeMap SDK không hay chỉ gắn nhãn cho đẹp?**
- *Ý đồ / bẫy:* Kiểm tra tiêu chí bắt buộc số 3 của đề bài.
- *Trả lời mẫu:* *"Dạ có ạ. Nhóm cài trực tiếp gói `wemap-gl-js` (`0.0.4`), đi qua proxy cùng nguồn `/api/site-visit/wemap/*` để bảo vệ API token và đặt **WeMap làm nền mặc định trên cả 6/6 trang bản đồ**. Các bộ dựng khác như MapLibre, OpenLayers hay Leaflet chỉ đóng vai trò fallback tự động khi thiếu token hoặc mất mạng."*
- *Follow-up có thể gặp:* *"Thế nếu mất mạng giữa lúc demo thì app có sập không?"* → *"Không ạ, sau 3 lỗi tile liên tiếp hệ thống tự chuyển mượt sang nền MapLibre nội bộ mà không mất dữ liệu đang xem."*
- *Chứng minh ngay:* Chấm xanh **`● WeMap`** trên giao diện + `src/features/hue/wemap-map.ts`.

**Câu 2: Tại sao phải viết thêm proxy mà không gọi thẳng API WeMap từ trình duyệt?**
- *Ý đồ / bẫy:* Kiểm tra tư duy bảo mật triển khai ứng dụng web.
- *Trả lời mẫu:* *"Nếu gọi thẳng từ trình duyệt thì khóa API WeMap sẽ lộ công khai trong tab Network của DevTools, ai cũng có thể chép dùng hết hạn mức. Proxy cùng nguồn trên Next.js giữ kín token ở server, giới hạn allowlist đường dẫn (`z <= 14`) để chống cào tile và lưu cache LRU `512` mục / `24 MiB` để bản đồ tải nhanh hơn."*
- *Follow-up:* *"Cache có gây đầy RAM server không?"* → *"Không ạ, LRU khóa cứng trần `24 MiB` và tự hủy mục cũ nhất."*
- *Chứng minh ngay:* `src/app/api/site-visit/wemap/[...asset]/route.ts`.

**Câu 3: Sao trang `/hue/heritage` mở WeMap lại là 2D, còn chuyển Cố đô/Vệ tinh mới có 3D?**
- *Ý đồ / bẫy:* Kiểm tra nhóm có thực sự hiểu kiến trúc hai engine mình dùng không.
- *Trả lời mẫu:* *"WeMap SDK chịu trách nhiệm hiển thị nền bản đồ chuẩn 2D của Việt Nam; còn 4 mô hình kiến trúc 3D dựng thủ công (*Ngọ Môn, Kỳ Đài, Cầu Trường Tiền, Quốc Học Huế*) được viết bằng Custom WebGL Layer của MapLibre nên chạy trên chế độ `Cố đô 3D` và `Vệ tinh 3D (Esri)`. Người dùng chuyển qua lại chỉ bằng 1 cú bấm."*
- *Follow-up:* *"Có cần tải mô hình `.glb` nặng không?"* → *"Không ạ, cả 4 di tích được dựng hình học trực tiếp bằng mesh WebGL từ kích thước công bố nên tải rất nhẹ."*

**Câu 4: Hệ thống đáp ứng đủ 6 lớp đề bài chưa? Lớp nào các em thấy yếu nhất?**
- *Ý đồ / bẫy:* Kiểm tra mức độ trung thực tự đánh giá.
- *Trả lời mẫu:* *"Dạ đủ cả 6 lớp trên toàn bộ `40` phường/xã (`21` phường, `19` xã). Mạnh nhất là Địa giới & Dân số (`40/40 = 100%`) và Đường phố (`30.444` đoạn, `8.906 km`). Yếu nhất về độ phủ là **Công ty có tọa độ** (`772` mẫu sạch so với `~7.300` DN thực tế, `38` xác minh MST) và **POI vùng ven** (`2` xã chưa có điểm). Nhóm công khai rõ hạn chế ngay trên giao diện thay vì che giấu."*

### Nhóm 2 — Nguồn dữ liệu, Làm sạch & Độ phủ (5 câu)

**Câu 5: Tọa độ `772` công ty lấy ở đâu? Sao không lấy hết `~7.300` doanh nghiệp TP. Huế?**
- *Trả lời mẫu:* *"Nhóm lấy từ hai nguồn mở có tọa độ thật là **Overture Places (`18/11/2026`)** và **OpenStreetMap (`03/12/2026`)**. Sau khi lọc độ tin cậy `< 0,75`, bỏ điện thoại/Zalo/URL, khử trùng `≤ 150 m` và tách **`179` điểm nghi ngờ** sang diện rà soát, còn **`772` mẫu sạch** (đã xác minh MST VietQR/GDT cho **`38` doanh nghiệp**). Cổng GIS Huế có lớp 191 gồm `3.182` dòng nhưng chưa có giấy phép tái phân phối mở theo Điều 26 NĐ `194/2025/NĐ-CP`, nên nhóm giữ nguyên tắc pháp lý không tự ý gộp vào."*
- *Follow-up:* *"Nếu sau này có giấy phép thì sao?"* → *"Hệ thống đã viết sẵn cổng `legalSubset()` để nạp tách biệt mà không phá dữ liệu cũ."*

**Câu 6: Tại sao lại có hai con số dân số (`1.432.986` và `1.190.336`)?**
- *Trả lời mẫu:* *"Cả hai đều là số liệu chính thức của nhà nước nhưng khác phương pháp thống kê: `1.190.336` là **dân số trung bình** cấp thành phố theo Niên giám thống kê; còn `1.432.986` là **tổng quy mô dân số thiết kế** (gồm cả thường trú và tạm trú quy đổi) cộng từ hồ sơ sắp xếp **40 xã/phường mới** theo NQ `1675/NQ-UBTVQH15`. Để vẽ bản đồ 40 phường/xã bắt buộc phải dùng bộ `1.432.986`, nhưng trong mã nguồn nhóm đã khóa `convertible: false` để không bao giờ cộng trừ hay quy đổi lẫn nhau."*

**Câu 7: Cuối năm 2026 rồi sao lớp dân số vẫn dựa vào hồ sơ 2025?**
- *Trả lời mẫu:* *"Vì mô hình 40 xã/phường mới của TP. Huế chỉ bắt đầu vận hành từ `01/07/2025`, nên chưa có Niên giám thống kê 2026 chi tiết cho từng xã/phường mới (thường công bố giữa năm 2027). Tất cả các lớp còn lại đều là dữ liệu mới 2026: ranh giới OCHA `18/02/2026`, Overture `18/11/2026`, OSM `03/12/2026` và chỉ tiêu vĩ mô TP. Huế ước tính 2026."*

**Câu 8: Sao chỗ thì ghi `235` quán cà phê, chỗ lại ghi `318`? Có phải lỗi code không?**
- *Trả lời mẫu:* *"Không phải lỗi ạ. `318` là tổng bản ghi OSM có nhãn `kind = "cafe"`; trong đó **`235` quán có tên** được vẽ ghim trên bản đồ, còn **`83` quán thiếu tên** được ẩn ghim cho gọn nhưng vẫn giữ trong phép đếm phân tích để không đánh giá thấp mức độ cạnh tranh thực tế."*

**Câu 9: Làm sao thầy tin được nhóm không bịa tọa độ hay bịa số liệu?**
- *Trả lời mẫu:* *"Có 3 bằng chứng kiểm chứng được ngay: (1) mọi tệp GeoJSON đều có hash/nguồn trong `public/hue/OSM.md` và vượt qua **`14` luật kiểm định tự động `quality.py`** trên GitHub Actions; (2) mọi biểu mẫu khảo sát sơ cấp đều xuất xưởng **`0` phiếu** và tách riêng kịch bản demo JSON; (3) nhóm chủ động công bố cả sai lệch của dữ liệu thật như `Mọt` đã đóng cửa `07/2026` và `Xã A Lưới 4` lệch diện tích `+67,36%`."*

### Nhóm 3 — Mô hình GIS Scoring, Độ nhạy & `v3-smoothed` (4 câu)

**Câu 10: Trọng số `40/35/25` có chủ quan không?**
- *Trả lời mẫu:* *"Dạ `40/35/25` là giả định khởi đầu hợp lý cho ngành F&B (nhu cầu đi trước, rồi cạnh tranh và tiếp cận; riêng khách sạn dùng `35/40/25`). Để loại bỏ cảm tính, nhóm xây **ma trận độ nhạy 4 bán kính × 5 bộ trọng số = `20` cấu hình**: điểm C (`Lam Cafè`) thắng **`10/20`** cấu hình và thắng tuyệt đối **`8/8`** bộ trọng số ở `500 m`."*
- *Follow-up:* *"Nếu sau này có doanh thu thật thì sao?"* → *"Có thể dùng hồi quy để hiệu chỉnh lại trọng số từ kết quả kinh doanh thực tế."*

**Câu 11: Dân số vòng là `10.169` người mà công ty chỉ `37` điểm, cộng thẳng vào nhau có bị dân số lấn át không?**
- *Trả lời mẫu:* *"Nhận xét này rất xác đáng ạ. Chính vì vậy nhóm bổ sung chế độ xem trước **`P1.3` (`v3-norm-preview`)** tách riêng bách phân vị dân số và bách phân vị cơ sở KD (`70/30`, `50/50`, `30/70`), kết hợp **dasymetric preview** dồn dân về ô có đường và POI. Kết quả ở `500 m`, `Lam Cafè` vẫn dẫn đầu ở cả 3 mức `P1.3`."*

**Câu 12: Làm sao ngăn các điểm vùng núi có `0` quán cà phê leo lên Top 1 thành phố?**
- *Trả lời mẫu:* *"Đúng là ở bản `v2` cũ đã xảy ra lỗi đó: vùng mù OSM (`0` đối thủ) rơi thẳng **`-15,20` điểm** khi có quán đầu tiên, đẩy chùa chiền/trường học vùng ven vào Top 5. Ở **`v3-smoothed`**, nhóm áp làm trơn Bayes thận trọng (`k = 5`, trần prior `20%`) giúp cú rơi giảm còn `+0,14` điểm, và tách riêng `308` điểm bằng chứng mỏng (`lowEvidenceSites`) khỏi Top 5 chính."*

**Câu 13: Vì sao đổi từ `500 m` sang `1 km` điểm `C` lại tụt xuống sau `A`?**
- *Trả lời mẫu:* *"Ở `500 m`, `C` (`Lam Cafè`) thắng nhờ áp lực cạnh tranh thấp hơn hẳn (`14` quán vs `41` quanh `A`) và dân số vòng cao nhất (`10.169`). Khi mở rộng lên `1 km`, vòng tròn của `C` lấn vào lõi cạnh tranh dày nên số quán vọt lên `73`, làm trụ Cầu và Cạnh tranh hòa với `A`; `A` nhỉnh hơn chút ở Tiếp cận (`97,4` vs `94,7`). Tuy nhiên cả 3 điểm chỉ cách nhau **`0,66 < 1` điểm** nên hệ thống bật cảnh báo không chốt chỉ bằng GIS."*

### Nhóm 4 — Thương mại điện tử O2O, Tài chính & Ngập lụt Huế (4 câu)

**Câu 14: Môn này là Thương mại điện tử (`INT3506E`), phần TMĐT nằm ở đâu?**
- *Trả lời mẫu:* *"Nằm ở cả 3 khía cạnh thực chiến: (1) Mô hình **kinh tế bán hàng đa kênh O2O (`F07`)** lượng hóa phí sàn giao đồ ăn (`25%` + `3.000đ` bao bì), chứng minh khi `30%` đơn chuyển sang online thì lãi giảm một nửa (`+21,0 → +10,43 tr`) và hòa vốn tăng `70 → 83` ly/ngày; (2) Dòng tiền `24` tháng động tích hợp ramp-up, mùa vụ và `7` ngày lũ Huế; (3) Nền tảng web GIS hỗ trợ ra quyết định đầu tư xuất PDF 1 trang A4."*

**Câu 15: Trong kịch bản lũ `30 → 23` ngày, sao tiền thuê nhà `18 tr` không giảm?**
- *Trả lời mẫu:* *"Vì theo hợp đồng thuê mặt bằng thông thường, tiền thuê là **định phí cứng theo tháng**. Khi đóng cửa `7` ngày vì lũ, doanh thu mất trắng `7` ngày (`105 → 80,5 tr`) nhưng chủ nhà vẫn thu đủ `18 tr` (trừ khi đàm phán được điều khoản miễn giảm thiên tai). Vì vậy gánh nặng định phí `48 tr` dồn lên `23` ngày còn lại, đẩy hòa vốn từ `83 → 108` ly/ngày và khiến tháng đó **lỗ `−3,21 tr`**."*

**Câu 16: Các con số `18 tr` thuê, `35.000đ/ly`, `100` ly/ngày có phải số thật không?**
- *Trả lời mẫu:* *"Giá bán `35.000đ` và khung thuê `15–22 tr` được neo trực tiếp từ **bằng chứng công khai (`P1.2`: `15` quán cà phê và `6` tin rao mặt bằng tại Huế)**; còn sản lượng `100` ly/ngày và `fitOut 300 tr` là **giả định kịch bản (`assumed`)** được gắn nhãn rõ ràng để người dùng tự chỉnh và xem độ nhạy."*

**Câu 17: Cuối cùng nhóm chốt thuê `Lam Cafè` chưa?**
- *Trả lời mẫu:* *"Dạ chưa ạ. Hệ thống dừng đúng ở trạng thái **`priority_survey` (Ưu tiên khảo sát)**: xếp **#1 Cụm C (`100 Nguyễn Huệ`, mục tiêu thuê `15–18 tr`)**, **#2 Cụm A (kiệt NCT, thuê `8–12 tr`)**, và **tạm hoãn B (`Lê Lợi`)** vì đối đầu chuỗi lớn và hòa vốn cao. Muốn chốt ký hợp đồng bắt buộc phải hoàn tất kiểm tra 5 mục thực địa: hiện diện, giá bán, giá thuê chốt, cao độ nền chống ngập và pháp lý."*

### Nhóm 5 — Thực địa, Khảo sát sơ cấp & Vùng đi bộ F05 (3 câu)

**Câu 18: Chưa có khảo sát khách hàng thực tế thì hệ thống có ý nghĩa gì?**
- *Trả lời mẫu:* *"Ý nghĩa lớn nhất là **sàng lọc tiền thực địa**: giảm công đi khảo sát từ `40` phường/xã xuống còn `2` cụm ưu tiên. Bên cạnh đó nhóm đã kiểm chứng từ xa `15` đối thủ + `6` tin rao mặt bằng, và xây sẵn bộ công cụ thu thập 3 loại phiếu sơ cấp (`60` phiếu mục tiêu, zero PII, gộp JSON có kiểm xung đột) để khi đi thực địa chỉ cần nhập vào ngay."*

**Câu 19: Đã có vòng tròn bán kính `500 m / 1 km` rồi, sao còn làm thêm vùng đi bộ `F05`?**
- *Trả lời mẫu:* *"Vì vòng tròn thẳng **cắt ngang sông Hương**! Minh chứng rõ nhất là tại đầu bắc Cầu Trường Tiền (`Phú Xuân`), vòng tròn thẳng đếm tới **`107`** quán cà phê, nhưng tính theo mạng đường đi bộ thật (`4,5 km/h`) trong `15` phút chỉ tiếp cận được **`64`** quán (lệch hơn `40%`). Hệ thống chạy **Dijkstra + Marching Squares** ngay trên dữ liệu đường cục bộ nên hoàn toàn miễn phí API."*

**Câu 20: Vì sao nút định tuyến trên trang Thực địa chặn không cho tính tuyến tới ghim tự đặt?**
- *Trả lời mẫu:* *"Đây là ranh giới bảo mật riêng tư của hệ thống: ghim tự đặt có thể là vị trí cá nhân của người khảo sát nên chỉ giữ đo đường thẳng offline trên thiết bị. API `/api/hue/route` chỉ chấp nhận `OSM ID` công bố và chỉ gửi đi khi người dùng bật ô đồng ý (`consent`)."*

### Nhóm 6 — Kiến trúc, AI chống bịa số & Vận hành (2 câu)

**Câu 21: Trợ lý AI trong app có thể tự bịa số liệu hoặc trả lời sai phường không?**
- *Trả lời mẫu:* *"Không thể lọt ra màn hình ạ. Trước khi gọi AI, server **tự đếm lại số liệu từ GeoJSON** và che PII/tọa độ. Sau khi AI sinh câu trả lời, hàm **`checkStudyAnswer()`** chạy **4 kiểm tra cơ học**: không rỗng, không nhắc phường ngoài phạm vi, URL phải nằm trong `citations`, và **mọi con số** phải khớp tập bằng chứng (`1e-6`). Chỉ cần lệch 1 số là tự động rơi về bảng quy tắc `grounded-rules`."*

**Câu 22: Hệ thống đã được kiểm thử kỹ chưa?**
- *Trả lời mẫu:* *"Bản `main` (`8b9b153`) đã chạy xanh 100% pipeline CI/CD trên GitHub Actions (`#52144115263`): cổng dữ liệu **`HUE-25` (14 luật)**, `typecheck`, `lint`, `format`, `i18n`, **`3.397+` unit/feature/API/PostGIS tests**, **`202/202` E2E trình duyệt**, quét bảo mật Trivy và đóng gói Docker production `< 128 MiB`. Hôm nay nhóm chạy trực tiếp bản local có token WeMap thật và chuẩn bị sẵn phương án dự phòng."*

---

> [!IMPORTANT]
> **Lời dặn cuối trước giờ lên bảo vệ:** Đừng cố nói tất cả mọi thứ hệ thống có trong 10 phút. Giữ nhịp gọn sắc: **Slide (`≤ 4,5 phút`) → Live Demo 1 đường thẳng bằng `Kịch bản tổng` (`5,5–6 phút`) → Chốt quyết định (`1 phút`)**. Sự tự tin, mạch lạc và trung thực về giới hạn dữ liệu chính là thứ ghi điểm cao nhất trước hội đồng!
