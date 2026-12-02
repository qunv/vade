# Vade — Định hướng UI/UX & Design

> Phiên bản 1.1 · 29/10/2026 · Đích thiết kế cho đợt revamp lớn.
> Trạng thái: đã áp dụng Warm Study Notebook cho UI hiện có. Kiểm chứng và các điểm chặn phát hành: [UI_REVAMP_QA.md](docs/product-design/UI_REVAMP_QA.md).
> Kế hoạch thực hiện: [UI_REVAMP_PLAN.md](docs/product-design/UI_REVAMP_PLAN.md).

## 1. Ý tưởng chủ đạo

**Vade là một cuốn sổ học tiếng Anh ấm áp: dễ bắt đầu, rõ việc tiếp theo, càng vào sâu càng tập trung.**

Tên định hướng: **Warm Study Notebook — Sổ học ấm áp**.

Người dùng chính là người trưởng thành gặp tiếng Anh khi đọc web, làm việc hoặc học tập. Họ muốn lưu điều hữu ích, hiểu nó trong ngữ cảnh và nhớ lại đúng lúc. Giao diện cần thân thiện, có cá tính và dễ đọc trong những phiên học ngắn hằng ngày.

Đặc tính cần cảm nhận được:

- **Ấm:** giấy ngà, mực đậm, khoảng cách thoáng, câu chữ gần gũi.
- **Rõ:** một việc chính tại mỗi bước; trạng thái và kết quả hành động dễ nhận ra.
- **Có chất học tập:** trang sổ, thẻ từ, đánh dấu bằng bút, nhãn chủ đề và bài tập trực tiếp.
- **Tôn trọng người học:** được dừng khi hoàn thành; lỗi là cơ hội luyện lại; lưu từ không tạo áp lực ôn ngay.
- **Nhất quán:** cùng ngôn ngữ thiết kế trên app, popup, Study và Smart Capture.

### Phạm vi và thứ tự ưu tiên

Tài liệu này quy định visual direction, UX, component và tiêu chí nghiệm thu cho **Chrome extension hiện có**. Không mặc định tạo thêm website marketing, ứng dụng mobile, hệ thống khóa học hay thay công nghệ frontend.

Khi triển khai revamp, thứ tự ưu tiên là:

1. Hướng dẫn của chủ dự án và `AGENTS.md`, cùng các ràng buộc dữ liệu/bảo mật của sản phẩm.
2. `DESIGN.md` này: hợp đồng thiết kế đích.
3. Quy tắc chức năng theo màn trong `docs/product-design/ux-foundation.md` và `design-system/vade/pages/`, nếu không mâu thuẫn với tài liệu này.
4. `design-system/vade/MASTER.md`: tham khảo hệ thống cũ trong quá trình chuyển đổi.

Palette indigo, kiểu chữ và quy tắc ba mục điều hướng của tài liệu cũ không ràng buộc UI revamp. Code hiện tại vẫn là bằng chứng cho hành vi đang chạy; mỗi đợt triển khai phải kiểm tra và cập nhật cả tài liệu lẫn code tương ứng.

## 2. Bản sắc thiết kế Vade

Vade dùng ngôn ngữ thị giác của một cuốn sổ học: nền giấy ấm, chữ rõ, thẻ nội dung gọn và dấu nhấn giúp người học tập trung. Mỗi yếu tố phải phục vụ việc đọc, lưu từ hoặc luyện tập.

| Yếu tố thiết kế | Quy tắc áp dụng |
| --- | --- |
| Nền giấy ấm và lưới nhẹ | Nền ấm xuyên suốt; lưới chỉ xuất hiện ở khu vực định hướng và khám phá |
| Viền rõ, góc bo, bóng giấy | Khối chính có cảm giác thẻ giấy; danh sách và bài học dùng ít hiệu ứng hơn |
| Tiêu đề đậm và CTA màu mực | Tiêu đề dễ quét; một CTA chính nổi bật tại mỗi bước |
| Màu nhận diện nhóm học | Dùng pastel phân biệt Reading, Vocabulary, Grammar và Pronunciation |
| Dấu nhấn như bút đánh dấu | Làm nổi bật từ/cấu trúc cần chú ý, với văn bản vẫn chọn và đọc được |
| Câu, âm thanh và chú giải trong bài tập | Cho người học thao tác trên nội dung; giải thích gần nơi vừa trả lời |
| Lời nhắc và minh họa thân thiện | Dành sự vui vẻ cho bắt đầu, trạng thái rỗng và hoàn thành |

