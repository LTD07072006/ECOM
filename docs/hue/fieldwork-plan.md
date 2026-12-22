# Kế hoạch thực địa (A/B TP Huế)

> **Cảnh báo bắt buộc:** Hai điểm **A — Cà phê Chân Cầu** (`[107.5616013, 16.4539007]`) và **B — Mọt** (`[107.5983449, 16.4695754]`) là **mốc công cộng tham chiếu** trong dữ liệu bản đồ để so sánh, **không phải mặt bằng đã xác nhận đang cho thuê**.  
> Toàn bộ bảng bên dưới để **trống** để nhóm sinh viên tự ghi nhận ngoài hiện trường. **Tuyệt đối không** gán người trả lời giả định cho địa điểm thật ở Huế.

---

## 1. Thông tin mốc tham chiếu & Phạm vi

| Mã mốc | Tên mốc tham chiếu | Tọa độ `[lon, lat]` | Loại mốc | Công việc bắt buộc tại hiện trường (sinh viên thực hiện) |
|---|---|---|---|---|
| **A** | Cà phê Chân Cầu | `[107.5616013, 16.4539007]` | Mốc công cộng tham chiếu | Đứng đúng mốc, chụp ảnh lối vào/bãi xe/mặt tiền, xác minh quán xung quanh, khảo sát khách, đếm lưu lượng 15 phút. |
| **B** | Mọt | `[107.5983449, 16.4695754]` | Mốc công cộng tham chiếu | Đứng đúng mốc, chụp ảnh lối vào/bãi xe/mặt tiền, xác minh quán xung quanh, khảo sát khách, đếm lưu lượng 15 phút. |

---

## 2. Lịch khảo sát & Phân bổ mẫu (`site × dayType × timeSlot`)

Khớp cấu trúc `createDefaultSamplePlan` trong `src/features/hue/research-flow/surveys.ts` (12 ô: 2 mốc × 2 loại ngày × 3 khung giờ).  
*Lưu ý: Mục tiêu kế hoạch không bao giờ được tính là kết quả khảo sát đã thu.*

| Mốc | Loại ngày (`dayType`) | Khung giờ (`timeSlot`) | Ngày thực hiện (YYYY-MM-DD) | Mục tiêu phiếu hợp lệ | Số người được hỏi (`askedCount`) | Số phiếu hợp lệ (`validCount`) | Người phụ trách (bí danh, không PII) | Ghi chú thời tiết / bất thường |
|---|---|---|---|---:|---:|---:|---|---|
| A — Chân Cầu | Ngày thường (`weekday`) | Sáng (`morning`) | | 5 | | | | |
| A — Chân Cầu | Ngày thường (`weekday`) | Trưa (`midday`) | | 5 | | | | |
| A — Chân Cầu | Ngày thường (`weekday`) | Tối (`evening`) | | 5 | | | | |
| A — Chân Cầu | Cuối tuần (`weekend`) | Sáng (`morning`) | | 5 | | | | |
| A — Chân Cầu | Cuối tuần (`weekend`) | Trưa (`midday`) | | 5 | | | | |
| A — Chân Cầu | Cuối tuần (`weekend`) | Tối (`evening`) | | 5 | | | | |
| B — Mọt | Ngày thường (`weekday`) | Sáng (`morning`) | | 5 | | | | |
| B — Mọt | Ngày thường (`weekday`) | Trưa (`midday`) | | 5 | | | | |
| B — Mọt | Ngày thường (`weekday`) | Tối (`evening`) | | 5 | | | | |
| B — Mọt | Cuối tuần (`weekend`) | Sáng (`morning`) | | 5 | | | | |
| B — Mọt | Cuối tuần (`weekend`) | Trưa (`midday`) | | 5 | | | | |
| B — Mọt | Cuối tuần (`weekend`) | Tối (`evening`) | | 5 | | | | |

---

## 3. Lời mời khảo sát tự nguyện & Quy tắc Zero PII

**Lời mời mẫu (nói ngắn gọn dưới 60 giây):**
> *"Chào bạn, nhóm mình là sinh viên đang làm khảo sát học thuật về thói quen đi quán/mua đồ uống quanh khu vực này. Nhóm chỉ xin phép hỏi 4 câu ngắn (khoảng 1 phút), hoàn toàn tự nguyện và **không ghi tên, số điện thoại, email hay vị trí cá nhân**. Bạn có đồng ý tham gia không ạ?"*

