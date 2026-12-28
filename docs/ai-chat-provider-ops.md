# AI chat provider: Anthropic, Z.ai và gateway CLIProxyAPI

Tài liệu này dành cho người vận hành Copilot chat (`/api/ai/chat`, widget hỏi đáp nhà đầu tư) và cho
người cấu hình provider AI phía máy chủ. Các tác vụ AI khác (sàng lọc, trích xuất, RFI, draft reply)
vẫn chỉ dùng Anthropic qua `ANTHROPIC_API_KEY` hoặc `ANTHROPIC_AUTH_TOKEN`.

## Kết nối trực tiếp mặc định

Đặt `ECOM_AI_CHAT_PROVIDER=zai` và `ZAI_API_KEY` trên máy chủ, để trống `ECOM_AI_SETTINGS_DIR` rồi khởi động lại ứng dụng. Cấu hình quản trị bên dưới là tùy chọn riêng và được ưu tiên khi có thư mục quản trị.

- Trợ lý dùng `glm-5.3` với mức suy luận mặc định của Z.ai cho cả câu hỏi thông thường và phân tích chuyên sâu. Mỗi lượt chỉ gọi tối đa một model tại `https://api.z.ai/api/paas/v4/chat/completions`.
- Widget nhận bản xem trước qua NDJSON cho câu hỏi chung ở chế độ hybrid. Câu hỏi số liệu và pháp lý phải qua kiểm tra trước khi hiển thị. Tra cứu dân số đơn giản có thể trả thẳng từ dữ liệu nội bộ.
- Khi thiếu khóa hoặc lời gọi thất bại, ứng dụng dùng dữ liệu có sẵn hoặc báo chưa thể trả lời. Không chuyển tiếp sang dịch vụ AI khác.

## 1. Quản trị qua `/admin/ai`

Đăng nhập bằng mã **steward** của ECOM, không dùng khóa CLIProxyAPI. Phiên riêng có hiệu lực tối đa
15 phút. Trong **Tài khoản CLIProxyAPI**, chọn nhà cung cấp:

- **Codex (OAuth)**: mở liên kết đăng nhập OpenAI ở thẻ mới, đăng nhập bằng tài khoản được phép
  dùng cho ECOM. Khi trình duyệt chuyển về `http://localhost:1455/auth/callback`, sao chép toàn bộ
  địa chỉ và dán vào ô xác nhận ở thẻ quản trị ban đầu, kể cả khi trang localhost không mở được.
  Hoàn tất trong 5 phút. Đường dẫn chứa mã dùng một lần, không gửi qua chat hay lưu vào log.
  Gateway giữ PKCE và token, ECOM đọc danh sách mô hình sau khi liên kết. Nếu hết hạn, hủy và bắt đầu lại.
  Để thêm tài khoản khác, chọn **Thêm tài khoản ChatGPT (Codex)**, đặt tên như `team-a` và
  đăng nhập riêng. Cùng một mô hình có thể xuất hiện dưới `codex/` và `codex-team-a/`.
  Không dùng email làm tên. Gateway giữ tiền tố và ghi chú `ecom:codex-team-a` cùng credential.
- **Z.ai (API key)**: nhập khóa API do tổ chức cấp và tên mô hình, mỗi dòng một tên, không thêm
  tiền tố `zai/`. Không nhập mật khẩu hay token OAuth vào ô khóa API.

- **OpenAI-compatible**: trên máy chủ, đặt `ECOM_AI_PROVIDER_URLS` thành danh sách địa chỉ HTTPS
  đã duyệt, cách nhau bằng dấu phẩy (ví dụ `https://api.example.org/v1`), rồi triển khai lại app.
  Không thêm khóa, query, fragment hoặc cổng vào URL. Khi để trống, không thể thêm nhà cung cấp
  tùy chỉnh. Chọn địa chỉ đã duyệt, đặt tên và nhập khóa cùng tên mô hình. Mỗi địa chỉ chỉ có
  một nhóm. Khi bỏ địa chỉ khỏi danh sách và triển khai lại, ECOM bỏ qua nhóm này khi trả lời.

