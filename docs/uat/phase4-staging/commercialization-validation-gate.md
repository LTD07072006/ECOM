# Cổng kiểm chứng giá trị thương mại thận trọng (§7.2)

Tài liệu này khóa chặt kỷ luật thương mại hóa theo **§7.2** của báo cáo thiết kế:
- **Không sử dụng các con số giả định chưa kiểm chứng** từ báo cáo gốc (`90 triệu đồng/hồ sơ`, `42 triệu đồng chi phí trực tiếp`, `180 triệu đồng chi phí cố định/tháng`) để chứng minh tính khả thi tài chính.
- Chỉ mở bước đóng gói thương mại sau khi có **bằng chứng nhu cầu trả tiền thật** từ chính nhóm doanh nghiệp/nhà đầu tư và đơn vị tư vấn tham gia phỏng vấn & dùng thử staging.

## 1. Lộ trình đánh giá theo 2 tầng sản phẩm (§7.2)

| Tầng sản phẩm | Định vị | Điều kiện mở cổng tối thiểu (Gate) | Tình trạng hiện tại |
| --- | --- | --- | --- |
| **B-Lite Staging / Nghiệm thu nghiên cứu** | Hệ thống web + hồ sơ dữ liệu + kiểm chứng T01–T06 | Hoàn tất Giai đoạn 3 (dữ liệu thật 4 mắt, 0 chồng lấn ranh giới) + Giai đoạn 4 (staging probe + pháp lý độc lập) | _Đang hoàn thiện quy trình_ |
| **Gói ngắn hạn: Báo cáo nghiên cứu ngành/địa bàn có kiểm chứng nguồn** | Đầu ra theo từng thương vụ (`dossier` kết hợp desk research + khảo sát thật + legal checklist + site screening, xuất JSON/CSV/IC Memo) | Có `>= 5` cuộc phỏng vấn khách hàng mục tiêu (Strategy / Market Research / Tư vấn FDI) xác nhận bài toán thực tế, mức độ tin cậy của quyết định và **dấu hiệu sẵn sàng trả phí** cho báo cáo đặt hàng; toàn bộ nguồn dữ liệu trong báo cáo được phép sử dụng cho mục đích thương mại | _Chưa mở cổng — chưa có phỏng vấn thương mại_ |
| **Gói dài hạn: SaaS đa khách hàng** | Thuê bao truy cập nền tảng thường xuyên | Đạt đủ điều kiện của Gói ngắn hạn **VÀ** có bằng chứng nhu cầu sử dụng lặp lại hàng quý/tháng (`>= 3` tổ chức pilot cam kết sử dụng định kỳ), chi phí cấp phép thương mại cho bản đồ/POI/Valhalla/Resend/AI đã được tính đầy đủ vào mô hình đơn vị giá | _Chưa xem xét (dài hạn)_ |

## 2. Nhật ký kiểm chứng nhu cầu trả tiền từ phỏng vấn doanh nghiệp thật

> Tuyệt đối không nhập ước lượng giả định vào bảng này. Chỉ ghi nhận phản hồi thu thập được từ các cuộc phỏng vấn B2B/nhà đầu tư thực tế (mã ẩn danh `INT-xx`).

| Mã phỏng vấn | Vai trò người quyết định | Quyết định Market Entry họ thực sự cần | Phản hồi sau khi dùng thử Staging B-Lite | Nhu cầu gói Báo cáo vs SaaS | Bằng chứng sẵn sàng trả tiền / mức giá tham chiếu thực tế |
| --- | --- | --- | --- | --- | --- |
| _Chưa có dữ liệu_ | | | | | |

## 3. Điều kiện dừng hoặc thu hẹp (§8.3 — R5 & R6)

- Nếu doanh nghiệp phỏng vấn chỉ xem bản đồ cho biết mà không dùng dữ liệu/decision support để ra quyết định gia nhập thị trường (**R5**): giữ sản phẩm ở dạng **Market Intelligence & Research Brief** phục vụ nghiên cứu nội bộ hoặc báo cáo tư vấn đặt hàng, **không đầu tư xây SaaS thu phí**.
- Chỉ xây dựng bảng giá / dự toán tài chính mới khi đã thu thập đủ chi phí cấp phép dữ liệu thương mại thực tế (bản đồ, POI, routing, AI, mail) và tối thiểu một vòng khảo sát định giá độc lập.
