# Nghiên cứu đồng bộ khảo sát Khách hàng

Cập nhật 28/12/2026. Phạm vi nghiên cứu là hai khối `Ghi khảo sát` và `Tổng hợp khảo sát trên thiết bị` tại `/hue/customers`, cùng luồng nạp case.

## Kết luận

Hiện có hai kho dữ liệu hợp lệ nhưng độc lập.

| Thành phần | Kho / khóa | Kiểu dữ liệu |
|---|---|---|
| Ngăn `Thu thập sơ cấp` | `hue.research.flow.state` | `PrimaryObservation` gồm khách hàng, giá, hồ sơ đối thủ và lưu lượng |
| Quyền của ngăn mới | `hue.research.consent.v1` | đồng ý lưu Research Flow |
| Khối tổng hợp cũ | `hue-food-survey` | `FoodObservation` theo món, khẩu phần, đơn vị và giá |

`Customers.tsx` truyền `researchObservations` vào `PrimarySurveyPanel` ở các dòng 1039–1059. Ngược lại `SampleBlock` tính `scopedSurveySamples` từ `store?.observations` ở các dòng 867–878. `store` chỉ được đọc một lần từ `hue-food-survey` ở effect dòng 570–580. Vì vậy ghi một phiếu trong ngăn Research Flow không làm thay đổi kho mà khối tổng hợp cũ đang đọc. Đây là nguyên nhân trực tiếp của thông báo `Chưa có đồng ý lưu cục bộ nên không tổng hợp gì` sau khi người dùng đã bật consent ở ngăn mới.

## Hành vi được xác nhận từ mã nguồn

1. `useResearchFlowState` tách session theo `scopeKey` và `researchId`, chỉ ghi khi consent Research Flow bật.
2. `PrimarySurveyPanel` gọi `onChange` với `PrimaryObservation[]`. Các bản ghi có `researchId`, `siteId`, `observedAt`, `sourceType` và trạng thái xác minh riêng.
3. `scopedSurveySamples` chỉ nhận `FoodObservation[]`. Hàm yêu cầu consent của kho cũ, phạm vi có phường hoặc tâm, POI có tọa độ, bằng chứng khác null và tối thiểu 5 quan sát cùng nhóm món.
4. Hai loại bản ghi không thể ép kiểu an toàn. Một bản ghi giá đối thủ mới không có `dishId`, `portion`, `unit` theo hợp đồng `FoodObservation`.
5. Các test `hue-customers.test.ts` bảo vệ các điều kiện consent, phạm vi, bằng chứng, mẫu tối thiểu và riêng tư của kho cũ. Các test `hue-research-session.spec.ts` bảo vệ ngăn Research Flow và hành trình xuyên trang.

## Kiến trúc sửa được đề xuất

Không nên biến `PrimaryObservation` thành `FoodObservation` bằng cách điền giả `dishId` hoặc chuyển mọi bản ghi thành giá món. Cách đó làm sai nghĩa của phiếu khách hàng, lưu lượng và hồ sơ đối thủ.

Nên để Khách hàng có một bộ tổng hợp Research Flow mới, dùng selector chung đã có trong `evidence-selector.ts`.

- Đầu vào là `researchObservations` đã lọc theo `researchId`, `scopeKey`, `siteId`, ngành và bán kính.
- Hiển thị riêng bốn loại bản ghi `customer`, `price`, `traffic` và `competitor_profile`.
- Hiển thị số bản ghi hợp lệ, số được hỏi, giá trung vị theo món + khẩu phần + kênh, số quán duy nhất, số lượt và số phút.
- Giữ điều kiện consent của Research Flow.
- Giữ khối `hue-food-survey` để tương thích các phiếu cũ và thành phần FoodSurvey.
- Không trộn hai kho khi tính trung vị.

## Hành vi case cần kiểm thử

- Nạp case Khách hàng, bật consent trong chính ngăn `Thu thập sơ cấp`, nhập một phiếu, đóng ngăn. Phần tổng hợp phải đọc cùng phiên hiện hành.
- Đổi tâm hoặc bán kính, bản ghi cũ phải được tách theo `scopeKey`, không bị gán sang phạm vi mới.
- Quay lại phạm vi cũ, bản ghi phải khôi phục.
- Nhập giá đối thủ và traffic phải cập nhật đúng các bộ đếm riêng, không làm tăng số phiếu khách hàng.
- Consent tắt phải hiển thị trạng thái chưa tổng hợp, không ghi localStorage.
- Kho cũ `hue-food-survey` vẫn được đọc ở các test tương thích, không bị xóa hoặc migrate ngầm.

