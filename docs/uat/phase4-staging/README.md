# Giai đoạn 4 — Staging thật, UAT có ký nhận, Rà soát pháp lý & Cổng thương mại hóa thận trọng (§7–§8)

Thư mục này là bộ điều hành **Giai đoạn 4**, kết nối trực tiếp hạ tầng phần mềm đã xây dựng ở Giai đoạn 1–3 với việc dựng **staging thật (Managed PostGIS + TLS)**, chạy **probe dịch vụ thật (`ops:readiness --probe`)**, đo **ngân sách hiệu năng toàn hành trình (`bench:journey`)**, lấy **ý kiến đơn vị tư vấn pháp lý độc lập**, ký **biên bản nghiệm thu tách 3 trạng thái** và áp dụng **cổng thương mại hóa thận trọng (§7.2)**.

> **Nguyên tắc trung thực §8.3 & §7.2:** Phần mềm đã xây không đồng nghĩa đã xác minh ngoài hạ tầng thật hay đã chứng minh được khả năng bán hàng. Không ghi nhận "Đạt" cho staging probe, ký duyệt pháp lý hay dự báo doanh thu khi chưa có bằng chứng thực tế từ môi trường và khách hàng thật.

## 1. Thành phần trong thư mục

| Tài liệu | Mục đích |
| --- | --- |
| [staging-deployment-runbook.md](./staging-deployment-runbook.md) | Hướng dẫn triển khai `docker-compose.staging.yml` lên Managed PostGIS + TLS, cấu hình proxy/secrets/WeMap/Valhalla/AI/Resend, chạy `ops:staging:preflight`, `ops:readiness --probe` và rollback. |
| [three-state-acceptance-certificate.md](./three-state-acceptance-certificate.md) | Biên bản nghiệm thu tách rõ 3 trạng thái (**Đã thiết kế / Đã xây dựng / Đã xác minh**) và chữ ký của Pilot Owner, Steward, Reviewer độc lập, Tư vấn pháp lý. |
| [independent-legal-counsel-brief.md](./independent-legal-counsel-brief.md) | Hồ sơ rà soát pháp lý độc lập cho **Luật 91/2025/QH15**, **Luật 122/2025/QH15**, **Nghị định 342/2026/NĐ-CP**, bản quyền bản đồ/POI và miễn trừ tư vấn đầu tư. |
| [commercialization-validation-gate.md](./commercialization-validation-gate.md) | Cổng thẩm định thương mại hóa §7.2 (loại bỏ các giả định doanh thu/chi phí chưa kiểm chứng, đặt tiêu chí từ phỏng vấn sẵn sàng chi trả thật trước khi chọn gói báo cáo hay SaaS). |

## 2. Trình tự triển khai Giai đoạn 4

1. **Kiểm tra cấu hình staging (không in bí mật):**
```powershell
bun run ops:staging:preflight --strict
```
2. **Dựng stack staging trên Managed PostGIS + TLS & migrate/seed pháp lý:**
```powershell
docker compose -f docker-compose.staging.yml build
bun run db:migrate
bun run db:seed:legal
docker compose -f docker-compose.staging.yml up -d
```
3. **Chạy probe dịch vụ thật & đo ngân sách hiệu năng toàn hành trình (`map → profile → compare → decision → export`):**
```powershell
bun run ops:readiness --probe --strict
bun run bench:journey --origin=https://staging.example.vn --rounds=5 --strict --out=staging-journey-report.json
bun run db:audit:boundaries --strict
```
4. **Hoàn tất rà soát pháp lý độc lập & ký biên bản 3 trạng thái:** Ghi nhận tham chiếu ý kiến tư vấn pháp lý trong [independent-legal-counsel-brief.md](./independent-legal-counsel-brief.md) và ký [three-state-acceptance-certificate.md](./three-state-acceptance-certificate.md).
5. **Đánh giá thương mại hóa thận trọng (§7.2):** Chỉ mở bước đánh giá thương mại sau khi đạt đủ điều kiện trong [commercialization-validation-gate.md](./commercialization-validation-gate.md).
