# Vade — Kế hoạch UI revamp

> Ngày lập: 27/10/2026 · Cập nhật: 27/10/2026. P0–P5 đã triển khai; P6 đã có bằng chứng UI/runtime/package, còn bị chặn phát hành bởi vulnerability scan và chưa build image Docker. Chi tiết: [UI_REVAMP_QA.md](UI_REVAMP_QA.md).
> Hợp đồng thiết kế: [DESIGN.md](../../DESIGN.md).
> Mục tiêu: đưa toàn bộ Chrome extension sang hướng Warm Study Notebook, bảo toàn luồng học và dữ liệu hiện có.

## 1. Điểm xuất phát đã kiểm tra

Audit ban đầu dựa trên source và tài liệu repo; chưa phải kiểm định thị giác/khả năng sử dụng của toàn bộ app đang chạy.

| Bằng chứng | Hiện trạng | Hệ quả triển khai |
| --- | --- | --- |
| `extension/chrome/design-system.css` | Semantic color, radius, motion và light/dark đã tập trung; font stack hiện là Inter/system | Có thể chuyển token có kiểm soát thay vì xây theme engine mới |
| `app.css`, `popup.css`, `review.css`, `smart-capture.js` | Các surface có style riêng; app còn nhiều giá trị màu/cỡ chữ cục bộ | Cần audit computed style và chuyển component, không chỉ thay palette |
| `app.html`, `lib/router.js` | Có Today/Reading/Grammar/IPA/Library; Progress/Settings ở utility; có route Mistakes, tab Grammar/IPA và detail | Navigation cũ trong UX Foundation chỉ ba mục đã không còn phản ánh đủ sản phẩm |
| `design-system/vade/MASTER.md` | Indigo, font Lexend/Source Sans 3 và ví dụ phong cách marketing | Không đồng nhất hoàn toàn với CSS runtime và hướng notebook mới |
| `lib/study-session.js`, `lib/review-outbox.js`, `lib/outbox.js` | State machine và cơ chế ghi được tách riêng | Giữ contract; hạn chế sửa orchestration khi thay markup/style |
| `locales/en.js`, `locales/vi.js`, `lib/i18n.js`, `lib/theme.js`, `theme-init.js` | Đã có i18n và theme dùng chung | Mở rộng qua cơ chế có sẵn; không tạo state theme/locale riêng theo trang |
| `tests/*.spec.ts`, `extension/chrome/tests/`, các target Makefile | Đã có test hành vi, real Chrome, offline/resilience và packaging | Mở rộng gate đúng rủi ro; không coi screenshot đẹp là đủ |

Phạm vi triển khai bao gồm app shell, các màn học hiện có, auth/signed-out, popup, Study và Smart Capture. Không đổi API/schema, quyền sở hữu từ vựng, lịch FSRS hay business flow trong cùng PR chỉ để phục vụ layout mới.

## 2. Chiến lược thực hiện

**Làm một luồng mẫu hoàn chỉnh, sau đó nhân rộng hệ thống.** Luồng mẫu: Today → Study → Summary → Today, kèm capture → Library → Detail để xác nhận từ được lưu và học đúng cách.

- Dùng semantic HTML/CSS/vanilla JS đang có. Component ở đây là CSS contract và render helper khi thật sự được dùng chung, không mặc định thêm UI framework.
- Duy trì tên token/alias đang được nhiều surface sử dụng; thêm token mới có mục đích. Mỗi PR dọn override của phần đã chuyển đổi, không chồng một lớp CSS mới vô hạn ở cuối file.
- Chuyển theo lát cắt có thể kiểm tra được: style, markup, interaction state, i18n, tests và page spec cùng hoàn thành.
- Dùng cùng một bộ fixture để chụp trước/sau. Tách visual baseline khỏi smoke test dữ liệu/API.
- Khi đổi token toàn cục, phải rà cả popup/review/Smart Capture ngay trong PR đó; không để surface phụ tạm thời mất contrast hoặc sai CTA.
- Giữ branch/worktree và commit theo workflow repo; thực hiện commit/push/deploy theo phạm vi người dùng yêu cầu; việc triển khai UI không tự đồng nghĩa đã phát hành.

