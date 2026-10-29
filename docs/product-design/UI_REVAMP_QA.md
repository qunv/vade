# Vade — UI revamp verification

Ngày kiểm tra: **27/10/2026**. Revamp đã merge vào `main` tại `c46cbff`. Baseline: `642dc2c`.

**Kết luận:** P0–P5 đã triển khai Warm Study Notebook trên các surface hiện có; UI và các luồng học đã qua kiểm tra tự động/runtime. **Chưa release-ready:** security dependency/toolchain gate còn lỗi có sẵn; Docker image build chưa chạy vì daemon không khả dụng; chưa có usability study với người học hoặc kiểm tra bằng screen reader thật.

## Thay đổi đã triển khai

- Shared semantic palette light/dark, ink CTA, subject pastels, spacing/radius/motion/focus; Be Vietnam Pro local, đầy đủ license/checksum.
- App shell nhóm điều hướng; năm mục ngắn trên màn hẹp; menu tiện ích có Progress/Mistakes/Settings, đóng bằng Escape và trả focus.
- Today giữ resume → due → New, phân biệt first use với complete, một CTA chính và tối đa hai gợi ý phụ.
- Popup/Smart Capture có chữ dễ đọc, style thống nhất, preview/saved/pending rõ; pending dùng warning thay vì thành công online.
- Study có nền sạch, prompt/answer/rating rõ, bốn mức tự đánh giá cùng trọng lượng, phản hồi offline/conflict và keyboard guard khi nhập liệu.
- Library/Detail giữ search/filter/sort/list/scroll, nghĩa và ngữ cảnh lên trước; Reading đưa Read lên trước phần gợi ý, dùng disclosure/drawer và trạng thái chờ trung thực.
- Grammar, IPA/listening/speaking, Progress/Mistakes/Settings dùng chung component; giải thích nhóm Grammar tiết lộ dần; workload bảy ngày reflow ở 320px và text 200%.
- Tab lists hỗ trợ arrows/Home/End để chuyển focus, Enter/Space để kích hoạt; không đổi route/data keys hay lịch học.
- Đồng bộ Master, UX Foundation và page contracts; có bảng mẫu local `design-system/vade/preview.html`.

## Baseline và phương pháp

- Trước sửa UI: i18n + 127 extension checks + 21 Playwright tests đều PASS sau khi cài dependency từ lockfile.
- Chụp bằng extension thật trong profile Chromium mới, API fixture chạy ở loopback trên cổng ngẫu nhiên. Không đọc profile, tài khoản hoặc API của người học.
- Bộ ảnh đầy đủ: **151 ảnh**; **134 mẫu có computed-style audit**. Các ảnh khác gồm answer reveal, drawer, dirty form, offline receipt và Smart Capture, được review trực quan.
- Phủ 320/375/768/1024/1440px, Light + VI và Dark + EN; ảnh popup ban đầu được mở trong tab ở viewport 404px. Thêm kiểm tra 320×667 và text size 200% bằng Playwright. Kiểm tra toolbar popup thật được bổ sung sau lỗi autosize bên dưới.
- Phủ Today, Library/Detail, Reading, Grammar index/group/lesson/practice/produce, IPA/listening/speaking, Progress, Mistakes, Settings, Study, popup, Smart Capture và signed-out.
- Trạng thái bổ sung: first use, complete, empty/no results, loading/error, expression drawer, dirty settings, capture pending offline, saved/preview bubble.

Computed-style audit ghi nhận trong các mẫu đã đo:

| Mục | Kết quả |
| --- | --- |
| Horizontal page overflow | 0 |
| Chữ có ý nghĩa dưới 13px | 0 |
| Text contrast dưới ngưỡng theo cỡ chữ | 0 |
| Standalone control dưới 44px | 0 |
| Runtime page errors trong bộ chụp | 0 |

Đây không phải chứng nhận WCAG: phép đo contrast tổng hợp màu chữ/nền solid từ computed style, có ngoại lệ control disabled và link inline. Gradient, focus, semantic correctness và trạng thái tương tác cần visual/keyboard review riêng. Không coi ảnh fixture là kết quả nghiên cứu người dùng.

## Gate cuối

