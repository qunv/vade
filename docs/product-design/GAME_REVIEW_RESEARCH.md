# Máy bay giấy — nghiên cứu ý tưởng ôn từ bằng game bắn chữ

> Trạng thái: **đề xuất sản phẩm, đã có bản chơi trên web tại `/play`** · cập nhật 01/12/2026
> Phạm vi: đánh giá ý tưởng, persona, use case, user flow, information architecture, UI/UX và danh sách tính năng.
> Liên quan: [DESIGN.md](../../DESIGN.md) §10 xếp gamification vào nhóm "cần phạm vi riêng"; tài liệu này là phạm vi đó.
> Bản web mang tên **Vade Orbit**. Theo hướng thiết kế đã chọn, tàu địch tiến vào vùng ngắm, người chơi bắn bằng cách gõ đáp án và xem lại kết quả sau mỗi đợt. Các mô tả máy bay giấy và lề sổ bên dưới ghi lại ý tưởng ban đầu.
> Prototype minh hoạ cơ chế bắn từng chữ (dữ liệu mẫu, luật chấm và phím tắt khác §4 và §8.3): [prototypes/paper-plane.html](prototypes/paper-plane.html).

---

## 0. Tóm tắt

**Ý tưởng gốc:** máy bay bắn chướng ngại vật; mỗi chướng ngại vật là một từ đến hạn ôn theo FSRS; "bắn" là gõ chữ;
thư viện ít từ thì gợi ý thêm từ kho từ của Vade.

**Kết luận: nên làm**, như một *cách ôn* thay thế cho lật thẻ (không thay thế Study), với ba điều chỉnh bắt buộc:

1. **Chướng ngại vật hiện đề, người chơi gõ đáp án.** Đề là nghĩa tiếng Việt, câu có chỗ trống hoặc (sau này) âm
   thanh; đáp án là từ tiếng Anh. Nếu chướng ngại vật hiện chính từ cần gõ thì game chỉ còn là luyện gõ phím (kiểu
   ZType): không có truy hồi trí nhớ, và nếu kết quả đó đi vào FSRS thì lịch ôn sẽ sai.
2. **Có hợp đồng chấm điểm rõ ràng** (§4.3). Chỉ ghi review khi người chơi thực sự trả lời, không bao giờ tự chấm Easy,
   trôi qua vì hết giờ không bị tính là quên, và chỉ thẻ đến hạn `RECALL_TERM` hoặc `CLOZE` có đề hợp lệ mới được chấm.
3. **Từ gợi ý từ kho Vade không được đưa thẳng vào trận để "ôn".** Từ chưa học thì chưa có gì để ôn. Từ gợi ý đi qua
   bước *Nạp đạn* (xem nghĩa, chủ động lưu), và trong trận chỉ là luyện, không chấm điểm. "Lưu không phải là học."

**Rủi ro thị trường cần nhớ:** Quizlet từng có chế độ *Gravity* với cùng cơ chế (thiên thạch mang định nghĩa rơi xuống,
người học gõ thuật ngữ) và đã gỡ năm 2022. Lý do Quizlet đưa ra là chế độ này ít được dùng hơn các chế độ cốt lõi.
Vì vậy nên làm MVP nhỏ, chỉ ở frontend (các API cần dùng đều đã có), đo bằng số liệu, rồi mới đầu tư thêm.

| Tiêu chí | Đánh giá |
| --- | --- |
| Giá trị học tập | **Cao** nếu gõ đáp án từ đề (truy hồi chủ động, chấm khách quan). **Thấp** nếu gõ lại chữ đang hiện |
| Hợp kiến trúc hiện có | **Cao**: dùng lại `/v1/study/queue`, `/v1/reviews/:id/answer`, `/v1/practice/events`, `/v1/vocabulary/topics` |
| Chi phí MVP | **Vừa (M)**, chỉ frontend: logic thuần trong `src/core/game`, UI trong `src/ui/game` |
| Rủi ro | **Trung bình**: chất lượng chấm FSRS, độ bền của sự hứng thú, lệch bản sắc "Sổ học ấm áp" |

---

## 1. Vade đang có gì liên quan

| Thành phần | Hiện trạng | Ý nghĩa cho game |
| --- | --- | --- |
| Lịch ôn | FSRS chạy ở server, 4 mức Again/Hard/Good/Easy (`src/core/vocab/srs/scheduler.go`) | Game chỉ gửi mức nhớ; không tự tính lịch |
| Loại thẻ | `RECALL_MEANING` (thấy từ EN → nhớ nghĩa); `RECALL_TERM` (thấy nghĩa → nhớ từ EN), mở sau ≥3 lần ôn và ≥7 ngày; `CLOZE` (câu ngữ cảnh có chỗ trống), mở sau ≥5 lần ôn và ≥21 ngày, cần có ngữ cảnh (`src/core/vocab/adaptive/cards.go`) | `RECALL_TERM` và `CLOZE` khớp đúng việc "gõ từ EN". `RECALL_MEANING`, loại phổ biến nhất ở từ mới, thì không khớp |
| Hàng đợi | Thẻ đến hạn trước, sau đó thẻ mới trong giới hạn `NewCardsPerDay`; API mặc định trả 20 thẻ, tối đa 100 (`study_service.go`) | Lấy trực tiếp làm nguồn cho trận |
| Gửi review | `client_review_id` (idempotent), `schedule_version`, `reviewed_at`, `duration_ms`, `response_data` ≤16 KB; đi qua outbox (`frontend/src/core/study/review.ts`) | Ghi được `mode: "game"` vào `response_data` để đối chứng chất lượng về sau |
| Practice | Không chấm điểm, ghi `PracticeEvent` (domain `VOCABULARY`), nuôi màn Mistakes; đã có chế độ Typing trong Word Detail; so đáp án bằng `checkPracticeAnswer` (chuẩn hoá NFKC, khớp chính xác) | Từ không chấm điểm trong game ghi vào đây |
| Kho từ của Vade | Topic catalog: 8 chủ đề × 20 = **160 từ** đã biên tập, có dải tần suất (`topics.en-vi.v2.json`), có API lưu cả lô. Lexicon offline EN–VI từ Wiktionary dùng để *tra nghĩa*, không phải danh sách học. Expression từ Reading | Nguồn gợi ý khi thư viện ít từ. 160 từ đủ cho MVP nhưng mỏng nếu game thành kênh chính |
| Nguyên tắc thiết kế | Lưu ≠ học; Practice không được thành review âm thầm; không lộ đáp án qua IPA/âm thanh trước lúc trả lời; không gây áp lực bằng streak hay cảm giác tội lỗi; 44px, bàn phím, giảm chuyển động | Ràng buộc trực tiếp cho thiết kế game (§4, §8) |

---

## 2. Đánh giá ý tưởng

### 2.1. Điểm mạnh

- **Gõ đáp án là truy hồi chủ động (productive recall).** Việc này khó hơn lật thẻ rồi tự chấm, và là một "độ khó có
  ích" cho trí nhớ. Game có thể kiểm tra đáp án khớp chính xác khi người học điền hết các ô chữ.
- **Cơ chế chơi chính là hành động học.** Habgood & Ainsworth (2011) so sánh hai phiên bản một game toán. Ở phiên bản
  mà nội dung học nằm ngay trong cơ chế chơi (intrinsic integration), trẻ học được nhiều hơn khi chơi cùng thời lượng,
  và chơi lâu gấp khoảng 7 lần khi được tự chọn. Một nghiên cứu đăng ký trước năm 2022 (n=210) cũng cho kết quả học
  tốt hơn, và giải thích bằng sự chú ý. Ở đây "bắn" = "nhớ ra và gõ đúng từ", đúng tinh thần đó, khác với kiểu
  "trả lời câu hỏi xong được chơi 10 giây".
