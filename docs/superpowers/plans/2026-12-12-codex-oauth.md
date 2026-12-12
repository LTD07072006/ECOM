# Codex OAuth và xKiro API key

Thay phần Codex của kế hoạch quản trị AI: chỉ dùng OAuth của CLIProxyAPI v8, không nhận khóa OpenAI. xKiro tiếp tục dùng khóa API. Giữ gateway riêng, không mở cổng hay bật chat công khai.

1. Kiểm tra gateway Docker thử nghiệm: URL OpenAI với PKCE, callback localhost, trạng thái, hủy, danh sách credential và tiền tố `codex/` bằng dữ liệu giả. Không đăng nhập tài khoản thật.
2. `tests/api/ai-admin.test.ts` và `src/features/ai/admin-gateway.ts`: kiểm tra quyền, ràng buộc state với phiên steward, giới hạn một luồng, không phản chiếu mã hay thông tin tài khoản, chỉ nhận callback hợp lệ, xác nhận credential và đặt tiền tố trước khi cho chọn. Không sửa credential ngoài phạm vi.
3. `src/app/admin/ai` và `tests/e2e/ai-admin.spec.ts`: tách đăng nhập, hủy, hoàn tất, gỡ Codex khỏi khóa xKiro. Cập nhật OpenAPI và hướng dẫn vận hành.
4. Chạy các kiểm tra dự án, Docker TLS và trình duyệt. Đợi CI, merge main và kiểm tra Lunacy, không kích hoạt tài khoản thay người vận hành.
