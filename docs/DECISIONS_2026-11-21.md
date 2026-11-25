# Quyết định tự đưa ra trong phiên 21/11/2026

Anh dặn: chỗ nào cần hỏi thì làm theo đề xuất của em và ghi lại đây để anh kiểm tra. Mỗi mục có: câu hỏi,
quyết định, lý do, cách đổi lại nếu anh không đồng ý.

## 0. Đồng bộ code

- `main` local có 19 commit (19/8–5/9/2026) chưa từng push. Theo lựa chọn của anh ("Bỏ hết, theo remote"),
  `main` đã được reset về `origin/main` (004a0e4). **19 commit vẫn còn trong nhánh local
  `backup/local-main-2026-09`** (chưa push). Muốn lấy lại commit nào: `git cherry-pick <sha>`.
- Việc làm trên nhánh `feat/translation-jobs` (tách từ `origin/main`).

## 1. A3 + A4 (job TRANSLATION)

| # | Câu hỏi | Quyết định | Lý do | Muốn đổi |
|---|---|---|---|---|
| 1.1 | Job TRANSLATION có cần đổi schema (CHECK `job_type`, index riêng) không? | **Không.** `000016` chỉ backfill dữ liệu. | `job_type` vốn là varchar tự do; index claim hiện có đủ dùng. Tránh phải sửa model pgModeler. | Thêm migration mới với CHECK `job_type IN ('LEXICAL','TRANSLATION')`. |
| 1.2 | Dịch xong có nâng `PARTIAL` → `READY` không? | **Không.** Job không bao giờ đổi trạng thái enrichment. | Đúng yêu cầu "never turns a READY lexical enrichment into a failure" và tách bạch hai vòng đời. `PARTIAL` giờ chủ yếu do dictionaryapi lỗi tạm. | Thêm bước cuối trong `CompleteTranslationJob`. |
| 1.3 | Số worker dịch | **1** goroutine, không thêm config. | MyMemory chung một quota theo IP; nhiều worker chỉ đốt quota nhanh hơn. | Thêm `app.enrichment.translationWorkers`. |
| 1.4 | Có một vài câu dịch thất bại (không phải quota) | Job xong với `PARTIAL_TRANSLATION`; lần lưu sau của bất kỳ ai sẽ thử lại. | Không để một câu "khó" giữ cả job retry 5 lần. | — |
| 1.5 | A3: definition của từ nhiều nghĩa (đường network) | **Vẫn dịch** khi tạo nghĩa. | Bản dịch đó chính là `meaning_text`; thiếu nó thì nghĩa không hiển thị được. Chỉ bỏ dịch example và definition của từ 1 nghĩa đã có gloss. | — |
| 1.6 | Lỗi `TestRepositoryCaptureIntegration` khi chạy **cả** package `adapter/pg/vocab` | **Không sửa trong nhánh này.** | Lỗi có sẵn trên `origin/main` (test đếm toàn bảng). Gate chính thức chạy danh sách test chọn lọc nên vẫn xanh. Ghi vào kế hoạch cải tiến. | — |

## 2. B4 (attribution) + B5 (re-enrich v3)

| # | Câu hỏi | Quyết định | Lý do | Muốn đổi |
|---|---|---|---|---|
| 2.1 | Footnote Wiktionary hiện ở đâu? | Chỉ ở **Word Detail** (WordTab), khi có ít nhất một nghĩa `source_name = 'wiktionary'`. | Đúng phạm vi plan B4. Popup/hộp Lưu từ chỉ hiện một gợi ý ngắn. | Thêm cùng dòng vào `CaptureDialog`/`CapturePanel`. |
| 2.2 | Open question #3 của plan: re-enrich toàn bộ item cũ? | **Có**, migration `000017`, giống hệt cách `000014` làm cho v2. | 88% enrichment cũ là `PARTIAL`; chi phí chỉ 1 dictionaryapi + ≤1 MyMemory mỗi từ đã lưu. | Không deploy `000017` (forward-only, nên quyết trước khi chạy production). |
| 2.3 | Có xoá cache dùng chung (item không ai lưu) đời cũ không? | **Có**, như `000014`. | Phần lớn là "phrase" rác từ Today's Reading; Reading giờ tra offline. | — |
| 2.4 | Re-enrich đổi nghĩa theo vị trí (nghĩa user đã chọn có thể đổi chữ) | **Giữ nguyên hành vi cũ**, ghi rõ trong plan là giới hạn đã biết. | Sửa đúng cần thiết kế lại khoá của meaning (không dùng position); đưa vào kế hoạch cải tiến. | — |
| 2.5 | Open question #1: từ không có trong lexicon ở Today's Reading | Giữ như hiện tại: **không hiện gloss** (không có nút "tap to translate"). | Không tốn quota; đã là hành vi của B2/B3. | Có thể làm sau như cải tiến. |

