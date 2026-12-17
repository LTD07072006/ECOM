# Nền Google Maps tự chọn — runbook vận hành

Phạm vi: nền Google Maps **tự chọn** cho hai tuyến `/hue` và `/hue/compare`. Mặc định tắt ở mọi bản triển khai: không cấu hình thì không có nút, không có script, **không có một yêu cầu nào tới Google**. Người đọc phải tự tick một lần rồi mới tải.

Mã liên quan: [`google-maps.ts`](../../src/features/hue/google-maps.ts) (cấu hình, sự đồng ý, URL, tuỳ chọn bản đồ, ghi công), [`HueGoogleBasemap.tsx`](../../src/features/hue/HueGoogleBasemap.tsx) (canvas Google), [`HueMapProviders.tsx`](../../src/features/hue/HueMapProviders.tsx) (nút bật và ba kiểu nền), [`middleware.ts`](../../src/middleware.ts) (CSP theo tuyến).

## 1. Bật

Hai biến môi trường, đọc lúc chạy như token WeMap:

| Biến | Giá trị | Tác dụng |
|---|---|---|
| `GOOGLE_MAPS_BROWSER_KEY` | khoá API (chuỗi) | có khoá ⇒ nút xuất hiện trên hai tuyến |
| `GOOGLE_MAPS_KILL_SWITCH` | `1`/`true`/`yes`/`on` | tắt ngay, khoá vẫn còn |

Thiếu khoá ⇒ `googleMapsConfig()` trả `{ available: false, reason: "unconfigured" }`, trang không render nút và CSP giữ nguyên mức cũ.

**Khoá này là khoá trình duyệt.** Nó nằm trong HTML/RSC của hai tuyến và trong URL `https://maps.googleapis.com/maps/api/js?key=…`, nên bảo vệ duy nhất là hạn chế phía Google Cloud, không phải giấu khoá. Không dùng khoá server, không dùng khoá của dự án khác.

## 2. Hạn chế khoá (bắt buộc trước khi bật)

Trong Google Cloud Console → APIs & Services → Credentials → khoá đang dùng:

1. **API restrictions**: chỉ `Maps JavaScript API`. Không bật Places API (kể cả Places UI Kit), Routes/Directions, Geocoding, Street View Static, Maps Static, Maps Embed, Air Quality, Solar. Bản đồ chỉ tạo `mapTypeId` raster (`roadmap`/`satellite`/`hybrid`); `clickableIcons: false` nên một cú bấm vào biểu tượng không sinh yêu cầu Places nào.
2. **Application restrictions**: HTTP referrers, đúng origin triển khai (`https://<tên-miền>/*`). Header `Referrer-Policy` của repo là `strict-origin-when-cross-origin`, nên Google chỉ nhận **origin**, không nhận path: đừng viết quy tắc theo `/hue` — nó sẽ không bao giờ khớp. Trang nội bộ (`/internal`, `/admin`) dùng `no-referrer` và không có nút Google.
3. **Không đặt Map ID / Vector Maps**: bản đồ vector cần cấu hình cloud riêng và không cần cho ba kiểu raster ở đây.
4. Bật **billing budget + cảnh báo** (mục 3) trước khi phát hành.

## 3. Ngân sách, hạn mức và công tắc tắt

Bản đồ Dynamic Maps (raster) tính phí theo **map load**; xem bảng giá hiện hành của Google Maps Platform trước khi bật, đừng dùng số trong tài liệu này.

Đặt hai lớp chặn chi phí:

1. **Budget + alert**: GCP → Billing → Budgets & alerts, đặt ngưỡng theo tháng với cảnh báo 50/80/100%. Budget chỉ báo, không chặn.
2. **Quota cap**: APIs & Services → Maps JavaScript API → Quotas → giới hạn request/ngày xuống mức chấp nhận được. Đây là lớp chặn thật: vượt hạn mức, Google trả lỗi và trang hiện thông báo "Nền Google không tải được" rồi giữ WeMap/MapLibre.

**Công tắc tắt ba mức, dùng theo thứ tự:**

| Mức | Việc làm | Thời gian | Ảnh hưởng |
|---|---|---|---|
| 1 | `GOOGLE_MAPS_KILL_SWITCH=1` rồi triển khai lại | một lần deploy | nút và CSP Google biến mất; lựa chọn đã lưu của người đọc không tải gì |
| 2 | Tắt `Maps JavaScript API` trong project | tức thì, không cần deploy | mọi khoá của project ngừng tải; trang hiện thông báo lỗi, không có bản đồ nền |
| 3 | Xoá/thu hồi khoá | tức thì | như trên, và không thể bật lại khi chưa tạo khoá mới |

Sau khi xử lý xong: đặt lại hạn mức, kiểm tra mục 6, rồi mới bỏ công tắc.

## 4. Ghi công và điều khoản

