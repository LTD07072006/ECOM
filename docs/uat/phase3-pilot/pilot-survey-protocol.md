# Quy trình khảo sát thí điểm (~120 phản hồi, §2.4 & §8.1)

## 1. Phạm vi & cấu trúc mẫu thí điểm

- **Ngành trọng điểm:** Chọn duy nhất 1 ngành khớp với bộ ngành trên `/decision` (ví dụ: `retail`, `manufacturing_light`, `cold_chain_logistics`, v.v.).
- **Địa bàn thí điểm (sử dụng mã tỉnh chính thức `VN_ADMIN_2025_07`):**
  - `01` — Thành phố Hà Nội
  - `79` — Thành phố Hồ Chí Minh
  - `48` — Thành phố Đà Nẵng
- **Cỡ mẫu mục tiêu:** ~120 phản hồi hợp lệ tổng cộng (khuyến nghị `>= 30` phản hồi hợp lệ/tỉnh nếu đưa vào so sánh giữa 3 địa bàn; lệnh `bun run survey:aggregate` sẽ phát cảnh báo nếu tỉnh nào dưới `--min-sample=30`).
- **Tuyên bố giới hạn mẫu (§2.4):** Mẫu thí điểm 120 phản hồi phục vụ kiểm chứng quy trình thu thập, phân tích và quyết định cho phân khúc cụ thể; **không đại diện cho toàn bộ Hà Nội, TP.HCM, Đà Nẵng hay cả Việt Nam**, không suy rộng khi chưa có thiết kế mẫu xác suất và đánh giá sai số.

## 2. Ánh xạ 4 chiều phân khúc (§2.3) & 5 chỉ tiêu (§2.5)

Trước khi nhập lên `/internal/surveys`, nhóm nghiên cứu chốt đầy đủ 4 chiều của `segmentProfile`:
1. **Địa lý:** Tỉnh/thành, khu vực đô thị/nông thôn hoặc cụm KCN, bán kính phục vụ.
2. **Nhân khẩu (B2C) / Tổ chức (B2B):** Độ tuổi/thu nhập/quy mô hộ (B2C) hoặc quy mô doanh nghiệp/ngành dọc/tư cách pháp lý (B2B).
3. **Hành vi:** Thói quen mua, kênh ưu tiên, giỏ hàng / chu kỳ đặt hàng, vai trò ra quyết định (`buyerRole`).
4. **Needs/Wants:** Điểm nghẽn chính, khoảng giá sẵn sàng chi trả, cửa sổ hồi tưởng (`recallPeriod`), tiêu chí chất lượng/tuân thủ.

Các mã chỉ tiêu §2.5 sử dụng trong cột `indicator_code` của tệp thô:
- `UNMET_NEEDS_RATE` — Đơn lựa chọn (`yes`/`no` hoặc `có`/`không`), đủ điều kiện đưa vào điểm nhu cầu nếu đạt ngưỡng cỡ mẫu và 4 mắt.
- `PURCHASE_CHANNEL_PREFERENCE` — Đa lựa chọn, ngăn cách bằng dấu `;` (dữ liệu tự khai báo, khác dữ liệu giao dịch thực).
- `WILLINGNESS_TO_PAY_BAND` — Khoảng giá sẵn lòng chi trả theo câu hỏi (không phải giá bán/giao dịch thực).
- `PURCHASE_FREQUENCY` — Tần suất trong cửa sổ hồi tưởng (cần khai báo rõ `recallPeriod`).
- `B2B_SUPPLIER_CRITERIA` — Chỉ dùng cho `customer_type = b2b` (hệ thống chặn nếu ghép với `b2c`).

## 3. Quy tắc ẩn danh theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15

- Chứng từ gốc (nếu có đồng thuận liên hệ) chỉ lưu ngoại tuyến có kiểm soát truy cập tại đơn vị khảo sát.
- Tệp CSV đưa vào `survey:aggregate` chỉ dùng [survey-raw-template.csv](./survey-raw-template.csv) với `respondent_id` ẩn danh (ví dụ `HN-001`, `HCM-001`).
- CLI `bun run survey:aggregate` sẽ tự động **từ chối toàn bộ tệp** nếu phát hiện tên cột hoặc giá trị chứa PII (`email`, `phone`/`sdt`, `cccd`/`cmnd`, `ho_ten`/`name`, `dia_chi`/`address`, `mst`/`tax_code`).

## 4. Lệnh tổng hợp & đưa vào quy trình 4 mắt

```powershell
# 1. Tổng hợp từng chỉ tiêu từ tệp thô đã ẩn danh
bun run survey:aggregate --file=raw-responses.csv --indicator=UNMET_NEEDS_RATE --out=agg-unmet.csv
bun run survey:aggregate --file=raw-responses.csv --indicator=PURCHASE_CHANNEL_PREFERENCE --out=agg-channel.csv
bun run survey:aggregate --file=raw-responses.csv --indicator=WILLINGNESS_TO_PAY_BAND --out=agg-wtp.csv
bun run survey:aggregate --file=raw-responses.csv --indicator=PURCHASE_FREQUENCY --out=agg-freq.csv
# Nếu là nghiên cứu B2B:
bun run survey:aggregate --file=raw-responses.csv --indicator=B2B_SUPPLIER_CRITERIA --out=agg-b2b.csv
```

Sau khi tạo tệp CSV đầu ra (`provinceCode,sampleSize,optionLabel,valuePercent`), thực hiện quy trình 4 mắt tại `/internal/surveys`:
1. **Steward:** Bỏ chọn cờ DEMO, điền đủ siêu dữ liệu nghiên cứu + phân khúc 4 chiều, dán CSV, kiểm tra bảng **Kiểm tra chất lượng**, lưu và **Công bố**.
2. **Reviewer độc lập:** Đăng nhập tài khoản khác Steward, kiểm tra chéo nguồn HTTPS, ghi nhận tỷ lệ loại phản hồi (`excludedRespondents` / `exclusionReasons`) và xác nhận **Xác minh khảo sát đã công bố**.
