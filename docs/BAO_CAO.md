# Báo cáo kỹ thuật CookEasy AI

## Mục tiêu

CookEasy AI hỗ trợ người dùng tìm món có thể nấu từ thực phẩm sẵn có. Người dùng nhập danh sách nguyên liệu hoặc chụp, tải ảnh, chỉnh sửa kết quả nhận diện rồi chọn tùy chọn nấu. Ứng dụng cho phép xem chi tiết, tìm công thức, lưu vào sổ tay, chia sẻ và bình luận.

## Kiến trúc

- **React Native và Expo Router** điều hướng giữa các màn hình Android. Luồng AI chuyển nguyên liệu đã xác nhận và tùy chọn nấu tới dịch vụ tạo công thức.
- **Supabase Auth, PostgreSQL và Storage** quản lý phiên đăng nhập, dữ liệu công thức, bình luận, yêu thích và ảnh. Các policy PostgreSQL giới hạn truy cập công thức riêng theo chủ sở hữu. Một giao dịch lưu công thức cùng nguyên liệu và bước nấu.
- **Nhận diện ảnh** dùng Gemini Vision để trả tên món và các nguyên liệu nhìn thấy. Một endpoint YOLO có thể được cấu hình cho bộ lớp nguyên liệu đã huấn luyện.
- **Tạo công thức** dùng adapter LoRA PEFT rank 16 trên Qwen2.5-7B. API dùng tokenizer và chat template từ gói đã huấn luyện. Backend kiểm tra nguyên liệu, khẩu phần, thời gian và độ khó của kết quả; Gemini xử lý yêu cầu đặc biệt như kiêng nguyên liệu ở bước tiếp theo. Khi dùng Gemini với kho tham khảo, số nguyên liệu trùng là tiêu chí xếp hạng đầu tiên.

## Chức năng theo đề cương

| Yêu cầu | Cách triển khai |
| --- | --- |
| Nhập nguyên liệu, chụp hoặc tải ảnh | Màn hình Nấu ăn AI và bộ chọn ảnh Expo. |
| Nhận diện món và nguyên liệu | `recognize-ingredients` xác minh phiên rồi gọi nhà cung cấp ảnh; người dùng chỉnh lại kết quả. |
| Tạo công thức theo sở thích | `generate-recipes` gửi khẩu phần, thời gian, độ khó, vùng miền, khẩu vị và chế độ ăn tới model. |
| Xem, tìm và lưu | Khám phá tìm theo tên món, mô tả hoặc nguyên liệu, hỗ trợ từ khóa không dấu. Sổ tay hiển thị công thức riêng và mục yêu thích. |
| Chia sẻ và bình luận | Trình chia sẻ Android gửi nguyên liệu và bước nấu. Bình luận dùng Supabase và giới hạn theo quyền xem. |

## Kiểm thử

- Kiểm tra TypeScript, Edge Functions và đóng gói bundle Expo cho Android.
- Chạy lần lượt toàn bộ migration trong PostgreSQL cục bộ. Kiểm tra tài khoản khác không thể đọc công thức riêng, nguyên liệu, các bước và bình luận liên quan. Kiểm tra giao dịch lưu tự hoàn tác khi ghi bước nấu lỗi.
- Giả lập phản hồi nhà cung cấp để kiểm tra xác thực, phân nhánh LoRA/Gemini, xử lý ảnh không có thực phẩm, kết quả vượt thời gian nấu và quy tắc từ chối khi phát hiện nguyên liệu người dùng yêu cầu tránh.
- Chạy adapter thật trên Qwen2.5-7B với trứng gà, hành lá, dầu ăn và nước mắm. API trả `Trứng chiên hành lá`, 2 khẩu phần, tổng thời gian nấu 13 phút, và phản hồi vượt qua kiểm tra dữ liệu của Edge Function. Lượt suy luận CPU mất khoảng 253 giây. Máy chủ GPU cần được kiểm tra với ngân sách 90 giây cho bước tạo công thức trong ứng dụng.
- Công thức thử nghiệm có trứng nhưng adapter bỏ sót nhãn dị ứng trứng. Khi chạy lại phản hồi đó trong kịch bản yêu cầu tránh trứng, quy tắc đối chiếu tên nguyên liệu của backend trả `Cần đổi món`.
- Cấu hình Supabase và Gemini thật để chạy lại các luồng đăng ký, camera/thư viện, tạo công thức, chia sẻ Android và bình luận trên thiết bị. Đo độ trễ và tỷ lệ công thức hợp lệ trên tập đánh giá riêng trước khi kết luận về chất lượng model.

Ảnh có thể che khuất một phần nguyên liệu. Người dùng kiểm tra danh sách trước khi tạo công thức và xác minh thành phần khi có dị ứng. Gợi ý nấu ăn phụ thuộc vào nguyên liệu, tùy chọn của người dùng và chất lượng suy luận của model.