## 3. Các giai đoạn và điểm hoàn thành

Ước lượng dưới đây là **16–24 ngày làm việc**, giả định một người frontend tập trung, có người review thiết kế và hỗ trợ QA bán thời gian. Đây là khoảng lập kế hoạch, cần hiệu chỉnh sau P0; không bao gồm thời gian chờ phản hồi, asset tùy chỉnh hoặc lỗi backend phát hiện thêm.

### P0 — Baseline, audit và mẫu thiết kế · 1–2 ngày

**Đầu ra**

- Danh sách screen/state và ảnh hiện tại: signed-out, first use, có dữ liệu, loading, empty, error, offline, conflict, completion.
- Inventory component/token thực dùng; ghi override/hardcoded color, chữ nhỏ, nested scrolling và focus issue theo computed style.
- Bảng mẫu thiết kế có thể mở local: palette light/dark, type EN/VI/IPA, button, field, row, card, rating và feedback.
- Mockup Today, Study, Library ở desktop + 375px; một popup để kiểm tra mức độ trang trí trên không gian nhỏ.
- Baseline package size, thời gian mở trang/chuyển route và các gate hiện có. Ghi riêng lỗi đã tồn tại.

**Vị trí liên quan:** `design-system/vade/`, `extension/chrome/*.{html,css}`, `smart-capture.js`, `tests/`.

**Điểm review:** đánh giá nền giấy, cỡ chữ, mật độ, CTA và mức vui trên mẫu cụ thể. Có thể tiếp tục inventory/fixture trong lúc chờ ý kiến; mọi điều chỉnh mỹ thuật cập nhật `DESIGN.md` trước khi nhân rộng.

**Xong khi:** có bằng chứng baseline và mẫu đại diện đủ để chọn hướng; mọi screen hiện có đã có vị trí trong inventory.

### P1 — Tokens và component nền · 2–3 ngày

**Công việc**

- Đưa palette semantic/subject, typography, spacing, radius, paper shadow, focus và motion vào `design-system.css`.
- Đóng gói font WOFF2 + license; kiểm tra tiếng Việt, IPA, offline và kích thước. Bắt đầu với system fallback nếu asset font chưa đạt gate, không thêm remote font.
- Chuẩn hóa button, input, card, badge, tabs, disclosure, toast/status và modal/drawer.
- Thay màu chữ CTA hardcoded bằng `--color-on-primary`; kiểm tra token focus/link tách khỏi CTA màu mực.
- Rà theme-init và Smart Capture host để mọi surface nhận cùng theme; giữ System/Light/Dark và precedence hiện có.
- Đồng bộ `MASTER.md` thành implementation reference theo `DESIGN.md`, bỏ ví dụ remote font/marketing không còn áp dụng.

**Vị trí liên quan:** `design-system.css`, `app.css`, `popup.css`, `review.css`, `smart-capture.js`, `icons.svg`, `lib/theme.js`, `theme-init.js`.

**Xong khi:** bộ component mẫu dùng được light/dark + EN/VI; contrast được đo trên computed style; popup, review, Smart Capture không bị hỏng bởi token mới. Chỉ thay theme plumbing khi phát hiện vấn đề cụ thể.

### P2 — App shell, điều hướng và Today · 2–3 ngày

**Công việc**

- Tổ chức sidebar theo nhóm trong `DESIGN.md`; giữ route, back-stack và accessible active state.
- Thiết kế bottom nav năm nhãn ngắn; menu tiện ích dẫn được Progress, Mistakes và Settings; kiểm tra 320px và copy tiếng Việt.
- Chuyển Today sang một khối hành động chính; giữ resume/due/New priority và giới hạn gợi ý phụ.
- Hoàn thiện state mới dùng, đã xong, phiên dở, data error/partial; không tạo con số hoặc ước lượng thời lượng giả.
- Áp dụng skip link, heading, route focus và vùng status; tránh live region đọc lặp cả nội dung.

