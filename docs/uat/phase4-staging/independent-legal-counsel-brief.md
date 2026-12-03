# Hồ sơ rà soát độc lập của Đơn vị tư vấn pháp lý (§6 & Giai đoạn 4)

Tài liệu này là đầu vào rà soát chính thức cho luật sư / đơn vị tư vấn pháp lý độc lập trước khi mở staging cho nhà đầu tư thật. Theo §6 của tài liệu thiết kế, ECOM **chỉ hiển thị danh sách điều kiện cần kiểm tra và dẫn tới văn bản chính thức**, tuyệt đối **không** tự kết luận *"Đủ điều kiện gia nhập thị trường"* thay cho chuyên gia pháp lý.

## 1. Trọng tâm rà soát văn bản 2025–2026 đã tích hợp trong ECOM

| Văn bản pháp luật | Ngày hiệu lực | Trạng thái trong hệ thống (`legal-readiness.ts`) | Điểm yêu cầu tư vấn pháp lý xác nhận | Kết luận / Ghi chú của Tư vấn pháp lý |
| --- | --- | --- | --- | --- |
| **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15** | `2026-01-01` | Đã bổ sung vào `canonicalLegalReferences` (`ENT_PDPL_91_2025`), trạng thái `needs_specialist_review` | 1. Căn cứ xử lý, mẫu đồng thuận, quyền xóa và thời hạn lưu tại form investor inquiry (`/api/inquiries`, `privacy.ts`).<br>2. Quy trình ẩn danh & chặn PII (`survey:aggregate`) đối với khảo sát thực địa.<br>3. Vai trò Bên kiểm soát / Bên xử lý dữ liệu và nhu cầu lập DPIA/TIA nếu chuyển dữ liệu xuyên biên giới. | _Chờ ý kiến luật sư_ |
| **Luật Thương mại điện tử 122/2025/QH15** | `2026-07-01` | Đã bổ sung vào `retail` (`RETAIL_ECOMMERCE_122`) và `enterprise` (`ENT_ECOMMERCE_122`), trạng thái `needs_specialist_review` | 1. Xác định rõ ECOM chỉ là hệ thống Market Intelligence (không có giỏ hàng, thanh toán, khớp lệnh B2B/B2C).<br>2. Đánh giá điều kiện cho người dùng cuối thuộc ngành TMĐT khi sử dụng checklist này để hoạch định gia nhập thị trường. | _Chờ ý kiến luật sư_ |
| **Nghị định 342/2026/NĐ-CP** *(hoạt động mua bán hàng hóa của NĐT nước ngoài)* | `2026-10-18` | Đã bổ sung riêng cho ngành `retail` (`RETAIL_FOREIGN_TRADING_342`, không áp mặc nhiên cho ngành khác), trạng thái `needs_specialist_review` | 1. Đối chiếu hiệu lực/chuyển tiếp với Nghị định 09/2018/NĐ-CP (cấp Giấy phép kinh doanh, lập cơ sở bán lẻ, ENT).<br>2. Xác nhận câu chữ miễn trừ để người dùng ngành phi bán lẻ không hiểu nhầm phạm vi áp dụng. | _Chờ ý kiến luật sư_ |

## 2. Rà soát bản quyền dữ liệu, email giao dịch & điều khoản provider

1. **Dữ liệu hành chính & ranh giới:** Cục Thống kê (`VN_ADMIN_2025_07`, Quyết định 19/2025/QĐ-TTg) và OCHA HDX COD-AB v02 (`CC BY 3.0 IGO`) — kiểm tra yêu cầu ghi công công khai trên giao diện và bản xuất CSV/JSON/IC Memo.
2. **Dữ liệu bản đồ & POI (OpenStreetMap ODbL / WeMap / Valhalla):** Xác nhận điều khoản cấp phép hiển thị bản đồ, routing server-side (`WEMAP_SERVER_TOKEN`), thương mại hóa (nếu thu phí báo cáo/SaaS về sau) và cấm sao chép dữ liệu trái phép từ bản đồ khác [10].
3. **Email giao dịch (Resend):** Theo [`.env.example`](../../../.env.example), bật `ECOM_MAIL_TRANSPORT=resend` trên staging/production đòi hỏi xác nhận pháp lý về mẫu thông báo opt-in / opt-out, hủy nhận thông báo dự án và lưu vết thời hạn.

## 3. Bản ghi xác nhận ý kiến tư vấn pháp lý

- **Đơn vị tư vấn / Luật sư phụ trách:** _Chưa ghi nhận_
- **Số hồ sơ / Văn bản tư vấn (`counselReference`):** _Chưa ghi nhận_
- **Ngày ban hành ý kiến:** _YYYY-MM-DD_
- **Phạm vi đã phê duyệt (Staging nội bộ / Pilot có kiểm soát / Thương mại hóa):** _Chưa phê duyệt_
- **Các điều kiện bảo lưu hoặc yêu cầu sửa câu chữ trước khi mở rộng:** _Ghi chi tiết tại đây_
