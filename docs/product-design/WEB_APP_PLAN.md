# Vade — Kế hoạch web app (React)

> Ngày lập: 18/11/2026 · Cập nhật: 18/11/2026 (review lần 2: chuyển UI sang React + Vite + TypeScript, một nguồn UI build ra cả web và extension; chạy localhost trước, deploy sau) · Trạng thái: **P0–P2 xong; P0–P5 xong; P6 (deploy, khi có domain) tiếp theo**.
> Mục tiêu: viết lại app học bằng React, dùng chung cho web (do Go server phục vụ) và Chrome extension, để UI/UX hai nơi luôn giống nhau. Nút **Open Today** trong popup mở web và người dùng đã ở trạng thái đăng nhập.
> Phạm vi đợt này: **chạy hoàn chỉnh trên localhost**. Domain, TLS và deploy production nằm ở P6, chỉ làm khi đã có domain.
> Hợp đồng liên quan: [AGENTS.md](../../AGENTS.md), [DESIGN.md](../../DESIGN.md), [I18N_ARCHITECTURE.md](I18N_ARCHITECTURE.md).

## 1. Điểm xuất phát đã kiểm tra

| Bằng chứng | Hiện trạng | Hệ quả |
| --- | --- | --- |
| `extension/chrome/popup.js:318` `openAppRoute` | Mở `chrome.runtime.getURL("app.html#/home")` | Sau khi chuyển: handoff + mở URL web |
| `extension/chrome/app.js` (~1,6k dòng) + `lib/*` (~8k dòng) | Vanilla JS, ES module, không bundler. App không gọi API trực tiếp: mọi thao tác qua `send(type, payload)` → service worker | Màn hình viết lại bằng React; ranh giới `send`/port giữ làm hợp đồng giữa UI và nền tảng |
| `lib/router.js`, `lib/study-session.js`, `lib/review.js`, `lib/practice.js`, `lib/daily-coach.js`, `lib/reading-ui.js`, `lib/grammar-*.js`, `lib/ipa-map.js`, `lib/learning-signals.js` | Logic thuần và dữ liệu bài học (~3k dòng), có test `node --test` | **Chuyển sang TypeScript gần như nguyên vẹn**, giữ test (chạy bằng Vitest) |
| `lib/*-view.js`, `app.js` | Render DOM thủ công | Viết lại thành component React |
| `extension/chrome/service-worker.js` | ~55 message type; nhóm `review.session.*` giữ state trong `chrome.storage.session`; alarm, notification, context menu, Smart Capture | Chuyển sang TypeScript, không dùng React; logic nghiệp vụ tách ra `core` dùng chung |
| `lib/api.js` | Token ở `chrome.storage.session`; refresh xoay vòng, tuần tự hoá; SSO qua `chrome.identity` | Viết lại thành API client TS, auth là port có hai cài đặt (extension/web) |
| `lib/outbox.js`, `lib/review-outbox.js` | `chrome.storage.local`; idempotency, ghi-trước-gửi | Port `outboxStore`: extension giữ `chrome.storage.local`, web dùng IndexedDB |
| `locales/en.js`, `locales/vi.js`, `lib/i18n.js` | Catalog riêng, chọn locale độc lập với Chrome | Giữ catalog, bọc bằng React context (không đổi sang i18next) |
| `design-system.css`, `DESIGN.md` | Token màu/khoảng cách/motion, light/dark | Giữ nguyên token, component dùng CSS Modules |
| `src/public/httpapi/server.go:192`, `sso.go:221-244`, `auth.go` | CORS allow-list; SSO redirect chỉ cho `chromiumapp.org`; token trả trong JSON | Thêm auth cookie cho web, redirect SSO web, handoff |
| `scripts/build-release.py`, `Makefile` | Release copy từng file extension; nhiều gate test | Release gọi `npm run build`, copy output |
| `package.json` (root) | Playwright 1.62, CommonJS | Giữ Playwright cho E2E; frontend có package riêng |

## 2. Lựa chọn công nghệ

Nguyên tắc: **ít dependency, pin chính xác version** (bản phát hành đã ra ít nhất 2 tuần, chốt ở P0), mọi dependency đi qua `make test-security` (npm audit, govulncheck). Không dùng plugin chỉ để tiện tay.