**Vị trí liên quan:** `app.html`, `app.js`, `app.css`, `lib/router.js`, `lib/today.js`, `lib/daily-coach.js`, hai locale catalogs.

**Xong khi:** mọi route cũ còn truy cập được; Today xác định được việc tiếp theo và một CTA nổi bật; sidebar/bottom nav không che nội dung. Không đổi logic khuyến nghị học nếu chỉ cần thay cách trình bày.

### P3 — Capture và Study: hoàn chỉnh luồng cốt lõi · 3–4 ngày

**Công việc**

- Restyle popup/auth và Smart Capture; capture field luôn dễ tiếp cận; preview lỗi không chặn Save; duplicate/saved/pending có copy riêng.
- Giữ privacy toggles và permission flow; host page không bị style extension ảnh hưởng, và bubble không tràn viewport.
- Chuyển Study sang nền sạch, prompt dễ đọc, reveal/rating gần nhau; 2×2 rating ở màn hẹp, 4 cột khi đủ rộng.
- Giữ keyboard shortcut, chống gửi trùng, pending offline, authoritative interval, conflict recovery và notification deep link.
- Summary ghi rõ phiên đã xong và cho phép dừng; không tạo phiên tiếp theo tự động.

**Vị trí liên quan:** `popup.html/js/css`, `smart-capture.js`, `review.html/js/css`, `lib/study-session.js`, `lib/review.js`, `lib/review-outbox.js`, `lib/capture.js`, `lib/api.js`. Các module dữ liệu là điểm kiểm chứng, không mặc định phải sửa.

**Xong khi:** capture online/offline → New → explicit study → review → summary chạy đúng; không lộ đáp án sớm; browser restart và retry không ghi trùng. Có ảnh và keyboard walkthrough cho cả hai theme.

### P4 — Library, Word Detail và Reading · 3–4 ngày

**Công việc**

- Library chuyển sang list dễ quét; search nổi bật; metadata phụ; filter/sort progressive.
- Detail giữ Word/Learning/Practice, sense selection, personal memory, source context, archive/restore; chỉ thay hierarchy và component.
- Giữ race-safe search và khôi phục query/filter/sort/list/scroll khi Back.
- Reading dùng bố cục editorial + teal; excerpt/source/link rõ; drawer expression thuận tiện, focus đúng và giữ saved state khi mở lại.
- Kiểm tra empty/no-results/enrichment partial/retry; long terms, nhiều nghĩa và đoạn tiếng Việt dài.

**Vị trí liên quan:** `app.js`, `app.css`, `lib/vocabulary-ui.js`, `lib/reading-ui.js`, `lib/reading-capture.js`, page spec Library và locale catalogs.

**Xong khi:** tìm từ → mở detail → sửa/luyện → quay lại giữ ngữ cảnh; đọc → chọn expression → lưu tạo ownership đúng một lần; không fetch/giả lập toàn văn hoặc thêm API mới cho trang trí.

### P5 — Grammar, IPA, Progress, Mistakes và Settings · 3–5 ngày

**Công việc**

- Grammar index/lesson/practice/produce dùng coral và lesson rhythm thống nhất; giữ group/topic routes, tab và trạng thái hành trình hiện có.
- IPA chart/detail/practice/listening/speaking dùng lavender; kiểm tra nghe mẫu, không có audio, browser không hỗ trợ, micro bị từ chối và retry.
- Progress và Mistakes dùng số liệu có định nghĩa; dẫn về đúng bài; không trộn accuracy bài luyện với lịch ôn từ.
- Settings nhóm rõ, dirty/save/discard có trạng thái; theme/language/notification/privacy và signed-out/SSO không mất chức năng.
- Hoàn thiện page spec còn thiếu: Today, Reading, Grammar, IPA, Progress, Mistakes, Capture; cập nhật Review/Settings/Library theo implementation thực tế.