- **Làm việc ôn bớt nhàm** khi số thẻ đến hạn dồn lại, nỗi đau quen thuộc của mọi ứng dụng SRS.
- **Luyện chính tả.** Hiện review của Vade chưa kiểm tra chính tả; game bổ sung phần này.
- **Hợp người dùng hiện tại:** web và extension trên desktop, có bàn phím thật.

### 2.2. Rủi ro và cách xử lý

| # | Rủi ro | Mức | Xử lý |
| --- | --- | --- | --- |
| R1 | **Gõ lại chữ đang hiện = luyện gõ phím**, không truy hồi. Nếu ghi vào FSRS thì người học "thuộc" trong game nhưng quên ngoài đời | Nghiêm trọng | Chướng ngại vật chỉ hiện đề; đáp án ẩn (§4.1) |
| R2 | **Áp lực thời gian.** Trượt vì gõ chậm, không phải vì quên; Again làm giảm mạnh độ ổn định của thẻ. Vaughn, Hausman & Kornell (2016): cho 5, 10 hay 30 giây để truy hồi đều cho kết quả kiểm tra như nhau, còn 0 giây thì kém hơn. Cần đủ thời gian tối thiểu, không cần nhiều | Cao | Chế độ Ôn rơi chậm, cả bầu trời chậm thêm khi đang gõ; trôi qua thì không chấm (§4.2, §4.3) |
| R3 | **Lệch hướng thẻ.** Phần lớn thẻ của người mới là `RECALL_MEANING` (EN→VI). Gõ tiếng Việt có dấu bằng Telex/IME trong game hành động rất dễ sai và chậm | Cao | Game luôn hỏi theo hướng VI→EN; dùng `RECALL_MEANING` để luyện và ôn đúng chiều ở Study (§4.3) |
| R4 | **Từ gợi ý chưa học.** Bắn từ mình chưa từng gặp thì chắc chắn trượt, dễ nản; tự lưu thì vi phạm "lưu ≠ học" | Cao | Bước *Nạp đạn*: xem nghĩa → chủ động lưu → trong trận làm quen trước, nhớ lại sau, không chấm (§4.4, F4) |
| R5 | **Lệch bản sắc.** Game bắn súng màu neon, "hết mạng", "Game over" đi ngược tinh thần "Sổ học ấm áp, không áp lực" | Trung bình | Phong cách *máy bay giấy trên trang sổ*; chế độ Ôn không có mạng/thua; từ trượt được "dán lề" thành tab trên mép trang (§8.1) |
| R6 | **Sự hứng thú nhạt dần.** Quizlet Gravity bị gỡ vì ít dùng | Trung bình | Làm chế độ phụ, MVP nhỏ, có tiêu chí dừng đầu tư (§10) |
| R7 | **Mobile.** Bàn phím ảo che nửa màn hình; gợi ý từ của bàn phím có thể lộ đáp án; autocorrect tự sửa đáp án | Trung bình | MVP ưu tiên desktop; tắt autocorrect/autocomplete/spellcheck/autocapitalize; mobile làm ở giai đoạn sau |
| R8 | **Khả năng tiếp cận.** Chuyển động nhanh, chớp sáng, trình đọc màn hình không đọc được canvas | Trung bình | Chế độ tĩnh khi bật giảm chuyển động; dựng bằng DOM, có `aria-live` (§8.7) |
| R9 | **Thổi phồng kết quả.** Mỗi phím là một phát đạn và chữ sai nảy ra ngay, nên người chơi có thể thử lần lượt từng chữ cho tới khi đúng | Cao | Chấm theo số phát nảy; nảy phát thứ 3 thì hiện đáp án và chấm như quên (§4.3) |

### 2.3. Lựa chọn định vị

| Phương án | Mô tả | Đánh giá |
| --- | --- | --- |
| A. Chỉ luyện | Game không bao giờ chấm FSRS | An toàn nhưng không giải quyết được việc "ôn theo lịch"; người chơi game vẫn phải ôn lại bằng Study, thành làm hai lần |
| **B. Ôn có chấm + Luyện** | Chế độ Ôn chấm FSRS theo hợp đồng §4.3; chế độ Luyện không chấm | **Đề xuất.** Đúng ý tưởng gốc mà vẫn giữ lịch ôn trung thực |
| C. Thay Study bằng game | Game là cách ôn mặc định duy nhất | Không nên: loại người không thích game hoặc cần trợ năng, và đặt cược toàn bộ vào R6 |

---

## 3. Persona

Bốn persona dưới đây mở rộng persona trong [ux-foundation.md](ux-foundation.md) cho riêng bối cảnh game.

### P1 — Minh, người đọc tài liệu công việc (persona chính)

- **Bối cảnh:** làm văn phòng, đọc tài liệu và tin tức tiếng Anh hằng ngày; đã lưu khoảng 300 từ bằng Smart Capture.
- **Hành vi:** mở Vade vào giờ nghỉ trưa hoặc lúc chờ build, mỗi lần 5–10 phút, dùng laptop.
- **Nỗi đau:** thẻ đến hạn dồn lên 40–60; lật thẻ thấy nhàm nên bỏ vài ngày, rồi số thẻ càng dồn.
- **Cần từ game:** xử lý hết thẻ đến hạn mà bớt nhàm; trận ngắn, dừng lúc nào cũng được.
- **Thành công khi:** số thẻ đến hạn trở về 0 nhiều ngày hơn trong tuần.

### P2 — Thảo, sinh viên luyện IELTS

- **Bối cảnh:** cần từ vựng *chủ động* để viết và nói; bài thi trừ điểm lỗi chính tả.
- **Hành vi:** gõ phím nhanh, thích thử thách và phá kỷ lục của chính mình; chơi nhiều trận liền.
- **Nỗi đau:** nhận ra nghĩa khi đọc nhưng không viết ra được từ; hay sai chính tả từ dài.
- **Cần từ game:** luyện hướng nghĩa→từ, kiểm tra chính tả, có chế độ nhanh và khó.
- **Thành công khi:** tỉ lệ đúng ngay lần đầu tăng; lỗi chính tả giảm.

### P3 — Khoa, người mới với thư viện gần như trống

- **Bối cảnh:** vừa cài extension, mới lưu 0–10 từ.
- **Nỗi đau:** chưa có gì để ôn nên chưa thấy giá trị của Vade, dễ bỏ ứng dụng ngay tuần đầu.
- **Cần từ game:** một trải nghiệm vui ngay lần đầu, với từ hữu ích theo chủ đề mình quan tâm.
- **Thành công khi:** lưu được từ đầu tiên và quay lại vào ngày hôm sau.

### P4 — Hà, người cần trợ năng hoặc không thích game (persona ràng buộc)

- **Bối cảnh:** bật giảm chuyển động (hoặc dùng trình đọc màn hình); thấy game hành động gây căng thẳng.
- **Cần:** Study kiểu lật thẻ vẫn là đường chính và đầy đủ; nếu chơi thì có chế độ tĩnh, không giới hạn thời gian.
- **Hệ quả thiết kế:** game không bao giờ là con đường *duy nhất* để làm một việc.

> Người dùng nâng cao (Power Learner) quan tâm đến độ chính xác của lịch ôn: cần một tuỳ chọn "Tính trận Ôn vào lịch"
> và lời giải thích ngắn về cách game chấm điểm.

---

## 4. Thiết kế cốt lõi

### 4.1. Vòng chơi