Mã màu, token, bố cục và component bên dưới quy định cách thể hiện nhất quán trên các màn của Vade.

Giữ bản sắc tên Vade và brand mark hiện có trong revamp đầu. Nếu cần mascot Vade, thiết kế như một hạng mục riêng sau khi luồng học cốt lõi đã ổn định; mascot không phải điều kiện ra mắt.

## 3. Những nguyên tắc UX bắt buộc

1. **Một bước, một quyết định chính.** Today chọn học gì tiếp; popup lưu từ; Library tìm từ; Study nhớ rồi tự đánh giá. Danh sách đáp án hoặc bốn mức tự đánh giá là một nhóm quyết định, không phải bốn CTA cạnh tranh.
2. **Lưu và học là hai hành động riêng.** `Lưu từ` đưa vào Library/New. Chỉ thao tác học rõ ràng mới bắt đầu lịch ôn. Không dùng “Đã học” cho capture thành công.
3. **Đưa nội dung lên trước công cụ.** Từ, nghĩa, ví dụ, câu hỏi là lớp chính. Bộ lọc, số liệu, chỉnh sửa và thiết lập là lớp phụ.
4. **Càng tập trung, càng ít trang trí.** Today có thể có lưới và một minh họa nhỏ; Library ưu tiên quét; Study chỉ giữ nội dung, tiến độ và hành động.
5. **Gợi ý có lý do và có điểm dừng.** Giải thích ngắn “Tiếp tục bài đang học” hoặc “Luyện lại phần bạn hay nhầm” khi dữ liệu hỗ trợ. Phiên học có độ dài hữu hạn và màn kết thúc.
6. **Hiển thị đúng mức chắc chắn.** Phân biệt đã lưu, đang chờ đồng bộ và cần thử lại. Không báo “đã đồng bộ” trước phản hồi, không tự tạo thời điểm ôn khi offline.
7. **Giữ mạch sử dụng.** Back khôi phục truy vấn, bộ lọc, danh sách đã tải và vị trí cuộn; link trực tiếp vẫn mở đúng bài/tab; tránh reset phiên khi chỉ đổi giao diện.
8. **Tiết lộ dần.** Nghĩa và ngữ cảnh xuất hiện trước; lịch sử, chi tiết thuật toán, cấu hình nâng cao nằm sau disclosure hoặc tab phù hợp.
9. **Khả năng tiếp cận là điều kiện hoàn thành.** Đọc được, dùng được bằng bàn phím, focus rõ, điều khiển đủ lớn và hỗ trợ giảm chuyển động ngay từ component gốc.
10. **Nhẹ và thuộc quyền kiểm soát người dùng.** Không ép bật Smart Capture/thông báo/microphone; giải thích quyền ngay trước lúc cần; không tạo áp lực bằng streak hay nhắc lỗi mang tính phán xét.

### Hành vi sản phẩm phải được bảo toàn

- Server quyết định lịch FSRS và interval preview. UI không tính lịch hoặc sửa `schedule_version`.
- Capture/review giữ outbox, idempotency, retry và xử lý xung đột nhiều thiết bị. Không đổi khóa lưu trữ chỉ vì đổi component.
- Practice không chấm lịch ôn tiếp tục độc lập với scored review. Không chuyển bài luyện Grammar/IPA/nghe/nói thành review âm thầm.
- Không làm lộ đáp án qua IPA, pronunciation, context hoặc trợ năng trước thời điểm cho phép trong recall/cloze.
- Deep link từ thông báo mở đúng thẻ cần ôn hoặc có fallback đúng hợp đồng hiện tại.
- Access/refresh token chỉ ở session storage; mật khẩu không được lưu. Revamp không thay luồng SSO hay mở rộng quyền extension như một hệ quả của trang trí.
- UI locale độc lập với ngôn ngữ học/dịch, locale phát âm, múi giờ và dữ liệu từ vựng. System/English/Tiếng Việt và System/Light/Dark phải hoạt động trên mọi surface.
- Reading giữ nguồn xuất bản, thời điểm và link bài gốc; phân biệt excerpt với nội dung đầy đủ. Chỉ tạo từ thuộc Library sau hành động lưu rõ ràng.

## 4. Cấu trúc trải nghiệm

