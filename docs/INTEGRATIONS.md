# CookEasy AI integration guide

## Tạo công thức và nhận diện ảnh

Ứng dụng gọi hai Supabase Edge Functions. Mỗi hàm xác minh access token qua Supabase Auth trước khi gọi nhà cung cấp AI. Hai hàm dùng cơ chế này để hỗ trợ cấu hình khóa publishable. Các bí mật Gemini và token Model 1 nằm ở server.

| Tác vụ | Cách xử lý |
| --- | --- |
| Nhận diện ảnh | Gemini Vision mặc định khi có `GEMINI_API_KEY`. Có thể dùng YOLO khi cấu hình cả `INGREDIENT_MODEL_API_URL` và `INGREDIENT_MODEL_API_TOKEN`. |
| Tạo công thức | Ưu tiên LoRA khi có `RECIPE_MODEL_API_URL` và `RECIPE_MODEL_API_TOKEN`. Khi chưa cấu hình LoRA, Gemini tạo công thức và bổ sung ví dụ từ kho công thức nếu đã nạp dữ liệu. |
| Yêu cầu đặc biệt | Gemini điều chỉnh công thức ở bước hai, sau đó backend áp dụng các quy tắc kiểm tra dị ứng có sẵn. Trạng thái `Cần đổi món` đi kèm lý do và danh sách công thức rỗng. |

Kết quả ảnh Gemini gồm tên món nếu nhận diện được và tên các nguyên liệu thấy rõ. Người dùng xác nhận, sửa hoặc bổ sung danh sách trước khi tạo công thức. Gemini không cung cấp định lượng hay phần trăm độ tin cậy trong giao diện này.

## Phục vụ adapter LoRA đã huấn luyện

File `vietnamese_chef_lora.zip` chứa adapter PEFT LoRA rank 16, tokenizer và chat template. Model nền được khai báo là `unsloth/Qwen2.5-7B-Instruct-bnb-4bit`. SHA-256 của ZIP đã kiểm tra là `5e2c2004c8be739ca7c669e62d88f444607631016bbf2f167bae75a534192ffb`.

### Cài adapter và chạy API

```sh
python ml/recipe_llm/install_adapter.py /path/to/vietnamese_chef_lora.zip
python -m venv .venv
. .venv/bin/activate
pip install -r ml/recipe_llm/requirements.txt
```

Trên Windows PowerShell, dùng `.\.venv\Scripts\Activate.ps1` để kích hoạt môi trường Python.

Trên máy chủ chạy model, cấp một token mạnh qua biến môi trường `RECIPE_MODEL_API_TOKEN` bằng trình quản lý bí mật của môi trường. Sau đó chạy:

```sh
cd ml/recipe_llm
uvicorn api:app --host 0.0.0.0 --port 8001
```

- API nạp model một lần khi khởi động. `GET /health` trả trạng thái sau khi nạp xong. `POST /generate` yêu cầu Bearer token.
- Cấu hình GPU CUDA phù hợp để phục vụ ứng dụng. Model nền mặc định tải khoảng 5,5 GB trọng số từ Hugging Face ở lần nạp đầu tiên. Có thể trỏ `RECIPE_BASE_MODEL` tới thư mục model nền đã tải và `RECIPE_ADAPTER_PATH` tới thư mục adapter.
- Có thể dùng Docker với GPU. Từ thư mục gốc:

  ```sh
  docker build -t cookeasy-recipe-model ml/recipe_llm
  docker run --rm --gpus all -p 127.0.0.1:8001:8001 \
    --env RECIPE_MODEL_API_TOKEN \
    --mount "type=bind,src=$PWD/ml/recipe_llm/outputs/vietnamese_chef_lora,dst=/models/vietnamese_chef_lora,readonly" \
    --mount "type=volume,src=cookeasy-hf-cache,dst=/root/.cache/huggingface" \
    cookeasy-recipe-model
  ```

- Đặt HTTPS phía trước API để Supabase Edge truy cập được. Trong **Edge Functions → Secrets**, đặt `RECIPE_MODEL_API_URL` là URL HTTPS của dịch vụ, bỏ đoạn `/generate`. Đặt `RECIPE_MODEL_API_TOKEN` trùng token phía API.
- ZIP và trọng số nằm trên máy chạy model. Máy Android chỉ tải mã ứng dụng và gọi Edge Function.

### Nạp thêm dữ liệu tham khảo cho Gemini

Tùy chọn này dùng cho chế độ Gemini khi endpoint LoRA chưa được cấu hình. Chạy kiểm tra JSONL trước khi nạp:

```sh
node scripts/import_recipe_dataset.mjs /path/to/vietnamese_recipes_346_diverse.jsonl --dry-run
```

Cấp `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` cho phiên terminal riêng rồi chạy lại lệnh và bỏ `--dry-run`. Importer giữ cả mẫu thành công và mẫu từ chối, khử trùng lặp theo mã băm. Chỉ công thức thành công được dùng làm ví dụ. Có thể dùng `scripts/import_recipe_dataset.py` trên Kaggle, với hai giá trị trên đặt trong Kaggle Secrets.

## Huấn luyện lại Model 1 trên Kaggle

### Prepare the Kaggle dataset locally

```text
node scripts/prepare_recipe_llm_dataset.mjs --input "C:\Users\asus\Downloads\base_recipes_clean.jsonl"
```

This validates every line of `base_recipes_clean.jsonl`, performs a stratified
90/10 train/validation split by category, and writes `model1_train.jsonl`,
`model1_val.jsonl`, `model1_val_raw.jsonl`, and `stage2_seed_group1_group3.jsonl`
under `ml/recipe_llm/dataset/`.

### Train on Kaggle & serve

1. Upload `ml/recipe_llm/CookEasy_Model1_Kaggle.ipynb` to Kaggle (GPU T4 x2 or
   P100, Internet On) and attach either `base_recipes_clean.jsonl` or the generated
   files under `ml/recipe_llm/dataset/` as a Kaggle Dataset.
2. Run all cells to train `unsloth/Qwen2.5-7B-Instruct-bnb-4bit` with QLoRA and
   download `lora_adapter/` from `/kaggle/working/cookeasy_model1/lora_adapter`.
3. Point `RECIPE_ADAPTER_PATH` at the exported adapter folder and follow the serving steps above.

## Train and serve the ingredient detector

Ingredient recognition uses a custom YOLO object detector, fine-tuned from
`yolo11n.pt` on the 12 classes declared in
`ml/ingredient_detector/data.yaml`. The recipe-text dataset does not train this
vision model. Training images and labels are intentionally excluded from Git;
collect and annotate photos for every class before training.

Use the following YOLO dataset layout under `ml/ingredient_detector/dataset/`:

```text
images/train/
images/val/
images/test/
labels/train/
labels/val/
labels/test/
```

Each image must have a matching `.txt` label file with one normalized bounding
box per ingredient:

```text
<class_id> <x_center> <y_center> <width> <height>
```

Use the class IDs in `data.yaml`, capture varied backgrounds, lighting, angles,
and ingredient forms, and keep photos from the same capture session in only one
split. An 80/10/10 train/validation/test split is a reasonable starting point.
For a useful first experiment, aim for at least 100 labeled images per class;
more varied examples will be needed for reliable real-world recognition.

Train in a Python environment with GPU support (for example, Colab) after
uploading the annotated dataset:

```text
pip install -r ml/ingredient_detector/requirements.txt
python ml/ingredient_detector/train.py --epochs 80 --imgsz 640 --batch 16
```

The script fine-tunes the pretrained YOLO model, evaluates on the test split
when provided (otherwise validation), prints mAP/precision/recall, and writes
the best checkpoint and plots under `ml/ingredient_detector/runs/`. Preserve
the run folder as evidence of training and copy the resulting
`weights/best.pt` to `ml/ingredient_detector/weights/best.pt` before building
the inference service.

Build the inference API after placing the trained checkpoint at that path:

```text
docker build -t cookeasy-ingredient-model ml/ingredient_detector
```

Deploy this container to a host reachable by Supabase Edge Functions, and set
`INGREDIENT_MODEL_API_URL` and `INGREDIENT_MODEL_API_TOKEN` as secrets in the
Supabase Dashboard. Then deploy the `recognize-ingredients` Edge Function. The
Expo app continues to call that authenticated Edge Function; the secret token
is never placed in the mobile app. The detector returns recognized names and
confidence only; it does not estimate ingredient quantities.

## Lưu, chia sẻ và bình luận

Công thức và các bước nấu được ghi trong cùng giao dịch PostgreSQL. Sổ tay lấy các công thức của tài khoản hiện tại và các mục đã đánh dấu yêu thích. Công thức AI được lưu riêng theo mặc định. Chức năng chia sẻ gửi nội dung công thức qua trình chia sẻ của hệ điều hành. Bình luận được lưu trong Supabase và tuân theo quyền xem công thức.
