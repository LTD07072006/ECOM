# Case Study: Mở Quán Cà Phê Độc Lập tại Lõi TP. Huế (P1.1 & P1.2)

- **Ngày hoàn thiện & kiểm chứng nguồn:** `24/12/2026`
- **Mốc mã nguồn & dữ liệu chuẩn hóa:** nhánh `main` (`SITE_REFERENCE_VERSION = 051cbfad4d0aabe9`; `wards = 40`, `roads = 30.444`, `pois = 2.935`, `companies = 951` gồm `772` mẫu = `762` Overture + `10` OSM (`38` DN xác minh VietQR/GDT) và `179` điểm rà soát = `170` Overture + `9` OSM; giữ nguyên chi nhánh hợp lệ: `5/5` Điện máy XANH, `3/3` Viettel Store, `3/3` FPT Shop).
- **Phiên bản công thức:** `hue-site-score.v2` (chấm điểm 3 trục gốc), `hue-site-candidates.v2` (`1.064` ứng viên thương mại), `hue-top-ranking.v3-smoothed` (làm trơn thận trọng `prior ≤ 20%`, `k = 5`, ưu tiên `high >= 10` POI cùng ngành và tách riêng `lowEvidenceSites`), `hue-site-score.v3-norm-preview` (P1.3 chuẩn hóa cầu độc lập).
- **Tái lập nghiên cứu (P1-03):** Chạy `bun run scripts/hue/reproduce-case-study.ts` để xuất lại [hue-case-study-repro.json](./hue-case-study-repro.json) và [hue-case-study-repro.csv](./hue-case-study-repro.csv).
- **Hồ sơ bằng chứng nền đính kèm:**
  - [P1.1 — Nền tảng Chấm điểm GIS, Ma trận Độ nhạy & Hòa vốn](./p1-gis-scoring-baseline.md)
  - [P1.2 — Xác minh 15 đối thủ cà phê lõi TP. Huế](./p1-competitors-verified.md)
  - [P1.2 — Xác minh 6 tin rao mặt bằng & rủi ro ngập lụt lõi TP. Huế](./p1-premises-verified.md)
  - [P2.1 — Kiểm chứng xếp hạng GIS bằng dấu vết số thực tế từ xa (10 điểm)](./p2-remote-ground-truth.md)
  - [P2.2 — Phân tích định lượng độ lệch xếp hạng & OSM Blind-Spot](./p2-ranking-distortion-analysis.md)
- **Tuyên bố phương pháp luận (TC2, TC5):** Hồ sơ tách bạch hoàn toàn **4 tầng bằng chứng** theo đúng mô hình `src/features/hue/research-flow/evidence.ts`: (1) *Công bố (`published`)*, (2) *Xác minh công khai từ xa (`observed / remote-verified`)*, (3) *Giả định tài chính (`assumed`)*, và (4) *Chỉ số tính toán (`computed`)*. **Không sử dụng bất kỳ số liệu khảo sát khách hàng, lượt đếm lưu lượng hay báo giá thuê chốt nào chưa được thu thập thật.**

---

## 1. Bối cảnh & Câu hỏi quyết định (TC1)

