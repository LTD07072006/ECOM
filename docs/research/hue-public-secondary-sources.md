# Nguồn công khai thứ cấp cho demo Market Research Huế

Cập nhật 28/12/2026. Tài liệu này chỉ ghi nhận nguồn công khai để làm đầu vào tham khảo hoặc giả định kịch bản. Nguồn công khai không thay thế khảo sát hiện trường, dữ liệu giao dịch hoặc hợp đồng của một địa điểm cụ thể.

## Nguồn đã kiểm tra

| Dữ liệu | Giá trị có thể dùng | Nguồn | Cách gắn nhãn trong hệ thống |
|---|---:|---|---|
| Giá Phin Sữa Đá của Highlands | 29.000 đ | [Highlands Coffee](https://www.highlandscoffee.com.vn/vn/phin-sua.html) | Nguồn công khai, giá tham khảo. Không coi là giá của A/B/C nếu chưa xác định đúng cửa hàng và thời điểm. |
| Địa điểm Highlands ở Mường Thanh Huế | 38 Lê Lợi | [Danh sách cửa hàng trong chương trình Mastercard của Highlands](https://www.highlandscoffee.com.vn/vn/uu-dai-thanh-toan-mastercard-contactless-tai-highlands-coffee.html) | Đối chiếu địa chỉ POI. Không coi là xác minh hiện diện tại thời điểm hiện tại nếu trang không có ngày cập nhật rõ. |
| Phí ShopeeFood | 25% | [ShopeeFood Merchant](https://merchant.shopeefood.vn/edu/article/phi-mo-gian-hang-va-chiet-khau-tren-shopeefood-la-bao-nhieu) | Tham số mô phỏng riêng cho ShopeeFood. Cần ghi ngày truy cập và kiểm tra hợp đồng trước khi dùng thật. |
| Phí GrabFood | Theo hợp đồng dịch vụ | [GrabFood Merchant](https://www.grab.com/vn/en/merchant/food/) | Không tự điền 25%. Để người dùng nhập theo hợp đồng/đối soát. |
| Giá chào thuê Chi Lăng, Phú Xuân | 22 triệu đ/tháng, 135 m², mặt tiền 6,4 m | [Batdongsan.com.vn](https://batdongsan.com.vn/cho-thue-nha-mat-pho-duong-chi-lang-phuong-phu-xuan-tp-hue/cho-tien-kinh-doanh-chinh-chu-pr46482911) | Tin đăng 21/12/2026, hạn 05/01/2027. Giá chào thuê tham khảo cho mặt bằng tương đồng. Không phải giá thuê của A/B/C và không phải giao dịch đã xác nhận. |
| Địa chỉ Mọt | 13 Kiệt 64 Nguyễn Công Trứ, Huế | [places.vn](https://places.vn/dia-diem/mot-13-kiet-64-nguyen-cong-tru-phuong-thuan-hoa-hue) | Dùng đối chiếu tên/địa chỉ với POI. Trang ghi giờ mặc định và chưa có đánh giá nên không dùng để xác minh vận hành. |
| Địa chỉ LAM Cafe | 100 Nguyễn Huệ, Huế | [Địa điểm 247](https://diadiem247.com/thua-thien-hue/lam-cafe-l140886.html) | Dùng đối chiếu POI. Không dùng làm bằng chứng giá, lưu lượng hoặc pháp lý. |

## Bộ số liệu demo an toàn

Có thể nạp bộ sau vào một **kịch bản minh họa**:

- Giá tham khảo 29.000 đ/ly trên menu Highlands. Giữ 35.000 đ/đơn làm giả định riêng trong case, không tự quy đổi giá một ly thành giá trị hóa đơn.
- Phí nền tảng: 25% cho kịch bản ShopeeFood, theo trang Merchant tại ngày kiểm tra.
- Giá chào thuê tham chiếu: 22.000.000 đ/tháng cho mặt bằng 135 m² tại Chi Lăng.
- Biến phí, công suất, số ngày mở cửa và lưu lượng: để nhãn **giả định kịch bản** nếu không có nguồn riêng.

## Không được suy ra từ các nguồn này

- Không suy ra rằng địa điểm đã được khảo sát thực địa.
- Không suy ra giá thuê đã ký hoặc giá thuê của A/B/C.
- Không suy ra số đơn, lưu lượng, doanh thu hoặc công suất.
- Không suy ra pháp lý, lối vào, tình trạng kinh doanh hiện tại.
- Không coi giá menu công khai của một chuỗi là giá quan sát tại mọi quán.

## Quy ước trạng thái

- `secondary`: dữ liệu công khai, có URL và ngày truy cập.
- `assumption`: số giả định để chạy mô hình.
- `field`: chỉ dùng khi có bản ghi quan sát với ngày, nguồn, địa điểm và người ghi.
- Checklist “Đã xác minh” vẫn là thao tác xác nhận độc lập. Không tự chuyển sang `field` chỉ vì người dùng bấm đủ các nút.

## Gợi ý tích hợp

Nút demo nên là **Nạp nguồn công khai tham khảo**, tự điền các trường có URL, ngày truy cập và `sourceQuality=secondary`. Các trường chưa có bằng chứng giữ nguyên trạng thái thiếu hoặc giả định. Báo cáo cần hiển thị “Nguồn công khai tham khảo, chưa thay thế khảo sát thực địa”.