- Nếu người được hỏi từ chối: cảm ơn, vẫn cộng `+1` vào `askedCount` (nếu có ghi theo ca) nhưng **không** cộng vào `validCount`.
- **Zero PII bắt buộc:** không ghi tên, số điện thoại, email, tài khoản mạng xã hội, biển số xe hoặc tọa độ GPS cá nhân của người trả lời.
- Phỏng vấn từ xa (nếu dùng bổ sung): chọn `sourceType = remote_interview`, giữ nguyên 4 câu chuẩn và ghi rõ phương pháp chọn mẫu để tránh thiên lệch.

---

## 4. Bộ 4 câu hỏi chuẩn (`INTERVIEW_GUIDE_VI`)

| # | Câu hỏi nguyên văn | Trường dữ liệu | Ghi chú ghi nhận |
|---|---|---|---|
| **Q1** | Hôm nay bạn đến khu vực này để làm gì? | `purpose` | Phân loại mục đích (đi làm, đi học, du lịch, gặp gỡ, mua mang đi). |
| **Q2** | Trong 7 ngày qua bạn mua nhóm sản phẩm này mấy lần? | `weeklyFrequency` | Ghi số nguyên ≥ 0; bỏ trống nếu người trả lời không nhớ rõ. |
| **Q3** | Lần mua gần nhất bạn trả bao nhiêu tiền và mua qua kênh nào? | `recentSpendVnd` / `channel` | Tách rõ mua tại quán (`in_store`) và đặt qua ứng dụng (`app`). |
| **Q4** | Nếu chọn giữa quán cách 3 phút giá 35.000đ và quán cách 10 phút giá 25.000đ, bạn chọn bên nào và vì sao? | `tradeoffChoice` / `tradeoffReason` | Đo mức đánh đổi giữa giá và khoảng cách đi bộ thực tế (`near_35k` / `walk_25k` / `neither`). |

### Bảng ghi phiếu khảo sát khách hàng (trống — in ra giấy hoặc nhập trực tiếp tại `/hue/customers` · `/hue/fieldwork`)

| Mã phiếu (`id`) | Mốc (`A/B`) | Ngày (`weekday/weekend`) | Ca (`morning/midday/evening`) | Q1 `purpose` | Q2 `weeklyFrequency` | Q3 `recentSpendVnd` | Q3 `channel` | Q4 `tradeoffChoice` | Q4 lý do | WTP riêng (nếu hỏi thêm) | Nguồn (`field` / `remote_interview`) |
|---|---|---|---|---|---:|---:|---|---|---|---|---|
| | | | | | | | | | | | |
| | | | | | | | | | | | |
| | | | | | | | | | | | |
| | | | | | | | | | | | |
| | | | | | | | | | | | |

---

## 5. Quy tắc đếm lưu lượng 15 phút

- **Thời lượng bắt buộc:** nhập `durationMinutes > 0` (khuyến nghị chuẩn **15 phút**/phiên). Bản ghi mới không được để trống thời lượng; bản ghi cũ thiếu thời lượng giữ `null`, **không** tự ép thành 15 phút.
- **Công thức quy đổi tham khảo:**  
  `tốc độ (lượt đi qua/giờ) = peopleCount × (60 / durationMinutes)`  
  *Ví dụ minh họa quy tắc:* `90 người / 15 phút = 360 lượt đi qua/giờ` — đây là **lưu lượng người đi qua**, **KHÔNG PHẢI** số đơn hàng hay số khách bước vào quán.
- Đứng cố định tại một `standPoint`, ghi rõ hướng đếm (`direction`), thời tiết (`weather`) và bất thường (`anomalyNote` như mưa lớn, kẹt xe, lễ hội).

| Mã phiên (`id`) | Mốc | Ngày & giờ (`timeWindow`) | Thời lượng (phút) | Hướng đếm (`direction`) | Vị trí đứng (`standPoint`) | Thời tiết | Số người (`peopleCount`) | Quy đổi (lượt/giờ) | Bất thường |
|---|---|---|---:|---|---|---|---:|---:|---|
| | A | | 15 | | | | | | |
| | A | | 15 | | | | | | |
| | B | | 15 | | | | | | |
| | B | | 15 | | | | | | |

---

## 6. Xác minh giá đối thủ, mặt bằng, giá thuê & pháp lý (4 trục độc lập)

Bốn loại kiểm tra **bắt buộc ghi nhận tách biệt** theo đúng `VerificationChecks` (`evaluation.ts`):