### Điều hướng

Giữ các route hiện có và tổ chức lại cách trình bày, tránh tạo thêm tầng điều hướng trong revamp đầu.

| Surface | Trách nhiệm chính | Hành động nổi bật |
| --- | --- | --- |
| Today · `#/home` | Việc nên làm tiếp theo | Tiếp tục / Ôn ngay / Học từ mới, theo trạng thái thực |
| Reading · `#/reading` | Khám phá nội dung và cách dùng từ trong ngữ cảnh | Đọc bài được chọn; lưu expression sau khi chủ động chọn |
| Grammar · `#/grammar` | Chọn bài, hiểu điểm phân biệt, luyện rồi dừng | Tiếp tục bài / Bắt đầu bài |
| IPA · `#/ipa` | Khám phá âm, luyện phát âm/nghe/nói | Nghe mẫu / Thực hành theo mode hiện tại |
| Play to learn · `/play` (web) | Luyện nhớ từ với Vade Orbit | Cất cánh / Tiếp tục / Chơi thử, theo trạng thái thực |
| Library · `#/library` | Tìm và quản lý từ đã lưu | Tìm kiếm là control chính; không ép thêm CTA |
| Word Detail · `#/library/:id` | Hiểu từ, ghi nhớ cá nhân, xem lịch hoặc luyện | Theo tab `word`, `learning`, `practice` |
| Progress · `#/progress` | Hiểu tiến độ và khối lượng sắp tới | Xem phần cần chú ý, ở mức phụ |
| Mistakes · `#/mistakes` | Luyện lại lỗi theo ngữ cảnh | Vào bài luyện phù hợp |
| Settings · `#/settings` | Điều chỉnh trải nghiệm và tài khoản | Lưu thay đổi khi có chỉnh sửa |
| Study · `review.html` | Nhớ lại, lật đáp án, tự đánh giá | Hiện đáp án → chọn một mức nhớ |
| Popup | Lưu nhanh mà không mất mạch đọc | Lưu từ |
| Smart Capture | Xem/lưu từ ngay cạnh vùng chọn | Lưu / mở từ đã lưu |

Desktop sidebar có ba nhóm: **Hằng ngày** (Today, Reading), **Học & luyện** (Grammar, IPA, Play to learn trên web), **Từ của bạn** (Library). Progress, Mistakes và Settings nằm ở khu vực tiện ích; Mistakes còn được dẫn từ gợi ý Today và kết quả bài luyện. Không thêm Study thành mục menu ngang hàng.

Màn hẹp dùng năm mục có icon và nhãn ngắn: **Hôm nay / Đọc / Ngữ pháp / Âm / Từ vựng**; EN: **Today / Reading / Grammar / IPA / Library**. Progress, Mistakes, Settings và Play to learn trên web ở menu tiện ích trên cùng. Mục Âm vẫn có tiêu đề trang “IPA & phát âm”. Không đổi route hoặc khóa dữ liệu chỉ để rút ngắn nhãn.

### Today: thứ tự ưu tiên

1. Nếu có phiên dở, đưa `Tiếp tục` lên đầu; tiếp theo là due review, rồi New trong giới hạn hiện có.
2. Một khối việc chính gồm tiêu đề, tóm tắt và một CTA. Chỉ hiện số liệu giúp quyết định.
3. Tối đa hai gợi ý phụ, như bài đọc hoặc phần hay nhầm; không phủ toàn màn bằng thẻ tính năng cùng mức nổi bật.
4. Khi hoàn tất: nói rõ đã xong; đọc/luyện thêm là lựa chọn nhẹ. Khi không có dữ liệu cá nhân: hướng dẫn lưu từ hoặc đọc một bài thay vì hiển thị dashboard trống.

Khung bố cục định hướng, không phải mockup đã kiểm thử:

```text
TODAY                                  LIBRARY
Chào bạn · Hôm nay                     Từ của bạn
┌──────────────────────────────┐       [ Tìm từ, nghĩa hoặc ghi chú…      ]
│ Việc học tiếp theo           │       Tất cả / Yêu thích   Bộ lọc · Sắp xếp
│ 12 thẻ đến lúc ôn            │       ────────────────────────────────────
│ [ Ôn ngay → ]                │       resilient       kiên cường
└──────────────────────────────┘       /rɪˈzɪliənt/    Ôn lại vào ngày mai
Gợi ý thêm                             ────────────────────────────────────
Bài đọc hôm nay · Luyện phần hay nhầm   encounter       bắt gặp

STUDY
← Về Today                       3 / 12
──────────────────── tiến độ ──────────
                 resilient
                [ Hiện đáp án ]
       Sau khi hiện: nghĩa → ví dụ → mức nhớ
```

