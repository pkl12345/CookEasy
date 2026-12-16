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
from transformers import AutoConfig, AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

from install_adapter import DEFAULT_DESTINATION, read_config
from prepare_dataset import SYSTEM_PROMPT_MODEL1

ADAPTER_PATH = Path(os.environ.get("RECIPE_ADAPTER_PATH", str(DEFAULT_DESTINATION)))
API_TOKEN = os.environ.get("RECIPE_MODEL_API_TOKEN", "")
LOAD_IN_4BIT = os.environ.get("RECIPE_LOAD_IN_4BIT", "true").lower() == "true"
MAX_NEW_TOKENS = int(os.environ.get("RECIPE_MAX_NEW_TOKENS", "1800"))

if not API_TOKEN:
    raise RuntimeError("RECIPE_MODEL_API_TOKEN must be configured.")
if not (ADAPTER_PATH / "adapter_model.safetensors").is_file():
    raise FileNotFoundError(f"LoRA weights not found: {ADAPTER_PATH}/adapter_model.safetensors")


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
    adapter_config = read_config(ADAPTER_PATH / "adapter_config.json")
    base_model_name = os.environ.get("RECIPE_BASE_MODEL") or adapter_config["base_model_name_or_path"]
    use_cuda = torch.cuda.is_available()
    dtype = torch.bfloat16 if not use_cuda or torch.cuda.is_bf16_supported() else torch.float16
    config = AutoConfig.from_pretrained(base_model_name)
    quant_config = None
    if LOAD_IN_4BIT and not getattr(config, "quantization_config", None):
        quant_config = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_compute_dtype=dtype,
            bnb_4bit_quant_type="nf4",
        )
    tokenizer_source = (
        str(ADAPTER_PATH)
        if (ADAPTER_PATH / "tokenizer_config.json").is_file()
        else base_model_name
    )
    tokenizer = AutoTokenizer.from_pretrained(tokenizer_source)
    if not tokenizer.chat_template:
        raise RuntimeError("The tokenizer must provide the chat template used during training.")
    base_model = AutoModelForCausalLM.from_pretrained(
        base_model_name,
        config=config,
        **({"quantization_config": quant_config} if quant_config else {}),
        device_map="auto" if use_cuda else {"": "cpu"},
        dtype=dtype,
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
        authorization.encode(), expected_authorization.encode()
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_MODEL1},
        {"role": "user", "content": json.dumps(payload.model_dump(), ensure_ascii=False)},
    ]

    prompt_text = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer(prompt_text, return_tensors="pt", add_special_tokens=False).to(model.device)

    with inference_lock, torch.inference_mode():
        outputs = model.generate(
            **inputs,
            max_new_tokens=MAX_NEW_TOKENS,
            do_sample=False,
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
