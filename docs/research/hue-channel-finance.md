# Huế · So sánh kênh bán tại một mặt bằng

Đề xuất tại `3266356`. Giữ cùng điểm, ngành, bán kính đang xem, kỳ dữ liệu, số ngày mở cửa và tổng đơn khi đo riêng tác động của phí. Mỗi cột là một phương án vận hành của cùng cửa hàng. GIS chỉ mô tả khu vực, không suy ra đơn hàng hay doanh thu. Khi đổi phạm vi, yêu cầu xác nhận lại giả định trước khi đối chiếu. Xem [phạm vi](../../src/features/hue/studies/Compare.tsx#L1797-L1806) và [ý nghĩa điểm GIS](../../src/features/hue/studies/Compare.tsx#L1258-L1263).

## Ca kiểm tra tính bằng đồng

Giả sử giá chung 35.000, biến phí cơ sở 12.000, phí nền tảng 25% giá bán và bao bì tăng thêm 0 đồng/đơn giao. Với tỷ trọng đơn giao s, biên bình quân m = 35.000 − 12.000 − s × (25% × 35.000 + 0). Tổng 100 đơn/ngày trong 30 ngày, định phí F = 45 triệu/tháng **đã gồm thuê**. Phương án phối hợp có 70 đơn trực tiếp và 30 đơn giao mỗi ngày.

| Phương án | Biên/đơn | Hòa vốn (đơn/ngày) | Thặng dư/tháng |
|---|---:|---:|---:|
| 100% trực tiếp | 23.000 | 66 | 24.000.000 |
| 30% giao qua ứng dụng | 20.375 | 74 | 16.125.000 |

Ngưỡng = ceil(F / (30 × m)). Với 30% giao, 73 đơn/ngày còn thiếu 378.750 đồng/tháng, 74 đơn dư 232.500 đồng. Giữ nguyên sản lượng làm thặng dư giảm 7.875.000 đồng/tháng do phí. Đây là thặng dư theo chi phí đã nhập, chưa phải lợi nhuận ròng. Hoàn vốn đơn giản = vốn thiết lập / thặng dư tháng khi cả hai dương, còn lại để trống. Tách tiền cọc và dòng tiền theo mùa. Xem [phép tính](../../src/features/hue/compare-finance.ts#L125-L183), [nhãn](../../src/features/hue/compare-finance.ts#L318-L321) và [kiểm thử hoàn vốn](../../tests/features/hue-compare-finance.test.ts#L441-L526).

## Công suất và giá thuê

- F04 giữ nguyên sản lượng người dùng nhập trong công thức doanh thu và lãi vận hành. Công suất tạo hai cảnh báo độc lập khi sản lượng dự kiến hoặc ngưỡng hòa vốn vượt công suất. Nếu cần ước tính ở mức công suất tối đa, có thể nhập riêng sản lượng ở mức đó và lưu thành kịch bản khác. Xem [ChannelFinancePanel](../../src/features/hue/studies/ChannelFinancePanel.tsx) và [công thức](../../src/features/hue/compare-finance.ts).
- Gọi R là tiền thuê, K là định phí khác. Với tổng gộp, K = F − R. Với đầu vào tách, F = K + R. Chỉ thay R bằng 0,8R hoặc 1,2R rồi tính lại ngưỡng và S. Khi sản lượng giữ nguyên, S lần lượt tăng hoặc giảm 0,2R. Thiếu R trong tổng gộp thì chưa tính được độ nhạy thuê hay trần thuê. Xem [nhập chi phí](../../src/features/hue/research-flow/scenario.ts#L35-L82), [ma trận](../../src/features/hue/compare-finance.ts#L1331-L1367) và [kiểm thử](../../tests/features/hue-p1-finance-depth.test.ts#L209-L234).
- Với mục tiêu thặng dư T mỗi tháng, trần thuê = đơn dự kiến/tháng × m − K − T = R + S − T. Trần âm nghĩa là miễn thuê vẫn thiếu. Ví dụ minh họa riêng với R = 15 triệu trong F, T = 10 triệu và đủ công suất cho 100 đơn/ngày, trần thuê khi giao 30% là 21.125.000 đồng/tháng.

## Tích hợp

Thêm bảng kênh bên trong [phần tài chính](../../src/features/hue/studies/Compare.tsx#L7068-L7126), dùng đầu vào của điểm được chọn như [ma trận thuê](../../src/features/hue/studies/Compare.tsx#L7262-L7267). Tạo đầu vào `ChannelFinanceInput` cho từng phương án và gọi `channelFinanceReadout`. Phí nền tảng và đóng gói áp dụng theo tỷ lệ đơn online. Kịch bản được lưu theo `scopeKey` và mã điểm, cho phép so sánh tối đa hai phương án cùng điểm, cùng bán kính và cùng kỳ. Giữ nguyên bản gốc, xếp hạng mặt bằng và dữ liệu đồng bộ. Khi đổi giá, phí nền tảng được tính lại. Bảng đánh dấu kết quả là giả định. Ẩn ô nhập và bản nháp khi [in](../../src/features/hue/studies/compare.css#L1502-L1512).

Ca kiểm thử bao gồm tỷ trọng khóa 0% và 100%, tỷ lệ ngoài khoảng, biên không dương, ngày mở không hợp lệ và cảnh báo công suất. Bảng độ nhạy kiểm tra mức tăng hoặc giảm tiền thuê phản ánh 1:1 vào lãi tháng. Xem [kiểm thử F03/F04/F07](../../tests/features/hue-channel-finance.test.ts) và [quy tắc làm tròn](../../tests/features/hue-compare-finance.test.ts#L52-L115).

## Dữ liệu công khai đối chiếu ngày 27/12/2026

Các số dưới đây chỉ là tài liệu tham khảo. Người dùng nhập giá, phí và tiền thuê theo hồ sơ của phương án đang xét.

| Biến | Bằng chứng | Cách áp dụng |
|---|---|---|
| Giá món tại Huế | Vietnam Craft Coffee ghi nhận phin muối 35.000 đồng tại [PhinHolic, 65 Bến Nghé](https://www.vietnamcraftcoffee.com/vi/cafes/phin-holic), phin sữa 21.000 và espresso latte 42.000 đồng tại [The Lab, 3/66 Lê Lợi](https://www.vietnamcraftcoffee.com/vi/cafes/the-lab-coffee). | Nguồn thứ cấp, chưa rõ ngày cập nhật giá. Chỉ tham khảo theo món. Một đơn có thể gồm nhiều món. |
| ShopeeFood | [Hướng dẫn cho đối tác](https://merchant.shopeefood.vn/edu/article/phi-mo-gian-hang-va-chiet-khau-tren-shopeefood-la-bao-nhieu) công bố chiết khấu 25%, có gói hỗ trợ quán mới và lưu ý chính sách có thể thay đổi. | Chỉ dùng 25% để mô phỏng riêng ShopeeFood. Kiểm tra hợp đồng, cơ sở tính phí và đối soát trước khi dùng cho quán. |
| GrabFood | [Grab](https://www.grab.com/vn/en/merchant/food/) quy định tỷ lệ theo thỏa thuận. [GrabMerchant](https://merchant.grab.com/vn-vn/blog/thuegtgt2025-2026) hướng dẫn tra chiết khấu từng đơn tại Tài chính → Giao dịch. | Để trống khi thiếu đối soát. Không cộng thuế lần nữa vào phí đã gồm thuế. |
| Giá chào thuê | [Chi Lăng, Phú Xuân](https://batdongsan.com.vn/cho-thue-nha-mat-pho-duong-chi-lang-phuong-phu-xuan-tp-hue/cho-tien-kinh-doanh-chinh-chu-pr46482911), đăng 21/12/2026, 135 m², mặt tiền 6,4 m, 22 triệu đồng/tháng. | Chỉ tham khảo cho mặt bằng tương đồng. Loại [tin Bà Triệu](https://batdongsan.com.vn/cho-thue-nha-mat-pho-pho-ba-trieu-phuong-thuan-hoa-tp-hue/cho-mb-vip-160m2-su-dung-tien-8m-pr46518107) vì hết hạn 17/11/2026 và diện tích ghi cả 160 lẫn 120 m². |

## Áp dụng cho từng cửa hàng

1. Lưu mã điểm, kênh, kỳ bán, ngày mở thực tế, nguồn, ngày kiểm tra và trạng thái từng biến (đã đối soát, tham khảo, giả định, còn thiếu). Ghép POS với báo cáo ứng dụng theo mã đơn để bỏ trùng. Đối chiếu theo ngày bán, tách đơn hủy, hoàn tiền và bồi hoàn khỏi đơn hoàn tất.
2. Với mỗi kênh i có Nᵢ đơn hoàn tất, tính giá trị bình quân đơn Pᵢ = doanh thu món sau giảm giá do quán chịu, trước phí nền tảng / Nᵢ. Tính Vᵢ từ định lượng, hóa đơn nguyên liệu, bao bì và phí thực trừ trên cùng tập đơn, chia cho Nᵢ. Không trừ lại giảm giá, phí hay bao bì đã hạch toán. Không dùng số tiền chuyển khoản ròng làm doanh thu trước phí.
3. Đặt qᵢ = Nᵢ / tổng đơn hoàn tất. Truyền vào [financeReadout](../../src/features/hue/compare-finance.ts#L153-L183) giá Σ(qᵢ × Pᵢ), biến phí Σ(qᵢ × Vᵢ), đơn/ngày = tổng đơn / ngày mở. Kiểm tra tổng tỷ trọng bằng 100%, tổng đóng góp khớp Σ[Nᵢ × (Pᵢ − Vᵢ)] trước làm tròn. Kênh không có đơn chưa có giá bình quân quan sát được. Nếu biên không dương, báo không thể bù định phí dương bằng tăng đơn.
4. Kiểm tra tiền thuê theo hợp đồng, lương theo bảng lương và chi phí khác theo chứng từ tháng. Đo công suất bếp theo ca và thời gian xử lý. Đơn bán cao nhất chỉ chứng minh mức đã phục vụ. Khi mô phỏng cơ cấu mới, kiểm tra lại công suất giờ cao điểm.

Chưa có chứng từ của cửa hàng cho biến phí 12.000 đồng, bao bì 0 đồng, tỷ trọng giao 30%, 100 đơn/ngày, 30 ngày mở và định phí 45 triệu. Giữ các số đó trong ca kiểm thử. Nếu thay riêng tỷ trọng giao thành 100% với phí 25%, biên còn 14.250 đồng, hòa vốn 106 đơn/ngày và thiếu 2.250.000 đồng/tháng ở mức 100 đơn/ngày. Không dùng các ngưỡng này làm dự báo cho Huế.
