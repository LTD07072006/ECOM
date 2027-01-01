# Huế: tìm nơi mở cơ sở kinh doanh

## Trang tham khảo chưa xác minh được

TinyFish trả `invalid_url` cho cả [Trang chủ](https://action-rental-calibration-fort.trycloudflare.com/#trang-chu) và [Nên mở](https://action-rental-calibration-fort.trycloudflare.com/#nen-mo). Công cụ tải trang dự phòng báo `ENOTFOUND` cho cả hai; `curl` cũng không phân giải được tên miền. Cần liên kết mới hoặc ảnh chụp để đối chiếu giao diện, thứ tự kết quả và cách tính.

Theo mô tả của người dùng, người xem chọn loại hình kinh doanh trước để tìm nơi phù hợp, thay vì chọn một địa chỉ rồi mới phân tích. Yêu cầu gộp điểm, dùng nhãn dễ hiểu và tìm khoảng trống lưu trú 400 m cũng đến từ mô tả này, chưa phải quan sát trên trang.

## Có thể dùng dữ liệu nào?

Tại `b2b09be82b8db01efd6ed69837d97a373f8f9504`, đếm `features` trong [lớp địa điểm](../../public/hue/pois.geojson) được 2.935 điểm. Áp dụng [poiGroup](../../src/features/hue/points.ts) cho `properties.kind` cho 267 điểm thuộc nhóm `lodging`, trong đó 151 điểm là `hotel`. Chỉ lọc khách sạn sẽ bỏ sót 116 điểm lưu trú khác.

[Lớp công ty](../../public/hue/companies.geojson) có 951 bản ghi. Theo [hồ sơ nguồn](../../public/hue/OSM.md), 932 đến từ Overture và 19 từ OSM; chỉ 38 pháp nhân đã xác minh. Khi gộp kết quả tìm kiếm, giữ nguồn và `sourceIds`, đối chiếu các mã chung trước khi đếm; không cộng hai lớp để suy ra số doanh nghiệp. Giữ thông báo © OpenStreetMap contributors và [ODbL](https://www.openstreetmap.org/copyright) cho phần OSM, cùng [giấy phép riêng](../../public/hue/CDLA-Permissive-2.0.txt) cho phần Overture.

Đề xuất: với mỗi vị trí ứng viên, tìm điểm lưu trú gần nhất trên toàn lớp, kể cả bên kia ranh giới phường. Nếu không có điểm cách tâm **từ 400 m trở xuống** theo đường thẳng, ghi “Chưa ghi nhận nơi lưu trú trong bán kính 400 m”. Không kết luận “không có đối thủ” hoặc “nên đầu tư”: dữ liệu có thể thiếu, nhất là sát rìa vùng khảo sát.

## WeMap: hiển thị khác với quyền tái sử dụng

[Tài liệu ô vector WeMap](https://docs.wemap.asia/api-docs/maps/v2/vector-tiles) hướng dẫn dùng khóa API để hiển thị `.pbf` trên bản đồ web hoặc di động, với tham số zoom 0–18. Mức 14 nằm trong khoảng đó. Giới hạn z14 của [proxy dự án](../../src/app/api/site-visit/wemap/%5B...asset%5D/route.ts) là quy tắc kỹ thuật, không phải giấy phép dữ liệu.

[Hướng dẫn SDK](https://docs.wemap.asia/web-sdk) và trang ô vector không xác nhận quyền trích xuất POI từ ô z14, lưu lâu dài ô hoặc bản ghi đã tách, gộp rồi phát hành lại dưới dạng GeoJSON hay CSV. [Trang WeMap Việt Nam](https://wemap.vn/) ghi “Copyright 2023 WeMap | All Rights Reserved”. Chưa xác minh được điều khoản áp dụng cho tài khoản dự án hoặc yêu cầu cụ thể về nội dung, vị trí ghi công. Không suy ra quyền tái sử dụng chỉ từ việc có khóa API hoặc ghi nguồn.

Giữ nguyên ghi công trên bản đồ. Chỉ dùng các lớp sẵn có cho phân tích và xuất dữ liệu cho tới khi có hợp đồng hoặc xác nhận bằng văn bản của WeMap về từng quyền trên, thời hạn lưu và cách ghi công. Không tải ô WeMap trong lần khảo sát này; chưa thể so sánh độ phủ hoặc số điểm trùng với WeMap.
