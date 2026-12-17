# Runbook dựng môi trường Staging thật (Managed PostGIS + TLS)

Tệp cấu hình triển khai: [docker-compose.staging.yml](../../../docker-compose.staging.yml) (không chạy container PostgreSQL cục bộ `db`; kết nối trực tiếp tới Managed PostGIS bên ngoài qua TLS).

## 1. Yêu cầu hạ tầng & bí mật trước khi bật staging

| Nhóm cấu hình | Yêu cầu bắt buộc | Lệnh/cờ kiểm tra |
| --- | --- | --- |
| **Managed PostGIS + TLS** | Host từ xa (không dùng `127.0.0.1`/`localhost`/`db`), bắt buộc `sslmode=verify-full` hoặc `sslmode=verify-ca`, tắt `ECOM_DATABASE_ALLOW_INSECURE=0` | `ops:staging:preflight` (`databaseManagedTls`) |
| **Reverse Proxy TLS** | Bơm `ECOM_TRUSTED_PROXY_TOKEN` từ Nginx/Caddy/ALB, bắt buộc `ECOM_ALLOW_DIRECT_INGRESS=0` | `ops:staging:preflight` (`productionFlags`) |
| **4-mắt (Four-Eyes)** | `REQUIRE_RELEASE_APPROVAL=1`, `ECOM_REQUIRE_NAMED_OPERATORS=1`, `ECOM_OPERATORS` có tối thiểu 1 `steward` và 1 `reviewer` khác `id` | `ops:staging:preflight` (`fourEyesOperators`) |
| **Mã hóa & Phiên** | `ECOM_SESSION_SECRET`, `ECOM_QUOTA_HMAC_KEY`, `ECOM_EMBED_SECRET`, `ECOM_TRUSTED_PROXY_TOKEN` mỗi khóa `>= 32` ký tự ngẫu nhiên | `ops:staging:preflight` (`strongSecrets`) |
| **Pháp lý dữ liệu cá nhân** | `INQUIRY_PRIVACY_CONTROLLER` và `INQUIRY_PRIVACY_EMAIL` phản ánh đúng đơn vị kiểm soát dữ liệu theo Luật 91/2025/QH15 | `ops:staging:preflight` (`privacyController`) |
| **WeMap** | `NEXT_PUBLIC_WEMAP_TOKEN` (khóa referrer trình duyệt) và `WEMAP_SERVER_TOKEN` (quyền routing phía máy chủ) | `ops:staging:preflight` (`wemapServer`) |
| **Valhalla Managed** | `ECOM_VALHALLA_URL` HTTPS riêng (không dùng máy chủ demo `valhalla1.openstreetmap.de`), chỉ bật `ECOM_VALHALLA_LIVE_TRAFFIC=1` khi nhà cung cấp xác nhận feed cho địa bàn pilot | `ops:staging:preflight` (`valhallaManaged`) |
| **Anthropic AI** | `ANTHROPIC_API_KEY` (hoặc `ANTHROPIC_AUTH_TOKEN`), chỉ thử tài liệu công cộng/được cấp phép | `ops:staging:preflight` (`anthropicConfigured`) |
| **Resend Email** | `ECOM_MAIL_TRANSPORT=resend`, `RESEND_API_KEY`, `ECOM_MAIL_FROM` đã xác minh SPF/DKIM, `ECOM_PROJECT_EMAIL_ORIGIN` dạng HTTPS | `ops:staging:preflight` (`resendMailConfigured`) |

Chạy kiểm tra cấu hình trước khi triển khai (CLI chỉ xuất `true`/`false` và thông điệp thiếu cấu hình, không bao giờ in giá trị token/chuỗi kết nối):
```powershell
bun run ops:staging:preflight --strict
```

## 2. Triển khai, Migration & Kiểm chứng Probe dịch vụ

```powershell
# 1. Nạp biến môi trường staging vào phiên shell từ secret manager (không lưu plain secret vào repo)
# 2. Áp dụng schema migration & cập nhật danh mục pháp lý 2025-2026
bun run db:migrate
bun run db:check
bun run db:seed:legal

# 3. Dựng và khởi chạy stack staging (app + mail + project-monitors + retention)
docker compose -f docker-compose.staging.yml up -d --build

# 4. Kiểm tra ranh giới sạch và probe toàn bộ nhà cung cấp ngoài
bun run db:audit:boundaries --strict
bun run ops:readiness --probe --strict
bun run mail:flush --dry-run
```

### Bảng ghi nhận kết quả `ops:readiness --probe` trên staging thật

| Hạng mục probe | Kết quả kỳ vọng | Người chạy & thời điểm (UTC/VN) | Kết quả thực tế | Bằng chứng đính kèm |
| --- | --- | --- | --- | --- |
| `wemap` | `passed` (và đối chiếu 1 tuyến Việt Nam thực tế) | _Chưa chạy trên staging thật_ | | |
| `driveTime` | `passed` (đa giác 10/20/30 phút) | _Chưa chạy trên staging thật_ | | |
| `liveTrafficFeed` | `passed` (nếu bật `ECOM_VALHALLA_LIVE_TRAFFIC=1`) | _Chưa chạy trên staging thật_ | | |
| `aiSearch` | `passed` + test kịch bản fallback sang quy tắc khi mất key | _Chưa chạy trên staging thật_ | | |
| `aiExtraction` | `passed` + reviewer đối chiếu PDF nguồn | _Chưa chạy trên staging thật_ | | |
| Email Resend | Opt-in -> nhận thư -> opt-out -> thu hồi quyền (không lỗi) | _Chưa chạy trên staging thật_ | | |

## 3. Đo ngân sách hiệu năng toàn hành trình (`map → profile → compare → decision → export`)

```powershell
bun run bench:journey --origin=https://staging.example.vn --rounds=5 --strict --out=staging-journey-report.json
```

Ngưỡng ngân sách mặc định (`JOURNEY_BUDGETS` trong `src/features/observability/journey-budget.ts`):
- `map` (`/hue` + `/api/map/provinces` + `/api/map/layers`): `p95 <= 4500 ms`, tổng payload `<= 2,500,000 bytes`
- `profile` (`/api/geographies/:geoId`): `p95 <= 2000 ms`, payload `<= 128 KiB`
- `compare` (`/api/geographies/compare` 3 tỉnh): `p95 <= 2500 ms`, payload `<= 192 KiB`
- `decision` (`/hue/compare` + `/api/decision/evidence` + `/api/decision/incentives`): `p95 <= 3000 ms`, tổng payload `<= 768 KiB`
- `export` (`/api/geographies/export` JSON 3 tỉnh): `p95 <= 3000 ms`, payload `<= 512 KiB`
- **Tổng hành trình 5 chặng:** `p95 <= 12,000 ms`

## 4. Quy trình Rollback nhanh

1. Kiểm tra telemetry nội bộ tại `/internal/observability` và log container `docker compose -f docker-compose.staging.yml logs --tail=200 app`.
2. Đưa image/tag ổn định liền trước trở lại; **không xóa** bản sao lưu PostgreSQL hoặc các bảng audit phát hành.
3. Nếu sự cố thuộc provider ngoài (WeMap/Valhalla/Anthropic/Resend), giữ cảnh báo fallback minh bạch hoặc tạm khóa thao tác gọi provider tại reverse proxy theo [phase-9-production-observability-runbook.md](../../phase-9-production-observability-runbook.md).