- **Bài toán kinh doanh:** Chọn vị trí mở **1 quán cà phê học tập / làm việc độc lập** (diện tích mục tiêu `50–90 m²`, định vị giá ly nước **`30.000–40.000 đ`**, cạnh tranh trực tiếp với phân khúc quán học tập & specialty nhẹ tại lõi bờ Nam sông Hương).
- **Phạm vi địa bàn:** **Phường Thuận Hóa (`19789`)** — lõi đô thị mới hợp nhất từ các phường Phú Hội, Vĩnh Ninh, Phú Nhuận, Xuân Phú cũ, tập trung mật độ dân cư, sinh viên (ĐH Khoa Học, ĐH Sư Phạm Huế), du khách (Phố Tây) và dịch vụ cao nhất TP. Huế (`139/318` quán cà phê toàn TP trên OSM).
- **Lý do không chọn trực tiếp từ Top 5 toàn TP:** Khi chạy `rankTopSites` (`hue-site-candidates.v2`, `1.064` ứng viên thương mại), **10/10 điểm Top 5 toàn TP** ở cả `0.5 km` (`P.K Home` `85,92`, `Kim chi` `85,26`, `Minh Bia Lạnh` / `Winmart` `84,87`, `Vinh Bình` `84,61`) và `1.0 km` (`nhà Na` `81,12`, `Kim Thuận` `79,87`, `Việt Nhật` `76,91`, `Thiên Thai` `76,64`, `TTTM Quảng Điền` `74,28`) đều rơi vào nhóm **`matchedPoiCount = 0` (`thinSample = true`)** — chủ yếu là tiệm tạp hóa, hiệu thuốc, cơ sở tôn thép tại vùng thiếu dữ liệu quán cà phê trên OSM. Do đó, Case Study bắt buộc lọc trong địa bàn mục tiêu **Phường Thuận Hóa** và đối chứng bằng 3 điểm thực tế có đủ dữ liệu (`thinSample = false`).

### Ba vị trí ứng viên so sánh (trích trực tiếp từ `public/hue/pois.geojson`)

| Mã | Mốc vị trí đại diện (`osm_id`) | Địa chỉ thực tế (P. Thuận Hóa) | Tọa độ (`lon, lat`) | Phân khúc tuyến phố đại diện |
|---|---|---|---|---|
| **A** | **`Mọt`** (`node/9852477504`) | `13 Kiệt 64 Nguyễn Công Trứ` *(Phú Hội cũ)* | `107.5983449, 16.4695754` | Kiệt cà phê yên tĩnh sát Phố Tây (Mốc B trong `demoCenters`) |
| **B** | **`Highlands Coffee`** (`node/7127627927`) | `38 Lê Lợi` *(Phú Hội cũ)* | `107.5933372, 16.4694958` | Mặt tiền trục chính du lịch – thương mại ven sông Hương |
| **C** | **`Lam Cafè`** (`node/6448927585`) | `100 Nguyễn Huệ` *(Phú Nhuận cũ)* | `107.5909898, 16.4581855` | Phố trung tâm loại 2 sát cụm ĐH Khoa Học (`249 m`) & ĐH Sư Phạm |

---

## 2. Kết quả sàng lọc GIS & phân tích độ nhạy (`computed`)

Chạy trực tiếp `scoreSitesDetailed`, `buildCompareAnalysis` (`40/35/25`, chế độ ghim tự do không tự loại `anchorId`) và `compareDemandNormalization` (`P1.3`) trên commit `11c3a96`:

| Điểm | Bán kính | Điểm tổng (`v2`) | Cầu / Cạnh tranh / Tiếp cận (%) | Cà phê OSM | Cơ sở KD (`companies`) | Dân số bán kính (`proxy`) | Đường (`main`/`local`) | Điểm `P1.3` (`50/50`) |
|---|---|---:|---|---:|---:|---:|---|---:|
| **A — Mọt** | `0.5 km` | `59,87` | 94,74 / 2,63 / 84,21 | `41` | `36` | `7.756` | `7` / `51` | `60,39` |
| **B — Highlands 38 Lê Lợi** | `0.5 km` | `53,29` | 94,74 / 2,63 / 57,89 | `43` | `26` | `9.793` | `9` / `17` | `53,82` |
| **C — Lam Cafè 100 Nguyễn Huệ** | `0.5 km` | **`61,84`** | 97,37 / 5,26 / 84,21 | `14` | `37` | `10.169` | `1` / `56` | **`61,84`** |
| **A — Mọt** | `1.0 km` | **`63,16`** | 94,74 / 2,63 / 97,37 | `81` | `111` | `27.598` | `27` / `207` | **`63,68`** |
| **B — Highlands 38 Lê Lợi** | `1.0 km` | `62,70` | 94,74 / 1,32 / 97,37 | `100` | `115` | `34.470` | `45` / `202` | `63,22` |
| **C — Lam Cafè 100 Nguyễn Huệ** | `1.0 km` | `62,50` | 94,74 / 2,63 / 94,74 | `73` | `122` | `37.119` | `25` / `196` | `63,55` |