Với Z.ai và nhóm tùy chỉnh, **Thêm khóa** giữ nguyên các khóa trước, tối đa 8 khóa khác nhau
mỗi nhóm. Gateway chọn khóa. Thứ tự mô hình không quy định thứ tự khóa. Muốn loại một khóa,
bỏ chọn các mô hình của nhóm, lưu, thay toàn bộ khóa rồi bổ sung lại các khóa còn dùng.

**Kiểm tra kết nối** đọc danh sách mô hình từ gateway,
không kiểm tra số dư hay gửi câu hỏi thật. Để đổi tài khoản Codex, bỏ chọn mô hình của tài khoản,
lưu, gỡ liên kết rồi đăng nhập lại. Gỡ chỉ xóa thông tin ở gateway, không thu hồi quyền ở OpenAI.

Chọn mô hình chính, thêm tối đa ba mô hình dự phòng rồi **Lưu cấu hình**. Bạn có thể xếp xen kẽ
Codex, Z.ai và nhà cung cấp tùy chỉnh. Mỗi câu hỏi bắt đầu từ đầu danh sách. ECOM chia
44 giây còn lại cho các mô hình chưa thử, tối đa 22 giây mỗi lần. Nếu chỉ có `zai/glm-5.3` đủ điều kiện, mô hình này được dùng trọn 44 giây. Nếu một mô hình báo lỗi, hết thời gian chờ
hoặc trả dữ liệu sai định dạng, ECOM thử mô hình tiếp theo. Khi nhận được phản hồi đúng định dạng,
ECOM dừng gọi và kiểm tra nội dung theo bằng chứng. Nếu nội dung không đạt hoặc không có mô hình
nào trả lời hợp lệ, ECOM dùng quy tắc dữ liệu. Không gọi song song các mô hình.

Chỉ các yêu cầu được phép dùng AI mới sử dụng cấu hình này, ở chế độ `strict`. Khách ẩn danh luôn
chỉ dùng các mô hình Z.ai, theo thứ tự đã lưu. Chọn **Chỉ dùng quy tắc dữ liệu ECOM**
và lưu để ngừng gọi AI hoặc để thay/gỡ khóa đang dùng. Không cần khởi động lại. Nếu chưa chọn,
thiếu hoặc hỏng `chat.json`, chat dùng `grounded-rules`. Không bật `ECOM_PUBLIC_AI_CHAT` để thử.

### Cài một lần trên máy chủ Docker

Dùng thư mục bảo mật **ngoài repo**, UID 1000, `.env` quyền 600 đã có cấu hình ECOM và
`ECOM_OPERATORS`. Cần Bash, OpenSSL và Docker Compose. Ví dụ với dự án `ecom-prod`:

```bash
bash scripts/setup-ai-gateway.sh "$HOME/deploy/ecom"
docker compose -p ecom-prod --env-file "$HOME/deploy/ecom/.env" --profile ai up -d ai-gateway
# Sau đó triển khai lại app theo quy trình bình thường với cùng .env và tên dự án.
```

Script từ chối ghi đè cấu hình cũ. Gateway v8 chỉ ở mạng Docker `ai`, không công bố cổng, không
chuyển tiếp giao diện gốc. Chỉ dùng **một** app ghi vào gateway riêng này: API v8 thay cả danh sách.
Không chỉnh song song từ công cụ khác. Các khóa API nằm trong `ai/gateway/config.yaml`,
credential OAuth của Codex nằm trong `ai/gateway/auth/`. Không trộn `api-keys.codex` với OAuth:
nếu đã cấu hình khóa Codex cũ, gỡ khóa ở gateway trước khi chuyển sang giao diện này.
Không dùng tài khoản OAuth cho khách ẩn danh, kể cả khi bật AI công khai.

`ai/state/chat.json` lưu mảng tên mô hình hoặc `{models,endpoints}` khi có nhóm tùy chỉnh.
Không lưu khóa trong tệp này. Trước khi quay về bản chỉ hỗ trợ hai mô hình, lưu tối đa hai
mô hình thuộc `codex/` và `zai/`, gỡ tài khoản có tên và nhóm tùy chỉnh, đưa Z.ai về một khóa.
Bảo mật cả bản sao lưu và `.env`, không in `compose config`.
Thay chứng chỉ TLS và bản sao `ai/state/cert.pem` trước 365 ngày rồi khởi động lại gateway và app.
Nếu có Cloudflare Access, bảo vệ cả `/admin/ai` và `/api/admin/ai` bằng cùng chính sách steward.
Để quay lại cấu hình môi trường, bỏ các biến do script thêm, triển khai lại app rồi dừng `ai-gateway`.