```text
Đám mây giấy rơi xuống: ĐỀ ở trên, bên dưới là hàng ô chữ (mỗi chữ cái một ô)
      │  nhiều đám mây rơi nối đuôi, cùng tốc độ; luôn bắn đám ra trước (thấp nhất), không đổi mục tiêu
      ▼
Gõ một chữ cái = bắn một phát: chính chữ đó bay từ máy bay lên ô tiếp theo của đám mây ra trước
      │  cả bầu trời chậm lại khi người chơi đang gõ
      ├─ Chữ đúng ─► chữ rơi vào ô, gõ tiếp chữ sau
      ├─ Chữ sai ──► chữ nảy ra và rơi mất; đám mây vẫn rơi tiếp
      │                └─ nảy phát thứ 3 (hoặc bấm ↓ Chịu) ─► hiện đáp án, người chơi gõ chép nốt
      ├─ Đủ ô ─────► mây vỡ → hiện "từ + nghĩa" khoảng 0,9 giây → (tuỳ chọn) phát âm
      └─ Chạm đáy khi chưa gõ xong ─► bay lên dán vào tab của nó trên mép trang (tab trượt)
      ▼
Hết đợt (8 mục tiêu) → Lề sổ: xem và gõ lại các từ trượt → gửi kết quả → điểm dừng
```

**Đề theo loại thẻ** (không bao giờ hiện từ đáp án, IPA hay âm thanh trước khi trả lời, đúng quy tắc của
`buildReviewPresentation`):

| Nguồn | Đề hiện trên chướng ngại vật | Đáp án |
| --- | --- | --- |
| `RECALL_TERM` | Nghĩa (ưu tiên `custom_meaning`) + từ loại + hàng ô trống | Từ EN |
| `CLOZE` | Câu ngữ cảnh có chỗ trống (chướng ngại vật dạng "băng rôn" rộng) + hàng ô trống | Từ EN |
| `RECALL_MEANING` | Nghĩa + từ loại + hàng ô, **ô đầu hiện sẵn chữ cái đầu** (mờ) | Từ EN |
| Từ không chấm | Như trên; thẻ "làm quen" hiện cả EN và VI, các ô hiện sẵn chữ mờ để gõ chép | Từ EN |

Hàng ô cho biết số chữ cái của đáp án. Cơ chế bắn từng chữ cần có ô để chữ rơi vào, và số ô cũng giúp người chơi không
gõ nhầm sang một từ cùng nghĩa nhưng khác độ dài (§4.5).

Nếu từ chỉ có định nghĩa tiếng Anh (`meaning_language = en`, từ không có trong lexicon offline) thì đề là định nghĩa
tiếng Anh. Trước khi xếp một mục tiêu có chấm, kiểm tra đề có nghĩa hoặc ngữ cảnh thực và không chứa đáp án.

Với `CLOZE`, phải tìm được từ hoặc cụm từ đích trong câu gốc và che **mọi** lần xuất hiện, kể cả khác hoa thường.
Ví dụ, “People change when circumstances change” thành “People ______ when circumstances ______”.
Nếu câu chỉ có dạng biến đổi chưa hỗ trợ, còn lộ đáp án, hoặc che xong không còn ngữ cảnh, bỏ thẻ khỏi trận và giữ cho Study.
Hàm `clozePrompt` của Study hiện chỉ thay lần khớp đầu và có phương án dự phòng khi không khớp. Game phải kiểm tra câu gốc trước khi chấm.

### 4.2. Nhịp độ và độ khó

| Thông số | Chế độ Ôn (có chấm) | Chế độ Luyện (không chấm) |
| --- | --- | --- |
| Số mục tiêu trên màn hình | tối đa 3, rơi nối đuôi, cách nhau ít nhất 5 giây | tối đa 4, cách nhau ít nhất 2,5 giây |
| Thời gian rơi từ trên xuống | khoảng 22 giây | khoảng 11 giây, điều chỉnh theo tỉ lệ đúng gần đây (nhắm 80–90% đúng) |
| Khi đang gõ (trong 2,5 giây kể từ phím gần nhất) | cả bầu trời chậm còn 35% tốc độ | chậm còn 60% |
| Kiểm tra đáp án | từng phím: chữ đúng rơi vào ô, chữ sai nảy ra | như chế độ Ôn |
| Chọn mục tiêu | luôn là đám mây ra trước; không có Tab hay bấm chuột để đổi | như chế độ Ôn |

Mọi đám mây rơi **cùng một tốc độ**, nên đám ra sau không bao giờ vượt đám ra trước: thứ tự bắn, thứ tự trên màn hình và
thứ tự chạm đáy luôn trùng nhau. Đám mây mới chỉ xuất hiện khi đám trước đã vào hẳn màn hình, nên các đám không chồng lên
nhau kể cả khi bầu trời đang chậm lại. Vì tốc độ không phụ thuộc độ dài từ, thời gian rơi phải đủ cho từ dài nhất trong trận.
| Mạng / thua | không có; đợt kết thúc khi xử lý hết mục tiêu | tuỳ chọn "Thử thách": 3 lớp khiên giấy |
| Điểm | điểm + chuỗi đúng liên tiếp, chỉ để vui | kỷ lục cá nhân theo chế độ và chủ đề |

Một đợt có **8 mục tiêu** (khoảng 2–3 phút). Game yêu cầu hàng đợi với `limit=30` và giới hạn phiên Ôn ở 30 mục tiêu để phiên ngắn. Đợt cuối có thể ít hơn 8 mục tiêu. Sau mỗi đợt người chơi có thể dừng.

### 4.3. Hợp đồng chấm điểm FSRS (chế độ Ôn)

Mỗi phím là một phát đạn, nên kết quả được chấm theo **số phát nảy** (chữ gõ sai) trước khi gõ xong từ:

Chỉ chấm thẻ đến hạn `RECALL_TERM` và `CLOZE` có đề hợp lệ (§4.1). Khi bộ gõ can thiệp, giữ thẻ đến hạn theo §4.5.

| Diễn biến trên thẻ đủ điều kiện | Kết quả |
| --- | --- |
| Gõ hết, không nảy và không xin gợi ý | Good |
| Gõ hết, nảy đúng 1 phát và không xin gợi ý | Lề sổ hiện chữ gõ nhầm và đáp án để người chơi xác nhận. Gõ nhầm phím → Hard. Nhớ nhầm từ → Again. Bỏ qua → giữ thẻ đến hạn |
| Gõ hết sau 2 phát nảy hoặc đã xin gợi ý | Hard |
| Nảy phát thứ 3 hoặc bấm ↓ Chịu | Again. Phần gõ chép sau khi hiện đáp án chỉ để luyện |
| Chạm đáy khi chưa xong | Giữ thẻ đến hạn |

Ngưỡng 3 phát chặn việc thử lần lượt từng chữ cho tới khi trúng (R9): người chơi chỉ còn 2 lần đoán sai cho cả từ, và
từ phát thứ 3 trở đi mọi phím chỉ là gõ chép. Phím cách hoặc gạch nối gõ thừa không bị tính là nảy.

Game đã cho sẵn nghĩa và chữ đầu của thẻ `RECALL_MEANING`. Gõ được từ chưa kiểm tra khả năng tự nhớ nghĩa khi nhìn từ tiếng Anh. Mọi lượt chơi loại thẻ này đều là luyện. Người chơi ôn đúng chiều ở Study sau trận.

Các quy tắc đi kèm:

- **Thẻ mới (`is_new`) trong hàng đợi Study** có thể vào lịch ôn ngay trong Orbit. Sau bước làm quen và luyện gõ, màn kết quả đưa từ tiếng Anh để người học thử nhớ nghĩa, xem nghĩa rồi tự chọn Again hoặc Good. Kết quả gõ vẫn chỉ là luyện; chỉ lựa chọn nhớ nghĩa đã được lưu mới bắt đầu lịch ôn của thẻ `RECALL_MEANING`. Hàng đợi Study áp dụng giới hạn `NewCardsPerDay`.
- **Gửi kết quả theo đợt.** Kết quả được giữ trong bộ nhớ và session storage cho đến màn Lề sổ, rồi mới đẩy vào review
  outbox hiện có. Mỗi kết quả có `client_review_id` và `reviewed_at` lấy tại thời điểm trả lời, `duration_ms` tính từ
  lúc khoá mục tiêu đến lúc bắn, và
  `response_data = { mode: "game", game: "paper-plane", v: 2, keys, misses, hint_level, outcome, auto_rating, override }`
  (`keys` là chuỗi phím đã gõ, `misses` là danh sách phát nảy kèm vị trí).
