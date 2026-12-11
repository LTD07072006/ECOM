# Nghiệm thu vận hành ECOM

> Bộ tài liệu điều hành chuyển tiếp đầy đủ:
> - **Giai đoạn 3 (Dữ liệu thật & rà soát 57 cặp ranh giới):** [docs/uat/phase3-pilot/README.md](./phase3-pilot/README.md)
> - **Giai đoạn 4 (Staging Managed PostGIS + TLS, hiệu năng hành trình, tư vấn pháp lý & cổng thương mại hóa §7.2):** [docs/uat/phase4-staging/README.md](./phase4-staging/README.md) · `bun run ops:staging:preflight` · `bun run bench:journey`

## Kiểm tra trước khi mời người dùng

```powershell
bun install --frozen-lockfile
bun run db:migrate
bun run db:check
bun run ops:readiness
bun run db:audit:boundaries --strict
bun run mail:flush --dry-run
```

`bun run ops:readiness --probe` gọi các dịch vụ đã cấu hình với tọa độ công cộng, câu tìm mẫu và một PDF thử tạo trong bộ nhớ. Báo cáo ghi trạng thái riêng cho WeMap, Valhalla, AI tìm kiếm, AI trích xuất và nguồn giao thông. Lệnh không gửi email. Chỉ chạy probe trên tài khoản được phép thực hiện yêu cầu thử có tính phí. Với staging, lưu kết quả dưới danh tính người chạy và thời điểm kiểm tra.

| Hạng mục | Bằng chứng cần giao | Người xác nhận |
| --- | --- | --- |
| Nhu cầu khách hàng | Nghiên cứu thực địa gồm nhóm khách, phương pháp, kỳ, nguồn, cỡ mẫu từng tỉnh và tổng hợp cùng định nghĩa câu hỏi. Steward kiểm tra độ phủ và công bố tại `/internal/surveys`. Reviewer xác minh nghiên cứu đã công bố. | Chủ nghiên cứu, reviewer dữ liệu |
| Chấm điểm đầu tư | Một kịch bản có nhóm tỉnh so sánh được, bằng chứng nhu cầu cùng kỳ và bộ chỉ số tương thích. Đối chiếu kết quả có đủ dữ liệu và ca thiếu dữ liệu. | Chủ sản phẩm, reviewer dữ liệu |
| Ranh giới | Mỗi cặp chồng lấn có quyết định giữ theo nguồn hoặc cập nhật sang bản được duyệt. Đối chiếu mã tỉnh, hình học và giấy phép. | Đơn vị sở hữu ranh giới và steward |
| Mặt bằng | Hồ sơ lô từ đơn vị vận hành, ngày xác nhận tình trạng, diện tích, bàn giao và quyền công bố. Đối tác nộp tại `/portal`; reviewer và steward duyệt bản nộp. | Đơn vị vận hành khu |
| Ngập lụt | Dữ liệu vùng phủ và độ sâu được cấp quyền, có chu kỳ lặp, kỳ, độ phân giải và biên bản rà soát. Dữ liệu mô phỏng dùng để thử màn hình. | Chủ dữ liệu ngập |
| WeMap | Key máy chủ có quyền routing; chạy probe và đối chiếu ít nhất một tuyến Việt Nam với bên cung cấp. | Chủ tài khoản WeMap |
| Tiếp cận theo thời gian | Đối chiếu đa giác 10, 20, 30 phút. Với giao thông, kiểm tra Valhalla có feed được cấp phép, độ mới và độ phủ tại địa bàn pilot. | Đơn vị vận hành định tuyến |
| AI | Hai probe đạt và reviewer so bản nháp với PDF nguồn. Chạy ca mất provider để xác nhận tìm kiếm chuyển sang bộ phân tích quy tắc. | Chủ tài khoản AI, reviewer |
| Email và thông báo dự án | Opt-in, gửi tới hộp thư thử được phép, đối chiếu log nhận, sau đó opt-out và thử thu hồi quyền. | Chủ miền gửi, thành viên pilot |
| Nội dung pháp lý | Người tư vấn có thẩm quyền rà soát văn bản, phiên bản và trường hợp thực tế. Nội dung và bản nháp AI trong ECOM phục vụ chuẩn bị hồ sơ. | Đơn vị tư vấn pháp lý |
| UAT | Người dùng pilot chạy luồng khảo sát, so sánh, chia sẻ và xử lý yêu cầu trên staging. Lưu thiết bị, vai trò, kết quả từng ca và người ký. | Pilot owner |

