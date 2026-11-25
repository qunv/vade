# Kế hoạch cải tiến Vade (21/11/2026)

Lập sau khi xong toàn bộ Translation Budget Plan (A1–A4, B0–B5) trên nhánh `feat/translation-jobs`. Mỗi hạng mục
có: vấn đề, bằng chứng, đề xuất, kích thước (S ≤ 1 ngày, M 2–4 ngày, L ≥ 1 tuần) và cách kiểm chứng.
Thứ tự ưu tiên: đúng dữ liệu → chi phí/chất lượng nội dung → vận hành → hiệu năng/DX → deploy.

## Trạng thái (cập nhật 21/11/2026, cuối ngày)

| Hạng mục | Trạng thái | Ở đâu |
|---|---|---|
| P0.1 Lấy lại sửa lỗi backend | ✅ xong (5 commit + thông báo lỗi web) | qunv/vade#17 |
| P0.2 Định danh nghĩa | ✅ xong, không cần migration | qunv/vade#17 |
| P0.3 Cô lập test, đếm migration tự động | ✅ xong | qunv/vade#17 |
| P1.1 Cụm rác ở Reading | ✅ cụm rác đã bị loại từ B3 (overlay bỏ cụm không có nghĩa offline); thêm lemma từ cuối (*interest rates*) | qunv/vade#17 |
| P1.4 Metrics hàng đợi | ✅ xong | qunv/vade#17 |
| P1.6 Chạm để dịch | ⏸ hoãn, xem DECISIONS §5 | — |
| P2.1 Tách bundle | ✅ 1.141 → 697 KB lúc khởi động | qunv/vade#17 |
| P2.2 Số nhiều i18n | ✅ xong | qunv/vade#17 |
| P2.3 CI | ✅ CI trên `main` đã xanh từ 20/11 và chạy đủ gate release trên mỗi PR; không cần job hằng đêm | — |
| P1.2 Xếp hạng nghĩa | 🟡 bước 1 xong (`EditorialProvider`, qunv/vade#17). 25/11: thêm bộ đo 192 từ top-5k (`adapter/lexicon/wiktionary/testdata/ranking_eval.en-vi.json`, Claude soạn, chưa duyệt) + test chặn tụt hạng; thứ tự offline #1 81,8% → 82,3%, top-3 93,2% → 93,8% nhờ biến tham chiếu chéo ("Xem X", 6.141 nghĩa; 132 từ top-30k từng hiện "xem …" ở #1) thành chuyển hướng. Bước 3 (ưu tiên bridge) đã thử: top-3 +1 từ, #1 không đổi, có rủi ro sai từ loại → bỏ. Bước 2 (prior người học) hoãn: mới 1 người dùng, chưa có dữ liệu | nhánh `feat/lexicon-cross-references` |
| P1.5 Synonym explorer | ✅ chip từ đồng nghĩa: đã lưu → mở chi tiết; chưa lưu → hộp Lưu từ điền sẵn. Không đổi API | qunv/vade#17 |
| P1.7 Ghi nguồn ở hộp Lưu từ/popup | ✅ xong | qunv/vade#17 |
| P2.4 `npm audit` | ✅ nâng eslint 10.15.0, typescript-eslint 8.73.0, puppeteer-core 25.18.1 → 0 lỗ hổng | qunv/vade#17 |
| P2.6 RAM lexicon | ✅ đo: load 0,27 s, heap 35 MB, tra 12 µs; không cần đổi | — |
| P1.3 Bỏ MyMemory | ✅ 25/11: bỏ dịch máy hoàn toàn (opus-mt thử và loại); từ ngoài lexicon dùng định nghĩa tiếng Anh; bỏ job `TRANSLATION` (`000018`). Xem DECISIONS §6 | nhánh `feat/drop-machine-translation` |
| Còn lại | P1.2 bước 2 (chờ dữ liệu người học), P2.5 (E2E click notification), P3 (deploy, chờ domain) | |

Phát hiện mới khi làm P1.1, đưa vào P1.2: từ có mục riêng trong lexicon nhưng thường dùng như dạng chia của từ khác
lấy nghĩa của mục riêng (*heads* → "mặt ngửa" của đồng xu, thay vì nghĩa của *head*).

## 0. Hiện trạng

- Backend: enrichment offline-first từ lexicon Wiktionary nhúng; MyMemory chỉ còn 1 request/từ (xếp hạng) cho từ có
  trong lexicon; job `TRANSLATION` điền bản dịch definition/example cho từ đã lưu; enrichment v3 (`000017`) re-enrich
  toàn bộ từ đã lưu.
- Frontend: web React (P0–P5 xong), extension React; P6 (deploy) chờ domain.
- Gate đã chạy trên nhánh này: `go vet`, `go test ./...`, `make test`, `make test-security`, toàn bộ script `test-db`
  (migrations, capture, review, reminders, mvp-e2e, pgModeler, backup-restore), `make test-release-runtime` (Chrome
  thật), `make test-web-e2e`, và một lượt runtime tay với stub MyMemory (xem `DECISIONS_2026-11-21.md`).

## P0 — Đúng dữ liệu (làm trước khi deploy `000017`)

### P0.1 Lấy lại các bản sửa backend từ nhánh backup · S–M
- **Vấn đề:** 19 commit local đã bỏ theo quyết định của anh, nhưng vài commit là sửa lỗi backend không phụ thuộc UI vanilla.
- **Bằng chứng:** thử `git cherry-pick --no-commit` lên nhánh hiện tại:

  | Commit (`backup/local-main-2026-09`) | Nội dung | Kết quả |
  |---|---|---|
  | `7f80338` fix(vocab): harden idempotent mutations | Dùng lại `client_review_id` với payload khác (thẻ/rating/version) đang trả về kết quả cũ như replay hợp lệ; review có `reviewed_at` cũ hơn lần review trước vẫn được chấp nhận. Commit trả `ErrReviewIdempotencyConflict`/`ErrInvalidReview`, tương tự cho capture. | áp dụng sạch |
  | `135cf50` fix(reading): reject contraction fragments | Lọc mảnh từ rút gọn ("n't", "'s"…) khỏi expression của Reading | áp dụng sạch |
  | `29c3ad2` fix(reading): keep fallback out of pick ranking | | áp dụng sạch |
  | `7c23bd5` fix(reading): guard lexical materialization | | áp dụng sạch |
  | `c525b96` fix(reading): harden ranking and ingestion | | conflict, cần merge tay |
- **Đề xuất:** nhánh `fix/reland-backend-hardening`: cherry-pick 4 commit sạch, merge tay `c525b96`, review từng diff
  với code hiện tại (đặc biệt mã lỗi HTTP mới cho idempotency conflict phải được web/extension xử lý: outbox không được
  retry vô hạn một request 409/422).
- **Kiểm chứng:** unit test đi kèm các commit, `test-vocab-review.sh`, `test-vocab-capture.sh`, web E2E study (outbox).

### P0.2 Định danh nghĩa theo vị trí làm lệch lựa chọn của người học · M
- **Vấn đề:** `CompleteEnrichment` upsert `vocabulary_meanings` theo `(item, language, position)`. Khi re-enrich (v3) thứ
  tự nghĩa thay đổi, hàng ở vị trí 1 giữ nguyên `id` nhưng đổi chữ, nên nghĩa người học đã chọn/primary (và thẻ học gắn
  với `vocabulary_meaning_id`) có thể trỏ sang nghĩa khác. Kết quả mới ít nghĩa hơn thì các vị trí thừa vẫn còn.
- **Bằng chứng:** `enrichment_repository.go` (upsert `ON CONFLICT (vocabulary_item_id,meaning_language_code,position)`,
  không xoá vị trí thừa); `study_cards.vocabulary_meaning_id` FK không cascade. `000014` đã chịu cùng rủi ro.
- **Đề xuất:**
  1. Thêm `sense_key` (hash ổn định của nguồn + từ loại + nghĩa ngắn chuẩn hoá) cho meaning, upsert theo `sense_key`.
  2. Nghĩa không còn trong kết quả mới: đánh dấu `retired_at` (ẩn khỏi detail/preview) thay vì ghi đè; giữ hàng nếu có
     thẻ học hoặc lựa chọn `USER`.
  3. Migration forward-only điền `sense_key` cho hàng hiện có.
- **Lưu ý thứ tự:** nên làm **trước khi chạy `000017` trên production**. Nếu không kịp, chấp nhận rủi ro như v2 (đã ghi
  trong `TRANSLATION_BUDGET_PLAN.md` §4d).
- **Kiểm chứng:** integration test: chọn nghĩa #2 → re-enrich với thứ tự đảo → lựa chọn vẫn đúng nghĩa cũ; kết quả ít nghĩa
  hơn → nghĩa thừa bị retire, thẻ học còn nguyên.

### P0.3 Test và gate phụ thuộc trạng thái chung · S
- **Vấn đề:** `go test ./adapter/pg/vocab` chạy cả package trên một DB thì `TestRepositoryCaptureIntegration` đỏ (đếm
  toàn bảng). Gate chỉ xanh vì mỗi script chạy một danh sách test chọn lọc. Số migration bị hard-code ở 3 nơi
  (`test-vocab-migrations.sh` ×3, `test-release-runtime.sh`), phiên này phải sửa tay.
- **Bằng chứng:** lỗi tái hiện trên `origin/main` sạch.
- **Đề xuất:** test đếm theo `user_id`/item của chính nó (hoặc schema riêng mỗi test); script lấy số migration từ
  `ls src/migrations/<scope>/*.up.sql | wc -l`.
- **Kiểm chứng:** chạy cả package trên một DB nhiều lần, thứ tự ngẫu nhiên (`-shuffle=on`).

## P1 — Chất lượng nội dung và chi phí

### P1.1 Bộ trích expression của Today's Reading tạo cụm rác · M
- **Bằng chứng:** 135/155 item enrichment là "phrase" từ Reading ("israel heads", "stands out amd"), không từ điển nào có.
- **Đề xuất:** sau P0.1, thêm cổng chất lượng: cụm phải khớp lexicon (headword nhiều từ, 7.7k + 4.8k mục), danh sách
  collocation, hoặc mẫu cú pháp (phrasal verb = động từ + tiểu từ trong lexicon); loại cụm chứa tên riêng/lỗi chính tả.
- **Kiểm chứng:** đo tỉ lệ cụm được gợi ý có nghĩa offline trên feed fixture trước/sau; mục tiêu ≥ 80%.

### P1.2 Chất lượng xếp hạng nghĩa (#1 đúng 55–57%) · M–L
- **Bằng chứng:** `TRANSLATION_BUDGET_PLAN.md` §4b: lỗi chủ yếu là nghĩa cổ của từ điển in (fare → *thức ăn*, board →
  *tấm ván*) và nhiễu MyMemory.
- **Đề xuất (theo thứ tự rẻ → đắt):**
  1. Bảng override biên tập cho top ~2k từ hay bị sai (cùng cơ chế với topic catalog, có `--check`).
  2. Tín hiệu từ người học: tỉ lệ chọn primary của mỗi `sense_key` (cần P0.2) làm prior khi xếp hạng cho người sau.
  3. Ưu tiên nghĩa có bản dịch English-edition gắn sense (bridge) hơn nghĩa chỉ có ở VI-edition.
- **Kiểm chứng:** bộ đo 159 từ topic catalog đã có; thêm 200 từ top-5k có gloss biên tập; mục tiêu #1 ≥ 70%.

### P1.3 Bỏ phụ thuộc MyMemory · M (nghiên cứu) + M (tích hợp)
- **Vấn đề:** quota ~5k ký tự/ngày theo IP; output không ổn định, có typo từ translation memory.
- **Đề xuất:** đánh giá model dịch cục bộ. Nhánh backup có sẵn khung đo (`8b5cb89` hymtbench, `0a09196` shadow, tài liệu
  `HYMT2_*`) — lấy lại phần benchmark/shadow (backend, không dính UI) để so model local với MyMemory trên cùng bộ case.
  Port `enrich.Translator` đã có, nên thay backend chỉ là một adapter mới + config.
- **Kiểm chứng:** blind review như `HYMT2_GATE2_BLIND_REVIEW.md`; chi phí CPU/RAM trên máy deploy.

### P1.4 Quan sát hàng đợi job · S
- **Vấn đề:** không có số liệu queue theo `job_type`; job `TRANSLATION` kẹt vì quota sẽ không ai thấy.
- **Đề xuất:** `/actuator/metrics` thêm `enrichment_jobs{job_type,status}` (count, tuổi job cũ nhất), bộ đếm outcome
  (`PARTIAL_TRANSLATION`, quota); log có cấu trúc khi job FAILED final. Thêm vào `PRODUCTION_RUNBOOK.md`.
- **Kiểm chứng:** test handler metrics; runtime gate kiểm tra trường mới.

### P1.5 Synonym explorer trên React · M
- **Vấn đề:** WordTab chỉ hiện chip từ đồng nghĩa; bản vanilla cũ (nhánh backup `65fc140`, `a9a784d`, `fc35dc3`) cho bấm
  chip → xem nghĩa → lưu với nghĩa đã chọn → mở từ đã lưu.
- **Đề xuất:** thiết kế lại trên React dựa theo spec cũ (`design-system/vade/pages/word-detail.md` trong nhánh backup);
  backend cần: tra Library theo `normalized_text` (để mở từ đã lưu) và giữ lựa chọn nghĩa khi lưu từ một chip.
- **Kiểm chứng:** Vitest flow + một luồng Playwright.

### P1.6 Từ lạ ở Today's Reading: "chạm để dịch" · S
- **Vấn đề:** từ không có trong lexicon hiện không có gloss (open question #1 của plan dịch).
- **Đề xuất:** nút chủ động gọi `senses/preview` (1 request, do người học bấm), có giới hạn theo ngày cho mỗi user.

### P1.7 Giấy phép dữ liệu · S
- Hiện attribution ở CaptureDialog/popup khi gợi ý đến từ Wiktionary; xác nhận điều khoản nhập liệu Free Vietnamese
  Dictionary Project trước bản thương mại (đã ghi trong `NOTICE.md`).

## P2 — Hiệu năng, DX, phát hành

| # | Việc | Bằng chứng | Kích thước |
|---|---|---|---|
| P2.1 | Lazy-load catalog i18n và tách chunk theo route (Grammar/IPA có nhiều dữ liệu) | bundle ~525 KB, Vite cảnh báo chunk size | S |
| P2.2 | Số nhiều i18n bằng `Intl.PluralRules` ("1 focus areas") | WEB_APP_PLAN P3/P4 | S |
| P2.3 | Xác nhận CI xanh thật (pgModeler trên runner Ubuntu), chạy `make test-release` hằng đêm | WEB_APP_PLAN P4: CI đỏ từ trước | S |
| P2.4 | Theo dõi `npm audit` high của tooling (typescript-eslint/minimatch, zod, chromium-bidi) | `make test-security`: 3 high, 8 moderate, đều trong tooling | S, định kỳ |
| P2.5 | E2E click notification (gọi trực tiếp handler `notifications.onClicked` qua hook test trong service worker) | hiện chỉ có unit test | S |
| P2.6 | Lexicon nhúng: đo RAM thực trên máy deploy (~35 MB heap, 0.4 s load) và cân nhắc nạp lười | `TRANSLATION_BUDGET_PLAN` §4b | S |

## P3 — Deploy (P6 của WEB_APP_PLAN, chờ domain)

Domain, TLS/reverse proxy, `trustedProxies`, `app.web` production, Apple SSO trên web, redirect Google production,
HSTS, smoke trên staging. Không đổi so với plan gốc.

## Lộ trình đề xuất

| Tuần | Việc |
|---|---|
| 1 | P0.1, P0.3, P1.4 (nhỏ, giảm rủi ro ngay) |
| 2 | P0.2 → rồi mới deploy `000017` |
| 3 | P1.1, P1.6, P2.1–P2.3 |
| 4+ | P1.2, P1.3 (nghiên cứu + đo), P1.5; P3 khi có domain |

## Ngoài phạm vi (giữ như WEB_APP_PLAN)

Web Push cho người không cài extension, PWA offline đầy đủ, đồng bộ settings qua server, landing page/SEO.