| Lớp | Chọn | Lý do | Đã cân nhắc và loại |
| --- | --- | --- | --- |
| Ngôn ngữ | **TypeScript 6.0** (`strict: true`; chưa lên 7 vì `typescript-eslint` 8 chỉ hỗ trợ `<6.1`) | Port/adapter và payload API có kiểu rõ; refactor lớn an toàn hơn | JS + JSDoc: không chặn lỗi khi build |
| UI | **React 19** | Component model, hệ sinh thái lớn, dễ tuyển người | Vue/Svelte: tương đương về kỹ thuật, chọn React theo yêu cầu |
| Build | **Vite** (một config, nhiều mode: `web`, `extension`) | Nhanh, output là file tĩnh hợp MV3, có proxy dev | CRXJS và các plugin extension: thêm dependency, tự cấu hình multi-entry là đủ |
| Router | **React Router 8** (chế độ thư viện, không framework mode), `createBrowserRouter` (`/home`, `/library/:id`) | Chỉ web có màn học (mục 6), link chia sẻ được | TanStack Router: tốt nhưng ít người quen hơn |
| Server state | **TanStack Query 5** | Cache, retry, invalidate sau capture/review, trạng thái offline | Redux/RTK Query: nặng hơn cho nhu cầu này |
| Client state | React state + context nhỏ (auth, settings, i18n, theme) | Đủ dùng | Redux/Zustand: chưa cần |
| Styling | **CSS Modules** + token từ `design-system.css` | Giữ nguyên hệ thiết kế đang có, scope class theo component, không cần runtime | Tailwind: trùng hệ token; CSS-in-JS: tốn runtime, vướng CSP |
| Form | Form HTML + state có kiểm soát | Form ít và đơn giản (đăng nhập, settings, capture) | React Hook Form: chưa cần |
| i18n | Giữ catalog `locales/*` + `I18nProvider`/`useT()` | Không phải dịch lại, giữ quy tắc trong I18N_ARCHITECTURE.md | i18next: thêm dependency, phải chuyển format |
| Lưu trữ web | IndexedDB qua wrapper tự viết (~60 dòng) cho outbox; `sessionStorage` cho study session; `localStorage` cho settings | Không lưu token ở bất kỳ storage nào | Thư viện `idb`: thêm dependency cho phần nhỏ |
| Auth web | Refresh token trong cookie `HttpOnly; SameSite=Strict`, access token trong bộ nhớ | Tái dùng refresh rotation + replay detection có sẵn | JWT trong localStorage: lộ khi XSS |
| Extension nền | Service worker và Smart Capture viết bằng **TypeScript, không React** | Content script chạy trên mọi trang, phải nhỏ | React trong content script: nặng, xung đột style trang |
| Backend | **Go 1.26 + Gin 1.11** (có sẵn); static qua `go:embed` | Một binary/container | Server Node riêng: thêm runtime |
| Unit/component test | **Vitest** + **Testing Library** (`@testing-library/react`) | Dùng chung config Vite | Jest: phải cấu hình transform riêng |
| E2E | **Playwright** (đã có ở root) cho web; runtime gate Chrome thật cho extension | Đã có trong repo | Cypress: trùng chức năng |
| Chất lượng code | `tsc --noEmit`, ESLint (`typescript-eslint`, `eslint-plugin-react-hooks`), Prettier | Chặn lỗi hook và kiểu khi CI | — |
| Package manager | **npm** + `package-lock.json` | Repo đang dùng npm | pnpm/yarn: đổi công cụ không cần thiết |

## 3. Thiết kế

### 3.1 Cấu trúc mã nguồn

```
frontend/
  package.json, vite.config.ts, tsconfig.json
  src/
    core/                 # TS thuần, không React, không chrome.*
      api/                # API client (port từ lib/api.js)
      study/, review/, practice/, grammar/, ipa/, reading/   # logic + dữ liệu bài học
      router/             # định nghĩa route, safeReturnRoute
      ports.ts            # AuthStore, KvStore, OutboxStore, Platform (mở tab, quyền, thông báo)
    ui/                   # React: components, screens, hooks, i18n, theme
    platform/
      web/                # cookie auth, IndexedDB, sessionStorage, localStorage
      extension/          # chrome.storage, chrome.runtime messaging, chrome.identity
    entries/
      web/main.tsx                  # → dist/web
      extension/popup.tsx
      extension/service-worker.ts   # TS, không React
      extension/smart-capture.ts    # TS, build IIFE một file
    extension/manifest.json, _locales/, icons/
  public/                 # fonts, icons dùng chung
```

- **Ranh giới phụ thuộc:** `core` không import `ui` hay `platform`; `ui` chỉ dùng `core` và port; chỉ `platform/extension` được dùng `chrome.*`. ESLint `no-restricted-imports` + `no-restricted-globals` (`chrome`) thực thi luật này, tương tự `test-go-boundaries.sh` bên Go.
- **Hai lệnh build:**
  - `npm run build:web` → `frontend/dist/web`. Script release copy vào `src/public/webui/dist` để `go:embed`.
  - `npm run build:extension` → `frontend/dist/extension`, gồm manifest. Dùng để load unpacked và zip release.
- **Bẫy MV3 cần xử lý trong config:**
  - Content script không chạy được ES module: `smart-capture.ts` build riêng dạng IIFE một file.
  - Service worker build ES module (`"type": "module"` như manifest hiện tại), không code-splitting động.
  - Không inline script, không tải code từ xa: Vite đã gom hết thành file tĩnh. Đặt `build.modulePreload.polyfill: false` để không sinh inline script.
- Thư mục `extension/chrome/` hiện tại (vanilla) **giữ nguyên và chạy song song** cho tới P5. Không sửa tính năng ở đó ngoài bug fix.

### 3.2 Topology localhost

| Chế độ | Lệnh | URL | Dùng khi |
| --- | --- | --- | --- |
| Phát triển UI | `make run-public` + `make dev-web` (Vite) | `http://localhost:5173`, Vite proxy `/v1` → `:18081` | Sửa UI, có HMR |
| Tích hợp | `npm run build:web -- --watch` + `make run-public` | `http://localhost:18081` (Go phục vụ `dist/web` từ đĩa) | Test handoff từ extension, cookie, SPA fallback như production |

Config server mới:

```yaml
app:
  web:
    enabled: true
    publicUrl: "http://localhost:18081"   # link handoff/SSO quay về
    origins: ["http://localhost:18081", "http://localhost:5173"]  # kiểm Origin; rỗng = [publicUrl]
    dir: "../../frontend/dist/web"        # tương đối với src/public; rỗng = dùng bản embed
```