## 5. Ngôn ngữ thị giác

### 5.1. Màu sắc: giấy + mực + pastel

Màu mực là CTA chính; tím dùng cho link/focus; pastel phân biệt khu vực học. Màu trạng thái thành công/cảnh báo/lỗi có vai trò riêng. Không dùng màu nhóm môn học để thông báo đúng/sai.

Đây là token đích. Duy trì tên semantic hiện có khi phù hợp; giá trị được thay có kiểm soát trong `frontend/src/ui/styles/tokens.css`.

| Token | Light | Dark | Vai trò |
| --- | --- | --- | --- |
| `--color-page` | `#F5F2E9` | `#1D1E1B` | Nền giấy / nền than ấm |
| `--color-surface` | `#FFFEFA` | `#272925` | Nền nội dung |
| `--color-surface-subtle` | `#EDE9DE` | `#30332D` | Phân nhóm nhẹ |
| `--color-text` | `#25231F` | `#F3F0E5` | Chữ chính |
| `--color-muted` | `#656052` | `#BFBBAE` | Chữ phụ có ý nghĩa |
| `--color-subtle` | `#656052` | `#BFBBAE` | Metadata; giảm nhấn bằng cỡ/weight thay vì làm chữ quá nhạt |
| `--color-border` | `#D9D3C5` | `#494C43` | Divider/trang trí |
| `--color-border-strong` | `#898171` | `#898E7C` | Biên control cần nhận diện |
| `--color-primary` | `#25231F` | `#F3F0E5` | CTA chính |
| `--color-primary-hover` | `#3D3932` | `#E0DCCF` | CTA hover |
| `--color-on-primary` | `#FFFEFA` | `#25231F` | Chữ trên CTA |
| `--color-primary-soft` | `#EDE9DE` | `#36392F` | Selected/action nền nhẹ |
| `--color-primary-border` | `#898171` | `#898E7C` | Biên selected/action |
| `--color-link`, `--color-focus` | `#5050A4` | `#BDB8FF` | Link có underline; focus ring |
| `--color-success` / `--color-success-soft` | `#356044` / `#E4EDDC` | `#B5D4AC` / `#2A3A29` | Thành công, hoàn tất |
| `--color-warning` / `--color-warning-soft` | `#7B4B12` / `#FAE8B4` | `#F1D084` / `#3B321E` | Cần chú ý, chờ đồng bộ |
| `--color-danger` / `--color-danger-soft` | `#A8343A` / `#F9DFDC` | `#FFB2AA` / `#432D2B` | Lỗi, thao tác nguy hiểm |

| Token nhóm học | Light | Dark | Dùng ở đâu |
| --- | --- | --- | --- |
| `--subject-today` | `#FAEDBE` | `#3A3424` | Khối định hướng Today |
| `--subject-vocabulary` | `#E4EDDC` | `#2D382A` | Nhãn/đầu trang Vocabulary |
| `--subject-reading` | `#DCEDE8` | `#263A34` | Reading |
| `--subject-grammar` | `#F4DDD4` | `#402E29` | Grammar |
| `--subject-pronunciation` | `#E8E2F5` | `#343044` | IPA/nghe/nói |

Chữ trên nền nhóm học dùng `--color-text`. Mỗi khu vực dùng tối đa một màu nhóm nổi bật cùng nền trung tính; không tô pastel từng hàng trong Library. Trạng thái active có nhãn/indicator ngoài màu.

Kiểm tra tính toán sRGB ban đầu: text trên page light ≈14.01:1; muted trên surface light ≈6.21:1; muted trên surface dark ≈7.65:1; các cặp semantic ở bảng trên đều trên 4.5:1. Đây là kiểm tra token màu đặc, chưa xác nhận toàn bộ UI khi có opacity, overlay, highlight hoặc trạng thái tương tác.

### 5.2. Chữ và nội dung học