### Khi không dùng quản trị qua web

Kiểm tra cấu hình biến môi trường (không phản ánh lựa chọn trong `chat.json`):

```bash
# Chỉ đọc tên provider hiệu lực, không in giá trị secret.
bun -e 'const c=await import("./src/features/ai/client.ts");console.log({provider:c.resolveChatProvider(),mode:c.resolveChatMode(),llm:c.chatAiConfigured()})'
```

`llm: false` nghĩa là chat đang ở nhánh quy tắc, không phụ thuộc mạng.

## 2. Thứ tự quyết định cho một câu hỏi chat

Các bước dưới đây chạy theo thứ tự cố định; bước sau không thể nới lỏng bước trước.

| Bước | Điều kiện | Khi không đạt |
| --- | --- | --- |
| 1 | `boundedQuery` và body JSON ≤ 16 KiB, 1..12 tin nhắn, tin cuối từ người dùng | `400`, không gọi provider |
| 2 | Người dùng đã đăng nhập hoặc `ECOM_PUBLIC_AI_CHAT=1` | Trả lời bằng quy tắc dữ liệu |
| 3 | Có `ECOM_AI_SETTINGS_DIR`: dùng danh sách đã lưu qua CLIProxyAPI. Nếu không, dùng `resolveChatProvider()` | Không chọn mô hình khi quản trị qua web: dùng quy tắc |
| 4 | Provider tương ứng có credential server-side | Trả lời bằng quy tắc dữ liệu |
| 5 | Provider trả JSON hợp schema trong ngân sách thời gian | Câu trả lời dự phòng + cảnh báo |
| 6 | `verifyChatReply` hậu kiểm số liệu, URL, trích dẫn | Hạ xuống `grounded-rules` |

`ECOM_AI_CHAT_MODE` chỉ có hiệu lực sau bước 5 và không bỏ qua bước 6. Mặc định là `hybrid` cho Z.ai
và `strict` cho `anthropic` và `cliproxy`: chế độ `strict` không cho phép bất kỳ con số hay URL nào
ngoài bằng chứng, còn `hybrid` cho phép kiến thức tham chiếu chung kèm cảnh báo.

Luồng `/api/decision/*` không import `src/features/ai/client.ts`, nên đổi provider chat không làm thay
đổi kết quả nghiên cứu và hồ sơ quyết định. Chiều ngược lại mới có liên hệ: chat đọc bản ghi đã công bố
từ repository của `decision` để dựng bằng chứng.

## 3. Biến môi trường

| Biến | Ý nghĩa |
| --- | --- |
| `ECOM_AI_CHAT_PROVIDER` | `zai` (mặc định), `anthropic`, `cliproxy`. Giá trị lạ quay về `zai`. |
| `ECOM_AI_CHAT_MODE` | `strict` hoặc `hybrid`; xem mục 2. |
| `ECOM_PUBLIC_AI_CHAT` | `1` cho phép khách chưa đăng nhập dùng LLM. Giữ `0` trừ khi có hạn mức riêng. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` | Credential Anthropic server-side. |
| `ZAI_API_KEY` | Khóa Z.ai của máy chủ, chỉ dùng cho kết nối trực tiếp. |
| `CLIPROXY_BASE_URL` | URL gateway CLIProxyAPI, mặc định `http://127.0.0.1:8317/v1`. |
| `CLIPROXY_API_KEY` | Proxy service key của gateway, gửi dạng `Authorization: Bearer`. |
| `CLIPROXY_CHAT_MODELS` | Danh sách alias được duyệt, phân tách bằng dấu phẩy, thứ tự là thứ tự failover. |

Không có biến `NEXT_PUBLIC_*` nào cho ba nhánh này. Key chỉ nằm trong tiến trình máy chủ và không bao
giờ trả về client.

## 4. Gateway CLIProxyAPI khi cấu hình bằng biến môi trường

