# Biên bản nghiệm thu tách 3 trạng thái (§8.3) — Giai đoạn 4

Tài liệu này phân biệt bắt buộc **ba mức độ hoàn thành** để bảo đảm minh bạch khi bàn giao cho lãnh đạo dự án, hội đồng thẩm định và người dùng pilot:
- **Đã thiết kế:** Có trong tài liệu đặc tả thiết kế & kiến trúc.
- **Đã xây dựng trên phần mềm:** Đã cài đặt trong mã nguồn, schema PostgreSQL, API, giao diện và vượt qua kiểm thử tự động (unit/integration/build).
- **Đã xác minh thực tế:** Đã nạp dữ liệu hiện trường được duyệt (`is_demo = false`), chạy probe hạ tầng staging thật có TLS và có người ký nhận.

## 1. Bảng đối chiếu 3 trạng thái theo từng phân hệ

| Phân hệ / Hạng mục | Đã thiết kế (§) | Đã xây dựng trên phần mềm | Đã xác minh thực tế (Staging & Dữ liệu thật) | Điều kiện để chuyển sang "Đã xác minh" |
| --- | --- | --- | --- | --- |
| Danh mục 34 tỉnh/3.321 xã (`VN_ADMIN_2025_07`) & ranh giới | Có (§2.1, §3.1) | **Có** (PostGIS + `db:audit:boundaries` + `db:import:boundaries`) | _Một phần_ (đã nạp 34 ranh giới; còn 57 cặp chồng lấn `8.92 km²` chờ chủ dữ liệu ký duyệt) | `bun run db:audit:boundaries --strict` đạt exit `0` |
| Chỉ tiêu thứ cấp & so sánh đa tỉnh/đa ngành | Có (§2.1, §3.1, §4) | **Có** (7 ngành, xử lý missing data không quy 0, cảnh báo lệch kỳ/nguồn) | _Chờ UAT staging_ | Pilot Owner ký ca T01–T03 trên dữ liệu tương đồng |
| 5 chỉ tiêu Needs/Wants (§2.5) & Phân khúc 4 chiều (§2.3) | Có (§2.3, §2.5) | **Có** (`survey-framework.ts`, `segmentProfile`, `survey:aggregate`, quy trình 4 mắt) | _Chưa_ (`verifiedSurvey = 0`) | Đưa ~15 phỏng vấn & ~120 khảo sát thật qua Steward + Reviewer độc lập |
| Khu công nghiệp, lô đất & ngập lụt | Có (Site selection & UAT) | **Có** (`db:register:park`, `/portal`, `db:seed:flood`, 4 mắt) | _Chưa_ (chỉ có dữ liệu demo: 12 lô, 1 nguồn ngập) | Nạp hồ sơ thật có `provenance`, `recentParcels > 0`, `flood > 0` |
| Khung pháp lý & văn bản 2025–2026 (`91/2025`, `122/2025`, `342/2026`) | Có (§6) | **Có** (`legal-readiness.ts` + DB seed `20` văn bản / `32` checklist items) | _Chưa_ | Có văn bản/biên bản rà soát của đơn vị tư vấn pháp lý độc lập |
| Hạ tầng Staging Managed PostGIS + TLS & Probe | Có (Operational Readiness) | **Có** (`docker-compose.staging.yml`, `ops:staging:preflight`, `ops:readiness --probe`) | _Chưa_ | Chạy `ops:readiness --probe --strict` đạt trên staging Managed PostGIS + TLS |
| Ngân sách hiệu năng toàn hành trình (`bench:journey`) | Có (Sprint 4 & Phase 9) | **Có** (`bench:journey`, đã đo chuẩn trên localhost production build) | _Chờ đo trên staging thật_ | Ghi nhận `bench:journey --strict` đạt trên URL HTTPS staging thật |
| Thương mại hóa (§7.2) | Có (§7.2 thận trọng) | **Có** (chính sách minh bạch, loại bỏ số liệu giả định) | _Chưa_ | Có bằng chứng phỏng vấn nhu cầu trả tiền thật |

## 2. Xác nhận nghiệm thu T01–T06 trên Staging thật (§8.2)

- [ ] **T01 – Map layer:** Bật/tắt lớp dữ liệu, xem đúng đơn vị, kỳ, nguồn HTTPS, phiên bản địa giới sạch (`0` cặp chồng lấn).
- [ ] **T02 – Search:** Tìm tỉnh/xã và lọc số liệu; giá trị thiếu hiển thị nhãn riêng.
- [ ] **T03 – Cross-market compare:** So sánh 2–3 tỉnh thí điểm; hiện cảnh báo khi lệch kỳ/nguồn/định nghĩa.
- [ ] **T04 – Customer insight:** Hiển thị khảo sát thật (`is_demo = false`, đã xác minh 4 mắt) cùng cảnh báo §2.5 và ca thiếu bằng chứng.
- [ ] **T05 – Decision score:** Chấm điểm đúng công thức minh họa khi đủ dữ liệu thật; chặn chấm điểm khi thiếu bằng chứng.
- [ ] **T06 – Traceability:** Truy vết tới nguồn gốc, ngày xác minh, phương pháp, giấy phép và tham chiếu phê duyệt.

## 3. Khối chữ ký nghiệm thu

| Vai trò | Họ tên & Đơn vị | Nội dung xác nhận | Ngày ký | Chữ ký / Tham chiếu biên bản |
| --- | --- | --- | --- | --- |
| **Pilot Owner** | | Xác nhận chạy đủ luồng T01–T06 và báo cáo hiệu năng `bench:journey` trên staging thật | | |
| **Data Steward** | | Xác nhận công bố dữ liệu nguồn thật, ẩn danh khảo sát & ranh giới sạch | | |
| **Reviewer độc lập** | | Xác nhận kiểm tra chéo 4 mắt tách biệt người công bố | | |
| **Đơn vị tư vấn pháp lý** | | Xác nhận ý kiến rà soát độc lập theo [independent-legal-counsel-brief.md](./independent-legal-counsel-brief.md) | | |
