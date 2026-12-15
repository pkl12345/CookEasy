# CookEasy AI integration guide

## AI recipe generation with the recipe dataset

Recipe generation runs through the authenticated Supabase Edge Function
`generate-recipes`. The app calls it via `src/services/aiRecipeService.ts`; the
function retrieves up to five successful, similar recipes from
`recipe_knowledge`, includes those examples in the Gemini prompt, then validates
the model response. This is retrieval-augmented generation (RAG), not model
fine-tuning. Retrieval currently ranks exact ingredient-name overlap first,
then the selected region and cuisine.

The function requires a signed-in Supabase user. It accepts ingredients,
servings, maximum cooking time, difficulty, cuisine, region, taste preferences,
dietary preferences, and the user's special requirements.

### Configure and deploy

1. Apply the database migration:

   ```text
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

2. Nạp dataset bằng Node.js trên máy tính (không cần Kaggle hoặc Python). Mở
   PowerShell tại thư mục dự án. Nhập URL và khóa `service_role` để chúng chỉ
   tồn tại trong phiên terminal hiện tại; khóa sẽ không hiện khi gõ:

   ```text
   $env:SUPABASE_URL = Read-Host "Supabase URL"
   $secret = Read-Host "Supabase service_role key" -AsSecureString
   $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
   $env:SUPABASE_SERVICE_ROLE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
   ```

   Chạy kiểm tra trước:

   ```text
   node scripts/import_recipe_dataset.mjs "C:\Users\asus\Downloads\vietnamese_recipes_346_diverse.jsonl" --dry-run
   ```

   Khi kiểm tra thành công, chạy lại lệnh nhưng bỏ `--dry-run` để nạp lên
   Supabase. Importer giữ cả mẫu thành công và mẫu từ chối an toàn; chỉ công
   thức thành công được truy xuất làm ví dụ. Có thể chạy lại an toàn vì dữ liệu
   được upsert theo mã băm. Xóa khóa khỏi phiên PowerShell sau khi hoàn tất:

   ```text
   Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
   ```

   Trong bản dataset hiện đã kiểm tra, 346 dòng có 240 bản trùng hoàn toàn.
   Importer sẽ bỏ bản trùng và nạp 106 mẫu riêng biệt (71 thành công, 35 từ
   chối an toàn).

   Nếu muốn kiểm tra bằng Kaggle thay vì máy tính, cần quyền bật Internet trong
   notebook. Có thể dùng `scripts/import_recipe_dataset.py` trong notebook và
   lưu `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` trong Kaggle Secrets:

   ```python
   import os
   from kaggle_secrets import UserSecretsClient

   secrets = UserSecretsClient()
   os.environ["SUPABASE_URL"] = secrets.get_secret("SUPABASE_URL")
   os.environ["SUPABASE_SERVICE_ROLE_KEY"] = secrets.get_secret(
       "SUPABASE_SERVICE_ROLE_KEY"
   )
   ```

   Không in khóa `service_role`, không commit khóa vào repository và không đặt
   khóa đó trong app.

3. Create a Gemini API key in Google AI Studio. In Supabase **Edge Functions →
   Secrets**, add `GEMINI_API_KEY`. Optionally add `GEMINI_MODEL`; the current
   default is `gemini-3.5-flash-lite`.
4. Deploy the Edge Function:

   ```text
   supabase functions deploy generate-recipes
   ```

5. Ensure the app has `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configured.

Never put `GEMINI_API_KEY` in the app, source control, or an `EXPO_PUBLIC_*`
variable. The function's `verify_jwt` setting is enabled, and it also verifies
the user with Supabase Auth. The service-role key is only needed by the one-time
Kaggle importer and must never be added as an Edge Function secret.

The function returns up to three Vietnamese recipes in the app's recipe shape.
It rejects generated recipes that introduce ingredients not present in the
request, exceed the requested time, or do not match servings/difficulty.
Retrieved recipes are examples only; the current request remains authoritative.
AI-generated recipes are suggestions, not medical or allergy-safety guarantees;
users must verify packaged-product labels and preparation practices.

If the database migration or dataset import has not been completed, the function
returns an explicit error instead of silently pretending it used the dataset.

### Dataset validation

`scripts/import_recipe_dataset.mjs` (Node.js) and
`scripts/import_recipe_dataset.py` (Python/Kaggle) validate each JSONL line,
keep the source input/output, standardize searchable recipe fields, and hash
records for safe repeat imports. Both support `--dry-run`; the importer can
write normalized JSONL with `--normalized-output`.

The importer accepts the current Vietnamese dataset statuses
`Thành công` and `Không thể đáp ứng an toàn`. Rejected examples are retained for
traceability but are not used as recipe suggestions.

## Fine-tune and serve the base recipe LLM (Model 1 - Cách A)

When `RECIPE_MODEL_API_URL` is configured on the `generate-recipes` Edge Function,
recipe generation uses a 2-stage flow:

1. **Stage 1 (Model 1):** Calls `${RECIPE_MODEL_API_URL}/generate` (served by
   `ml/recipe_llm/api.py`) to generate a base Vietnamese recipe JSON matching the
   `base_recipes_clean.jsonl` schema (including `allergens_present` and
   `ingredients[].allergens`). If `RECIPE_MODEL_API_URL` is unset, the function
   falls back to the existing Gemini + RAG flow.
2. **Stage 2 (`specialRequirements` + Guardrail):** Whenever the user enters
   special requirements (`specialRequirements`), the backend calls Gemini at
   `temperature = 0` with the allergy/nutrition adjustment system prompt and
   applies a rule-based backend allergen guardrail before returning
   `{ recipes, status, warnings }`. If a core ingredient conflicts and cannot be
   substituted safely, it returns `status: "Cần đổi món"` and `recipes: []` with
   the explanation in `warnings`.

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
3. Place `lora_adapter/` under `ml/recipe_llm/outputs/qwen25-cookeasy-model1/lora_adapter`,
   build/deploy `ml/recipe_llm/Dockerfile` with `RECIPE_MODEL_API_TOKEN` set, and
   configure `RECIPE_MODEL_API_URL` and `RECIPE_MODEL_API_TOKEN` in Supabase Edge
   Function Secrets.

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

## Other services

`src/services/contracts.ts` defines the app service interfaces. Mock recipe
listing remains in `src/services/mockServices.ts`. Ingredient image recognition
invokes the authenticated `recognize-ingredients` Edge Function.

Favorites currently persist with AsyncStorage. Move them to a user-owned
Supabase table when cross-device synchronization is required, while retaining
AsyncStorage as an optional cache.
