# CookEasy AI

Ứng dụng React Native và Expo cho Android. Người dùng nhập nguyên liệu hoặc chụp/chọn ảnh, kiểm tra kết quả nhận diện và nhận công thức tiếng Việt theo khẩu phần, thời gian, độ khó, vùng miền và khẩu vị. Ứng dụng có tìm kiếm theo món hoặc nguyên liệu, hướng dẫn nấu, sổ tay cá nhân, chia sẻ công thức và bình luận.

## Chạy ứng dụng

1. Cài Node.js 22 trở lên và chạy `npm ci`.
2. Tạo dự án Supabase. Tạo `.env` từ `.env.example`, rồi điền URL dự án và khóa publishable.
3. Cài Supabase CLI, đăng nhập và chạy từ thư mục gốc.

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy generate-recipes
   supabase functions deploy recognize-ingredients
   ```

   Nếu dự án đã áp dụng các migration cũ và CLI báo thiếu migration đứng trước chúng, kiểm tra lịch sử bằng `supabase migration list`, rồi dùng `supabase db push --include-all` để áp dụng migration nền còn thiếu. Migration dùng lại các bảng có sẵn và nạp một công thức mẫu.

4. Trong **Edge Functions → Secrets**, đặt `GEMINI_API_KEY` để nhận diện ảnh và xử lý yêu cầu đặc biệt. Tùy chọn `GEMINI_MODEL` và `GEMINI_VISION_MODEL` cho phép chọn model Gemini mà tài khoản của bạn có quyền dùng.
5. Chạy `npm run android` với emulator hoặc thiết bị đã kết nối. Bạn cũng có thể chạy `npm start` và quét QR bằng ứng dụng Expo tương thích với SDK của repo. Để thử chức năng quên mật khẩu trên bản cài Android, thêm `cookeasy://reset-password` vào danh sách Redirect URLs trong Supabase Auth.

## Dùng model LoRA đã huấn luyện

Cài adapter từ ZIP đã cung cấp, giữ nguyên kiến trúc Qwen2.5-7B và tokenizer trong bộ xuất.

```sh
python ml/recipe_llm/install_adapter.py /duong-dan/vietnamese_chef_lora.zip
```

Script in tên model nền khai báo trong adapter. Mặc định API đọc adapter từ `ml/recipe_llm/outputs/vietnamese_chef_lora`. Xem cách khởi chạy API, cấu hình token và nối endpoint HTTPS với Supabase trong [hướng dẫn tích hợp](docs/INTEGRATIONS.md#phục-vụ-adapter-lora-đã-huấn-luyện).

## Kiểm tra

```sh
npm run typecheck
npx expo export --platform android
deno check supabase/functions/generate-recipes/index.ts supabase/functions/recognize-ingredients/index.ts
```

Xem kiến trúc, phạm vi và kịch bản kiểm thử trong [báo cáo kỹ thuật](docs/BAO_CAO.md).