- Người chơi có thể chọn “Mình đoán mò” trên thẻ đủ điều kiện chấm để ghi Again. Với một phát nảy chưa xác nhận, bỏ trống `auto_rating` và giữ thẻ ngoài outbox. Game không tự chấm Easy.
- **Xung đột** (`schedule_version` đã đổi vì thẻ được ôn ở thiết bị khác): outbox xử lý theo hợp đồng hiện có; màn tổng kết
  ghi nhẹ "1 thẻ đã được ôn ở thiết bị khác".
- Ngưỡng "nảy 2 phát → Hard" và "nảy phát thứ 3 → hiện đáp án" là **tham số cần kiểm chứng** bằng chỉ số đối chứng chất
  lượng (§10). Nếu thẻ ôn bằng game bị quên nhiều hơn ở lần ôn sau thì hạ xuống: nảy 2 phát → hiện đáp án.

### 4.4. Xếp trận (wave composer)

Thứ tự lấy từ cho một đợt 8 mục tiêu:

| Ưu tiên | Nguồn | Chấm FSRS |
| --- | --- | --- |
| 1 | Thẻ đến hạn `RECALL_TERM`, `CLOZE` có đề hợp lệ | Có |
| 2 | Thẻ đến hạn `RECALL_MEANING` | Không; ôn đúng chiều ở Study |
| 3 | Thẻ từ mới còn trong hạn mức của hàng đợi Study | Có sau khi tự đánh giá nhớ nghĩa và lưu đợt |
| 4 | Từ trong thư viện chưa đến hạn, hoặc từ mới ngoài hàng đợi Study | Không; với từ mới vẫn có lượt làm quen |
| 5 | Kho từ Vade (topic catalog), chỉ sau bước *Nạp đạn* | Không |

- **"Ít từ"** nghĩa là nguồn 1 và 2 cộng lại không đủ 8. Khi đó lấy thêm từ nguồn 3 và 4. Nếu vẫn thiếu thì mở màn
  *Nạp đạn* và gợi ý 5 từ chưa lưu từ một chủ đề, ưu tiên dải tần suất `common`.
- Màn đầu đếm riêng thẻ ôn và thẻ từ mới có thể đưa vào lịch, đồng thời cho mở Study.
- Các mục tiêu có chấm được rải xen kẽ, không để ra cùng lúc. Từ bị trượt quay lại ở Lề sổ, không quay lại trong trận
  để chấm lần nữa.
- Từ làm quen từ hàng đợi, thư viện hoặc kho từ xuất hiện hai lần: lần đầu hiện cả EN và VI để gõ chép (ghi nhớ ban đầu), lần sau chỉ hiện
  nghĩa và hàng ô (ô đầu hiện sẵn chữ cái đầu) để nhớ lại.
- Khi người chơi thử nhớ một từ luyện và có kết quả đúng/sai, ghi `PracticeEvent` với domain `VOCABULARY`, activity
  `game_paper_plane` và cùng khoá với Word Detail: `target_key = "recall:" + word.trim().toLocaleLowerCase()`.
  Khi đọc Mistakes, tạo khoá từ chữ tiếng Anh theo cùng quy tắc để ghép lỗi với từ trong thư viện hoặc topic.
  Từ topic giữ nguyên khoá sau khi lưu. Bỏ qua lượt chép mẫu, lượt trôi qua và lượt nảy một phát chưa xác nhận và lượt bị bộ gõ can thiệp.

### 4.5. So khớp đáp án

- So **từng phím** với chữ cái tiếp theo của đáp án, không phân biệt hoa thường, chuẩn hoá NFKC như `normalizePracticeAnswer`.
- Ô nhập chỉ chứa các chữ đã rơi vào ô; chữ sai không bao giờ nằm lại trong ô nhập, nên không cần Backspace hay Enter.
- Cụm từ: khoảng trắng, gạch nối và dấu nháy là dấu ngăn. Gõ một trong các dấu này đúng chỗ có dấu ngăn thì đi tiếp; gõ
  thẳng chữ cái sau dấu ngăn cũng được (`well-known` gõ `wellknown` hay `well known` đều đúng). Gõ dấu ngăn ở chỗ khác
  thì bỏ qua, không tính là nảy.
- **Từ khác cùng nghĩa:** gõ từng chữ thì không thể gõ trọn một từ khác để so. Hàng ô cho biết độ dài đáp án nên trường hợp
  này hiếm; nếu xảy ra thì người chơi nảy và thấy đáp án ở Lề sổ. Giai đoạn sau có thể chấp nhận các từ đồng nghĩa đã duyệt.
- Ô nhập là `<input>` thật. Chữ đi vào qua sự kiện `beforeinput`, nên bàn phím thật, bộ gõ (IME) và bàn phím ảo cùng một
  đường; trong lúc bộ gõ đang ghép chữ thì chờ `compositionend` rồi mới bắn.