**Vị trí liên quan:** `lib/grammar-view.js`, `lib/ipa-view.js`, `lib/listening-lab.js`, `lib/speaking-practice.js`, `lib/mistake-view.js`, `lib/app-secondary-views.js`, `app.css`, locales và `design-system/vade/pages/`.

**Xong khi:** mọi mode hiện có được phủ bằng state inventory; bài luyện có kết thúc; đã kiểm tra các nội dung học dài và glyph IPA; Settings giữ dữ liệu đúng khi đổi theme/locale hoặc thao tác thất bại.

### P6 — Nghiệm thu, dọn nợ và chuẩn bị phát hành · 2–3 ngày

**Công việc**

- Rà screenshot/state matrix, accessibility, responsive, performance/package delta và offline/resilience.
- Xóa CSS override/asset/component đã hết dùng; cập nhật docs và ảnh đích sau khi review.
- Chạy gate cuối trên cùng một revision; lưu kết quả, lỗi tồn đọng và quyết định phạm vi rõ ràng.
- Chuẩn bị release candidate và hướng dẫn kiểm tra/rollback. Phát hành theo yêu cầu riêng; hoàn thành code không đồng nghĩa đã deploy.

**Xong khi:** các gate bắt buộc đạt, không có lỗi chặn trong các luồng lõi, tài liệu phản ánh code và release candidate có bằng chứng kiểm thử.

## 4. Thứ tự PR đề xuất

| PR | Nội dung có thể review độc lập | Phụ thuộc |
| --- | --- | --- |
| 0 | Tài liệu định hướng và kế hoạch — đã commit `642dc2c` | Không |
| 1 | Baseline, fixture/state inventory, mẫu thiết kế local | PR 0 |
| 2 | Tokens, font/assets, shared component + compatibility toàn bộ surface | PR 1 |
| 3 | App shell, navigation, Today | PR 2 |
| 4 | Capture/popup/Smart Capture | PR 2; tích hợp lại với PR 3 |
| 5 | Study/review/summary | PR 3–4 |
| 6 | Library/Detail | PR 5 |
| 7 | Reading | PR 6 |
| 8 | Grammar | PR 7 |
| 9 | IPA/listening/speaking | PR 8 |
| 10 | Progress/Mistakes/Settings và completion states | PR 9 |
| 11 | Cross-surface QA, cleanup, docs và release evidence | PR 10 |

Đây là thứ tự thực hiện đề xuất, không phải yêu cầu giao việc cho nhiều agent. Có thể gộp PR nhỏ sau P0 nếu vẫn giữ được phạm vi dễ kiểm tra. Không gom token toàn cục, navigation và toàn bộ state machine thành một PR lớn.

## 5. Ma trận xác minh

Không cần chạy mọi tổ hợp cho mọi màn. Dùng matrix đại diện và thêm tổ hợp rủi ro cao:

| Nhóm | Bộ kiểm tra |
| --- | --- |
| Viewport | 320×667, 375×812, 768×1024, 1024×768, 1440×900; popup theo kích thước thật; bubble ở bốn mép viewport |
| Theme/locale | Light + VI và Dark + EN cho toàn bộ màn; Light + EN/Dark + VI ở Today, Study, popup, Settings và màn nội dung dài; System theo OS |
| Dữ liệu | Signed-out, first use, ít/nhiều từ, từ dài, nhiều nghĩa, ghi chú dài, IPA đầy đủ, chưa có lỗi luyện, đã hoàn thành quota |
| Network/state | Loading chậm, empty, partial, error/retry, offline/pending, reconnect, restart, multi-device conflict |
| Input/a11y | Chuột, bàn phím, zoom/reflow; focus drawer/Back; screen-reader smoke; reduced motion; micro denied/audio unavailable |
| Liên tục luồng | Capture → Library → Detail → Study; Reading → Save; Grammar lesson → practice/produce; IPA → nghe/nói; notification → đúng review |