## Đề xuất UX

- Đổi phần `Ghi khảo sát` từ một đoạn hướng dẫn thành nút `Mở Thu thập sơ cấp`, cuộn tới nút mở drawer.
- Đặt một dòng trạng thái chung cạnh hai khối, ví dụ `Phiên nghiên cứu hiện tại · đã lưu trên thiết bị`.
- Đổi tiêu đề tổng hợp thành `Tổng hợp phiếu trong phiên nghiên cứu này` để người dùng không nhầm với kho FoodSurvey cũ.
- Khi không có bản ghi, nói rõ `Chưa có phiếu trong phạm vi này`, phân biệt với `Chưa bật đồng ý lưu`.

## Không được làm

- Không tự bật consent.
- Không coi việc chọn `Đã xác minh` ở checklist là một bản ghi khảo sát.
- Không điền số giả vào kho mới để làm đủ cỡ mẫu.
- Không xóa kho `hue-food-survey` trong lúc sửa đồng bộ.

## Dẫn chiếu và lưu ý khi nạp case

Đối chiếu tĩnh trên bản [8b9b153](https://github.com/LTD07072006/ECOM/tree/8b9b153c8b0b343b1b17bb696a02312758836a4a), trước khi sửa. Các dòng dưới đây chỉ bản gốc. Đây là kết quả đọc mã, chưa phải biên bản chạy trình duyệt.

| Căn cứ | Điều cần giữ |
|---|---|
| [Customers đọc hai quyền](../../src/features/hue/studies/Customers.tsx#L556), [phép tổng hợp cũ](../../src/features/hue/studies/Customers.tsx#L867), [ngăn ghi mới](../../src/features/hue/studies/Customers.tsx#L1039) | Truyền cùng trạng thái quyền vào ngăn ghi mới và phần tổng hợp mới. |
| [FoodSurvey lưu riêng](../../src/features/hue/FoodSurvey.tsx#L437), [đọc kho cũ](../../src/features/hue/food-survey.ts#L730), [mẫu đủ điều kiện](../../src/features/hue/studies/customers-analysis.ts#L532) | Quyền kho cũ độc lập, chỉ hiển thị dữ liệu cũ khi được phép. |
| [Mở phiên](../../src/features/hue/research-flow/useResearchFlowState.ts#L232), [ghi phiên](../../src/features/hue/research-flow/useResearchFlowState.ts#L286) | Xử lý cả trường hợp có bản nháp trong bộ nhớ hoặc không ghi được vì hết dung lượng. |
| [Bộ lọc ngăn ghi](../../src/features/hue/research-flow/PrimarySurveyPanel.tsx#L509), [chọn bằng chứng](../../src/features/hue/research-flow/evidence-selector.ts#L699), [thống kê khách](../../src/features/hue/research-flow/surveys.ts#L1100), [giá từng cơ sở](../../src/features/hue/research-flow/surveys.ts#L1338) | Dùng cùng tập bản ghi đã lọc. Giữ riêng mẫu cá nhân, bản tổng hợp nhóm và số quán ngoài danh sách. |
| [Các mã POI](../../src/features/hue/studies/Customers.tsx#L645), [cách tính mẫu số](../../src/features/hue/research-flow/evidence-selector.ts#L732) | Bản gốc truyền toàn bộ ID thành phố. Khi tính tỷ lệ quán đã rà cần lọc đúng ngành, bán kính và tâm. Không bỏ POI có mã mà thiếu tên. |
| [Nạp case](../../src/features/hue/studies/Customers.tsx#L954), [phạm vi Khách hàng](../../src/features/hue/demo-cases/master-hue-cafe-market-research.json#L140), [phạm vi Mặt bằng](../../src/features/hue/demo-cases/master-hue-cafe-market-research.json#L163) | Nạp case chỉ thay bộ lọc và tọa độ. Hai trang có chung tâm A nhưng khác tâm B và số tâm. Không chuyển phiếu theo chữ A/B khi đổi phạm vi. |
| [Test kho cũ](../../tests/features/hue-customers.test.ts#L390), [E2E ngăn ghi](../../tests/e2e/hue-research-session.spec.ts#L208), [E2E đổi phạm vi](../../tests/e2e/hue-research-session.spec.ts#L492), [hướng dẫn](../../src/features/hue/guide/guide-content.ts#L606) | Kiểm thử cả nhập, sửa, xóa và nạp lại. Cập nhật hướng dẫn theo đúng tên nút mở ngăn. |