## Chuẩn bị dữ liệu và dịch vụ

- Ranh giới: `bun run db:audit:boundaries --review-geojson` xuất từng vùng chồng lấn kèm mã hai tỉnh. Mở GeoJSON trong công cụ GIS để ghi biên bản đối chiếu từng cặp. Nhập lại bản ranh giới do chủ dữ liệu duyệt qua quy trình công bố hiện có. Ca strict báo lỗi khi còn cặp chồng lấn hoặc hình học lỗi. Khi tọa độ thuộc nhiều tỉnh, hệ thống giữ yêu cầu cấp dự án và không dùng điểm đó để tự động gán tỉnh hoặc phát cảnh báo theo tỉnh.
- Mặt bằng: đăng ký khu thật theo hướng dẫn bên dưới trước khi cấp quyền nộp lô. Bộ nạp demo giữ nguyên khu và lô đã xác nhận khi trùng mã.
- Ngập: dùng cấu trúc `data/pilot/flood-hazard.demo.json` cho bản giao thật. Đổi mã và URL nguồn; thêm `provenance` gồm `license`, `reviewedBy`, `reviewedOn` dạng YYYY-MM-DD và `approvalRef` cho mỗi nguồn. Dùng `bun run db:seed:flood --file=approved-flood.json` để kiểm tra, thêm `--apply` sau khi đối chiếu phê duyệt. Kiểm tra diện tích phủ và phần vùng nguy cơ nằm trong vùng phủ. File môi trường và dữ liệu nguồn hạn chế truy cập được giữ tại nơi vận hành.
- WeMap: cấu hình `WEMAP_SERVER_TOKEN` cho quyền định tuyến. Key trình duyệt phục vụ bản đồ và tìm địa chỉ; quyền định tuyến được xác nhận riêng.
- Valhalla: cấu hình `ECOM_VALHALLA_URL` trỏ tới máy chủ được quản lý. Chỉ bật `ECOM_VALHALLA_LIVE_TRAFFIC=1` khi đơn vị cung cấp đã xác nhận feed cho địa bàn pilot. ECOM kiểm tra cờ traffic của máy chủ. Nếu máy chủ báo có feed nhưng từ chối yêu cầu theo tình trạng hiện tại, ECOM thử lại bằng vận tốc mô hình và ghi rõ chế độ của kết quả.
- AI: đặt `ANTHROPIC_API_KEY` tại máy chủ. Chỉ thử tài liệu công cộng hoặc tài liệu được phép chuyển tới nhà cung cấp. Chạy probe trước khi thử PDF nghiệp vụ.
- Email: đặt `ECOM_MAIL_TRANSPORT=resend`, `RESEND_API_KEY`, `ECOM_MAIL_FROM` đã xác minh và `ECOM_PROJECT_EMAIL_ORIGIN` là origin HTTPS của portal. Sau migration, dùng `docker compose --profile mail up -d mail project-monitors` để tự sinh thông báo và gửi theo hàng đợi. Chạy thủ công với `bun run monitors:run` và `bun run mail:flush --dry-run`. Tin nhắn chỉ nêu mã dự án: bản phát hành này không có trang dự án hay portal để liên kết tới, nên thư không kèm đường dẫn. Chỉ thông báo mới sau opt-in được xếp hàng; hủy chọn và thu hồi quyền ngăn xử lý các mục chưa gửi.
- PostgreSQL trong Compose: dùng `ECOM_CONTAINER_DATABASE_URL` nếu `DATABASE_URL` trên máy trỏ tới `127.0.0.1`. App, mail và project-monitors dùng cùng kết nối. Với PostGIS cục bộ trong mạng Compose, dùng host `db`, cổng `5432`, và chỉ bật `ECOM_DATABASE_ALLOW_INSECURE=1` cho môi trường local này. Với staging dùng kết nối PostgreSQL có xác minh TLS.