## 3. Port synonym explorer sang React

- **Không làm.** Lý do: anh chọn bỏ 19 commit local; theo chính mô tả của lựa chọn đó, port synonym explorer chỉ có ý
  nghĩa nếu giữ phần backend synonym từ local (lookup thư viện theo từ, giữ lựa chọn nghĩa khi lưu từ đồng nghĩa).
  Chip từ đồng nghĩa vẫn hiển thị trong WordTab như hiện tại. Đưa vào kế hoạch cải tiến như một hạng mục riêng.

## 4. Đợt cải tiến 1 (nhánh `feat/improvements-wave1`, tách từ `feat/translation-jobs`)

| # | Câu hỏi | Quyết định | Lý do | Muốn đổi |
|---|---|---|---|---|
| 4.1 | Lấy lại commit từ nhánh backup có trái với "Bỏ hết, theo remote" không? | Chỉ lấy **5 commit sửa lỗi backend** (`135cf50`, `29c3ad2`, `7c23bd5`, `7f80338`, `c525b96`), có ghi `-x` trỏ về commit gốc. Không lấy phần UI vanilla và HYMT. | Anh bảo làm tiếp theo kế hoạch, mà P0.1 là việc đầu tiên của kế hoạch. Đây là sửa lỗi đúng dữ liệu (idempotency), không phải tính năng. | `git revert` các commit có dòng "cherry picked from". |
| 4.2 | Bỏ `a805f05` (chore security: nâng toolchain) | **Bỏ.** | Remote đã nâng Go/puppeteer riêng; `make test-security` vẫn xanh. | — |
| 4.3 | Mã lỗi 409 mới cho idempotency conflict, client xử lý thế nào? | Không đổi logic outbox (409 vốn không retry: capture → hàng thất bại, review → bỏ). Chỉ thêm thông báo en/vi. | Hành vi sẵn có đã đúng. | — |
| 4.4 | P0.2: thêm cột `sense_key` như kế hoạch, hay không cần migration? | **Không cần migration.** Ghép theo (definition_en + từ loại), rồi (nghĩa ngắn + từ loại). | Định nghĩa tiếng Anh của dictionaryapi giữ nguyên giữa v2 và v3, nên ghép v2 → v3 được đúng nghĩa. Tránh thêm schema ngay trước `000017`. | Thêm `sense_key` sau nếu nguồn nghĩa đổi định nghĩa tiếng Anh. |
| 4.5 | Nghĩa cũ không ghép được | Xoá, **trừ khi** có thẻ học hoặc được người học chọn (`selection_source='USER'`); hàng giữ lại được xếp sau nghĩa mới. | Không mất lịch sử học hay lựa chọn có chủ đích; dọn được nghĩa thừa. | — |
| 4.6 | Metrics hàng đợi khi query lỗi | Trả `queue_error: "unavailable"`, endpoint vẫn 200. | Metrics không được sập vì một query phụ. | — |

## 5. Đợt cải tiến 2

