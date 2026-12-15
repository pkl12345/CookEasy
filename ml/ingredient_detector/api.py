import io
import os
import secrets
import threading
from pathlib import Path

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from ultralytics import YOLO


MODEL_PATH = Path(os.environ.get("INGREDIENT_MODEL_PATH", "weights/best.pt"))
API_TOKEN = os.environ.get("INGREDIENT_MODEL_API_TOKEN", "")
CONFIDENCE_THRESHOLD = float(os.environ.get("INGREDIENT_CONFIDENCE_THRESHOLD", "0.35"))
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
CLASS_NAMES_VI = {
    "pork": "thịt lợn",
    "beef": "thịt bò",
    "chicken": "thịt gà",
    "fish": "cá",
    "shrimp": "tôm",
    "egg": "trứng",
    "tofu": "đậu phụ",
    "tomato": "cà chua",
    "potato": "khoai tây",
    "carrot": "cà rốt",
    "onion": "hành tây",
    "garlic": "tỏi",
}

if not API_TOKEN:
    raise RuntimeError("INGREDIENT_MODEL_API_TOKEN must be configured.")
if not MODEL_PATH.is_file():
    raise FileNotFoundError(f"Trained model weights not found: {MODEL_PATH}")

model = YOLO(str(MODEL_PATH))
inference_lock = threading.Lock()
app = FastAPI(title="CookEasy Ingredient Detector")


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True, "model_loaded": True}


@app.post("/predict")
def predict(
    file: UploadFile = File(...),
    authorization: str | None = Header(default=None),
) -> dict[str, object]:
    expected_authorization = f"Bearer {API_TOKEN}"
    if authorization is None or not secrets.compare_digest(
        authorization, expected_authorization
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")

    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="Unsupported image type")

    image_bytes = file.file.read(MAX_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image is too large")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Image is empty")

    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Image dimensions are too large")
            source.verify()
        with Image.open(io.BytesIO(image_bytes)) as source:
            image = source.convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(status_code=400, detail="Invalid image")

    with inference_lock:
        predictions = model.predict(
            source=image,
            conf=CONFIDENCE_THRESHOLD,
            verbose=False,
        )

    detected: dict[str, float] = {}
    if predictions and predictions[0].boxes is not None:
        for box in predictions[0].boxes:
            class_id = int(box.cls.item())
            class_name = model.names[class_id]
            confidence = float(box.conf.item())
            if class_name in CLASS_NAMES_VI:
                detected[class_name] = max(
                    confidence, detected.get(class_name, 0.0)
                )

    ingredients = [
        {
            "name": CLASS_NAMES_VI[class_name],
            "quantity": None,
            "unit": "",
            "confidence": round(confidence, 4),
        }
        for class_name, confidence in detected.items()
    ]

    return {
        "detectedFood": bool(ingredients),
        "message": (
            "Đã nhận diện nguyên liệu."
            if ingredients
            else "Không nhận diện được nguyên liệu trong ảnh."
        ),
        "ingredients": ingredients,
    }