- Cookie không phân biệt cổng nên phiên dùng chung giữa `:5173` (qua proxy) và `:18081`.
- Extension không cần biết URL web từ trước: `POST /v1/auth/web/handoff` trả về `handoff_url` lấy từ `app.web.publicUrl`. Không thêm ô setting hay hằng số build.
- Env override: `VADE_WEB_ENABLED`, `VADE_WEB_PUBLIC_URL`, `VADE_WEB_ORIGINS`, `VADE_WEB_DIR`.
- `localhost` là secure context: cookie `Secure`, microphone, Web Speech chạy được mà không cần TLS.
- **SSO trên localhost:** Google chạy được (callback provider vẫn về server). Apple cần domain HTTPS công khai nên dời sang P6.

### 3.3 Đăng nhập trên web

Endpoint mới dưới `/v1/auth/web/*`. Hợp đồng của extension giữ nguyên.

| Endpoint | Hành vi |
| --- | --- |
| `POST /v1/auth/web/signin` | Refresh token vào cookie `vade_rt` (`HttpOnly; Secure; SameSite=Strict; Path=/v1/auth/web`); body trả `access_token` + user |
| `POST /v1/auth/signup` (có sẵn) | Web dùng chung endpoint đăng ký hiện tại; đăng ký không tạo phiên nên không cần cookie |
| `POST /v1/auth/web/refresh` | Đọc cookie, xoay vòng (`service.Refresh`, có replay detection), set cookie mới, trả access token |
| `POST /v1/auth/web/logout` | Thu hồi phiên, xoá cookie |
| `POST /v1/auth/web/handoff` | (Bearer của extension) tạo handoff code |
| `POST /v1/auth/web/handoff/exchange` | Đổi handoff code lấy phiên web |
| `POST /v1/auth/web/sso/exchange` | Bản web của `sso/exchange`, set cookie |

- Access token chỉ giữ trong bộ nhớ (module `platform/web/auth`). Khi tải lại trang, web gọi `refresh`. Nhiều request cùng gặp 401 thì dùng chung một promise refresh, giống `lib/api.js` hiện tại.
- Chống CSRF, kể cả login CSRF: `SameSite=Strict`; `Origin` phải nằm trong `app.web.origins`; bắt buộc header `X-Vade-Client: web`; rate limit `authRateLimitPerMinute`, kể cả cho handoff.
- API `/v1/*` khác vẫn dùng Bearer, handler nghiệp vụ không đổi.
- Web đăng ký client qua `/v1/clients/register` với `client: "web"`. Kiểm tra server không giả định client là extension (việc của P1).
- Header trang: CSP `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'`, `Referrer-Policy: same-origin`, `X-Content-Type-Options: nosniff`. CSS Modules sinh file CSS tĩnh nên không cần `unsafe-inline`.

### 3.4 Extension → web đã đăng nhập (handoff)

1. Popup gọi `POST /v1/auth/web/handoff` bằng Bearer của extension. Server tạo code ngẫu nhiên, TTL 60 giây, dùng một lần, lưu hash (tái dùng mẫu `createSSOExchangeCode`).
2. Extension mở `${handoff_url}#code=…&next=/home` (`handoff_url` do server trả về). Code nằm trong fragment, không vào log hay `Referer`.
3. Web đổi code → cookie của phiên **riêng** (thu hồi độc lập), rồi `navigate(next, { replace: true })`. Chỉ chấp nhận path nội bộ (`safeReturnRoute`).
4. Web đã có phiên thì bỏ qua exchange. Extension chưa đăng nhập hoặc handoff lỗi thì vẫn mở `/home`, web tự hiện màn đăng nhập.

### 3.5 Offline, nhắc ôn, dữ liệu cục bộ

- **Outbox:** giữ `client_review_id`, idempotency key, ghi-trước-gửi, xử lý xung đột `schedule_version`. Server vẫn là nơi duy nhất tính lịch FSRS. Logic outbox ở `core`, chỉ phần lưu trữ khác nhau theo nền tảng.
- **TanStack Query:** mutation capture/review luôn đi qua outbox trước, Query chỉ dùng để đọc và invalidate. Không dùng optimistic update để tự đoán lịch ôn.
- **Study session:** state machine chuyển sang `core/study`, lưu qua `KvStore` (extension: `chrome.storage.session`, web: `sessionStorage`).
- **Settings:** theme, locale, cặp ngôn ngữ trong `localStorage` (web) / `chrome.storage.local` (extension, như hiện tại). Đồng bộ qua server để sau.
- **Nhắc ôn:** alarm và notification vẫn do service worker extension lo. Click notification sẽ chạy handoff rồi mở `/review?source=notification` trên web.

## 4. Các giai đoạn

**P0–P5 chạy hoàn toàn trên localhost**, ước lượng **25–33 ngày làm việc** cho một người full-stack. P6 tách riêng.

Thứ tự là **web trước, extension sau**. Web là sản phẩm mới nên lỗi không ảnh hưởng người đang dùng extension. Extension vanilla chạy bình thường tới P5.

### P0 — Chốt quyết định và dựng khung · 1–2 ngày
- Trả lời mục 6. Pin version React, Vite, TS, React Router, TanStack Query, Vitest, Testing Library, ESLint.
- Tạo `frontend/` với hai mode build, ESLint luật ranh giới, Vitest, `tsc --noEmit`.
- Make target: `dev-web`, `build-web`, `build-extension-react`, `test-frontend`; thêm `test-frontend` vào `make test`, thêm `npm audit` của `frontend/` vào `make test-security`.
- **Xong khi:** trang "hello" build ra cả web và extension (load unpacked được), mọi gate xanh.

- **Kết quả P0 (18/11/2026):** React 19.3.1, React Router 8.5.1, TanStack Query 5.105.3, Vite 8.3.5, TypeScript 6.0.3, Vitest 5.1.0, ESLint 10.14.0; tất cả pin chính xác. Hai bản build chạy trong Chrome thật (`make test-frontend-runtime`). Chính sách audit: dependency runtime không được có lỗ hổng high/critical; tooling chỉ chặn critical, vì cảnh báo high của `picomatch` (ReDoS, nằm trong Vite/Vitest) chưa có bản vá.