- Font UI: **Be Vietnam Pro**, self-host WOFF2, kèm giấy phép và checksum trong `frontend/src/ui/styles/fonts/`. Năm weight cùng Latin/Latin Extended/Vietnamese có tổng dung lượng 238.132 byte. Smart Capture dùng font hệ thống trong shadow root để không cần mở quyền truy cập font cho trang web.
- Fallback: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Không gọi Google Fonts/CDN lúc chạy.
- Nội dung IPA cần font có đủ glyph, ưu tiên `"Noto Sans", "DejaVu Sans", sans-serif`; đóng gói subset cần thiết nếu font UI không đáp ứng. Không subset đến mức mất dấu phiên âm/combining marks.
- Font weight chuẩn: 400 body, 500 label, 600 control, 700 heading, 800 chỉ cho điểm nhấn lớn. Không ép nhiều weight giả.

| Cấp chữ | Desktop | Màn hẹp | Line height |
| --- | --- | --- | --- |
| Tiêu đề khối định hướng | 40px | 28–32px | 1.2 |
| Tiêu đề trang | 32px | 26px | 1.25 |
| Tiêu đề section | 22–24px | 20–22px | 1.35 |
| Nội dung học/nghĩa/ví dụ | 18px | 17–18px | 1.65 |
| Body/control | 16px | 16px | 1.5–1.6 |
| Metadata/help text | 13–14px | 13–14px | 1.5 |
| Prompt Study | 40–48px | 30–36px | 1.25 |

Dùng `rem` và `clamp()` khi triển khai. Prompt dài phải tự xuống dòng, không tràn hoặc giảm chữ tùy tiện. Nội dung đọc rộng tối đa khoảng 65–72 ký tự mỗi dòng. Tránh uppercase cho câu tiếng Việt; metadata không nhỏ hơn 13px trong thiết kế đích.

### 5.3. Không gian, viền và bề mặt

- Spacing theo bước 4px: **4 / 8 / 12 / 16 / 24 / 32 / 48 / 64**. Padding control 12–16px; card 20–24px desktop, 16–20px màn hẹp.
- Radius: control 12px, card 20px, khối định hướng 24px; pill chỉ cho tag/status ngắn.
- Viền thông thường 1px. Biên control dùng border mạnh; card nhấn có thể 1.5px. Không viền mọi phần tử để tạo cảm giác “giấy”.
- Bóng giấy đề xuất light: `3px 3px 0 #DAD1BB`; dark: `3px 3px 0 #11130F`. Chỉ dùng cho khối chính và một số control; row, field, chart không có bóng lệch.
- Lưới giấy bước 24px, đường mực opacity khoảng 0.05, nằm ở vùng trống của Today/khám phá. Không nằm sau đoạn đọc, input, IPA chart hoặc prompt Study.
- Highlight vàng nhạt cho từ/cấu trúc đang học; không tô cả đoạn. Dùng HTML/CSS để giữ khả năng chọn văn bản và trợ năng.
- Icon tiếp tục từ `icons.svg`: outline, cùng stroke khoảng 1.75–2px, cỡ 20/24px. Không trộn emoji, icon 3D và nhiều bộ nét.

### 5.4. Mức trang trí theo nhiệm vụ

| Nhóm màn | Mức thể hiện | Quy tắc |
| --- | --- | --- |
| Today, danh mục Grammar/IPA | Cao vừa phải | Một khối pastel lớn, lưới nhẹ, tối đa một minh họa nhỏ |
| Reading, Library, Word Detail | Trung bình/thấp | Màu nhóm ở đầu trang/nhãn; nội dung trên nền sạch |
| Study, bài luyện đang diễn ra | Thấp | Nền phẳng, một nội dung chính, không mascot/lưới/confetti |
| Popup, Smart Capture | Rất thấp | Nhỏ gọn, nhận diện bằng màu/viền/chữ; không chiếm trang đang đọc |
| Progress, Settings, auth | Thấp | Rõ dữ liệu/form; trang trí chỉ ở header hoặc trạng thái rỗng |

Motion phục vụ phản hồi: hover/focus 120–160ms, đổi trạng thái 160–220ms, drawer tối đa 240ms. Không scroll reveal cho nội dung app; không đổi kích thước khi hover. `prefers-reduced-motion` loại bỏ chuyển động không cần thiết. Audio và microphone luôn bắt đầu từ hành động chủ động.

## 6. Hợp đồng component