## Bàn giao khảo sát thực địa

> Bộ tài liệu điều hành, biểu mẫu ẩn danh, gói rà soát 57 cặp ranh giới và checklist ký duyệt cho **Giai đoạn 3 (chuyển sang dữ liệu thật)** được lưu tại [docs/uat/phase3-pilot/README.md](./phase3-pilot/README.md).
>
> - Tổng hợp CSV thô đã ẩn danh sang bảng tổng hợp `/internal/surveys`: `bun run survey:aggregate --file=raw-responses.csv --indicator=UNMET_NEEDS_RATE --out=aggregates.csv`.
> - Kiểm tra và nạp bản ranh giới sạch 0 cặp chồng lấn: `bun run db:import:boundaries --file=approved-boundaries.json [--apply]`.

1. Chốt một ngành, nhóm khách, câu hỏi và các tỉnh sẽ so sánh. Ghi rõ cách tuyển người tham gia, tiêu chí loại phản hồi, kỳ khảo sát và giới hạn của mẫu. Dùng cùng câu hỏi và cách tính trên tất cả tỉnh trong nhóm so sánh.
2. Lập bảng tổng hợp theo tỉnh với mã hành chính, cỡ mẫu hợp lệ, số phản hồi thể hiện nhu cầu chưa được đáp ứng, tỷ lệ phần trăm và ghi chú chất lượng. Giữ bảng và chứng từ gốc tại đơn vị khảo sát. ECOM nhận số liệu tổng hợp và tham chiếu nguồn.
3. Trong `/internal/surveys`, tạo bản nháp với tên, nhóm khách, phương pháp, kỳ, nguồn HTTPS và câu hỏi `UNMET_NEEDS_RATE`. Bỏ chọn DEMO để nhập CSV hoặc TSV với tiêu đề `provinceCode,sampleSize,optionLabel,valuePercent`. Dùng mã tỉnh từ bản công bố hiện tại, một dòng mỗi tỉnh và tỷ lệ từ 0 đến 100. Kiểm tra bảng xem trước trước khi lưu.
4. Steward mở **Kiểm tra chất lượng** để xem độ phủ và các lý do chưa đủ điều kiện, rồi công bố bản phù hợp. Reviewer đăng nhập bằng danh tính riêng, mở báo cáo đó và dùng **Xác minh khảo sát đã công bố** để lưu tham chiếu nguồn.
5. Trên màn hình ra quyết định, dùng đúng ngành, nhóm khách, các tỉnh đã được khảo sát và kỳ dữ liệu tương thích. Lưu một ca chấm điểm đủ bằng chứng và một ca bị từ chối vì thiếu bằng chứng vào biên bản UAT.

## Đăng ký khu công nghiệp và danh mục lô

1. Tạo tổ chức đối tác đang hoạt động tại `/internal/portal`. Lấy UUID của tổ chức vận hành khu hoặc IPA của tỉnh.
2. Chuẩn bị JSON được chủ dữ liệu phê duyệt. Dùng các trường `code`, `name`, `provinceCode`, `partnerName`, `partnerUrl`, `partnerOrgId`, `boundary` và `provenance`. Trường `boundary` nhận GeoJSON Polygon hoặc MultiPolygon WGS84 theo thứ tự kinh độ, vĩ độ. Trường `provenance` chứa `license`, `reviewedBy`, `reviewedOn` và `approvalRef`.
3. Chạy `bun run db:register:park --file=approved-park.json` để kiểm tra. Thêm `--apply` để tạo khu và cấp quyền nộp hồ sơ cho tổ chức khi biên bản được duyệt.
4. Đối tác đăng nhập `/portal` và nộp dữ liệu lô. Hệ thống yêu cầu vùng lô hợp lệ và nằm trong ranh giới khu. Reviewer đối chiếu nguồn và ngày xác nhận. Một steward khác duyệt cuối để cập nhật danh mục.

Kết quả `ops:readiness` và CI ghi nhận khả năng kỹ thuật ở thời điểm chạy. Nghiệm thu được ký riêng theo người sở hữu dữ liệu và các ca UAT trên staging.