### P1 — Server: auth web, handoff, static · 3–4 ngày
- `/v1/auth/web/*`, middleware Origin/CSRF, rate limit, redirect SSO Google cho web.
- Handoff: tái dùng bảng exchange code của SSO nếu phân biệt được mục đích. Nếu không, thêm migration mới (forward-only qua `vade-migrate`, không sửa migration đã áp dụng).
- `src/public/webui`: đọc từ `app.web.dir` hoặc embed (`//go:embed all:dist` + `dist/.keep`); SPA fallback trừ `/v1`, `/actuator`, `/assets`; header cache (`/assets/*` immutable vì Vite đã băm tên file, `index.html` no-cache) và CSP.
- Khối config `app.web` + validate + test.
- **Test:** cờ cookie, xoay vòng, replay, thiếu header/sai Origin, handoff hết hạn hoặc dùng lại, redirect SSO lạ bị từ chối, SPA fallback không nuốt `/v1`. Chạy `make test-public`, `make test-boundaries`, `make test-security`.

- **Kết quả P1 (18/11/2026):**
  - Config `app.web` (`publicUrl`, `origins`, `dir`) có validate và test; production bắt buộc HTTPS domain công khai. `production.example.yaml` để `enabled: false` tới P6 vì release chưa nhúng bản build.
  - `/v1/auth/web/{signin,refresh,logout,handoff/exchange,sso/exchange}` sau `webGuard` (Origin nằm trong allow-list, header `X-Vade-Client: web`, `Sec-Fetch-Site` nếu có phải là `same-origin`, `Cache-Control: no-store`). `X-Vade-Client` cố ý không nằm trong CORS allow-headers.
  - Handoff: migration `auth/000004_web_handoff_codes` (TTL 60 giây, tối đa 5 phút theo CHECK, gắn với session extension; session đó bị thu hồi thì code mất hiệu lực). Readiness yêu cầu `000004`. Model pgModeler đã cập nhật.
  - SSO web: chỉ chấp nhận đúng `${publicUrl}/auth/sso/callback`; code trả về qua fragment.
  - `src/public/webui`: SPA fallback, `/v1` và `/actuator` vẫn trả JSON 404, asset trong `assets/` immutable, CSP và các header bảo mật.
  - Đã kiểm tra trong Chrome thật trên localhost: cookie HttpOnly/Secure/SameSite=Strict, JS không đọc được, phiên giữ qua reload, logout xoá phiên.
  - Còn lại cho P4/P6: `build-release.py` chưa copy `frontend/dist/web` vào `src/public/webui/dist`.

### P2 — Nền tảng React · 4–5 ngày
- `core`: API client TS (port `lib/api.js` gồm retry, 401, refresh tuần tự, `localizeAPIError`), chuyển logic thuần và dữ liệu bài học sang TS, chạy lại test cũ bằng Vitest.
- `platform/web`: cookie auth, IndexedDB outbox, KvStore, settings.
- `ui`: `I18nProvider`, `ThemeProvider` (light/dark/system, giữ `theme-init` chống nháy), QueryClient, app shell + điều hướng theo DESIGN.md, component cơ bản (Button, Card, Field, Tabs, EmptyState, Toast).
- Màn đăng nhập/đăng ký/SSO Google, `/auth/handoff`, `/auth/sso/callback`.
- **Xong khi:** đăng nhập trên web, reload giữ phiên, đăng xuất được; Vitest + Playwright smoke xanh.

- **Kết quả P2 (19/11/2026):**
  - `core`: API client (lỗi có mã → khoá i18n, retry một lần sau 401), `AuthSession` port, i18n (catalog en/vi copy từ extension thành nguồn chính, test khớp key/placeholder), theme, settings, `safeNextPath`. 21 module logic/dữ liệu bài học đã chuyển sang TS (worker), có test so khớp dữ liệu export với bản JS gốc.
  - `platform/web`: phiên cookie với refresh tuần tự qua **Web Locks** giữa các tab (server xoay vòng refresh token, hai tab refresh cùng lúc sẽ bị coi là replay), settings trong `localStorage`.
  - `ui`: provider i18n/theme/auth/toast, shell (sidebar desktop, thanh dưới mobile), Button/Card/Field/Tabs/EmptyState/Toast, màn đăng nhập/đăng ký/SSO, `/auth/handoff`, `/auth/sso/callback`, Settings tối thiểu (theme, ngôn ngữ, đăng xuất). Các mục khác hiện trang "sắp có".
  - **Server: grace window cho refresh token** (migration `auth/000005`, 30 giây). E2E phát hiện reload giữa lúc refresh làm mất response chứa cookie mới, lần sau gửi cookie cũ và cả phiên bị thu hồi. Giờ token liền trước được chấp nhận thêm một lần trong 30 giây; token cũ hơn hoặc ngoài cửa sổ vẫn bị coi là đánh cắp. Luồng legacy không có grace. Áp dụng cho cả extension.
  - Gate mới `make test-web-e2e`: Postgres tạm + API thật + Playwright (desktop và mobile).
  - Lệch so với plan: outbox IndexedDB dời sang P3 lát cắt 1 (nơi đầu tiên dùng nó). E2E dùng Playwright trong `frontend/` chạy Chrome hệ thống.
  - Việc nhỏ còn lại: bundle JS ~525 KB do nạp cả hai catalog; lazy-load catalog không dùng.