### Gate theo thay đổi

- Mỗi PR frontend: `make test-i18n`, `make test-extension` và Playwright specs liên quan qua `npm run test:e2e -- tests/<file>.spec.ts`.
- Shell/theme/component chung: chạy toàn bộ `npm run test:e2e`; chụp và review cả app/popup/review/Smart Capture. Sửa assertion gắn chặt với layout cũ khi có chủ đích, giữ assertion hành vi.
- Capture/review/storage/API orchestration: `make test-release-runtime`; khi đụng outbox/session/reconnect/conflict thêm `make test-release-resilience`.
- Nếu thay auth, permission, dependency hoặc có thay đổi nhạy cảm bảo mật: `make test-security` theo quy định repo. Go thay đổi thì `gofmt` và `go vet` cho package tương ứng.
- Trước release candidate: `make test` + toàn bộ Playwright. Trước phát hành: `make test-release` gồm security/DB/runtime/resilience/package/container; báo rõ gate bị chặn bởi môi trường, không ghi là pass.
- UI có thay đổi: review ảnh trước/sau và thao tác thật; tests tự động không thay cho visual QA. Đợt tài liệu ban đầu không chạy runtime suite; đợt triển khai này phải kiểm chứng theo các gate bên trên.

Chỉ bổ sung tests cho hành vi/khả năng sử dụng quan trọng: state continuity, focus, tránh double submit, offline/conflict, theme/locale và responsive lỗi đã phát hiện. Không viết unit test để xác nhận từng mã màu hoặc sao chép CSS. Visual regression baseline phải được review trước khi cập nhật, không tự chấp nhận mọi diff.

### Mục tiêu usability và ngân sách chất lượng

- Với 3–5 người phù hợp hoặc phiên review tác vụ có ghi nhận: tìm được việc học tiếp theo trên Today trong khoảng 5 giây; lưu từ không cần nhập thêm thông tin; tìm/mở từ và hoàn tất một phiên Study không cần giải thích thuật toán.
- Đo task completion, lần bấm sai, điểm không hiểu và khả năng dừng/quay lại; không tuyên bố cải thiện chỉ vì giao diện mới. Nếu chưa có người thử, ghi rõ validation bằng walkthrough thay cho kết quả nghiên cứu.
- P0 đo baseline 5 lần cùng máy/fixture/cache condition; so trung vị thời gian hiện nội dung hữu ích trước/sau. Mục tiêu không tăng quá 10%; mức chênh nhỏ cần xem độ nhiễu trước khi kết luận.
- Font bổ sung mục tiêu ≤300KB WOFF2 tổng; mọi ngoại lệ cần lý do và package delta được ghi trong PR. Không thêm network request ngoài contract hiện có để tải asset.
- Không có lỗi chặn capture/review/auth, không mất dữ liệu, không mất route/chức năng, không mất focus; normal text đạt contrast và control đạt hit area theo `DESIGN.md`.

## 6. Rủi ro và cách kiểm soát

| Rủi ro | Cách xử lý |
| --- | --- |
| Trang trí làm tăng chiều cao, che việc chính | So sánh Today/Library ở 375×812; giảm lưới/minh họa trước khi giảm cỡ chữ hoặc target |
| Token đổi làm hỏng surface chưa revamp | PR token phải chạy compatibility audit cả bốn surface; dùng alias tạm có ngày dọn cụ thể |
| CSS cũ thắng token mới hoặc lệch dark theme | Inventory computed style, rà raw colors/duplicate selectors; xóa override trong mỗi lát cắt |
| Markup đổi làm mất event hook, shortcut hoặc screen-reader semantics | Giữ stable hook theo hành vi; chạy flow/focus tests, không phụ thuộc chỉ vào ảnh |
| Route/nav đổi làm mất bài/tab hoặc đường vào Mistakes | Giữ router contract, test deep link/Back và mọi utility entry |
| Font không đủ IPA/tiếng Việt hoặc quá nặng | Kiểm tra sample glyph, fallback offline và license trước đóng gói |
| Kết quả network đến muộn ghi đè màn mới | Giữ render epoch/request guard và test chuyển route/query nhanh |
| Scope lan sang thuật toán/nội dung/rebrand | Ghi backlog riêng; chỉ đưa vào revamp nếu chặn UX đã xác định và mô tả contract cần đổi |