- **Bộ gõ tiếng Việt (Telex/VNI) đang bật** là trường hợp thường gặp với người dùng Vade. Bộ gõ đổi phím trước khi game nhận
  (gõ `dead` thành `đea`): hoặc qua sự kiện ghép chữ (macOS, Linux, bàn phím ảo), hoặc bằng cách gửi Backspace rồi gõ lại chữ
  đã đổi (Unikey, EVKey trên Windows). Nếu tính các phím đó là nảy thì từ người học đã nhớ sẽ bị chấm Again. Quy tắc:
  - Dấu hiệu bộ gõ: một chữ ngoài bảng ASCII (đ, â, é…) không khớp đáp án, hoặc sự kiện ghép chữ (`compositionstart`).
  - Đám mây đang gõ khi gặp dấu hiệu đó **không được chấm FSRS** (như trôi qua: thẻ vẫn đến hạn, Lề sổ ghi "Không tính: bộ gõ
    tiếng Việt đang bật", không có lựa chọn sửa điểm). Người chơi vẫn gõ cho xong. Chữ của bộ gõ không tính là nảy, nhưng vì
    đám mây không được chấm nên việc bỏ qua chữ sai không thành đoán miễn phí.
  - Sau khi đã phát hiện bộ gõ, trong 150ms sau một lần xoá (bộ gõ sắp gõ lại chữ) chữ sai cũng không tính. Với bàn phím EN,
    Backspace không có tác dụng gì, để không ai có thể "xoá rồi đoán lại" mà không bị tính nảy.
  - Hiện ngay một dòng nhắc "Bộ gõ tiếng Việt đang bật. Chuyển bàn phím sang EN để chơi"; dòng nhắc tự ẩn sau vài phím `a–z`
    gõ đúng liên tiếp.

---

## 5. Use case

| ID | Tên | Tác nhân | Kích hoạt | Điều kiện | Luồng chính | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| UC1 | Ôn thẻ đến hạn bằng game | P1, P2 | Today → "Ôn bằng Máy bay giấy" | Đã đăng nhập, có ≥8 thẻ đến hạn phù hợp | Briefing → chơi các đợt → Lề sổ → gửi kết quả | Thẻ đã chấm có lịch mới; thẻ không chấm vẫn đến hạn |
| UC2 | Ít thẻ đến hạn | P1 | Như UC1 | Nguồn 1 < 8 | Briefing ghi rõ "3 thẻ đến hạn + 5 từ luyện thêm" → chơi | Tối đa 3 thẻ được chấm |
| UC3 | Thư viện trống hoặc ít | P3 | Today (trạng thái rỗng) hoặc Briefing | Không đủ từ cho một đợt | Nạp đạn → chọn chủ đề → xem 5 từ → "Lưu 5 từ và cất cánh" → chơi (làm quen rồi nhớ lại) → "Bắt đầu học 5 từ này" | Từ được lưu vào thư viện ở trạng thái New; không có review FSRS nào |
| UC4 | Luyện theo bộ lọc thư viện | P2 | Library (đã lọc) → "Luyện bằng game" | ≥1 từ | Chế độ Luyện với danh sách đang lọc | Ghi PracticeEvent; lịch không đổi |
| UC5 | Luyện lại từ hay sai | P2 | Mistakes → "Luyện bằng game" | Có lỗi ở domain VOCABULARY | Chế độ Luyện | Cập nhật Mistakes |
| UC6 | Tạm dừng hoặc thoát giữa trận | Tất cả | Esc, chuyển tab, đóng | Đang chơi | Tự tạm dừng khi tab mất focus; thoát thì hỏi "Gửi kết quả 5 từ đã trả lời?" | Kết quả đã trả lời được gửi (mặc định) hoặc bỏ |
| UC7 | Mất mạng giữa trận | Tất cả | Offline | Đang chơi | Vẫn chơi được với hàng đợi đã tải; kết quả nằm trong outbox | Ghi "Đang chờ đồng bộ"; không báo lịch ôn mới khi chưa có phản hồi server |
| UC8 | Xung đột thiết bị | P1 | Server trả 409 | Thẻ đã được ôn ở nơi khác | Outbox xử lý theo hợp đồng hiện có | Tổng kết ghi nhẹ, không báo thành công giả |
| UC9 | Chơi khi bật giảm chuyển động | P4 | Hệ điều hành bật reduce motion | — | Chế độ tĩnh: mục tiêu xếp chồng, không rơi, không giới hạn thời gian | Cùng hợp đồng chấm điểm |
| UC10 | Lật nốt thẻ chưa kết luận | P1 | Tổng kết → "Lật 3 thẻ" | Còn thẻ đến hạn từ trận chưa được chấm | Mở Study chỉ với các thẻ đó | Hoàn tất các thẻ đã chọn |

Ngoài phạm vi: mở game từ thông báo (thông báo vẫn mở đúng thẻ trong Study), chơi trong popup extension (popup chỉ để
lưu từ nhanh).

---

## 6. User flow

### F1 — Lối vào từ Today

```text
Today
 └─ Khối "Việc học tiếp theo": 24 thẻ đến lúc ôn
      ├─ [ Ôn ngay → ]                 CTA chính, theo "Cách ôn mặc định" trong Settings
      └─ Ôn bằng Máy bay giấy          liên kết phụ (đổi vai trò với CTA chính nếu người dùng chọn game làm mặc định)
```

Quy tắc: Today vẫn chỉ có **một** CTA chính. Game là lựa chọn phụ trong cùng khối, không thêm thẻ tính năng mới.

### F2 — Briefing (trước khi cất cánh)

```text
/play?mode=review&source=today
 ├─ Đủ từ ─────► "Đợt 1/3 · 8 từ · 6 có tính vào lịch ôn"  [ Cất cánh ]   (Enter)
 ├─ Thiếu ─────► "3 thẻ đến hạn + 5 từ luyện thêm từ thư viện"  [ Cất cánh ]
 └─ Rất thiếu ─► "Thư viện của bạn còn ít từ"  [ Nạp đạn từ kho Vade ]  ·  Lật thẻ thay vì chơi
```

### F3 — Trong trận

```text
[Cất cánh] → các đám mây rơi nối đuôi → gõ từng chữ vào đám ra trước (mỗi chữ một phát)
                ▲                          │
                │        ┌─────────────────┼──────────────────────┐
                │    Đủ ô đúng        Chữ sai: nảy        Nảy phát 3 / Chịu / chạm đáy
                │  vỡ + từ/nghĩa   mây rơi tiếp, gõ lại   hiện đáp án → chép nốt → dán tab
                └────────┴─────────────────┴──────────────────────┘
Hết 8 mục tiêu → [Lề sổ] → [Điểm dừng: Bay tiếp · Kết thúc]
Esc → [Tạm dừng: Tiếp tục · Cài đặt nhanh · Kết thúc trận]
```

### F4 — Nạp đạn (thư viện ít từ)

```text
Nạp đạn
 ├─ Chọn chủ đề (8 chủ đề, hiện "đã lưu 3/20")
 ├─ 5 thẻ từ: từ · từ loại · nghĩa · (ví dụ nếu có); bỏ chọn được từng từ
 ├─ [ Lưu 5 từ vào thư viện và cất cánh ]   gọi API lưu theo chủ đề
 │     → từ vào thư viện ở trạng thái New
 └─ Chỉ chơi, không lưu                      chơi thử, ghi PracticeEvent theo khoá recall của từ
      ▼
Trận Luyện: mỗi từ ra 2 lần (làm quen EN+VI → nhớ lại VI→EN)
      ▼
Tổng kết: "Bạn vừa làm quen 5 từ." [ Bắt đầu học 5 từ này ] → Study (thẻ New, trong giới hạn hằng ngày)
```

### F5 — Lề sổ và tổng kết

```text
Lề sổ (sau mỗi đợt)
 ├─ Từ trượt: hiện đáp án + nghĩa + phát âm; gõ lại 1 lần (không chấm, sửa sai ngay)
 ├─ Từ đúng: danh sách gọn; mỗi dòng có "Mình đoán mò"
 ├─ Nảy 1 phát, không xin gợi ý: xác nhận gõ nhầm, nhớ nhầm hoặc bỏ qua
 └─ [ Lưu kết quả và bay tiếp ]  → đẩy kết quả vào outbox
Tổng kết phiên
 ├─ "18 từ được củng cố · 3 từ cần xem lại · 3 thẻ cần lật"
 ├─ "Các từ này sẽ quay lại trong 2–9 ngày"   (lấy từ phản hồi server)
 ├─ [ Lật 3 thẻ ] (nếu có)   ·   Về Today
 └─ Kỷ lục cá nhân (phụ)
```

### F6 — Trạng thái của một mục tiêu

```text
spawned → queued (chờ tới lượt) → locked (đám ra trước) → typing ─┬─ đủ ô, 0 phát nảy ───────────► correct  → graded(Good) | practice
   (mỗi phím: chữ vào ô                                           ├─ đủ ô, 1 phát nảy ───────────► slip     → xác nhận theo §4.3
    hoặc nảy)                                                     ├─ đủ ô, 2 phát nảy / có gợi ý ► assisted → graded(Hard)
                                                                  ├─ nảy phát 3 / Chịu ──────────► revealed → graded(Again | none*) → copying → done
                                                                  └─ chạm đáy khi chưa xong ─────► escaped  → none
(Chỉ ghi rating cho thẻ đủ điều kiện theo §4.3. Mục tiêu luyện ghi PracticeEvent theo §4.4.)
```

---

## 7. Information architecture

### 7.1. Vị trí trong sitemap

Game là **chế độ tập trung** giống Study: không có mục trên thanh điều hướng, không có sidebar.

```text
Vade
├── Today
│   └── Việc học tiếp theo
│       ├── Ôn ngay                    → /review   (hoặc /play nếu chọn game làm mặc định)
│       └── Ôn bằng Máy bay giấy       → /play?mode=review&source=today
├── Library
│   └── (danh sách đã lọc) · Luyện bằng game → /play?mode=practice&source=library&<bộ lọc>
├── Mistakes
│   └── Luyện bằng game                → /play?mode=practice&source=mistakes
├── Settings
│   └── Học tập
│       ├── Cách ôn mặc định: Lật thẻ | Máy bay giấy
│       ├── Tính trận Ôn vào lịch ôn (bật mặc định, có giải thích)
│       ├── Tốc độ trận Luyện: Chậm | Vừa | Nhanh
│       └── Âm thanh hiệu ứng (tắt mặc định) · phát âm sau khi bắn trúng (theo AutoPlayPronunciation)
├── Study (/review)                    focus mode, giữ nguyên
│   └── Tổng kết → "Chơi thêm bằng Máy bay giấy" (phụ)
└── Máy bay giấy (/play)               focus mode, mới, tải khi cần (lazy)
    ├── Briefing
    ├── Nạp đạn
    ├── Trận (HUD · sân chơi · ô nhập)
    ├── Tạm dừng
    ├── Lề sổ (sau mỗi đợt)
    ├── Điểm dừng
    └── Tổng kết phiên
```

Extension: popup không có game. "Ôn ngay" trong popup vẫn mở Study; game chạy trên web app (route `/play`).

### 7.2. Danh sách màn hình

| Màn | Câu hỏi của người dùng | Phải có | Không được có |
| --- | --- | --- | --- |
| Briefing | "Trận này gồm gì, có tính vào lịch không?" | Số từ, số từ có chấm, chế độ, CTA Cất cánh, đường quay về lật thẻ | Số liệu FSRS, nhiều CTA ngang nhau |
| Nạp đạn | "Học thêm từ nào?" | Chủ đề, 5 từ kèm nghĩa, CTA lưu ghi rõ số từ, "Chỉ chơi" | Tự lưu khi người dùng chưa bấm |
| Trận | "Mục tiêu nào, đáp án là gì?" | Mục tiêu đang khoá nổi bật, ô nhập lớn, tiến độ đợt, nút tạm dừng | Thanh điều hướng, cài đặt, lịch ôn từng thẻ |
| Lề sổ | "Mình sai gì, sửa thế nào?" | Đáp án, nghĩa, gõ lại, xác nhận đáp án gần đúng | Ngôn ngữ chê trách |
| Tổng kết | "Xong chưa, tiếp theo làm gì?" | Số từ củng cố, thời điểm quay lại, thẻ cần lật | Bảng xếp hạng, streak gây áp lực |

### 7.3. Mô hình dữ liệu phía client

```ts
// src/core/game/types.ts (đề xuất)
type GameSource = "due" | "library" | "library-new" | "bank";
type PromptKind = "meaning" | "cloze" | "intro";       // giai đoạn sau: "audio"
type Grading = "fsrs-full" | "practice";

interface GameItem {
  id: string;                    // khoá cục bộ
  source: GameSource;
  cardId?: string;               // khi chấm FSRS
  cardType?: "RECALL_MEANING" | "RECALL_TERM" | "CLOZE";
  scheduleVersion?: number;
  userVocabularyId?: string;
  topicEntryId?: string;         // kho Vade, chưa lưu
  prompt: string;
  promptKind: PromptKind;
  partOfSpeech?: string;
  answers: string[];             // [chính, các biến thể chấp nhận]
  givenLetters: number;          // số chữ cái hiện sẵn trong ô (RECALL_MEANING: 1)
  grading: Grading;
}

interface GameResult {
  itemId: string;
  // slip = nảy đúng 1 phát; assisted = nảy 2 phát hoặc có xin thêm chữ cái; revealed = nảy phát thứ 3 hoặc Chịu
  outcome: "correct" | "slip" | "assisted" | "revealed" | "escaped";
  misses: { at: number; key: string }[];   // các phát nảy: vị trí chữ cái và phím đã gõ
  hintLevel: number;             // số chữ cái xin thêm bằng ↑, từ 0 tới (số chữ cái - 1)
  keys: string;                  // mọi phím đã gõ vào mục tiêu, theo thứ tự
  durationMs: number;
  answeredAt: string;            // làm reviewed_at
  clientReviewId?: string;       // tạo lúc trả lời
  autoRating?: 1 | 2 | 3;        // không bao giờ 4
  override?: "guessed" | "typo" | "wrong-word";
}
```

Logic thuần (xếp trận, chấm điểm, so khớp đáp án, state machine của mục tiêu) đặt ở `src/core/game`, test bằng
Vitest, không phụ thuộc React hay `chrome.*`, đúng quy tắc lớp trong `frontend/README.md`.

### 7.4. Route

- `#/play?mode=review|practice&source=today|library|mistakes|topic[&topic=work][&<bộ lọc library>]`
- Back từ `/play` về đúng nơi đã mở game; Library giữ nguyên truy vấn, bộ lọc và vị trí cuộn.
- Phiên đang chơi dở được giữ trong session storage. Mở lại `/play` thì hỏi "Tiếp tục đợt 2?".

---

## 8. UI/UX

### 8.1. Phong cách: máy bay giấy trên trang sổ

Đây là thiết kế riêng, giữ bản sắc *Warm Study Notebook*, không mô phỏng một game có sẵn nào.

| Yếu tố | Thể hiện |
| --- | --- |
| Nền | Giấy ngà `--color-page` với dòng kẻ sổ trôi chậm (parallax nhẹ). Dark mode: nền than ấm, nét như phấn |
| Máy bay | Máy bay giấy nét mực, ở giữa cạnh dưới, xoay mũi về mục tiêu đang khoá |
| Mục tiêu | Đám mây giấy: đề ở trên (chữ Be Vietnam Pro ≥18px), bên dưới là hàng ô chữ; `CLOZE` dùng băng rôn rộng |
| Mục tiêu đang khoá | Gạch chân kiểu bút dạ quang + khung ngắm; viền đậm (không chỉ đổi màu); ô tiếp theo viền màu nhấn |
| Đạn | **Chính chữ cái vừa gõ**, bay từ mũi máy bay lên ô của nó. Đúng: chữ rơi vào ô. Sai: chữ (màu báo lỗi) chạm ô, nảy ra và rơi mất |
| Trúng | Đủ ô thì đám mây vò lại, hiện con dấu "resilient ✓ kiên cường" khoảng 0,9 giây |
| Tiến độ đợt | Một hàng **tab sổ tay** đứng trên đường kẻ lề đỏ ở mép trên trang, mỗi tab là một mục tiêu theo thứ tự. Tab của mục tiêu đang bắn cao hơn và viền nhấn; trúng thì tô mực (dùng gợi ý hoặc nảy 2 phát: tô nửa) |
| Trượt hoặc trôi qua | Đám mây thu nhỏ, bay lên dán vào đúng tab của nó; tab thành nét đứt màu cảnh báo nhẹ. Không nổ, không màu báo động. Sau đợt, các tab này là danh sách ở màn Lề sổ |
| Đúng/sai | Dùng token success/error kèm icon và chữ; không dùng màu nhóm môn học để báo đúng sai |

### 8.2. Bố cục desktop (≥1024px, vùng chơi tối đa khoảng 760px như Study)

```text
┌──────────────────────────────────────────────────────────────┐
│ ← Thoát   Ôn · tính vào lịch   Đợt 1/3 · 3/8   1 240 · ×4  ⏸ │  HUD
├──────────────────────────────────────────────────────────────┤
│  ▆▆ ▆▆ ┆▒┆ ▕▔▔▏ ▁▁ ▁▁ ▁▁ ▁▁                                    │  tab sổ tay: trúng · trúng · trượt · đang bắn · chờ
│══════════════════════════════════════════════════════════════│  đường kẻ lề đỏ
│      ( hạn chót · danh từ )                                  │  ← đám ra sau: chờ tới lượt
│      ( [ ][ ][ ][ ][ ][ ][ ][ ] )                            │
│                 .-~~~-.  .-~~-.                              │
│              ( kiên cường · tính từ )                        │  ← đám ra trước, đang khoá
│              ( [r][e][s][i][ ][ ][ ][ ][ ] )                 │     ô tiếp theo viền nhấn
│                          l                                   │  ← chữ vừa gõ đang bay lên
│                     x ↘                                      │  ← chữ sai nảy ra, rơi mất
│                          i                                   │
│                          ▲                                   │
│                         /_\   máy bay giấy                   │
├──────────────────────────────────────────────────────────────┤
│  ›  resi▍                                   ↑ gợi ý  ↓ chịu  │  ô nhập lớn (chỉ chứa chữ đúng)
└──────────────────────────────────────────────────────────────┘
```

### 8.3. Bàn phím và thao tác

| Phím | Tác dụng | Ghi chú |
| --- | --- | --- |
| Chữ cái | Bắn một phát (chữ đó là viên đạn) | Đặt focus ở ô nhập khi bắt đầu hoặc tiếp tục trận; bỏ qua khi bộ gõ đang ghép chữ |
| Khoảng trắng, `-`, `'` | Đi qua dấu ngăn trong cụm từ | Gõ ở chỗ khác thì bỏ qua, không tính là nảy |
| ↑ | Hiện thêm 1 chữ cái (mờ) trong ô | Chấm tối đa Hard; không bao giờ hiện chữ cuối |
| ↓ | Chịu, xem đáp án | Như nảy phát thứ 3 |
| Esc | Tạm dừng | Tự tạm dừng khi tab hoặc cửa sổ mất focus |
| Tab / Shift+Tab | Di chuyển focus | Tới được nút tạm dừng, thoát và ô nhập. Enter trên nút kích hoạt nút đó |
| Enter, Backspace trong ô nhập | Không dùng | Chữ sai không ở lại ô nhập nên không có gì để xoá; mục tiêu luôn là đám mây ra trước |

Không dùng phím tắt chữ cái của Study (Space/H/P/1–4) trong trận vì xung đột với việc gõ đáp án. Ở Lề sổ và Tổng kết
thì dùng lại được.

### 8.4. Phản hồi và nhịp

- Trúng: phản hồi trong ≤100ms; con dấu từ và nghĩa khoảng 0,9 giây. Phát âm sau khi trúng nếu bật
  `AutoPlayPronunciation` (lúc này không còn lộ đáp án).
- Mỗi phím: chữ bay tới ô trong khoảng 0,1 giây; chữ sai nảy ra trong khoảng 0,4 giây, đám mây rung nhẹ.
- Nảy phát thứ 3: hiện đáp án trên đám mây, người chơi gõ chép nốt; không cho mục tiêu mới xuất hiện trong 1,2–1,5 giây.
- Không hiện "ôn lại sau N ngày" từng thẻ trong trận vì làm đứt mạch chơi; thông tin này để ở Tổng kết.
- Âm thanh hiệu ứng tắt mặc định, bật trong cài đặt nhanh.

### 8.5. Động lực, không áp lực

- **Nên có:** điểm và chuỗi đúng liên tiếp; kỷ lục cá nhân; câu tổng kết dựa trên việc học ("18 từ được củng cố").
- **Không nên có:** bảng xếp hạng, tim hoặc mạng ở chế độ Ôn, phạt vì nghỉ chơi, thông báo kiểu "Bạn sắp mất chuỗi!".
- Thua chỉ có ở tuỳ chọn "Thử thách" của chế độ Luyện, và câu chữ vẫn nhẹ nhàng: "Trang sổ đầy rồi, bay lại nhé?".

### 8.6. Câu chữ mẫu (thêm vào cả `en` và `vi`)

| Vị trí | VI | EN |
| --- | --- | --- |
| CTA bắt đầu | Cất cánh | Take off |
| Briefing | 8 từ · 6 từ tính vào lịch ôn | 8 words · 6 count toward your schedule |
| Thiếu từ | Thư viện của bạn còn ít từ. Nạp thêm từ kho Vade? | Your library is small. Add words from Vade's collection? |
| CTA Nạp đạn | Lưu 5 từ vào thư viện và cất cánh | Save 5 words and take off |
| Hết đợt | Qua tầng mây 1 | Cloud layer 1 cleared |
| Lề sổ | Dán lề: 2 từ cần xem lại | In the margin: 2 words to revisit |
| Sửa điểm | Mình đoán mò · Mình chỉ gõ nhầm · Mình nhớ nhầm từ · Bỏ qua | I guessed · Just a typo · I recalled a different word · Skip |
| Tổng kết | 18 từ được củng cố. Chúng sẽ quay lại trong 2–9 ngày. | 18 words strengthened. They'll be back in 2–9 days. |
| Thẻ chưa kết luận | 3 từ nên lật thẻ để chắc chắn | 3 words are worth a quick flip |

### 8.7. Khả năng tiếp cận

- **Giảm chuyển động** (theo hệ điều hành hoặc cài đặt): *chế độ tĩnh*. Mục tiêu xếp thành một cột từ dưới lên theo thứ
  tự (đám cần bắn trước nằm gần máy bay nhất), không rơi, không giới hạn thời gian, không parallax; hợp đồng chấm điểm giữ
  nguyên.
- **Trình đọc màn hình:** đề, ô chữ, điểm và các điều khiển nằm trong DOM. Phong cảnh vẽ trên canvas trang trí có `aria-hidden`. Có `aria-live="polite"` thông báo mục tiêu đang khoá
  ("Mục tiêu: kiên cường, tính từ, 9 chữ cái") và mỗi phát nảy ("Chữ x chưa đúng, còn 2 phát trước khi hiện đáp án").
  Chữ đúng không đọc riêng: ô nhập chứa các chữ đã đúng nên trình đọc màn hình đọc theo khi gõ.
- Không có gì chớp quá 3 lần mỗi giây (WCAG 2.3.1). Đúng/sai không chỉ thể hiện bằng màu.
- Zoom 200% vẫn chơi được: sân chơi co theo chiều cao, ô nhập không bị che. Mọi nút ≥44px.

### 8.8. Mobile (giai đoạn 2)

- Sân chơi nằm phía trên bàn phím ảo (dùng `visualViewport`); tối đa 2 mục tiêu cùng lúc.
- Ô nhập đặt `autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"`.
- Bàn phím ảo thường không gửi `keydown` đúng phím, nên chữ đi vào qua `beforeinput` (§4.5). Cần kiểm thử bàn phím tự sửa
  chữ có gửi cả cụm chữ một lúc hay không.
- Bàn phím Android vẫn có thể gợi ý từ dựa trên vài chữ đầu, làm lộ đáp án. Cần kiểm thử trên Gboard và bàn phím iOS
  trước khi cho chế độ Ôn chấm FSRS trên thiết bị cảm ứng.

### 8.9. Ghi chú kỹ thuật

- Bản web dùng DOM cho đề bài và ô chữ. Canvas 2D vẽ phi thuyền, sao, đạn plasma và các tia văng tại điểm va chạm. Mỗi phát đạn có quỹ đạo và thời gian sống riêng. CSS dịch các lớp với tốc độ khác nhau và dừng khi tạm dừng hoặc bật chế độ tĩnh.
- Tham khảo cơ chế gõ để bắn của **ZType**. Trong lượt ôn, phi thuyền nhắm mục tiêu đi đầu, người chơi nhớ từ qua đề bài. Nút **Chơi thử** mở đội hình từ mẫu kể cả khi thư viện trống. Phím đầu chọn tàu, gõ hết từ làm nổ tàu. Lượt thử chỉ tính điểm trong trận. Bản hiện tại chọn bối cảnh không gian theo ZType. **Alto’s Odyssey** được tham khảo ở bước thử phong cảnh nhiều lớp. [ZType](https://zty.pe/) · [Alto’s Odyssey](https://www.altosodyssey.com/)
- **Phaser** có scene, đồng hồ và tween tích hợp, phù hợp nếu phát triển nhiều màn với luật chuyển cảnh riêng. **PixiJS** có renderer WebGL/WebGPU, phù hợp nếu cần nhiều sprite và bộ lọc. Với màn gõ chữ hiện tại, Canvas 2D và DOM dùng được vòng lặp sẵn có, giữ nguyên luồng nhập IME và trình đọc màn hình mà không thêm thư viện. [Phaser Scenes](https://docs.phaser.io/phaser/concepts/scenes) · [PixiJS](https://pixijs.com/8.x/guides/getting-started/intro)
- Route `/play` tải khi cần (lazy) như các màn phụ khác trong `src/ui/routes.tsx`.
- **MVP không cần sửa backend:** `/v1/study/queue`, `/v1/reviews/:card_id/answer`, `/v1/practice/events`,
  `/v1/practice/mistakes`, `/v1/vocabulary/topics/:slug(/save)`, `/v1/library` đều đã có.

---

## 9. Danh sách tính năng và ưu tiên

| Giai đoạn | Tính năng | Cỡ |
| --- | --- | --- |
| **MVP** | Chế độ Ôn: hàng đợi đến hạn, đề theo loại thẻ, đám mây rơi nối đuôi và bắn theo thứ tự, mỗi phím một phát, chữ sai nảy ra, 3 phát nảy thì hiện đáp án, gợi ý chữ cái | M |
| | Hợp đồng chấm §4.3, gửi theo đợt qua outbox, `response_data.mode = "game"` | S |
| | Lề sổ (gõ lại, xác nhận đáp án gần đúng), Tổng kết, "Lật N thẻ" | S |
| | Bù thiếu bằng từ thư viện (nguồn 3 và 4, không chấm, ghi PracticeEvent) | S |
| | Lối vào phụ ở Today; Briefing; chế độ tĩnh khi giảm chuyển động; câu chữ EN/VI; tự tạm dừng | S |
| **v1.1** | Nạp đạn từ topic catalog (lưu cả lô / chỉ chơi), luồng làm quen → nhớ lại | M |
| | Chế độ Luyện từ Library đã lọc và từ Mistakes; độ khó thích ứng; kỷ lục cá nhân | M |
| | Settings: cách ôn mặc định, tính vào lịch ôn, tốc độ, âm thanh | S |
| **v2** | Đề âm thanh (nghe → gõ), chỉ ở chế độ Luyện cho đến khi có dữ liệu | M |
| | Mobile (bàn phím ảo, kiểm thử bàn phím dự đoán) | M |
| | Chấp nhận từ đồng nghĩa đã duyệt; biến thể Anh–Mỹ (colour/color) | S |
| | Mở rộng kho từ Vade ngoài 160 từ (theo CEFR/tần suất) | L |
| **Không làm** | Bảng xếp hạng, tim/mạng ở chế độ Ôn, tự chấm Easy, chấm FSRS khi gõ lại chữ đang hiện, đưa thẻ mới vào FSRS từ game, game trong popup | — |

---

## 10. Đo lường

Không xây hệ thống analytics mới (DESIGN.md §10). Dùng `response_data` của review và PracticeEvent sẵn có.

| Nhóm | Chỉ số | Cách đo |
| --- | --- | --- |
| **Chất lượng chấm điểm (quan trọng nhất)** | Tỉ lệ nhớ ở *lần ôn kế tiếp* của thẻ có lần ôn trước bằng game, so với thẻ ôn bằng Study | Ghép từng review với lượt kế tiếp cùng thẻ. So tỉ lệ rating khác Again giữa game và Study trong cùng loại thẻ và nhóm khoảng cách thực tế giữa hai lần ôn. Báo số thẻ đã có lượt kế tiếp ở mỗi nhóm |
| Hiệu quả | Số ngày trong tuần có số thẻ đến hạn về 0 | Server |
| Mức dùng | Số người có review game được lưu, số ngày họ quay lại ôn bằng game | Đếm theo người dùng và ngày từ review có `response_data.mode = "game"` |
| Học tập | Tỉ lệ gõ hết không nảy, dùng gợi ý và xác nhận gõ nhầm trong các lượt game đã ghi review, theo loại thẻ | `outcome`, `misses`, `hint_level` và `override` trong `response_data` |
| Kích hoạt người mới (v1.1) | % người dùng P3 lưu từ qua Nạp đạn và quay lại ngày hôm sau | Server |

Review và PracticeEvent chỉ xuất hiện sau khi người học đã thực hiện một hành động. MVP vì vậy chỉ đánh giá mức dùng ở nhóm có review game đã lưu. Nếu cần đo bỏ đợt, phải ghi nhận lúc bắt đầu và hoàn tất bằng cùng mã phiên và số đợt, kể cả đợt có 0 câu trả lời. Khi đó tính số đợt đã bắt đầu nhưng chưa hoàn tất sau cửa sổ quan sát chia cho tổng số đợt đã bắt đầu. Hoãn chỉ số này đến khi có hai mốc đó.

**Ngưỡng điều chỉnh:**

- Nếu thẻ ôn bằng game bị quên ở lần ôn sau nhiều hơn rõ rệt so với Study thì chấm chặt hơn: xem lại ngưỡng hai phát nảy, đánh giá riêng các lượt người chơi xác nhận gõ nhầm trước khi đổi quy tắc.
- Nếu sau 4–6 tuần, phần lớn người đã lưu review game chỉ dùng game trong 1–2 ngày thì giữ game ở mức hiện tại, không đầu tư v2 (bài học
  từ Quizlet Gravity).

---

## 11. Câu hỏi cần anh quyết

| # | Câu hỏi | Đề xuất |
| --- | --- | --- |
| Q1 | Trận Ôn có tính vào lịch FSRS không, hay MVP chỉ cho luyện? | Có tính, theo hợp đồng §4.3, kèm tuỳ chọn tắt |
| Q2 | Phong cách hình ảnh: máy bay giấy trên trang sổ, hay không gian/phi thuyền? | Máy bay giấy, để giữ bản sắc Vade |
| Q3 | Có cho đưa từ mới vào lịch FSRS ngay trong game không? | Không ở MVP; vẫn đi qua Study |
| Q4 | Có làm mobile trong MVP không? | Không; desktop trước, mobile sau khi kiểm thử bàn phím |
| Q5 | Tên tính năng | "Máy bay giấy" (EN: "Paper Plane"), hoặc anh đặt tên khác |

---

## Nguồn

- Habgood, M. P. J. & Ainsworth, S. E. (2011). *Motivating children to learn effectively: Exploring the value of intrinsic
  integration in educational games.* Journal of the Learning Sciences 20(2). <https://shura.shu.ac.uk/3556>
- Cutting, J. & Iacovides, I. (2022). *Learning by doing: intrinsic integration directs attention to increase learning in
  games.* <https://eprints.whiterose.ac.uk/189921>
- Vaughn, K. E., Hausman, H. & Kornell, N. (2016). *Retrieval attempts enhance learning regardless of time spent trying to
  retrieve.* <https://hausman.sites.ucsc.edu/files/2023/02/Vaughn.Hausman.Kornell.2016.pdf>
- Quizlet Help Center, *Studying on Quizlet* (ghi chú: Gravity không còn khả dụng). <https://help.quizlet.com/hc/en-au/articles/360030841732-Studying-on-Quizlet>
- Báo học sinh về việc Quizlet gỡ Gravity năm 2022 và lý do ít dùng: <https://thendbcatalyst.com/10077/news/quizlet-moves-many-popular-features-to-payment-plan>
- Thể loại game gõ chữ (ZType) dùng làm tham chiếu thể loại, không phải để sao chép: <https://en.wikipedia.org/wiki/Z-Type>