| Gate | Kết quả | Bằng chứng / giới hạn |
| --- | --- | --- |
| `make test` | PASS | Go tests + vet, dependency boundaries, 134 extension checks (bản vá 29/10) |
| `make test-i18n` | PASS | 1.248 runtime keys, 949 referenced keys, EN/VI parity (29/10) |
| `npm run test:e2e` | PASS | **34/34**: 32 bài hiện có + 2 recovery tests với worker cũ thật (29/10) |
| `make test-db` | PASS | Migration, capture/review/reminder/MVP, model và backup/restore |
| `make test-release-runtime` | PASS | API/PostgreSQL + real Chrome, capture/Study/Library/Reading/Grammar/IPA/Progress/Settings, locale/theme, SSO-disabled contract |
| `make test-release-resilience` | PASS | Offline/reconnect, browser restart và two-profile conflict |
| `make test-release-package` | PASS | Hai lần build checksum giống nhau, local fonts/license/checksums có đủ trong ZIP; loại dev dependencies khỏi package |
| `make test-container` | PASS phần contract/healthcheck | **Image build SKIP:** Docker daemon unavailable |
| staticcheck + gosec | PASS | Đã sửa các lint issue có sẵn, không tắt rule |
| govulncheck | FAIL | **18 vulnerabilities** được gọi từ Go standard library / module graph hiện có |
| `npm audit --prefix extension/chrome --audit-level=high` | FAIL | **3 high** qua chuỗi dev dependency puppeteer-core → chromium-bidi → zod; không được bundle vào runtime ZIP |
| `make test-release` tổng hợp | FAIL | Dừng ở security gate; không suy diễn PASS từ các gate thành phần |

`go.mod`, `go.sum` và dependency lockfiles không đổi trong revamp. Govulncheck cũng được chạy trực tiếp trên source baseline `642dc2c` với cùng Go 1.26.5 và xác nhận cùng 18 vulnerabilities. Npm report nằm trong dependency chain đã có, không phải font/runtime asset mới.

Các phát hiện gồm `GO-2026-6809` trong x509, `GO-2026-6629` trong x/text và nhóm HTTP/2/TLS trong báo cáo govulncheck. Npm report nêu `GHSA-mrhx-c7xc-m3w5`. Việc khắc phục cần rà và nâng toolchain/module/npm version phù hợp, đồng bộ Docker pin và chạy lại toàn bộ gate; không dùng ignore, hạ ngưỡng audit hoặc `audit fix --force` để coi là đạt.

## Dọn blocker cũ của gate

Những thay đổi nhỏ ngoài CSS được thực hiện để có bằng chứng kiểm thử đầy đủ:

- Xóa hai private helper Go không được gọi (`lexicalExpressionRequest`, `uniqueMemorySnapshotDays`).
- Chỉ cộng rejected-article counter khi số đếm dương, tránh chuyển số âm sang unsigned.
- Perf report writer dùng `os.Root` giới hạn output trong thư mục đã chọn, directory 0750 và file 0600, kể cả file đã tồn tại. Giữ toàn bộ tests cũ và thêm ba test quyền file/symlink escape.
- Backup/restore đối chiếu danh sách bảng của auth/vocab/reading và **toàn bộ ledger row, gồm checksum**, giữa database nguồn và bản restore. Thay số đếm lỗi thời bằng kiểm chứng chính xác hơn; không sửa migration hay bỏ qua checksum ledger.

Không thay API/schema, thuật toán FSRS, cách chấm bài, quyền sở hữu từ vựng, refresh token handling hoặc quyền extension.

## Bản vá toolbar popup sau merge

- Tái hiện ảnh lỗi của người dùng bằng `chrome.action.openPopup()` trong profile Chrome mới: popup chỉ rộng **146px**. `body { width:404px; max-width:100vw }` bị giới hạn bởi viewport nhỏ ban đầu trong quá trình Chrome tự tính kích thước.
- Đặt `html { width:404px }` và `body { width:100% }`, bỏ viewport cap. Toolbar popup thật mở ở **404px**, header/form đọc được, không tràn ngang. Màn cài đặt có thể được Chrome cộng thêm scrollbar gutter.
- Hai regression tests dùng Puppeteer hiện có để gắn vào toolbar popup thật, không ép viewport như tab. Kiểm tra EN/light, VI/dark, chiều rộng form, header và chuyển sang Settings; lưu ảnh cả hai màn. CI cài thêm dependency set của extension từ lockfile để chạy các test này.
- Bộ ảnh fixture ban đầu không đủ để xác nhận cơ chế autosize của toolbar popup; kết quả này bổ sung giới hạn đó.

## Bổ sung lối tạo tài khoản

- API signup đã có nhưng app/popup chỉ có form Sign in. Cả hai màn hiện có Create account / Tạo tài khoản và lối quay lại Sign in.
- Signup gửi tên/email/mật khẩu tới endpoint hiện có; thành công chuyển về đăng nhập với email đã điền sẵn. Không tạo session ngầm, lưu mật khẩu hoặc ghi token vào local storage. Mật khẩu bị xóa khi chuyển mode hoặc sau khi gửi form, kể cả lúc lỗi.
- Giữ Google/Apple SSO và điều kiện bật provider hiện có. Lỗi API trả qua service worker được dịch theo UI locale, gồm lỗi email trùng, kết nối và SSO.
- `make test` PASS với 131 extension checks; E2E gồm lỗi email trùng, minlength, chuyển mode, tạo tài khoản và đăng nhập trên cả app/popup, EN/VI. Toolbar popup được kiểm tra ở cả hai mode; signup dùng bố cục gọn để nút chính hiện trong khung popup.
- `make test-release-runtime` PASS: thêm signup → signin → signout bằng PostgreSQL/API/Chrome thật trước luồng capture/Study hiện có. `make test-security` chạy lại và vẫn dừng ở 18 vulnerability có sẵn trong Go/toolchain/module graph; dependency lockfiles không đổi.

