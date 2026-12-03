# Giai đoạn 3 — Bộ công cụ & Quy trình chuyển từ dữ liệu DEMO sang dữ liệu thật đã xác minh

Thư mục này cụ thể hóa **Giai đoạn 3** theo §2.4, §8.1–§8.3, Kết luận của tài liệu thiết kế hệ thống và [operational-readiness.md](../operational-readiness.md).

> **Nguyên tắc trung thực dữ liệu:** Phần mềm không tự tạo ra kết quả phỏng vấn, khảo sát hay nguồn thực địa. Chỉ các bản ghi thu thập từ hiện trường, có nguồn HTTPS hợp lệ, chứng từ phê duyệt và trải qua quy trình 4 mắt (Steward + Reviewer độc lập) mới được nạp ở chế độ `is_demo = false`.

## 1. Thành phần trong thư mục

| Tệp | Mục đích |
| --- | --- |
| [boundary-overlaps-review.geojson](./boundary-overlaps-review.geojson) | 57 vùng giao cắt thực tế của ranh giới 34 tỉnh/thành xuất trực tiếp từ PostgreSQL (`db:audit:boundaries --review-geojson`). |
| [boundary-overlap-signoff.csv](./boundary-overlap-signoff.csv) | Sổ theo dõi đối chiếu và ký duyệt từng cặp trong 57 cặp chồng lấn (`pair_no` 1–57). |
| [boundary-release.template.json](./boundary-release.template.json) | Mẫu manifest cho lệnh `bun run db:import:boundaries --file=... [--apply]` sau khi xử lý sạch 57 cặp chồng lấn. |
| [interview-guide-b1.md](./interview-guide-b1.md) | Khung ~15 phỏng vấn doanh nghiệp/nhà đầu tư theo Phụ lục B.1 để chốt tối thiểu 5 câu hỏi Market Entry thực (§8.1). |
| [pilot-survey-protocol.md](./pilot-survey-protocol.md) | Quy trình khảo sát thí điểm ~120 phản hồi tại Hà Nội (`01`), TP.HCM (`79`), Đà Nẵng (`48`), chuẩn hóa 5 chỉ tiêu §2.5 & 4 chiều §2.3, tuân thủ Luật 91/2025/QH15. |
| [survey-raw-template.csv](./survey-raw-template.csv) | Tệp CSV tiêu đề chuẩn để nhập dữ liệu phản hồi đã ẩn danh vào `bun run survey:aggregate`. |
| [park-registration.template.json](./park-registration.template.json) | Mẫu hồ sơ đăng ký KCN thật dùng với `bun run db:register:park --file=... [--apply]`. |
| [flood-hazard.template.json](./flood-hazard.template.json) | Mẫu nguồn ngập lụt thật có `provenance` dùng với `bun run db:seed:flood --file=... [--apply]`. |
| [uat-signoff-checklist.md](./uat-signoff-checklist.md) | Biên bản nghiệm thu T01–T06 (§8.2), đối soát 4 mắt và phân tách trạng thái §8.3. |

## 2. Trình tự thực hiện Giai đoạn 3

### Bước 0 — Kiểm tra trạng thái nền hiện tại
```powershell
bun run ops:readiness
bun run db:audit:boundaries
```
Kỳ vọng ban đầu khi chưa nạp dữ liệu thực địa: `verifiedSurvey = 0`, `parcels = 0`, `flood = 0`, `eligibleDemandSectors = []`, và `overlappingPairs = 57`.

### Bước 1 — Nghiên cứu thí điểm ngoài phần mềm (§2.4 & §8.1)
1. Thực hiện ~15 phỏng vấn doanh nghiệp/nhà đầu tư theo [interview-guide-b1.md](./interview-guide-b1.md), chốt tối thiểu 5 câu hỏi Market Entry thực.
2. Triển khai khảo sát thí điểm (~120 phản hồi) theo [pilot-survey-protocol.md](./pilot-survey-protocol.md) trên 2–3 tỉnh/thành đã chọn (`01` Hà Nội, `79` TP.HCM, `48` Đà Nẵng) cho 1 ngành trọng điểm.
3. Điền dữ liệu thô đã ẩn danh vào bản sao của [survey-raw-template.csv](./survey-raw-template.csv) (tuyệt đối không đưa email, SĐT, CCCD, họ tên, địa chỉ chi tiết hoặc mã số thuế).
4. Tổng hợp và kiểm tra bảo vệ PII + định dạng bằng CLI:
```powershell
bun run survey:aggregate --file=raw-pilot.csv --indicator=UNMET_NEEDS_RATE --out=agg-unmet.csv
```
Lặp lại tương ứng cho `PURCHASE_CHANNEL_PREFERENCE`, `WILLINGNESS_TO_PAY_BAND`, `PURCHASE_FREQUENCY` và (nếu là phân khúc B2B) `B2B_SUPPLIER_CRITERIA`.