## 7. Rollout và khả năng quay lại

Mặc định chưa thêm feature flag hoặc theme “cũ/mới” vào sản phẩm: chưa có yêu cầu hạ tầng rollout cho nhánh UI. Phát triển trên branch riêng, review local/unpacked extension, rồi chuẩn bị gói candidate theo quy trình release hiện có.

Do không thay schema/data keys, rollback UI ưu tiên phát hành lại code giao diện ổn định với version phù hợp kênh phân phối; giữ dữ liệu người học/outbox. Xác nhận package cũ vẫn đọc được state trước khi phát hành candidate. Không dùng migration down hoặc xóa storage để quay về UI cũ. Nếu kênh phân phối đòi rollout theo nhóm, quyết định cơ chế sau P0 dựa trên khả năng thực tế.

## 8. Bước bắt đầu khi triển khai

1. Chụp baseline thật từ extension với fixture cố định và kiểm tra các gate hiện tại.
2. Làm bảng mẫu thiết kế local cùng ba màn đại diện Today/Study/Library và một popup.
3. Đưa token mới vào shared CSS, sửa compatibility toàn bộ surface.
4. Hoàn thành Today → Study → Summary trước khi nhân rộng sang toàn bộ màn.

### Theo dõi

- [x] Khảo sát source, tài liệu repo và xác lập định hướng thiết kế Vade.
- [x] Viết `DESIGN.md` và kế hoạch thực hiện; chỉ rõ thứ tự ưu tiên với tài liệu cũ.
- [x] P0 · Baseline và mẫu thiết kế.
- [x] P1 · Tokens/component.
- [x] P2 · Shell/Today.
- [x] P3 · Capture/Study.
- [x] P4 · Library/Reading.
- [x] P5 · Các màn học và tiện ích còn lại.
- [ ] P6 · Hoàn tất điều kiện phát hành: UI/runtime/resilience/DB/package đã đạt; cần xử lý các dependency/toolchain vulnerabilities có sẵn và build Docker image khi có daemon. Usability hiện là walkthrough có fixture, chưa phải nghiên cứu với người học thật.

## 9. Kết quả triển khai 27/10/2026

- Branch làm việc: `codex/warm-study-notebook`; UI giữ stack vanilla và route/data contracts.
- Bộ component local: `design-system/vade/preview.html`; bộ chụp/đo extension thật: `npm run ui:review`.
- 151 ảnh fixture; 134 mẫu có audit computed style tại 320/375/768/1024/1440px. Không phát hiện page overflow, chữ dưới 13px, text contrast dưới ngưỡng hoặc standalone control dưới 44px trong các mẫu đã audit.
- 26 Playwright tests; Go/vet, 127 extension checks, real API/Chrome runtime, resilience, DB và deterministic packaging đạt. Trạng thái chi tiết và giới hạn phép đo nằm trong [QA report](UI_REVAMP_QA.md).
- Dọn các blocker cũ của gate: hai helper không dùng; counter conversion được chặn âm; report writer giới hạn trong output directory với quyền riêng tư; backup/restore đối chiếu schema inventory và toàn bộ migration ledger thay vì số đếm lỗi thời. Không đổi migration đã áp dụng, API hay thuật toán học.
- `make test-release` còn FAIL ở security scan; không đánh dấu release-ready. Dependency upgrades và toolchain/Docker pin cần một đợt hardening riêng.