### P3 — Chuyển các màn sang React · 10–14 ngày
Chia theo lát cắt. Mỗi lát gồm component, i18n en/vi, light/dark, mobile 375px, test Vitest và một luồng Playwright.

| Thứ tự | Lát cắt | Ghi chú |
| --- | --- | --- |
| 1 | Today + Study/Review + Summary | Luồng mẫu; outbox, `schedule_version`, interval preview từ server |
| 2 | Library + Word Detail | Tìm kiếm/lọc qua cursor, chọn nghĩa, retry enrich, lịch sử review |
| 3 | Capture thủ công trên web | Capture không cần tab nguồn; giữ tuỳ chọn privacy |
| 4 | Reading | Today's Reading, lưu expression |
| 5 | Grammar | Map, lesson, practice, produce |
| 6 | IPA | Explore, practice, listening, speaking (microphone, Web Speech) |
| 7 | Progress, Mistakes, Settings | Settings web không có ô `apiBaseUrl` |

- **Kết quả P3 lát cắt 1 (19/11/2026) — Today + Study + Summary:**
  - `core/study`: port `review.js` (nhận `I18n` thay vì global), outbox review dùng chung qua port `StorageArea` (đúng shape `chrome.storage`, P5 cắm thẳng vào được), `StudyService` thay cho các handler `review.*` của service worker. Giữ ghi-trước-gửi, `client_review_id`, xử lý 409 `schedule_version`.
  - `core/today/today-model.ts`: logic chọn resume/due/new/empty/complete của `renderHome`, trả về khoá i18n.
  - `platform/web`: outbox trên IndexedDB, phiên học trong `sessionStorage`, cả hai tách theo user (`user:<id>:`). Outbox được gửi lại khi mở app và khi có mạng trở lại.
  - `ui`: Today (thẻ trọng tâm, chỉ số, daily coach, từ mới lưu) ở `/home`; Study ở `/review` không có sidebar (phím tắt Space/H/P/1–4/Esc, thẻ mới giới thiệu trước rồi mới nhớ lại, recall-term/cloze không lộ đáp án, khoảng ôn từ server), màn tổng kết.
  - E2E thật: học từ mới từ Today tới tổng kết; trả lời khi offline được giữ trong IndexedDB và gửi khi online lại.
  - Còn lại: nhãn coach cho LISTENING/SPEAKING hiện dùng key thô, sẽ đủ khi chuyển IPA (lát cắt 6). Link từ Today tới Library/Reading vẫn là trang "sắp có".

- **Kết quả P3 lát cắt 2 (19/11/2026) — Library + Word Detail:**
  - `core/api/library.ts` (tìm kiếm cursor, chi tiết, PATCH có `version`, chọn nghĩa, thử lại enrich, practice event), `core/library/view.ts` (trạng thái Library trên URL `?q=&state=&sort=`), `core/library/vocabulary.ts`.
  - Library (`/library`): tìm kiếm debounce, chip All/Favorites, bảng lọc trạng thái học + Archived, sắp xếp, "Tải thêm" theo cursor, trạng thái rỗng/lỗi; Back từ chi tiết về đúng view và vị trí cuộn (`ScrollRestoration`).
  - Word Detail (`/library/:id?tab=word|learning|practice`, worker port): nghĩa (chọn/primary tự lưu), ngữ cảnh, ghi nhớ cá nhân, từ điển + thử lại, yêu thích, lưu trữ/khôi phục; tab Learning (lịch, FSRS, lịch sử); tab Practice chỉ ghi practice event, không gọi review. Xung đột `VOCAB_LIBRARY_CONFLICT` → toast + tải lại.
  - E2E thật bắt được lỗi bảng bộ lọc tràn ngoài màn hình trên mobile (đã sửa).

- **Kết quả P3 lát cắt 3 (19/11/2026) — Capture thủ công:**
  - `core/capture`: port outbox capture (cùng `StorageArea` với outbox review), `CaptureService` (gợi ý nghĩa, lưu thủ công). Kết quả trả về theo đúng capture vừa gửi (đã gửi / chờ / bị từ chối), nên không còn báo "đã lưu" khi server từ chối như popup cũ.
  - Hộp thoại "Lưu từ" (`<dialog>` gốc) mở từ Library và Today: gợi ý nghĩa sau khi ngừng gõ (chỉ với một từ), chọn nghĩa, nghĩa/ghi chú cá nhân; giữ mở để lưu từ tiếp theo. Lưu từ không bắt đầu học.
  - Capture offline được giữ trong IndexedDB và tự gửi khi có mạng; danh sách tự cập nhật sau khi gửi bù.

- **Kết quả P3 lát cắt 4 (19/11/2026) — Today's Reading:**
  - `CaptureService.captureReading`: port `queueReadingCaptures`; chỉ giữ link bài (không lưu tiêu đề/đoạn trích), trả về cụm từ nào đã lưu và cụm từ nào bị server từ chối, để ngăn kéo không báo sai.
  - Màn Reading (`/reading`, worker port): digest, bài nổi bật + bài phụ, thông báo "đủ cho hôm nay", chủ đề lọc theo `?topic=`, nhóm bài, trạng thái đã mở/đã đọc giữ theo ngày (`sessionStorage`), ngăn kéo lưu cụm từ (`<dialog>`), màn chờ chuẩn bị bài.
  - Gate E2E có feed RSS giả lập cục bộ (`scripts/fixtures/reading/feed.xml`), nên Reading được kiểm tra với API thật mà không cần internet. Ngăn kéo cụm từ chỉ được phủ bằng test UI vì cần phân tích ngữ nghĩa (tắt trong runtime tạm).