**Kết luận định lượng từ ma trận độ nhạy (4 bán kính × 5 bộ trọng số = 20 cấu hình):**
- **Ở phạm vi đi bộ gần (`0.5 km`):** **C (`Lam Cafè`, 100 Nguyễn Huệ)** dẫn đầu vững chắc ở **8/8 bộ trọng số** (`+1,32` đến `+2,11` điểm so với A) và cả 3 mức `P1.3` (`70/30`, `50/50`, `30/70`) nhờ áp lực cạnh tranh ghi nhận thấp hơn rõ rệt (`14` quán vs `41–43` quán) và dân số bán kính cao nhất (`10.169`).
- **Ở phạm vi mở rộng (`1.0 km`):** **A (`Mọt`)** dẫn đầu ở 8/8 bộ trọng số nhưng **mọi khoảng cách giữa A, B, C đều `< 1` điểm** (`+0,26` đến `+0,53` điểm). Theo quy tắc `P1.3` của hệ thống, biên `< 1` điểm **không đủ vững để kết luận thắng thua từ bản đồ** — quyết định phải dựa vào giá thuê, đối thủ thực tế và khảo sát.
- **B (`Highlands 38 Lê Lợi`)** thắng **`0/20`** cấu hình trong ma trận 4×5 (bất lợi ở `0.5 km` do diện tích sông Hương cắt vòng và `local = 17` thấp, đồng thời áp lực cạnh tranh mạnh nhất ở `1.0 km` với `100` quán).

---

## 3. Bằng chứng xác minh đối thủ & mặt bằng thật (P1.2 — `observed / remote-verified`)

### 3.1 Nhóm đối thủ cà phê (`15` quán bảng chính + `5` điểm đối chứng)
Chi tiết URL từng quán xem tại [p1-competitors-verified.md](./p1-competitors-verified.md):
- **Mặt bằng giá thị trường thực tế (`n = 14` quán có giá công khai):**
  - Cà phê muối truyền thống: **`20.000–35.000 đ`** (trung vị `27.500 đ` — *Cà phê muối 10 Nguyễn Lương Bằng*).
  - Quán học tập / địa phương: **`10.000–45.000 đ`** (trung vị **`31.250 đ`** — *Mọt 24–45k, Hanok 25–45k, Gạo 18–38k, July 10–35k*; *Lam Cafè 12–35k*).
  - Specialty / bakery & brunch: **`20.000–60.000 đ`** (trung vị **`40.000 đ`** — *đa:mê 30–50k, TA Café 20–60k, PhinHolic 29–60k*).
  - Chuỗi nội địa & quốc tế: **`29.000–80.000 đ`** (trung vị `55.000 đ` — *Highlands 29–65k / 32–80k, Katinat 35–70k, Phê La 45–75k, Cộng 35–75k*) và **`50.000–120.000+ đ`** (*Starbucks Sông Hương*).
- **Sai lệch dữ liệu OSM đã phát hiện khi đối chiếu:**
  - `13/15` quán khớp OSM (`86,7%`), nhưng **`Highlands Vincom Plaza (50A Hùng Vương)`**, **`Highlands VTV (02 Lý Thường Kiệt)`** và **`July Coffee (109 Nguyễn Huệ)`** bị **thiếu hẳn trên OSM**.
  - **`The Coffee House (61 Võ Thị Sáu)`** đã đóng cửa (tái cơ cấu 2024–2025).
  - Phát hiện **6 điểm gắn nhãn sai `kind="cafe"`** trong bán kính `1 km` (`Cơm Tấm Thúng`, `Bưu Điện`, `Quần cháy`, `Binancians`, `Không gian sáng tạo tuổi thơ`, `Ding tea`).

