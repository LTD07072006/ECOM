# Báo cáo nghiệm thu QA ECOM

**Ngày:** 2026-11-28

**Phạm vi:** 5 nhóm cải tiến ECOM; NEXT-06, NEXT-12–NEXT-20 và T01–T06.

**Môi trường:** Docker PostgreSQL/PostGIS cô lập trên máy QA; fixture/repository; không có staging hoặc dữ liệu khảo sát thật.

**Kết luận chung:** **BỊ CHẶN nghiệm thu đầy đủ**. Technical baseline trên fixture và DB cô lập có bằng chứng; chưa đủ điều kiện ký pilot/production với dữ liệu thật, staging và vận hành thật.

## 1. Kết luận theo nhóm

| Nhóm | Trạng thái | Kết luận |
|---|---|---|
| 1. Retail, survey, scoring — NEXT-06, T01–T06 | **BỊ CHẶN** | Fixture, retail 2025/2024, provenance, refusal/scoring và ca không tương thích đã kiểm tra; thiếu khảo sát nhu cầu thật đã xác minh theo tỉnh và macro indicators được duyệt. |
| 2. Snapshot/release — NEXT-18, NEXT-20 | **ĐẠT DB cô lập; BỊ CHẶN staging** | Migration, snapshot, reviewer/steward, publish/retire four-eyes, source change và backup/restore đã chạy; chưa có staging thật/managed PostGIS. |
| 3. Survey quality — NEXT-15 | **ĐẠT một phần; BỊ CHẶN dữ liệu thật** | Quality/import/policy/reviewer tests pass; thiếu reviewer UAT, survey thật và browser operator run hoàn chỉnh. |
| 4. Map research — NEXT-12, NEXT-13, NEXT-14 | **ĐẠT fixture/DB cô lập** | Map, filter/share, trend, shortlist, compare, keyboard, 390 px và fallback đã chạy; chưa thay thế pilot-owner UAT/source-owner approval. |
| 5. Report/site visit/performance — NEXT-16, NEXT-17, NEXT-19 | **ĐẠT một phần; BỊ CHẶN nghiệm thu đầy đủ** | PDF thực tế, site-visit E2E và endpoint smoke pass; chưa có threshold cho toàn journey và chưa có route provider/staging thật. |

## 2. Phạm vi phiên bản

- Branch: `tuandung`.
- HEAD: `444ae40ea32033d383c8fa963f2e77657b5951e` — `feat: refine site visit map, WeMap asset proxy, logistics clarity, and drizzle snapshots`.
- Working tree dirty trước và sau QA; thay đổi commit và chưa commit đều được kiểm tra khi thích hợp. Không reset, checkout, format-write hoặc sửa mã sản phẩm.
- `git diff --check`: đạt.
- Credential, token, `.env` và dữ liệu cá nhân không được ghi vào báo cáo.

## 3. DB/PostGIS cô lập

DB được tạo bằng Docker Compose project/volume/container riêng và đã hủy sau khi kiểm thử.

```text
geographyVersion: VN_ADMIN_2025_07
geographies: 3356 (34 province, 3321 commune, 1 country)
boundaries: 34; invalid: 0
PostGIS: 3.4.3 / PostgreSQL 16
tracked overlapping source pairs: 57; overlap area: 8.92 km²
publicationStatus: published
```

- `bun run db:migrate`: đạt trên DB mới và DB workflow.
- `bun run db:import --publish`: đạt, 34 tỉnh/3321 commune/34 boundary/35 foundation observations.
- `bun run db:import:wave2 --publish`: đạt, 9 series/276 observations/24 airports/8 ports.
- `bun run db:check`: đạt; PostGIS healthy và release published.
- Backup/restore bằng `pg_dump --format=custom` và `pg_restore --exit-on-error --no-owner`: đạt; DB restore xác nhận 1 active geography version, 34 province, 34 boundary, 311 observations và PostGIS hoạt động.

## 4. Bằng chứng kiểm thử

| Bộ kiểm tra | Kết quả |
|---|---:|
| `bun audit --audit-level=high` | ĐẠT — 0 high+ vulnerability |
| `bun run lint` | ĐẠT — 350 files |
| `bun run format:check` | ĐẠT — 350 files |
| `bun run typecheck` sau production build | ĐẠT |
| `bun run build` | ĐẠT |
| `bunx drizzle-kit check` | ĐẠT |
| `bun test tests/api tests/features tests/smoke` | **333 pass, 12 skip, 0 fail**; 345 tests |
| `bun run test:release db` sau migrate/import đúng DB | **374 pass, 3 skip, 0 fail**; wrapper còn lỗi parser JUnit, xem ECOM-QA-01 |
| `bun run test:release workflow` | **2 pass, 0 fail** |
| `bun run test:pilot http://127.0.0.1:3200 5` | ĐẠT, mọi p95/payload budget đạt |
| E2E production đúng `E2E_BASE_URL`, 1 worker | **55 pass, 1 fail, 6 skip** |
| `published-release.spec.ts` đúng target | **6 pass** |
| PDF bằng Chromium | 94.891 bytes, 1 page, mở/đọc được; chưa phải UAT populated scenario |

### Smoke performance (5 rounds)

Các probe chạy song song theo `scripts/sprint4-smoke.ts`; mọi p95 và byte budget của script đều đạt. Chưa có ngưỡng riêng cho toàn journey map → profile → compare → report.

| Endpoint | p50 | p95 | payload |
|---|---:|---:|---:|
| search | 236 ms | 323 ms | 1.392 B |
| search commune | 251 ms | 334 ms | 2.066 B |
| profile | 306 ms | 398 ms | 19.813 B |
| compare | 355 ms | 415 ms | 60.985 B |
| export | 431 ms | 623 ms | 395.095 B |
| boundaries | 739 ms | 1.039 ms | 1.387.506 B |
| layers | 606 ms | 654 ms | 145.874 B |
| health | 125 ms | 234 ms | 84 B |