- **Kết quả P3 lát cắt 5 (19/11/2026) — Grammar (worker port):** `/grammar`, `/grammar/group/:id`, `/grammar/:topicId` với `?tab=learn|practice|produce`; danh sách nhóm, gợi ý bắt đầu (theo lỗi gần đây và bài đã mở), tìm kiếm, chi tiết nhóm, bài học + quick check, luyện trắc nghiệm và viết lại câu (chỉ ghi practice event, không gọi review), ghi nhớ bài đang học trong `localStorage`. E2E thật đi từ danh sách → nhóm → bài → luyện tập.

- **Kết quả P3 lát cắt 6 (19/11/2026) — IPA & pronunciation:**
  - `core/ipa/listening.ts`, `core/ipa/speaking.ts`: dữ liệu bài nghe (cặp âm, chép chính tả, shadowing) và đề bài nói cùng các hàm thuần, chép nguyên văn từ extension (đã so khớp một lần với JS gốc). Daily coach giờ có nhãn đúng cho lỗi nghe/nói.
  - Màn IPA (`/ipa?tab=explore|practice|listening|speaking`, worker port): bản đồ 44 âm với bảng chi tiết, luyện nghe chọn/đọc IPA, phòng nghe (cặp âm, chép chính tả có so từng từ, shadowing có phát chậm), luyện nói 45 giây tự đánh giá (không ghi âm). Mọi bài chỉ ghi practice event.

- **Kết quả P3 lát cắt 7 (19/11/2026) — Progress, Mistakes, Settings (hết P3):**
  - `core/progress/progress.ts`: view model thuần cho Progress (kế hoạch hôm nay, tải 7 ngày, chiều cao cột), mọi số lấy từ `/v1/progress`, không tự xếp lịch. Màn `/progress` (worker port): thẻ bước tiếp theo, chỉ số, lịch 7 ngày có mốc Today, sức khoẻ từ vựng.
  - Màn `/mistakes`: gom lỗi practice theo kỹ năng, sắp theo độ ưu tiên, nút "Practice again" dẫn về đúng tab Grammar/IPA (`mistakePracticePath`).
  - Màn `/settings` (worker port), bản web: Account (mật khẩu tạo/đổi qua `core/api/account.ts`, đăng xuất), Appearance (theme, ngôn ngữ lưu cục bộ, áp ngay), Study + Reminders + Advanced (lưu server qua thanh "Save changes", chỉ gửi nhóm đã đổi). Bỏ API URL, Smart Capture, quyền capture (chỉ có ở extension). Reminders ghi rõ thông báo do extension gửi.
  - Bỏ màn "sắp có": mọi mục điều hướng giờ đều là màn thật.
  - Kiểm thử: Vitest 264/264; E2E 32/32 (thêm `e2e/insights.spec.ts`: progress, mistakes, lưu cài đặt rồi đổi mật khẩu và đăng nhập lại); `make test`, `make test-frontend-runtime` PASS.
  - Còn lại: "1 focus areas" chưa có số ít (giống extension, để P4); bundle ~525KB (lazy-load locale).

### P4 — Parity QA web trên localhost · 2–3 ngày
- Checklist từng route × light/dark × en/vi × desktop/mobile, so với extension vanilla.
- Playwright đầy đủ trên `:18081` với Postgres tạm (`make db-up`, `make db-init`): signin → Today → Study → Summary; capture offline → online sync; reload giữ phiên; deep link; mobile.
- `make test-web-e2e` vào `make test-release`.

- **Kết quả P4 (20/11/2026) — Parity QA:**
  - `e2e/qa.spec.ts`: ma trận tự động 12 route (kể cả lesson, word detail, `/review`) × light/dark × en/vi × desktop/mobile. Mỗi trang phải có heading, đúng `lang`/`data-theme`, không tràn ngang, không lộ key i18n thô, không lỗi runtime, và `<details>` đóng không cao hơn summary của nó. Thêm một lượt 320px + chữ 200% + font fallback rộng (DejaVu Sans, như runner CI) trên desktop.
  - Lỗi tìm được và đã sửa:
    - Today trên mobile có một khoảng trống ~400px: bản port thiếu rule mobile của extension cho "Vì sao có các gợi ý này?" (`flex-basis` 430px thành chiều cao). Đã port rule và dấu +/−.
    - Tràn ngang ở 320px/200%: Home, Grammar, lesson, Library, Progress, Settings. Gốc là grid ngầm cột `auto` và input giữ bề rộng nội tại. Sửa: `overflow-wrap: anywhere` cho body, `minmax(0, 1fr)` cho các grid liên quan, `Field` input `min-width: 0`.
    - Hàng "Mới lưu gần đây" bị bẻ dòng giữa nhãn nút ở tiếng Việt.
  - Giữ đúng như extension (không coi là lỗi): trang con Grammar dùng `h2` cho tiêu đề bài; "1 focus areas" chưa có dạng số ít.
  - CI: job `ci` đỏ trên `main` từ trước vì runner thiếu `xmllint`/`pgmodeler-cli` (dừng ở `make test-db`, nên `test-web-e2e` chưa từng chạy trên CI). Đã thêm `libxml2-utils pgmodeler` và `QT_QPA_PLATFORM=offscreen`; cần xác nhận trên lần chạy CI đầu tiên (bản pgModeler của Ubuntu có thể cũ hơn 1.2.3).
  - Playwright extension đỏ trên CI ở test lịch 7 ngày 320px/200%: header Progress của extension tràn với font rộng. Đã sửa `app.css` (sửa lỗi, đúng quy tắc feature-frozen) và test giờ ép font rộng để tái hiện trên mọi máy.
  - `make test-web-e2e` đã nằm trong `make test-release` và CI.
  - Kiểm thử: web E2E 35 passed + 1 skipped (lượt 320px chỉ chạy trên desktop vì mobile emulation nới viewport); extension E2E 34/34; `make test`, `make test-frontend-runtime` PASS.

