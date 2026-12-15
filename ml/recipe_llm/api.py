#!/usr/bin/env python3
"""FastAPI inference server for fine-tuned CookEasy Model 1 (Base Recipe Generator)."""

import json
import os
import re
import secrets
import threading
from pathlib import Path
from typing import Any

import torch
from fastapi import FastAPI, Header, HTTPException
from peft import PeftModel
from pydantic import BaseModel, Field
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

from prepare_dataset import SYSTEM_PROMPT_MODEL1

BASE_MODEL_NAME = os.environ.get("RECIPE_BASE_MODEL", "Qwen/Qwen2.5-7B-Instruct")
ADAPTER_PATH = Path(os.environ.get("RECIPE_ADAPTER_PATH", "outputs/qwen25-cookeasy-model1/lora_adapter"))
API_TOKEN = os.environ.get("RECIPE_MODEL_API_TOKEN", "")
LOAD_IN_4BIT = os.environ.get("RECIPE_LOAD_IN_4BIT", "true").lower() == "true"
MAX_NEW_TOKENS = int(os.environ.get("RECIPE_MAX_NEW_TOKENS", "1800"))

if not API_TOKEN:
    raise RuntimeError("RECIPE_MODEL_API_TOKEN must be configured.")
if not ADAPTER_PATH.exists():
    raise FileNotFoundError(f"Fine-tuned LoRA adapter not found: {ADAPTER_PATH}")


class IngredientInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    quantity: float | None = None
    unit: str | None = None


class TastePreferencesInput(BaseModel):
    spicy: str = "Cay nhẹ"
    salty: str = "Trung bình"
    sweet: str = "Trung bình"


class BaseRecipeGenerationInput(BaseModel):
    available_ingredients: list[IngredientInput] = Field(min_length=1, max_length=30)
    pantry_staples: list[str] = Field(default_factory=list, max_length=20)
    preferred_cuisine: str = "Việt Nam"
    dietary_preference: str = "Không hạn chế"
    preferred_region: str | None = "Miền Nam"
    taste_preferences: TastePreferencesInput = Field(default_factory=TastePreferencesInput)
    servings: int = Field(default=4, ge=1, le=8)
    maximum_time_minutes: int = Field(default=45, ge=5, le=240)
    difficulty: str = "Dễ"


def load_model() -> tuple[Any, Any]:
    quant_config = (
        BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_compute_dtype=torch.float16,
            bnb_4bit_quant_type="nf4",
        )
        if LOAD_IN_4BIT and torch.cuda.is_available()
        else None
    )
    tokenizer = AutoTokenizer.from_pretrained(str(ADAPTER_PATH), trust_remote_code=True)
    base_model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL_NAME,
        quantization_config=quant_config,
        device_map="auto" if torch.cuda.is_available() else None,
        torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32,
        trust_remote_code=True,
    )
    model = PeftModel.from_pretrained(base_model, str(ADAPTER_PATH))
    model.eval()
    return model, tokenizer


def extract_json_object(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        parsed = json.loads(cleaned[start : end + 1])
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


model, tokenizer = load_model()
inference_lock = threading.Lock()
app = FastAPI(title="CookEasy Base Recipe LLM (Model 1)")


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True, "model_loaded": True}


@app.post("/generate")
def generate(
    payload: BaseRecipeGenerationInput,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    expected_authorization = f"Bearer {API_TOKEN}"
    if authorization is None or not secrets.compare_digest(
        authorization, expected_authorization
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_MODEL1},
        {"role": "user", "content": json.dumps(payload.model_dump(), ensure_ascii=False)},
    ]

    prompt_text = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer(prompt_text, return_tensors="pt").to(model.device)

    with inference_lock, torch.no_grad():
        outputs = model.generate(
            **inputs,
            max_new_tokens=MAX_NEW_TOKENS,
            do_sample=False,
            temperature=0.0,
            pad_token_id=tokenizer.eos_token_id,
        )

    generated_tokens = outputs[0][inputs["input_ids"].shape[1] :]
    raw_text = tokenizer.decode(generated_tokens, skip_special_tokens=True)
    parsed = extract_json_object(raw_text)

    if not parsed or not isinstance(parsed.get("recipe"), dict):
        raise HTTPException(
            status_code=502,
            detail="Model 1 did not return a valid recipe JSON object.",
        )

    return {"recipe": parsed["recipe"]}
