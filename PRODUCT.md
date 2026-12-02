# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Vade phục vụ người trưởng thành học tiếng Anh với tiếng Việt làm ngôn ngữ giải nghĩa. Họ gặp tiếng Anh khi đọc web, làm việc hoặc học tập và muốn lưu lại từ, cụm từ hữu ích ngay trong ngữ cảnh. Khi có thời gian học, họ muốn biết nên học gì tiếp theo và có thể hoàn thành một phiên ngắn.

## Product Purpose

Vade kết nối hai việc quan trọng ngang nhau: lưu từ trong lúc đọc và học từ trong các phiên ngắn hằng ngày. Khi người học đang đọc, ưu tiên tra nghĩa và lưu từ mà ít gián đoạn mạch đọc. Khi họ mở ứng dụng để học, ưu tiên việc tiếp theo phù hợp, như tiếp tục phiên đang dở, ôn thẻ đến hạn hoặc học từ mới.

Một vòng học trọn vẹn giúp người học lưu được từ cùng ngữ cảnh, hiểu từ khi xem lại và chủ động luyện để nhớ lâu hơn.

## Positioning

Từ vừa lưu đi vào danh sách từ mới (New Inbox). Lần học đầu tiên do người học chủ động bắt đầu mới đưa thẻ vào lịch ôn FSRS. Nhờ vậy, họ có thể tích lũy từ hữu ích khi đọc và chọn thời điểm học mà không phát sinh lịch ôn hay thông báo chỉ vì đã lưu từ.

## Operating Context

- Tiện ích Chrome hỗ trợ lưu nhanh qua popup hoặc Smart Capture trên trang đang đọc. Lối tắt và thông báo có thể mở ứng dụng web vào đúng phần cần học.
- Ứng dụng web là nơi học chính. Hôm nay (Today) giúp chọn việc tiếp theo, Thư viện (Library) giúp tìm và quản lý từ đã lưu, còn phiên học (Study) kết thúc với phần tổng kết.
- Người học cũng có thể tìm ngữ liệu trong Bài đọc hôm nay, luyện ngữ pháp, IPA và phát âm, xem tiến độ hoặc luyện lại lỗi.

## Capabilities and Constraints

- Vade có thể bổ sung nghĩa, ví dụ và phát âm sau khi lưu. Nghĩa từ nguồn tra cứu được phân biệt với nghĩa cá nhân, ghi chú và thẻ do người học thêm. Khi nguồn tra cứu chỉ có định nghĩa tiếng Anh, giao diện ghi rõ ngôn ngữ của định nghĩa.
- Máy chủ quyết định lịch FSRS và khoảng ôn dự kiến cho Again, Hard, Good, Easy. Các bài luyện không chấm lịch ôn có thể được thực hiện độc lập với phiên ôn.
- Khi lưu hoặc trả lời ôn tập bị gián đoạn, giữ khả năng gửi lại an toàn và xử lý xung đột giữa các thiết bị. Giao diện phân biệt thao tác đã lưu, đang chờ đồng bộ và cần thử lại.
- Người học có thể dùng giao diện theo hệ thống, tiếng Anh hoặc tiếng Việt. Đổi ngôn ngữ giao diện chỉ đổi cách hiển thị. Ngôn ngữ học, ngôn ngữ giải nghĩa, thiết lập phát âm, múi giờ ôn và dữ liệu học được quản lý độc lập.
- Bài đọc hôm nay sử dụng trích đoạn RSS và gợi ý từ hoặc cụm từ. Việc gợi ý chưa tạo mục từ cá nhân. Vade chỉ lấy trích đoạn và mở bài đầy đủ ở nguồn xuất bản.

## Brand Commitments

Giữ tên Vade và [biểu trưng hiện có](frontend/src/ui/assets/brand-mark.svg). Dùng lời nhắc gần gũi, nói rõ hành động và kết quả, tôn trọng quyền lựa chọn của người học.

## Evidence on Hand

- Luồng học và cách chạy hai ứng dụng được ghi trong [README](README.md). [Tài liệu UX](docs/product-design/ux-foundation.md) mô tả hành vi mong đợi theo từng luồng.
- [Bảng component](design-system/vade/preview.html) minh họa giao diện. [Báo cáo QA](docs/product-design/UI_REVAMP_QA.md) ghi lại kiểm tra trên dữ liệu mẫu.

## Product Principles

1. Giải thích quyền truy cập khi cần và để người học quyết định có bật Smart Capture, nhận nhắc nhở hoặc dùng microphone hay không.
2. Trong bài nhớ lại, chỉ hiện nội dung có thể gợi đáp án khi đến bước phù hợp.
3. Giữ mạch sử dụng khi người học quay lại danh sách từ hoặc tiếp tục phiên học đang dở.

## Accessibility & Inclusion

Hỗ trợ thao tác bằng bàn phím, focus rõ và không bị che, giảm chuyển động theo thiết lập hệ thống và điều khiển độc lập có vùng tương tác tối thiểu 44 × 44 CSS px. Nội dung vẫn dùng được ở mức zoom 200% và khi bố cục thu về 320 CSS px. Chi tiết về độ tương phản và kiểm tra giao diện nằm trong [DESIGN.md](DESIGN.md#8-responsive-accessibility-và-chất-lượng).