### P5 — Chuyển extension sang bản build React · 4–5 ngày
- Service worker và Smart Capture sang TS trong `frontend/`, giữ nguyên hành vi (alarm, notification, context menu, Smart Capture opt-in, `setAccessLevel`).
- Popup bằng React. Open Today → handoff + mở web. Click notification và `smart.open` → web.
- Bỏ `app.html`/`review.html` khỏi extension (mục 6).
- Cập nhật `build-release.py` (gọi `npm ci && npm run build:*`, build ra giống hệt nhau giữa các lần build), runtime gate và resilience gate trỏ vào `frontend/dist/extension`.
- Xoá `extension/chrome/` vanilla, cập nhật AGENTS.md (mục Architecture) và README.
- **Xong khi:** `make test-release` toàn bộ xanh; popup → Open Today → web đã đăng nhập; notification → web review.

- **Kết quả P5 lát 1 (20/11/2026) — Service worker và popup React:**
  - Chia P5 thành 3 lát: (1) service worker + popup; (2) Smart Capture; (3) chuyển release tooling/gate sang `frontend/dist/extension`, xoá `extension/chrome`, cập nhật tài liệu.
  - `core/extension/messages.ts`: contract message có kiểu giữa trang extension/content script và worker; lỗi đi qua dạng dữ liệu rồi thành `ApiError` lại để dùng chung `messageKeyFor`; `safeWebPath` chỉ cho phép đường dẫn cùng origin. `core/extension/settings.ts`: settings extension vẫn ở key `settings` cũ (nâng cấp không mất lựa chọn), API URL bắt buộc HTTPS trừ localhost.
  - Worker là nơi duy nhất giữ phiên (refresh token xoay vòng, tránh hai nơi cùng refresh): token ở `chrome.storage.session` với key cũ, refresh single-flight, SSO qua `chrome.identity`, đăng ký client. Router: content script chỉ được gửi danh sách cho phép (đang rỗng); `api.request` chỉ nhận từ trang extension (xác định bằng `sender.url`, không phải `sender.tab`) và chỉ đường dẫn `/v1/`.
  - Outbox dùng `chrome.storage.local` không tiền tố nên capture/ôn còn chờ từ bản vanilla vẫn được đẩy sau khi nâng cấp (outbox ôn chỉ còn để xả, không thêm mới). Lưu từ thủ công vẫn gửi `installation_id` và `extension_version` như trước.
  - Nhắc ôn (alarm, notification) giữ nguyên; click notification → xả outbox → handoff → web `/review?source=notification`. `web.open`: có phiên thì `POST /v1/auth/web/handoff` rồi mở `${handoff_url}#code=…&next=…`; không có phiên hoặc lỗi thì mở thẳng đường dẫn trên origin của API.
  - Popup React (worker port) dùng chung `Root`, i18n, theme: đăng nhập/đăng ký/SSO, lưu từ nhanh có gợi ý nghĩa, Review/Your words/Open Today mở web, thanh đồng bộ, bảng cài đặt (ngôn ngữ, Smart Capture, quyền riêng tư, API URL với xin quyền origin), thông báo cần cập nhật. Sửa thêm: popup bị Chrome ép font mặc định trên `body`.
  - Manifest, `_locales`, icon chuyển sang `frontend/src/extension/public/`. Bản vanilla vẫn còn đến lát 3.
  - Kiểm thử: Vitest 365/365; `frontend/scripts/e2e-extension.mjs` chạy trong `make test-web-e2e` trên Chrome thật với API thật: đăng nhập trong popup → lưu từ qua worker (có trên server) → Open Vade Today → web `/home` đã đăng nhập, tải lại vẫn giữ phiên; web E2E 35 passed + 1 skipped; `make test`, `make test-frontend-runtime` PASS.
  - Còn lại: click notification chỉ có unit test (không bấm được notification hệ điều hành trong Chrome headless).