| Component | Quy tắc thiết kế và tương tác |
| --- | --- |
| Primary button | Nền mực, chữ `on-primary`, cao ≥48px cho CTA chính, icon tùy chọn. Busy giữ nguyên chiều rộng, có text trạng thái, chặn gửi trùng |
| Secondary / text action | Nền giấy hoặc trong suốt, viền vừa đủ, target ≥44px. Destructive tách khỏi CTA học |
| Card / paper panel | Có mục đích phân nhóm. Chỉ khối mở được mới có hover/cursor. Không lồng card trong card cho từng dòng dữ liệu |
| Subject tile | Màu nhóm + icon + tên + mô tả ngắn. Chỉ hiện số bài/trạng thái khi có dữ liệu thật |
| Vocabulary row | Thứ tự term → nghĩa → trạng thái/lần ôn tiếp theo. Cả row mở detail; action phụ là sibling control, không lồng button trong button/link |
| Search / filter | Search luôn dễ thấy; có Clear; filter và sort ở mức phụ. Không mất focus khi trả kết quả, response cũ không ghi đè query mới |
| Field / select / toggle | Có label thật, helper cần thiết, inline error gần field. Không dùng placeholder thay label; selected không chỉ thể hiện bằng màu |
| Tabs / disclosure | Phân biệt navigation link với in-place tab. Tab có keyboard semantics đầy đủ; disclosure ưu tiên `details/summary` |
| Rating group | Again/Hard/Good/Easy cùng mức nhấn, kèm khoảng ôn từ server và phím 1–4. Không tô một đáp án như “được khuyên chọn” |
| Feedback / toast | Kết quả ghi quan trọng có inline status và live region; toast chỉ bổ sung. Lỗi cần xử lý không tự biến mất |
| Drawer / dialog | Có accessible name, focus vào tiêu đề/control hợp lý, trap focus khi modal, Escape đóng, trả focus về trigger. Chỉ nội dung dài bên trong được cuộn |
| Progress indicator | Số bước thật kèm bar; không tạo % giả cho network request chưa biết tiến độ |
| Illustration | Decorative thì `aria-hidden`; có thông tin thì có text tương đương. Giữ nguyên kích thước vùng tải để tránh nhảy layout |

### Trạng thái async

| Trạng thái | Người dùng cần thấy | Cách phục hồi |
| --- | --- | --- |
| Loading | Skeleton gần bố cục kết quả, label đang tải; không che dữ liệu còn dùng được | Có thể rời màn; request chậm được mô tả trung thực |
| Empty lần đầu | Một câu giải thích và một bước bắt đầu | Lưu từ / đọc bài, theo nhiệm vụ |
| Không có kết quả tìm kiếm | Nhắc query/filter hiện tại | Xóa tìm kiếm / bỏ lọc |
| Offline / pending | “Đã lưu trên thiết bị, sẽ đồng bộ khi có mạng” khi thực sự đã ghi outbox | Retry an toàn, giữ dữ liệu nhập |
| Success | Kết quả cụ thể: đã lưu, đã cập nhật, đã hoàn thành | Tiếp tục đúng luồng, không popup chặn |
| Error / partial | Nói phần nào chưa thành công; giữ phần đã thành công | Retry đúng thao tác thất bại; không lưu/gửi trùng |
| Conflict | Thông báo dữ liệu đã thay đổi ở nơi khác | Tải trạng thái mới theo contract; không tự ghi đè hoặc báo review thành công giả |

## 7. Quy tắc theo màn