### 3.2 Nhóm mặt bằng cho thuê & rủi ro ngập lụt (`6` tin rao đơn lẻ có mã tin + `5` đối chứng Phố Tây)
Chi tiết mã tin & URL nguồn xem tại [p1-premises-verified.md](./p1-premises-verified.md):
- **Khung giá thuê công khai ngày `24/12/2026` (quán ~50–90 m²):**
  - **Kiệt ô tô / cận lõi (đại diện cụm A):** **`8–12 tr/tháng`** (neo theo `MB-04` gần Trường Chinh `8 tr / 80 m²`, `TC-02` kiệt ô tô Nguyễn Công Trứ `17 tr / 210 m² sàn = 81k/m²`).
  - **Phố nhánh / phố dịch vụ loại 2 (đại diện cụm C & Bến Nghé/Nguyễn Công Trứ):** **`15–22 tr/tháng`** (neo theo `TC-01` Nguyễn Công Trứ `15 tr / 45 m²`, `MB-02` Bến Nghé `17 tr / 51 m²`, `MB-03` Hai Bà Trưng `30 tr / 120 m² đất`).
  - **Mặt tiền trục chính thương mại (đại diện cụm B):** **`18–35+ tr/tháng`** (neo theo `MB-01` Lê Lợi `18 tr / 30 m² trệt – 90 m² sàn`, `MB-05` Bà Triệu `35 tr / 160 m² sàn`, `MB-06` Hùng Vương `42 tr / 225 m²`).
- **Rủi ro ngập lụt (`access / flood`):** Lũ lịch sử **10/2025** (trạm Kim Long đạt đỉnh **`5,05 m`** ngày 27/10 và **`4,93 m`** ngày 29/10, 32 phường/xã ngập) và **11/2023** (`4,34 m`) gây ngập nặng Ngã 6 Hùng Vương – Bến Nghé (`0,5–0,6 m`), Bà Triệu – Trường Chinh, Lê Lợi, Hai Bà Trưng, Nguyễn Huệ. Do đó, mọi phương án tài chính cần dự phòng **5–10 ngày gián đoạn/năm** và ưu tiên nhà có **cốt nền cao / 2 tầng** để sơ tán thiết bị.

---

## 4. Bảng kiểm chứng 5 trục (`VerificationPanel`) cho 3 vị trí Case Study

| Trục kiểm chứng | Điểm A — Cụm kiệt Nguyễn Công Trứ (`Mọt`) | Điểm B — Trục chính Lê Lợi (`Highlands 38`) | Điểm C — Phố loại 2 Nguyễn Huệ (`Lam Cafè`) |
|---|---|---|---|
| **1. Hiện diện (`presence`)** | **Đã xác minh (từ xa)** — `Mọt`, `Hanok`, `Gạo` đang hoạt động; `The Coffee House 61 Võ Thị Sáu` đã đóng | **Đã xác minh (từ xa)** — `Highlands 38`, `Phê La 30`, `Katinat 112`, `Starbucks` đang mở | **Đã xác minh (từ xa)** — `Lam Cafè` đang mở; bổ sung `July Coffee 109` & `Nhà Quìn` gần ĐH KH |
| **2. Giá bán (`price`)** | **Đã xác minh (từ xa)** — Quán học tập lân cận `24–45k` (trung vị cụm ~`31–35k`) | **Đã xác minh (từ xa)** — Chuỗi lớn áp đảo `29–80k` (Starbucks `50–120k+`) | **Đã xác minh (từ xa)** — Phân khúc sinh viên mềm hơn `10–35k`, specialty nhẹ `30–50k` |
| **3. Giá thuê (`rent`)** | **Mới có tin rao tham chiếu** (`8–17 tr` tùy kiệt/mặt tiền NCT; chưa gọi chốt chủ nhà) | **Mới có tin rao tham chiếu** (`18 tr` nhà nhỏ 30 m² trệt Lê Lợi; `30–42 tr` mặt bằng chuẩn) | **Mới có tin rao tham chiếu** (`15–22 tr` khung phố loại 2 Bến Nghé/Hai Bà Trưng/cận ĐH) |
| **4. Lối vào & ngập (`access`)** | **Chưa kiểm tra thực địa** — Kiệt nhỏ hạn chế nhận diện vãng lai; cần đo cao độ nền chống ngập | **Chưa kiểm tra thực địa** — Mặt tiền lớn nhưng vỉa hè/đỗ xe máy & ngập lũ sông Hương cần đo | **Chưa kiểm tra thực địa** — Gần cụm SV thuận đi bộ/xe máy; tuyến Nguyễn Huệ từng ngập 10/2025 |
| **5. Pháp lý (`legal`)** | **Chưa kiểm tra** *(chờ kiểm tra HĐ thuê, quyền cải tạo điện/nước, PCCC trước khi cọc)* | **Chưa kiểm tra** *(chờ kiểm tra HĐ thuê, PCCC, thời gian miễn thuê thi công)* | **Chưa kiểm tra** *(chờ kiểm tra HĐ thuê, PCCC, điều khoản miễn giảm khi thiên tai)* |