- **Kết quả P5 lát 2–3 (20/11/2026) — Smart Capture, chuyển release, xoá bản vanilla (hết P5):**
  - Smart Capture (worker port): content script TS chạy trong shadow DOM, giữ nguyên host id, cấu trúc, cách tiếp quản bản cũ trong tab, đóng khi bấm ra ngoài kể cả trang nuốt sự kiện, Escape trả focus. Worker có `smart.lookup/preview/capture/open`; đây là danh sách duy nhất content script được gửi. Lưu từ áp lại cài đặt quyền riêng tư, gửi `installation_id`, `capture_surface: "selection_bubble"`. "Open" mở web `/library/<id>` qua handoff. Đăng ký content script theo cài đặt và quyền, chèn vào tab đang mở, `tabs.onActivated`.
  - Release: `build-release.py` chạy `npm ci && npm run build` trong `frontend/` với API URL mặc định đưa vào lúc build (`__VADE_DEFAULT_API_URL__`), đóng gói `frontend/dist/extension`, nhúng `frontend/dist/web` vào binary server (`BUILD.json` có `web_embedded`) và trả `src/public/webui/dist` về trạng thái cũ. Hai lần build cho `SHA256SUMS` giống hệt. Dockerfile thêm bước Node build web.
  - Gate trên Chrome thật chuyển sang `frontend/scripts/runtime-extension-gate.mjs` (popup settings, đăng ký/đăng nhập, token chỉ ở session, lưu từ, quyền riêng tư, alarm/badge, 6 kiểm tra Smart Capture trên trang thật) và `runtime-extension-resilience.mjs` (lưu từ offline → đồng bộ, khởi động lại trình duyệt). Ôn offline và xung đột hai thiết bị nay thuộc web: thêm E2E xung đột hai thiết bị vào `e2e/study.spec.ts`.
  - Smoke thêm kiểm tra popup mở thật từ thanh công cụ (rộng 404px, không tràn, light/en và dark/vi) và font popup.
  - Gate i18n mới `frontend/scripts/check-i18n.mjs` (key được dùng phải tồn tại; `_locales` en/vi khớp) nằm trong `npm run check`. Kiểm tra tĩnh bảo mật `scripts/test-mvp-security.sh` chuyển sang nguồn mới và chạy trong `make test-security`.
  - Đã xoá `extension/chrome/`, bộ Playwright gốc (`tests/`, `playwright.config.ts`, `package.json` gốc, workflow `playwright.yml`), `scripts/ui-review.mjs`, `test-chrome-extension.sh`, `test-chrome-i18n.mjs`. AGENTS.md, README, `frontend/README.md`, DESIGN.md, `design-system/` trỏ sang `frontend/`.
  - Kiểm thử: `make test-release` xanh toàn bộ (Go, i18n, Vitest 408/408, security, runtime HTTP + Chrome, web E2E 37 passed + extension→web, resilience, package, container).
  - Còn lại cho P6: bật `app.web` trong cấu hình production với domain thật; click notification vẫn chỉ có unit test.

### P6 — Deploy (làm sau, khi có domain) · 2–3 ngày
- Chọn domain. Khuyến nghị cùng origin: `https://<domain>/` + `/v1`.
- TLS/reverse proxy, `trustedProxies`, `app.web.origins` chỉ còn origin production, cân nhắc tiền tố `__Host-` (yêu cầu `Path=/`).
- SSO Apple trên web; đăng ký redirect production cho Google.
- `make release` nhận `VADE_RELEASE_WEB_URL` (mặc định bằng `VADE_RELEASE_API_URL`); `allowedOrigins` cho extension đã publish; HSTS.
- Smoke test trên staging trước production.

### Sau đó (ngoài phạm vi)
Web Push nhắc ôn cho người không cài extension, PWA offline đầy đủ, đồng bộ settings qua server, landing page/SEO.

## 5. Rủi ro và cách giảm

| Rủi ro | Giảm thiểu |
| --- | --- |
| Viết lại UI làm mất hành vi tinh tế (outbox, xung đột lịch, ẩn gợi ý khi lộ đáp án) | Logic chuyển sang TS gần như nguyên vẹn kèm test cũ; React chỉ thay lớp hiển thị; checklist parity ở P4 |
| Thời gian kéo dài, hai bản UI cùng tồn tại | Đóng băng tính năng mới ở extension vanilla từ P0 (chỉ fix bug); chuyển extension ngay sau parity |
| Bẫy build MV3 (content script module, inline script, code-splitting trong service worker) | Có test ở P0: load unpacked, chạy runtime gate với trang "hello" trước khi làm màn thật |
| Dependency npm có lỗ hổng | Pin version, `npm audit` trong `make test-security`, hạn chế plugin |
| CSRF/XSS khi dùng cookie | `SameSite=Strict` + kiểm Origin + header tự định nghĩa; CSP không inline; access token chỉ trong bộ nhớ; test âm tính |
| Lộ handoff code | Fragment URL, TTL 60 giây, dùng một lần, lưu hash, rate limit, phiên web riêng |
| Khác biệt localhost và production | Cookie luôn `Secure` (Chrome/Firefox chấp nhận trên `http://localhost`; Safari cần HTTPS khi test local); liệt kê ở P6; staging smoke test |

## 6. Quyết định đã chốt (18/11/2026)

| # | Câu hỏi | Quyết định | Lý do |
| --- | --- | --- | --- |
| 1 | Sau P5, extension có giữ màn app học bên trong không? | **Không.** Bỏ `app.html` và `review.html`; Open Today, click notification và `smart.open` luôn mở web. Extension chỉ còn popup (capture, đăng nhập, settings), service worker (nhắc ôn, outbox capture) và Smart Capture | Một nơi học duy nhất, không phải giữ hai cách định tuyến; extension nhỏ hơn, ít quyền hơn. Ôn offline trên web đã có outbox IndexedDB |
| 2 | Đóng băng tính năng ở extension vanilla từ P0? | **Có.** Chỉ sửa bug và lỗ hổng bảo mật cho tới khi P5 xong | Tránh phải làm mỗi tính năng hai lần |
| 3 | TTL phiên web tạo từ handoff | **Giống refresh token hiện tại** (`refreshTokenTtlMinutes: 7200`, ~5 ngày), là phiên riêng, xoay vòng và thu hồi độc lập | Không thêm cấu hình mới; rủi ro được giới hạn vì phiên web tách khỏi phiên extension |
| 4 | Web Push trong đợt đầu? | **Không.** Nhắc ôn vẫn do extension lo; Web Push để sau | Web Push cần service worker web, VAPID và lưu subscription ở server, không cần cho mục tiêu đợt này |
| 5 | Topology khi deploy (P6) | **Cùng origin:** `https://<domain>/` cho web, `/v1` cho API | Cookie first-party, không cần CORS cho web, một deployment |

Hệ quả cho P5: không build `app.html`/`review.html` từ bản React; extension không cần hash router. React Router chỉ dùng `createBrowserRouter` cho web.