| Màn | Cách áp dụng định hướng mới | Điều phải tránh |
| --- | --- | --- |
| Popup / Smart Capture | Focus ô từ; xem nghĩa tùy chọn; Save luôn khả dụng khi preview lỗi; saved/pending/duplicate rõ ràng. Bubble giới hạn trong viewport và không thay CSS trang chủ | Hero lớn, mascot, thư viện cuộn trong popup, chặn Save để chờ enrichment |
| Today | Một khối giấy vàng cho hành động chính; sau đó mới gợi ý Reading/luyện lại; mừng hoàn thành bằng một thông điệp ngắn | Bảng điều khiển nhiều KPI, liệt kê mọi tính năng ngang nhau, ước lượng thời gian thiếu dữ liệu |
| Study | Prompt → reveal → nghĩa/ví dụ → rating, CTA gần nội dung. Summary cho phép về Today hoặc học thêm. Giữ Space/H/P/1–4/Esc; phím tắt không kích hoạt khi đang nhập văn bản | Sidebar, grid paper, mascot, tự phát âm làm lộ đáp án, chuyển card trước khi nhận phản hồi cần thiết |
| Library / Word Detail | List đọc nhanh trên nền giấy sạch; nghĩa ≥16px. Word là tab mặc định; Learning và Practice tách rõ. Nghĩa chọn tự lưu; personal memory có Save riêng | Tô màu từng từ, biến canonical nghĩa thành ghi chú cá nhân, mất search/scroll khi Back |
| Reading | Bố cục editorial, heading/source rõ; expression highlight vừa phải; drawer chọn expression rồi lưu; saved state đồng bộ trên các vị trí của cùng bài | Giả như có toàn văn, lưu từ tự động, tạo thêm review queue, ảnh nặng làm chậm nội dung |
| Grammar | Index coral nhạt; một bài tiếp tục/đề xuất có lý do; lesson theo đoạn ngắn “ý chính → ví dụ → thử → giải thích → điểm dừng” | Mở mọi phần nâng cao mặc định, biến sơ đồ môn học thành hành trình game bắt buộc |
| IPA / nghe / nói | Lavender ở cấp nhóm; bảng âm và transcript nền sạch; cặp âm rõ, nghe lại dễ; input/recording có trạng thái | Diễn giải khả năng speech/audio như chấm điểm tự động nếu chưa có dữ liệu; xin micro trước lúc cần |
| Play to learn / Vade Orbit | Tiêu đề, thẻ bắt đầu, điều khiển và kết quả theo theme Warm Study Notebook. Minh họa tĩnh ở màn đầu. Sân chơi lấp vùng nội dung bên phải sidebar. Đồ họa bay và phản hồi theo từng phím nằm trong sân chơi. Tùy chọn Hiệu ứng Orbit nằm trong Cài đặt → Giao diện & ngôn ngữ. Trên desktop, gõ trực tiếp trong sân chơi có vòng focus. Trên thiết bị cảm ứng, hiện ô gõ để dùng bàn phím ảo. Nút toàn màn hình chỉ hiện trong sân chơi và giữ nguyên lượt khi đổi chế độ. Khi kết thúc đợt, kết quả hiện trong bố cục thường | Nền arcade phủ ngoài sân chơi, hiệu ứng chờ tự chạy, hoặc dùng chuỗi điểm để gây áp lực |
| Progress / Mistakes | Tối đa bốn số chính; chart có label/định nghĩa và dữ liệu tương đương dạng text; lỗi dẫn về đúng bài luyện | Đồng nhất Practice accuracy với FSRS retention, cổ vũ streak bằng cảm giác tội lỗi |
| Settings / auth | Nhóm Account, Appearance & language, Learning, Notifications & capture, Advanced. Save bar chỉ khi dirty; signed-out vẫn có bố cục hoàn chỉnh | Mọi mục là một card riêng, form mất dữ liệu khi lỗi, banner thành công dai dẳng |

### Copy và bản địa hóa

- Giọng bình tĩnh, rõ, khích lệ vừa đủ. Tiếng Việt dùng “bạn”; không gắn giới tính/độ tuổi vào lời dẫn.
- Ưu tiên “Đã lưu vào từ của bạn”, “Chưa học”, “Cần luyện thêm”, “Bạn đã hoàn thành phần ôn hôm nay”.
- Không đưa `FSRS`, `schedule_version`, `enrichment`, `outbox` vào luồng học mặc định. Chi tiết kỹ thuật chỉ có khi người dùng mở xem.
- Mọi copy UI mới vào cả `locales/en.js` và `locales/vi.js`; không dịch nội dung từ, ghi chú hoặc ngữ cảnh vì đổi UI language.
- Ngày/số/giờ dùng formatter theo locale và múi giờ phù hợp. Layout chịu được copy dài hơn khoảng 30%; không cắt nhãn hành động để vừa một hàng.

## 8. Responsive, accessibility và chất lượng