---

## 5. Kịch bản tài chính & đối chiếu vị trí vs hòa vốn (`assumed` → `computed`)

Neo giá bán trung bình vào trung vị P1.2 (`35.000 đ` cho quán học tập ở A & C; `45.000 đ` cho mô hình trục chính ở B) và khung thuê từ P1.2 (`12M` kiệt A, `22M` phố loại 2 C, `35–45M` mặt tiền lớn trục chính B — trích nguyên kết quả chạy hàm `financeReadout` & `evaluateCandidate` từ `p1-gis-scoring-baseline.md`, `30 ngày/tháng`, **lưu ý: cần trừ thêm 5–10 ngày gián đoạn mùa mưa khi lập ngân sách năm**):

| Kịch bản giả định | Thuê / Định phí tháng | Giá / Biến phí / Biên | Hòa vốn (`đơn/ngày`) | Đơn giả định/ngày | Thặng dư tháng | Hoàn vốn `fitOut` | Trạng thái `evaluateCandidate` (`rentConfirmed=false`) |
|---|---|---|---:|---:|---:|---:|---|
| **A — Cụm kiệt NCT** | `12M` / `38M` *(fitOut `250M`)* | `35k` / `13k` / `22k` | **`58`** | `85` | **`+18,1M`** | **`13,8 tháng`** | **`priority_survey`** *(Ưu tiên khảo sát)* |
| **B — Trục chính Lê Lợi** | `45M` / `88M` *(fitOut `350M`)* | `45k` / `16k` / `29k` | **`102`** | `120` | `+16,4M` | `21,3 tháng` | **`priority_survey`** *(Ưu tiên khảo sát)* |
| **C — Phố loại 2 Nguyễn Huệ** | `22M` / `54M` *(fitOut `300M`)* | `35k` / `13k` / `22k` | **`82`** | `100` | `+12,0M` | `25,0 tháng` | **`priority_survey`** *(Ưu tiên khảo sát)* |

**Khuyến nghị nghiệp vụ rõ ràng (không suy diễn quá dữ liệu):**
1. **Không vội chốt `shortlisted`:** Cả 3 điểm đều dừng đúng ở trạng thái **`priority_survey` (Ưu tiên khảo sát)** vì chưa có xác nhận giá thuê từ chủ nhà (`rentConfirmed = false`), chưa kiểm tra lối vào/ngập thực tế (`access = not_checked`) và chưa có khảo sát khách hàng (`sampleCount = 0 < 5`).
2. **Thứ tự ưu tiên khảo sát tiếp theo (Shortlist 2 ứng viên, loại tạm B cho mô hình vốn vừa):**
   - **Ưu tiên #1 — Cụm C (`100 Nguyễn Huệ` / cận ĐH Khoa Học – Sư Phạm):** Dẫn đầu GIS ở `0.5 km` (`61,84`, thắng `8/8` trọng số), cạnh tranh trực tiếp thấp nhất (`14` quán), tệp khách sinh viên ổn định. Rủi ro cần kiểm chứng: mức giá chấp nhận chi trả của sinh viên Nguyễn Huệ nghiêng về phân khúc thấp (`10–35k` như `Lam Cafè`, `July`) nên cần chọn mặt bằng thuê quanh **`15–18 tr/tháng`** thay vì `22 tr` để hạ ngưỡng hòa vốn xuống ~`70–75` ly/ngày.
   - **Ưu tiên #2 — Cụm A (kiệt `Nguyễn Công Trứ` / `Bến Nghé`):** Hòa vốn thấp nhất (`58` ly/ngày), hoàn vốn nhanh nhất (`13,8` tháng) nếu giữ được tiền thuê kiệt `8–12 tr/tháng`, dẫn đầu GIS ở `1.0 km` (`63,16`). Rủi ro cần kiểm chứng: mật độ cạnh tranh dày đặc (`41` quán trong `500 m`) đòi hỏi concept khác biệt và điểm kiệt dễ tìm.
   - **Tạm hoãn B (mặt tiền trục chính `Lê Lợi`):** Xếp cuối ở `0.5 km` (`53,29`), thua `0/20` cấu hình độ nhạy, đối đầu trực tiếp các chuỗi vốn lớn (`Highlands`, `Phê La`, `Katinat`, `Starbucks`), và ngưỡng hòa vốn cao (`102` ly/ngày) dễ tổn thương trong mùa mưa bão Huế.