CLIProxyAPI là proxy OpenAI-compatible chạy trên máy nội bộ: mặc định cổng `8317`, endpoint
`/v1/chat/completions`, client xác thực bằng một trong các key trong `api-keys` của `config.yaml`.
Repo này gọi nó qua `CLIPROXY_BASE_URL` + `CLIPROXY_API_KEY`, không dùng SDK riêng.

Alias phải được khai báo trước trên gateway. Repo chỉ chấp nhận hai namespace `codex/` và `zai/`
(ví dụ `codex/gpt-5-codex`, `zai/glm-5.3`), tương ứng `prefix` trên credential
của gateway. Bỏ trống thì dùng hai alias mặc định theo thứ tự trên. Nếu đã nhập danh sách mà không có alias hợp lệ, trợ lý không gọi gateway.

Dùng [mẫu cấu hình CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI/blob/main/config.example.yaml) đúng phiên bản gateway. Trong mẫu v8, đặt key mà ECOM dùng ở `access.api-keys`. Thêm Z.ai vào `api-keys.openai-compatibility` với prefix `zai` và model mà tài khoản được phép dùng. Đăng nhập Codex qua OAuth trên gateway, đặt `prefix: codex` cho tài khoản. Không dán OAuth token vào trường API key. Kiểm tra ID thực tế từ `GET /v1/models` (yêu cầu proxy key) trước khi đặt `CLIPROXY_CHAT_MODELS`.

Bật cho local hoặc QA:

1. Chạy gateway trên loopback, không mở cổng ra ngoài.
2. Đặt `ECOM_AI_CHAT_PROVIDER=cliproxy`, `CLIPROXY_API_KEY` và, nếu cần, `CLIPROXY_BASE_URL` và
   `CLIPROXY_CHAT_MODELS` trong `.env` cục bộ (không commit).
3. Khởi động lại web, gửi một câu hỏi thử bằng tài khoản QA và kiểm tra `model` trả về.
4. Tắt bằng cách bỏ `CLIPROXY_API_KEY` hoặc đặt lại `ECOM_AI_CHAT_PROVIDER`; chat quay về nhánh quy tắc.

### Tài khoản upstream được phép

Chỉ dùng tài khoản Codex OAuth và khóa API Z.ai đã được duyệt cho ECOM:

- Không đăng nhập bằng tài khoản cá nhân của người ngoài nhóm vận hành, không mượn phiên đăng nhập của
  người khác, và không cấu hình `auth-dir` trỏ vào thư mục credential của ai khác.
- Không export cookie, refresh token hay file OAuth ra khỏi máy chủ gateway, không dán vào chat, log,
  issue hay biến môi trường của ứng dụng này.
- Không chuyển dữ liệu thật của nhà đầu tư hoặc dữ liệu nội bộ qua một tài khoản chưa được duyệt.
  Copilot đã ẩn email, số điện thoại và CCCD trước khi gửi, nhưng nội dung câu hỏi vẫn là dữ liệu cần
  kiểm soát.
- Trước khi chọn mô hình trên production, xác nhận hạn mức, người chịu trách nhiệm và phạm vi dữ liệu được phép gửi.

**ChatGPT Plus/Pro không phải credit OpenAI API.** Gói ChatGPT là quyền dùng sản phẩm ChatGPT và Codex,
không sinh ra API key `sk-...` và không trả tiền cho `api.openai.com`. Gọi API trả phí cần tài khoản
OpenAI Platform có billing riêng hoặc một nhà
cung cấp khác. [Tài liệu OpenAI](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) mô tả cách dùng Codex bằng tài khoản ChatGPT. Với lưu lượng website, dùng tài khoản và hình thức truy cập được nhà cung cấp cho phép; không dùng thuê bao cá nhân cho khách truy cập công khai.

## 5. Ranh giới bảo mật và hạn mức đã kiểm

- Base URL: bắt buộc `https`. `http` chỉ chấp nhận cho `localhost`/`127.0.0.1` khi `NODE_ENV` khác
  `production`, nên production phải khai báo URL nội bộ có TLS.
- Base URL có credential nhúng, query string hoặc fragment bị từ chối: cấu hình sai thì không gọi ra
  ngoài, không ghép sai đường dẫn.