Initial page: **431 ms**; boundaries: **34**.

## 5. Ma trận NEXT/T01–T06

- **T01–T03 — ĐẠT fixture/DB:** map/search/filter/profile/compare/export, retail release và ca rỗng/ngưỡng cao/thiếu giá trị/filter đảo có automated và browser evidence.
- **T04 — ĐẠT fixture; BỊ CHẶN dữ liệu thật:** import/policy phân biệt draft, self-reported, verified và DEMO; chưa có survey thật để truy nguồn → CSV → draft → publish → verification.
- **T05 — ĐẠT fixture cho refusal/scoring; BỊ CHẶN dữ liệu thật:** provenance, period/segment/sample-size/reference set có evidence; thiếu survey thật và macro approval.
- **T06 — ĐẠT code/fixture:** source title/publisher/license, dataset version và legal readiness có trong profile/export/brief tests; legal UAT/source-owner approval chưa làm.
- **NEXT-18/NEXT-20 — ĐẠT DB cô lập:** snapshot/migration, quyền đọc/ghi, source change, release four-eyes và restore rehearsal pass; staging bị chặn.
- **NEXT-15 — ĐẠT fixture:** 0 hợp lệ, missing, duplicate, sample size, geography/period/source và DEMO có coverage; browser survey operator bị chặn bởi cấu hình runtime, không đánh dấu pass.
- **NEXT-12/13/14 — ĐẠT fixture/DB:** full E2E map research đúng target pass, gồm trend, shortlist/compare, keyboard và 390 px.
- **NEXT-16/17/19 — ĐẠT một phần:** PDF, site visit và endpoint budgets pass; populated PDF UAT, route provider thật và threshold toàn journey bị chặn.

## 6. Lỗi/phát hiện

### ECOM-QA-01 — Release wrapper đỏ dù test đã pass

- **Mức:** P1 release automation.
- **Tái hiện:** DB prefix `ecom_inquiry_it_`, migrate/import rồi `bun run test:release db`.
- **Quan sát:** Bun chạy `374 pass, 3 skip, 0 fail`, sau đó wrapper báo `Release suite ran no tests or skipped required tests.` tại kiểm tra JUnit trong `scripts/test-release.ts`.
- **Tác động:** CI/release gate có thể đỏ dù test thực tế pass.
- **Xác nhận bản sửa:** wrapper phải exit 0 với report hợp lệ và vẫn fail khi zero test/skip bắt buộc.

### ECOM-QA-02 — `bun run start` không phù hợp `output: standalone`

- **Mức:** P1 release/deployment pipeline.
- **Tái hiện:** sau `bun run build`, `bun run start --hostname 127.0.0.1` báo `next start does not work with output: standalone... Use node .next/standalone/server.js instead.`
- **Vị trí:** `package.json`, `next.config.ts` (`output: "standalone"`), workflow release browser step gọi `bun run start`; Docker production dùng `server.js` đúng.
- **Tác động:** workflow browser smoke có thể không khởi động server đúng cách.
- **Xác nhận bản sửa:** health 200/published và full E2E chạy trên process vừa khởi động bằng lệnh tương thích.

### ECOM-QA-03 — Preview inquiry 503/401/timeout khi runtime không đồng nhất

- **Mức:** P2 môi trường/cấu hình; chưa kết luận lỗi sản phẩm.
- **Điều tra:** `createInquiry` trực tiếp trên DB published đạt với `geographyIds=[]` và Hanoi; standalone server có `INQUIRY_PRIVACY_*` trả 201; full E2E đúng target khác đạt 55/62.
- **Tác động:** kết quả QA không ổn định nếu thiếu `E2E_BASE_URL`, privacy contact hoặc operator env trong cùng process.
- **Xác nhận:** dựng `.next/standalone/server.js`, inject QA config không log token, health 200 và inquiry 201; chạy lại privileged E2E.

### ECOM-QA-04 — Survey browser operator test bị chặn

- **Mức:** P2 chưa phân loại cuối; cần so với staging.
- **Tái hiện:** `tests/e2e/survey-evidence.spec.ts`; sau khi điền Operator token, nút `Load survey studies` vẫn disabled.
- **Tác động:** chưa có bằng chứng browser cho create/verify/publish survey trong phiên này.
- **Xác nhận:** kiểm tra session/role response; chạy lại với steward/reviewer riêng trên preview tương đương staging.

## 7. Điều kiện bị chặn

1. Không có staging/managed PostGIS/TLS/reverse proxy/collector nên không ký staging/production acceptance.
2. Thiếu survey nhu cầu thật đã xác minh theo tỉnh, macro indicators được duyệt và source-owner boundary approval.
3. Chưa có legal/privacy sign-off độc lập.
4. Chưa có threshold cho toàn journey; chỉ có endpoint budgets.
5. Chưa làm load/stress ngoài mức đồng thời của smoke script; không suy diễn smoke thành capacity acceptance.

## 8. Quyết định

**Không ký nghiệm thu production/pilot đầy đủ ở phiên này.** Có thể ghi nhận technical baseline đạt trên fixture/DB cô lập cho nhóm 2 và 4; nhóm 1, 3 và 5 đạt từng phần. Trước khi ký lại: sửa ECOM-QA-01/02, chuẩn hóa preview runtime, chạy authenticated survey E2E, cung cấp survey/macro thật đã duyệt, chạy staging UAT, xác minh PDF populated và chốt threshold toàn journey.