- Logo Google và dòng "Map data ©…" do chính API vẽ **bên trong canvas của nó**. Canvas dữ liệu của trang nằm trên, nhưng nền trong suốt nên phần ghi công vẫn hiện; CSS `pointer-events: none` chỉ chặn chuột, không che nội dung. **Không** thêm `aria-hidden`, không đặt phần tử che góc dưới-trái/phải của khung Google.
- Footer trang thêm một dòng "Nền: Google Maps" cùng liên kết điều khoản [Google Maps Platform](https://cloud.google.com/maps-platform/terms) khi canvas đang bật; trang `/credits` liệt kê nền này là nền tùy chọn thứ hai.
- Không cache, không tải hàng loạt, không trích tile, không trộn tile Google với nền khác, không in nền Google. Toàn bộ những gì trang gửi tới Google là **một** script và các tile mà API tự yêu cầu.
- Nền Google chỉ để **xem**: mọi thao tác (pan, zoom, chọn điểm, lọc, bay tới) vẫn do canvas dữ liệu đảo đảm nhiệm; canvas Google chỉ chạy theo camera nên hai lớp khớp nhau.

## 5. Quyền riêng tư và sự đồng ý

- Mặc định: `googleMapsConfig()` không có khoá ⇒ không có gì để tải; có khoá nhưng chưa tick ⇒ component Google không được mount, `loadGoogleMaps` không được gọi.
- Chỉ bật trên khung bản đồ vừa chọn, không ghi nhớ qua lần tải lại hoặc tự bật ở tâm so sánh khác. Bỏ chọn để trở lại nền mặc định.
- Khi bật, Google nhận: origin của trang (referrer), địa chỉ IP, và **vùng bản đồ đang xem** — kể cả khi người đọc đã chọn A/B một mặt bằng. Không gửi vị trí thiết bị: `Permissions-Policy` của repo đặt `geolocation=()`. Nội dung này được nói ngay trên nút bật, bằng cả VI và EN.
- Không có analytics, không log toạ độ, không lưu gì từ Google vào kho dữ liệu.

Khi có cấu hình, CSP mở các miền Google cho cả hai trang ngay từ phản hồi HTML, trước khi đồng ý. Chỉ tải SDK sau khi chọn. Bật lại có thể tính thêm một lượt Dynamic Maps. Không dùng 3D khi bật Google; xoay hoặc nghiêng sẽ trở lại bản đồ cục bộ.

## 6. CSP

CSP chỉ đổi trên `/hue` và `/hue/compare`, và chỉ khi khoá đã cấu hình:

- thêm `https://maps.googleapis.com` (script, img, connect), `https://maps.gstatic.com`, `https://khms0..3.googleapis.com`, `https://mt0..3.googleapis.com` (img), `https://fonts.googleapis.com` (style), `https://fonts.gstatic.com` (font);
- thêm `blob:` và `'unsafe-eval'` vào `script-src`. Đây là yêu cầu đã công bố của Maps JavaScript API, **là cái giá của việc bật nền này**; nó tự biến mất khi bỏ khoá. Ghi nhận khi rà soát bảo mật.

Kiểm tra sau khi triển khai:

```bash
# Có khoá: hai tuyến Google nhận header rộng hơn, tuyến khác thì không
for p in /hue /hue/compare /hue/atlas; do
  printf '%s ' "$p"
  curl -sI "https://<tên-miền>$p" | grep -io "content-security-policy:.*" | grep -c "maps.googleapis.com"
done
```

Kỳ vọng: `1 1 0`. Không có khoá: `0 0 0`.

Lưu ý triển khai: middleware đọc `GOOGLE_MAPS_BROWSER_KEY` và `GOOGLE_MAPS_KILL_SWITCH` lúc chạy, giống cách repo đang đọc `ECOM_EMBED_SECRET` ở đó. Nếu một môi trường nào nhúng biến lúc build thay vì lúc chạy, hai biến này phải có mặt ở bước build, nếu không script bị CSP chặn và nút sẽ báo "Nền Google không tải được".

## 7. Kiểm tra sau khi bật (thủ công)

1. Mở `/hue` khi chưa tick: DevTools → Network, lọc `google` ⇒ **rỗng**; HTML không chứa `maps.googleapis.com`.
2. Tick: đúng **một** yêu cầu `maps/api/js` và các tile của kiểu đang chọn.
3. Đổi Roadmap → Satellite → Hybrid: canvas đổi kiểu, dữ liệu (6 lớp, bộ lọc, ghim, vùng chọn) giữ nguyên, pan vẫn do canvas dữ liệu nhận.
4. Bỏ tick: quay lại WeMap/MapLibre, không phát sinh yêu cầu Google mới; tải lại trang vẫn tắt.
5. Khoá sai/quota hết: khung giữ map dữ liệu, dòng trạng thái nói nền Google không tải được, không có trang lỗi.
6. `/hue/atlas`, `/hue/fieldwork`, `/hue/customers`, `/hue/heritage` không có nút Google.

## 8. Giới hạn đã biết

- Nhánh này **chưa thử với khoá thật**; mọi kiểm chứng là seam thuần (URL, tuỳ chọn bản đồ, đồng ý, CSP, tải một lần) cộng kiểm tra thủ công ở mục 7.
- MapLibre dùng thế giới 512 px ở z0, Google 256 px: cộng 1 mức và bật zoom lẻ. Thử đối chiếu ở nhiều mức; nếu thiết bị không hỗ trợ, tắt nền Google.
- Trở lại MapLibre hoặc WeMap trước khi bật 3D.
- Hai tuyến duy nhất có nút. Muốn mở thêm tuyến phải sửa `googleMapsAllowedPath` **và** CSP trong cùng một thay đổi.