---

## 6. Kiểm chứng xếp hạng GIS bằng dấu vết số thực tế từ xa (P2 — Hướng 1, `TC4, TC5`)

Do giới hạn địa lý không khảo sát trực tiếp ngoài phố tại TP. Huế, nhóm thực hiện **kiểm chứng từ xa có bằng chứng số (Remote Ground-Truthing)** kết hợp **phân tích định lượng độ lệch dữ liệu OSM**:

1. **Đối chiếu 10 điểm xếp hạng GIS vs Dấu vết số thực tế ([p2-remote-ground-truth.md](./p2-remote-ground-truth.md)):**
   - **Nhóm A — 5 điểm Top 5 toàn TP (`matchedPoiCount = 0`, `thinSample = true`):** **4/5 `Mâu thuẫn`** (`P.K Home`, `Kim chi`, `nhà Na`, `TTTM Quảng Điền / chợ Sịa` đều nằm trong khu vực ngoài đời có `5–6+` quán cà phê đang hoạt động nhưng OSM ghi `0`), **1/5 `Cần xác minh thực địa`** (`Minh Bia Lạnh` thiên về trục ăn nhậu).
   - **Nhóm B — 5 điểm lõi Phường Thuận Hóa:** **4/5 `Khớp`** (`A — Mọt` `4,5/5`, `B — Highlands 38 Lê Lợi`, `C — Lam Cafè`, `Hoàng Hạc Cafe` `4,8/5`), **1/5 `Cần xác minh thực địa`** (`43 House Coffee` dấu vết số mỏng).
2. **Định lượng cơ chế méo Top 5 (`OSM Blind-Spot`, [p2-ranking-distortion-analysis.md](./p2-ranking-distortion-analysis.md)):**
   - Trên `1.063` ứng viên đủ 3 trục (`40/35/25`): ở `0.5 km`, **20/20 điểm Top 20** đều có `matchedPoiCount = 0` và **50/50 điểm Top 50** có `matchedPoiCount <= 2`. Điểm cao nhất của nhóm có mật độ cà phê thực (`matched >= 10`, `n = 659`) chỉ đạt **`65,79`**, thấp hơn #1 `P.K Home` (`85,92`) tới **`20,13` điểm**.
   - Nguyên nhân là **"vách đá cạnh tranh"**: chuyển từ `0 → 1` quán cà phê làm bách phân vị cạnh tranh rơi từ **`65,79% → 22,37%`** (`-15,20` điểm tổng ở `0.5 km`) và **`69,74% → 32,89%`** (`-12,90` điểm tổng ở `1.0 km`).
   - Hệ số tương quan hạng Spearman cấp phường (`n = 38`): điểm tổng `cafe` gần như độc lập với mật độ cà phê hiện hữu (**`ρ = +0,0432`**, `p = 0,797` ở `0.5 km`; **`ρ = +0,0877`**, `p = 0,601` ở `1.0 km`), nhưng tương quan rất mạnh với dân số bán kính (**`ρ = +0,86` đến `+0,89`**, `p < 0,0001`). Điều này giải thích vì sao lõi **Phường Thuận Hóa** chỉ xếp `#8/38` (`0.5 km`) và `#11/38` (`1.0 km`) toàn thành phố.