| # | Câu hỏi | Quyết định | Lý do | Muốn đổi |
|---|---|---|---|---|
| 5.1 | P1.1: có cần thêm cổng chất lượng mới cho expression không? | **Không.** Chỉ thêm lemma hoá từ cuối của cụm. | Đo thực tế: cụm rác (*israel heads*, *stands out amd*) đã không tới người đọc vì overlay bỏ mọi expression lexicon offline không có nghĩa. Cụm thật bị mất là do lexicon không tra được dạng số nhiều. | — |
| 5.2 | P1.6 "chạm để dịch" | **Hoãn.** | Server cố tình bỏ expression không có nghĩa; hiện lại chúng sẽ đưa cụm rác trở lại. Cần thiết kế UX riêng (ví dụ chỉ cho từ đơn). | Làm như một tính năng riêng. |
| 5.3 | P2.1: tách theo route nào? | Lazy: Grammar, IPA, Reading, Progress, Mistakes, Settings. Eager: Today, Study, Library, Detail, Auth. | Vòng học hằng ngày mở nhanh; màn ít dùng tải khi cần. | Sửa `src/ui/routes.tsx`. |
| 5.4 | Mở PR | Mở **draft** qunv/vade#16 (`feat/translation-jobs` → `main`) và qunv/vade#17 (`feat/improvements-wave1` → `feat/translation-jobs`, xếp chồng). | CI chỉ chạy trên PR; đúng quy trình anh đang dùng. Draft nên không merge được nhầm. | Đóng PR hoặc đổi base. |
| 5.5 | P1.2 bước 1: "bảng override biên tập" lấy từ đâu? | Dùng **gloss của topic catalog** (160 từ, viết tay), qua decorator `EditorialProvider` ở core. Nghĩa khớp gloss (ưu tiên cùng từ loại) lên #1; không có thì chèn gloss làm #1 (`source_name = vade_topic_catalog`). | Dữ liệu đã có, đã được biên tập; không cần file mới. Lưu ý: số đo "#1 đúng" trên chính 159 từ này giờ là 100% theo cấu trúc, nên không dùng nó để đánh giá thuật toán nữa. | Bỏ decorator ở `public/cmd/api/main.go`. |
| 5.6 | P1.5: synonym explorer cần backend mới không? | **Không.** Dùng tìm kiếm Library (khớp đúng chữ) + hộp Lưu từ điền sẵn. | Đủ cho luồng chính; tránh thêm endpoint. | Thêm endpoint tra theo `normalized_text` nếu Library lớn (tìm kiếm trả tối đa 20 kết quả). |
| 5.7 | P2.5 E2E click notification | **Hoãn.** | Chrome headless không bấm được notification hệ điều hành; muốn test phải thêm hook test vào service worker production. Giá trị thấp so với rủi ro. | — |

## 6. Bỏ dịch máy (25/11/2026)

| # | Câu hỏi | Quyết định | Lý do | Muốn đổi |
|---|---|---|---|---|
| 6.1 | P1.3: thay MyMemory bằng gì? | **Bỏ dịch máy hoàn toàn** (anh chọn). Không còn gọi MyMemory ở đâu. | Đã thử opus-mt-en-vi cục bộ: từ đơn chỉ 12,5% đúng (sinh rác/lặp), câu chrF 37,6 so với 57,0 của MyMemory (số của MyMemory còn bị thổi lên vì translation memory chứa sẵn đáp án Wiktionary). LLM ~4B cần máy ≥ 8 GB RAM; anh chọn không dùng. Lexicon offline đã đủ cho phần lớn từ. | Thêm một adapter dịch mới và job dịch (code cũ ở commit trước nhánh `feat/drop-machine-translation`). |
| 6.2 | Từ không có trong lexicon offline hiện gì? | **Định nghĩa tiếng Anh của dictionaryapi**, giữ nguyên văn, `source_name = dictionaryapi_en`, metadata `meaning_language = en`; web/popup gắn nhãn "Định nghĩa tiếng Anh". Không ai biết từ → tên riêng (như cũ) hoặc thất bại ngay, không thử lại. | Người học vẫn có giải thích và tự thêm nghĩa tiếng Việt được; không trộn bản dịch máy kém chất lượng. | Đổi sang "không có nghĩa, người học tự nhập". |
| 6.3 | Job `TRANSLATION` | **Bỏ**: không xếp job, bỏ worker, service, repository và số liệu `jobs.translation`. Migration `000018` đóng các job đang chờ (`SUPERSEDED_NO_MACHINE_TRANSLATION`). Bản dịch đã ghi giữ nguyên. Giữ bảng và dữ liệu cũ (migration chỉ tiến). | Không còn bộ dịch để chạy job. | — |
| 6.4 | Xếp hạng nghĩa mất tín hiệu từ bản dịch headword | Chấp nhận. | Đo trước đây: tín hiệu này chỉ thêm vài điểm #1 và kéo theo nhiễu/typo của MyMemory. Từ topic catalog vẫn có nghĩa biên tập ở #1 (`EditorialProvider`). | — |
