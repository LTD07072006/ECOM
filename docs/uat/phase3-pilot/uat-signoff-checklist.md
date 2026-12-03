# Biên bản nghiệm thu UAT Giai đoạn 3 (§8.2 & §8.3)

Tài liệu này phân tách rõ ba trạng thái theo §8.3: **Đã thiết kế** — **Đã xây dựng trên phần mềm** — **Đã xác minh bằng dữ liệu thật**.

## 1. Thông tin đợt nghiệm thu

- **Ngành trọng điểm thí điểm:** _Chưa chốt_
- **Các tỉnh/thành thí điểm:** Hà Nội (`01`), TP.HCM (`79`), Đà Nẵng (`48`)
- **Môi trường kiểm thử:** _Staging / Local PostgreSQL_
- **Người phụ trách pilot (Pilot Owner):** _Chưa ký_

## 2. Đối soát nguồn & quy trình 4 mắt (Four-Eyes)

| Hạng mục | Steward (tên & ngày) | Reviewer độc lập (tên & ngày) | Tham chiếu hồ sơ / nguồn | Trạng thái |
| --- | --- | --- | --- | --- |
| Phỏng vấn doanh nghiệp (~15 phỏng vấn, >= 5 câu hỏi Market Entry) | | | [interview-guide-b1.md](./interview-guide-b1.md) | Chưa hoàn tất |
| Khảo sát thí điểm (~120 phản hồi, 5 chỉ tiêu §2.5 & 4 chiều §2.3, `is_demo = false`) | | | `/internal/surveys` + [pilot-survey-protocol.md](./pilot-survey-protocol.md) | Chưa hoàn tất |
| Xử lý 57 cặp ranh giới chồng lấn (`db:audit:boundaries --strict` đạt exit `0`) | | | [boundary-overlap-signoff.csv](./boundary-overlap-signoff.csv) | Chưa hoàn tất |
| Khu công nghiệp & lô đất thật (`is_demo = false`, `provenance != null`) | | | `db:register:park` + `/portal` | Chưa hoàn tất |
| Nguồn dữ liệu ngập lụt thật (`is_demo = false`, `provenance != null`) | | | `db:seed:flood` | Chưa hoàn tất |

## 3. Checklist kiểm thử chức năng bắt buộc T01–T06 (§8.2) bằng dữ liệu thật

| Ca kiểm thử | Hành động kiểm tra | Kết quả kỳ vọng | Người chạy & ngày | Kết quả (Pass/Fail) | Bằng chứng / Ghi chú |
| --- | --- | --- | --- | --- | --- |
| **T01 – Map layer** | Chọn tỉnh; bật/tắt lớp dữ liệu; mở popup chỉ tiêu | Hiện đúng đơn vị, kỳ, nguồn HTTPS, phiên bản địa giới sạch không chồng lấn | | _Chưa chạy với dữ liệu thật_ | |
| **T02 – Search** | Tìm tỉnh/xã; lọc theo điều kiện số liệu | Trả đúng kết quả; giá trị thiếu có nhãn riêng (không quy 0) | | _Chưa chạy với dữ liệu thật_ | |
| **T03 – Cross-market compare** | So sánh Hà Nội – TP.HCM – Đà Nẵng cùng chỉ tiêu | Hiện cảnh báo nếu khác kỳ/nguồn/định nghĩa | | _Chưa chạy với dữ liệu thật_ | |
| **T04 – Customer insight** | Chọn phân khúc B2C/B2B có khảo sát thật & ca chưa có khảo sát | Hiện mẫu, nguồn, cảnh báo §2.5 (WTP/self-report/recall) hoặc nhãn chưa có bằng chứng | | _Chưa chạy với dữ liệu thật_ | |
| **T05 – Decision score** | Đổi trọng số; thử ca đủ dữ liệu thật và ca thiếu dữ liệu | Tính đúng công thức khi `mode = verified`; từ chối chấm điểm khi thiếu bằng chứng | | _Chưa chạy với dữ liệu thật_ | |
| **T06 – Traceability** | Nhấp vào chỉ số và mở hồ sơ nguồn gốc | Hiện nguồn gốc, ngày kiểm tra, phương pháp, giấy phép & mã phê duyệt | | _Chưa chạy với dữ liệu thật_ | |

## 4. Kết quả cổng nghiệm thu kỹ thuật cuối giai đoạn

- [ ] `bun run db:migrate`
- [ ] `bun run db:check`
- [ ] `bun run db:audit:boundaries --strict` (exit code `0`, `0` cặp chồng lấn)
- [ ] `bun run ops:readiness --strict` (exit code `0`, `verifiedSurvey > 0`, `recentParcels > 0`, `flood > 0`)
- [ ] `bun run mail:flush --dry-run`