3. **Độ bền thứ hạng Case Study khi hiệu chỉnh lỗi OSM (`-6` nhãn sai, `+3` quán lớn thiếu):**
   - Ở **`0.5 km`**: Thứ hạng **`C (61,84) > A (59,87) > B (53,29)` giữ nguyên tuyệt đối** ở cả 4 kịch bản `S0/S1/S2/S3` và mọi bộ trọng số.
   - Ở **`1.0 km`**: **A (`Mọt`, `63,16`) luôn dẫn đầu**, còn cặp **B–C** nhạy ở biên `< 1` điểm (`S1` đẩy C lên nhì, `S2` đẩy B bằng điểm A) → củng cố khuyến nghị không chốt vị trí chỉ dựa trên điểm GIS khi biên chênh `< 1` điểm.
4. **So sánh hiệu quả thuật toán xếp hạng cũ (`v2`) vs mới (`hue-top-ranking.v3-smoothed`, P0-02):**

| Tiêu chí so sánh | Thuật toán cũ (`hue-site-score.v2`) | Thuật toán mới (`hue-top-ranking.v3-smoothed`) |
|---|---|---|
| **Vách đá cạnh tranh `0 → 1` đối thủ (`0.5 km` / `1.0 km`)** | Rơi thẳng **`-15,20` điểm** (`65,79% → 22,37%`) / **`-12,89` điểm** (`69,74% → 32,89%`) | Được làm trơn thận trọng (`effectivePrior = min(raw, 20%)`): **`+0,14` điểm** (`20,00% → 20,39%`) / **`+0,75` điểm** (`20,00% → 22,15%`) |
| **Top 5 toàn TP `cafe` (`0.5 km`)** | `5/5` là `matchedPoiCount = 0` (`P.K Home` `85,92`, `Kim chi` `85,26`...) | **`5/5` là `tier = high` (`m = 15..18`)**: `Quán Cây Sung` (`65,79`), `Thiên Nhân` (`65,79`), `Lò Bánh` (`65,13`), `Bánh Ép 3 Thị` (`65,13`), `Am Pm Mini Mart` (`65,13`); tách riêng `308` điểm bằng chứng mỏng |
| **Top 5 toàn TP `cafe` (`1.0 km`)** | `5/5` là `matchedPoiCount = 0` (`nhà Na` `81,12`, `Kim Thuận` `79,87`...) | **`5/5` là `tier = high` (`m = 30..46`)**: `Ben Ngu Market` (`67,11`), `Hoàng Hạc Cafe` (`66,45`), `Trạm Dung Coffee` (`65,79`), `BA.LO` (`65,66`), `Deja Vu Coffee` (`65,66`); tách riêng `227` điểm bằng chứng mỏng |
| **3 điểm Case Study (`A / B / C`)** | `0.5 km`: C `61,84` > A `59,87` > B `53,29`; `1.0 km`: A `63,16` > B `62,70` > C `62,50` | **Giữ nguyên 100% điểm & thứ hạng** (cả 3 đều `tier = high`, `m = 14..100`) — đồng bộ nhất quán 3 chiều giữa **Bản đồ Top 5**, **Bảng xếp hạng** và **PDF** |

5. **Tuyên bố trung thực về khảo sát sơ cấp (P1-02):** Toàn bộ hồ sơ trên là **nghiên cứu thứ cấp có kiểm chứng nguồn công khai kết hợp kế hoạch khảo sát thực địa**. Năm hạng mục sơ cấp (`WTP`, tần suất sử dụng, lưu lượng khách qua lại, hành vi chọn điểm, giá thuê chốt với chủ nhà) giữ nguyên trạng thái **`Chưa thu thập`** (không dùng dữ liệu giả); bộ 8 câu hỏi khảo sát chuẩn hóa khớp 1:1 `PrimarySurveyPanel` đã được tích hợp trực tiếp trên trang **Khách hàng** và **Thực địa** để thu thập và nhập dữ liệu thật.