1. **Hiện diện (`presence`):** quán/mặt bằng trên bản đồ còn mở cửa, đã đóng, hay phát hiện mới ngoài bản đồ (`outsideMapList = true`).
2. **Giá (`price`):** ghi theo đúng **tên món + khẩu phần + kênh** (`in_store` / `app`), tách rõ giá thường (`regularPriceVnd`) và giá khuyến mãi (`promoPriceVnd` + điều kiện). Phương thức xác minh hợp lệ: `on_site_menu` (thực đơn tại quán), `receipt` (biên lai), `public_menu` (menu công khai), `photo_board` (ảnh bảng giá).
3. **Giá thuê (`rent`):** chỉ đánh dấu đã xác minh khi có thông tin trực tiếp từ chủ nhà/môi giới đáng tin kèm ngày ghi nhận; **không** suy ra giá thuê từ mốc công cộng tham chiếu.
4. **Pháp lý (`legal`):** tách riêng giấy phép kinh doanh, quyền cho thuê/sử dụng mặt bằng; **không** suy từ Overture/OSM.

### Bảng khảo sát giá đối thủ (trống)

| Mã (`id`) | Mốc | Tên quán (`shopName`) | Mã POI bản đồ (nếu có) | Ngoài bản đồ? | Món & khẩu phần | Kênh (`in_store`/`app`) | Giá thường (đ) | Giá KM (đ) & điều kiện | Cách xác minh | Ngày quan sát |
|---|---|---|---|---|---|---|---:|---|---|---|
| | | | | | | | | | | |
| | | | | | | | | | | |
| | | | | | | | | | | |
| | | | | | | | | | | |

### Bảng xác minh hiện diện / giá thuê / pháp lý (trống)

| Mốc | Hạng mục kiểm tra | Trạng thái (`verified`/`conflict`/`not_checked`/`not_applicable`) | Cơ sở trên bản đồ | Quan sát thực tế | Ngày quan sát | Hành động tiếp theo |
|---|---|---|---|---|---|---|
| A — Chân Cầu | Hiện diện (`presence`) | | | | | |
| A — Chân Cầu | Giá (`price`) | | | | | |
| A — Chân Cầu | Giá thuê (`rent`) | | | | | |
| A — Chân Cầu | Pháp lý (`legal`) | | | | | |
| B — Mọt | Hiện diện (`presence`) | | | | | |
| B — Mọt | Giá (`price`) | | | | | |
| B — Mọt | Giá thuê (`rent`) | | | | | |
| B — Mọt | Pháp lý (`legal`) | | | | | |

---

## 7. Khử trùng, ghi nguồn & Quy tắc tổng hợp

- **Khử trùng:** mỗi bản ghi có `id` duy nhất (lưu lặp theo `id` sẽ ghi đè idempotent). Đối thủ khi đếm `checkedCompetitors` khử trùng theo `matchedPoiId` (nếu có) hoặc tên quán chuẩn hóa `shopName`. Khi cộng gộp nhiều khu vực có khả năng giao nhau, bắt buộc dùng mã điểm chung để tránh đếm kép.
- **Ghi nguồn bắt buộc:** mọi bản ghi phải có `observedAt` (ngày quan sát thực tế) và `sourceType` (`field`, `remote_interview`, `public_menu`, `group_summary`). Không bao giờ thay ngày quan sát bằng ngày xuất PDF.
- **Tổng hợp an toàn:**
  - **Không** cộng dồn dòng `group_summary` vào số phiếu cá nhân.
  - **Không** lấy trung bình của các số trung vị.
  - Chỉ hiển thị thống kê tổng hợp khách hàng khi số phiếu cá nhân hợp lệ đạt ngưỡng `minSample`.
  - Mức chi gần nhất (`recentSpendVnd`), sẵn sàng trả (`willingnessToPayVnd`) và lựa chọn giả định Q4 (`tradeoffChoice`) luôn để riêng.
- **Phân công thực thi:** Nhóm sinh viên **trực tiếp thực hiện tại Huế** các bước mục 2, 4, 5, 6 (đi thực địa, hỏi khách, chụp menu/bảng giá, đếm 15 phút, liên hệ chủ mặt bằng nếu tìm được mặt bằng thật), sau đó nhập vào `/hue/customers` hoặc `/hue/fieldwork` và xuất JSON sao lưu để gộp nhóm.