### Bước 2 — Nạp khảo sát thật qua quy trình 4 mắt (mở khóa T04 & T05)
1. Đăng nhập `/internal/surveys` bằng tài khoản **Steward**:
   - **Tắt cờ DEMO** (`isDemo = false`).
   - Chọn đúng ngành, câu hỏi §2.5, bật phân khúc có cấu trúc 4 chiều B2C/B2B (§2.3), nhập nguồn HTTPS thật, cỡ mẫu và khoảng thời gian.
   - Dán nội dung CSV tổng hợp từ `survey:aggregate` (`provinceCode,sampleSize,optionLabel,valuePercent`), lưu nháp, kiểm tra mục **Kiểm tra chất lượng**, sau đó **Công bố**.
2. **Reviewer độc lập** (khác danh tính với Steward) đăng nhập `/internal/surveys`, mở nghiên cứu đã công bố, đối chiếu chứng từ gốc ngoài hệ thống và bấm **Xác minh khảo sát đã công bố**.
3. Xác minh lại trên `/decision` rằng T04 (hiển thị bằng chứng theo phân khúc + cảnh báo công bố) và T05 (chấm điểm khi đủ dữ liệu và từ chối khi thiếu dữ liệu) hoạt động với `mode = "verified"`.

### Bước 3 — Làm sạch ranh giới 57 cặp chồng lấn & nạp bản sạch
1. Mở [boundary-overlaps-review.geojson](./boundary-overlaps-review.geojson) trong QGIS/công cụ GIS cùng lớp ranh giới 34 tỉnh, đối chiếu từng cặp với nguồn có thẩm quyền và điền quyết định vào [boundary-overlap-signoff.csv](./boundary-overlap-signoff.csv).
2. Khi đã có bộ ranh giới 34 tỉnh/thành được phê duyệt và tính `sha256`, điền bản sao của [boundary-release.template.json](./boundary-release.template.json) và chạy kiểm tra trước khi áp dụng:
```powershell
bun run db:import:boundaries --file=approved-boundaries.json
bun run db:import:boundaries --file=approved-boundaries.json --apply
bun run db:audit:boundaries --strict
```
Yêu cầu: `overlapping_pairs = 0`, `invalid_geometries = 0`, và `db:audit:boundaries --strict` thoát với mã `0`.

### Bước 4 — Thay thế dữ liệu mặt bằng KCN & ngập lụt thật có provenance
1. **KCN & lô đất:** Tạo tổ chức đối tác tại `/internal/portal`, điền bản sao [park-registration.template.json](./park-registration.template.json) từ hồ sơ chủ KCN/IPA, kiểm tra rồi đăng ký:
```powershell
bun run db:register:park --file=approved-park.json
bun run db:register:park --file=approved-park.json --apply
```
Sau đó đối tác nộp lô qua `/portal` và đi qua hai bước Reviewer + Steward khác người duyệt.
2. **Ngập lụt:** Điền bản sao [flood-hazard.template.json](./flood-hazard.template.json) kèm `provenance` (`license`, `reviewedBy`, `reviewedOn`, `approvalRef`) và URL HTTPS thật (không chứa `demo`, không dùng `example.com`):
```powershell
bun run db:seed:flood --file=approved-flood.json
bun run db:seed:flood --file=approved-flood.json --apply
```

### Bước 5 — Nghiệm thu cuối giai đoạn
```powershell
bun run db:migrate
bun run db:check
bun run db:audit:boundaries --strict
bun run ops:readiness --strict
bun run mail:flush --dry-run
```
Hoàn thiện và ký [uat-signoff-checklist.md](./uat-signoff-checklist.md) sau khi mọi cổng trên đạt.