## Phục hồi khi service worker cũ — 29/10/2026

- Tái hiện `Unsupported extension message` bằng extension thật: worker được load khi chưa có handler `auth.signup`; sau đó cập nhật source trên đĩa trong khi worker cũ vẫn chạy. Signup bị worker từ chối trước khi có request tới API.
- Popup/app hiện thông báo tải lại bằng EN/VI và nút **Reload Vade / Tải lại Vade**, đưa focus tới nút sau khi thao tác kết thúc. Người dùng chủ động tải lại extension rồi mở lại; không tự retry signup hoặc lưu/gửi lại mật khẩu.
- Hai E2E tests dùng profile Chromium riêng với Developer mode bật: bấm nút tải lại thật, mở lại UI, xác nhận settings/local sentinel còn nguyên, không có request signup tự động và lần submit mới thành công đúng một lần. Không thao tác profile Chrome của người dùng.
- `make test` PASS (134 extension checks); toàn bộ E2E PASS 34/34, gồm cả các luồng đăng ký hiện có. Kiểm tra API local `/actuator/ready` trả UP sau khi bật lại Docker/database/API.
- Security/container/runtime release gate ngoài các kiểm tra trên giữ nguyên kết quả có ngày kiểm tra trước; bản vá này không cập nhật dependency, migration hay giao thức auth của server.

## Dung lượng và thời gian mở

- Font WOFF2: **238.132 byte**, 15 subset files, 5 weights, dưới budget 300.000 byte; không có request font HTTP/CDN khi offline.
- ZIP fixture build: baseline **333.608 byte**, candidate **578.896 byte**; tăng **245.288 byte**, chủ yếu do font local. Runtime assets chưa nén: 1.229.655 → 1.486.952 byte.
- Đo opening bằng navigation/reload thật, không dùng fragment navigation cùng URL làm phép đo. Cùng profile mới, Light/EN, fixture, viewport 1440×960, 5 mẫu mỗi phiên bản.
- Dedicated timing run: baseline useful `[185,189,199,145,131]ms`, median **185ms**; candidate `[192,157,147,124,125]ms`, median **147ms**. Median sau `document.fonts.ready`: **190ms / 151ms**.
- Đạt mục tiêu không tăng 10% trong lần đo local này. Mẫu nhỏ và dao động giữa các lần chạy khá lớn; **không kết luận app nhanh hơn hoặc quy đổi sang latency production**. Timing trong gallery là diagnostic tại thời điểm chụp, không thay cho phép so sánh viewport cố định.

## Tái tạo và xem kết quả

```bash
npm ci
npm ci --prefix extension/chrome
npx playwright install chromium
npm run ui:review -- --out .runtime/ui-review/candidate
npm run test:e2e
make test-i18n
make test
```

Máy hiện tại cần thêm `/usr/local/go/bin` vào `PATH` khi chạy make vì Go 1.26.5 đã cài nhưng không nằm trong PATH mặc định. Không cần thay đổi cấu hình shell toàn cục.

- Gallery/report: `.runtime/ui-review/candidate/index.html`, `report.json`.
- Bảng mẫu thiết kế: `design-system/vade/preview.html`.
- Timing-only: thêm `--timing-only`; có thể dùng `--extension <path>` để đối chiếu một checkout/asset tree khác.
- State-only: thêm `--states-only` để chụp nhanh các trạng thái lỗi/rỗng/pending/dialog.
- Artefact sinh tự động nằm trong `.runtime/` (gitignored). Font nguồn, license và checksums được commit cùng source, không phụ thuộc artefact local.

## Điều kiện còn lại trước phát hành

1. Khắc phục security findings trên toolchain/module graph/dev test dependencies; chạy lại `make test-security` và `make test-release` để PASS tổng hợp.
2. Build/inspect container image khi Docker daemon sẵn sàng.
3. Review bản UI với chủ sản phẩm/người học, kiểm tra screen reader thật và hành vi font fallback trên hệ điều hành đích. Mục tiêu Today trong 5 giây chưa được xác nhận bằng nghiên cứu với người học.
4. Commit/review và phát hành theo workflow được yêu cầu; không coi branch local hoặc ZIP fixture là bản đã deploy.