- Alias nằm trong danh sách duyệt, không có segment `..`, không nhận alias do client gửi lên.
- Mỗi request đặt `redirect: "error"`, nên gateway bị chiếm quyền không thể chuyển key sang host khác.
- Cả danh sách có 44 giây. Mỗi lần thử được chia đều thời gian còn lại cho số mô hình chưa thử,
  tối đa 22 giây khi có dự phòng. Ví dụ, với bốn mô hình, lần đầu có 11 giây. Nếu lỗi ngay, ba mô hình sau được
  chia lại gần trọn 44 giây. Trước khi quay về bản chỉ hỗ trợ hai mô hình, hãy lưu lại danh sách
  có tối đa hai mục, nếu không bản cũ sẽ chuyển về quy tắc dữ liệu.
- Không log key, header, prompt hay phản hồi thô. Lỗi provider chỉ làm giảm xuống câu trả lời dự phòng.
- Hạn mức và hồ sơ quan sát giữ nguyên: `observeApi("ai_chat", ...)` và quota theo client không đổi.
- `verifyChatReply` chạy sau mọi provider như cũ, không có cờ nào bỏ qua nó.

## 6. Kiểm thử cục bộ

```bash
bun test tests/api/ai-admin.test.ts tests/features/cliproxy-chat.test.ts tests/features/zai-chat.test.ts tests/features/chat-grounding.test.ts
bun run typecheck
bun run lint
bun run format:check
```

`tests/features/cliproxy-chat.test.ts` dựng một mock upstream bằng `Bun.serve` trên cổng ngẫu nhiên và
không liên hệ tài khoản thật. Bộ test phủ các trường hợp: thiếu key (không gọi ra ngoài), base URL sai
(không gọi ra ngoài), alias lạ bị loại, failover đúng thứ tự đã cấu hình, reply sai schema thì thử alias
kế tiếp, toàn bộ alias lỗi thì trả `null`, ngân sách bằng 0 thì không thử lần nào, và `verifyChatReply`
vẫn hạ cấp số liệu bịa khi provider là `cliproxy`.

Bộ kiểm thử PostGIS có `tests/db/ai-chat.integration.test.ts` để kiểm tra danh sách đã lưu,
quyền gọi AI và thứ tự dự phòng. `tests/e2e/ai-admin.spec.ts` dùng API giả lập để kiểm tra
đăng nhập, đổi mô hình, khôi phục lựa chọn không còn hợp lệ, gỡ tài khoản và đăng xuất.

## Streaming NDJSON cho Hue StudyAI

`POST /api/hue/study-ai` trả JSON như trước đây; trình duyệt gửi thêm
`Accept: application/x-ndjson` để nhận các dòng `{ "facts": ... }` nếu có, rồi
`{ "data": ... }` hoặc `{ "error": ... }`. Khi có đồng ý dùng AI, từng ý trong
bản nháp chọn dữ kiện do máy chủ tính lại theo phạm vi. Không gửi văn bản
nháp. Bản xem trước bắt đầu bằng phạm vi rồi bổ sung dữ kiện, không lặp lại khi sửa câu trả lời.
Nếu không nhận diện được dữ kiện, bản xem trước giữ nguyên đến khi có kết quả đã kiểm chứng. Câu trả
lời ngoài chủ đề trả ngay tại chỗ. Máy chủ thử sửa một lần trước khi dùng quy tắc.

Cấu hình đã scope trong `next.config.ts` gửi `X-Accel-Buffering: no`,
`CDN-Cache-Control: no-store`, `Cloudflare-CDN-Cache-Control: no-store`; route
gửi `Cache-Control: private, no-store, no-transform`, `Vary: Accept`. Nếu đặt
thêm reverse proxy/Cloudflare ngoài Next, giữ cùng quy tắc:

```nginx
location = /api/hue/study-ai {
  proxy_pass <upstream>;
  proxy_http_version 1.1;
  proxy_buffering off;
  proxy_request_buffering off;
  proxy_cache off;
  gzip off;
  proxy_read_timeout 60s;
  add_header X-Accel-Buffering no always;
}
```

Cloudflare: tạo Cache Rule bypass cache cho đường dẫn này (hoặc tôn trọng
`Cache-Control: no-store, no-transform`) và không bật biến đổi nội dung cho
phản hồi; đặt thời gian chờ origin trên 50 giây. Không thử nghiệm
với khóa thật hoặc nhà cung cấp trả phí trong CI.