- Desktop ≥1024px: sidebar khoảng 232–248px; content tối đa 1120px, căn giữa; bài đọc/lesson giới hạn khoảng 720px, Study khoảng 760px.
- 768–1023px: sidebar gọn khi còn đủ chỗ; nếu chật thì chuyển top bar + bottom nav, tránh ép hai cột nội dung hẹp.
- <768px: một cột, gutter 16–20px, bottom nav có safe-area; utility menu giữ đầy đủ chức năng. Đây là adaptive layout của extension khi cửa sổ hẹp, chưa phải cam kết phát hành mobile app.
- Kiểm tra ở **320, 375, 768, 1024, 1440px**, thêm chiều cao ngắn 667px. Không có cuộn ngang toàn trang; IPA chart ưu tiên reflow và chỉ cuộn cục bộ có chủ đích khi cần giữ quan hệ âm.
- Các control độc lập có hit area **≥44×44 CSS px**, khoảng cách mục tiêu 8px; CTA chính cao 48px. Đây là tiêu chuẩn sản phẩm Vade, cao hơn mức tối thiểu 24px có ngoại lệ của WCAG 2.2 AA. Link trong đoạn văn không bị ép thành khối 44px phá nhịp đọc.
- Chữ thường, kể cả metadata/helper: contrast **≥4.5:1**; chữ lớn **≥3:1**; biên nhận diện control và indicator cần thiết **≥3:1** so với nền kề. Không áp dụng ngưỡng 3:1 cho chữ phụ nhỏ.
- Focus ring 2px, offset 2px, dùng `--color-focus`; không bị sticky header/footer hoặc drawer che. Dùng semantic heading, label, button/link, `aria-current` và trạng thái expanded/selected đúng vai trò.
- Bàn phím đi theo thứ tự nhìn; tất cả chức năng có đường thao tác không phụ thuộc hover. Nội dung mới quan trọng được báo bằng live region phù hợp, tránh đọc lại cả trang sau mỗi lần tương tác.
- Zoom 200% và reflow tương đương 320 CSS px vẫn dùng được; không khóa zoom hoặc chiều cao viewport. Sticky CTA/save bar phải chừa khoảng trống và không che nội dung/focus.
- Theme System theo OS, Light/Dark override rõ ràng; không flash sai theme khi mở trang. Giấy trong dark mode là nền tối ấm, không đảo màu ảnh một cách máy móc.
- Asset chạy offline, không tải font/CDN; SVG/icon local; ảnh có kích thước khai báo. Đo package size, loading và chuyển route với cùng fixture trước/sau.

Nguồn chuẩn: [WCAG — Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html). Các yêu cầu 44px và focus không bị che hoàn toàn của Vade là lựa chọn sản phẩm nghiêm hơn ở các điểm nêu trên.

## 9. Điều kiện chấp nhận revamp

- [ ] Có thể nhận ra cùng một Vade trên app, popup, Study và Smart Capture ở cả hai theme.
- [ ] Today cho biết việc tiếp theo hoặc trạng thái đã xong trong khoảng 5 giây quan sát; đây là mục tiêu cần usability test.
- [ ] Lưu từ không đòi điền nghĩa/ghi chú, không khởi tạo lịch ôn, có phản hồi đúng online/offline.
- [ ] Hoàn thành một phiên review bằng bàn phím; preview/lần ôn tiếp theo phản ánh dữ liệu server.
- [ ] Library → Detail → Back giữ query/filter/sort/list/scroll; các route bài học/tab cũ vẫn hoạt động.
- [ ] Reading, Grammar, IPA/nghe/nói có style nhóm riêng và dùng chung component; bài luyện có điểm kết thúc.
- [ ] Không mất chức năng Progress, Mistakes, Settings, auth, SSO, theme hoặc ngôn ngữ do đổi navigation.
- [ ] Mọi thao tác ghi có trạng thái busy/success/error phù hợp; offline và conflict không tạo thành công giả.
- [ ] Không có màu trạng thái chỉ dựa vào màu, chữ nội dung học quá nhỏ, focus bị che hoặc horizontal overflow ngoài chủ đích.
- [ ] Có ảnh baseline/kết quả theo state, kiểm tra EN/VI + light/dark, và đã chạy các gate phù hợp trong plan.
- [ ] Không còn quy tắc thiết kế mâu thuẫn trong tài liệu của các màn đã chuyển đổi.

## 10. Những quyết định không đưa vào revamp đầu

Mascot mới, rebrand logo, gamification/XP/leaderboard, course marketplace, route/hub học mới, framework migration, thay đổi thuật toán học và hệ thống analytics mới đều cần phạm vi riêng. Đợt này tập trung vào chất lượng giao diện, thứ bậc thông tin và sự liền mạch của những khả năng Vade đang có.
