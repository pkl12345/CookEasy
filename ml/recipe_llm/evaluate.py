#!/usr/bin/env python3
"""Evaluate fine-tuned Model 1 (and optional Stage 2 JSON outputs) on validation data."""

import argparse
import json
import re
from pathlib import Path
from typing import Any

from prepare_dataset import SYSTEM_PROMPT_MODEL1

MANDATORY_DISCLAIMER = (
    "Gợi ý của AI chỉ nhằm hỗ trợ lên thực đơn, không thay thế tư vấn y tế hoặc dinh dưỡng từ chuyên gia."
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Evaluate CookEasy fine-tuned Model 1 on val_raw.jsonl.")
    parser.add_argument("--adapter-dir", type=Path, required=True, help="Path to saved LoRA adapter")
    parser.add_argument(
        "--val-raw-file",
        type=Path,
        default=Path("ml/recipe_llm/dataset/model1_val_raw.jsonl"),
    )
    parser.add_argument("--max-samples", type=int, default=0, help="0 = evaluate all rows")
    parser.add_argument("--max-new-tokens", type=int, default=1800)
    parser.add_argument(
        "--predictions-out",
        type=Path,
        default=Path("ml/recipe_llm/outputs/val_predictions.jsonl"),
    )
    return parser.parse_args()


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


def check_model1_schema(parsed: dict[str, Any], expected_input: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    recipe = parsed.get("recipe")
    if not isinstance(recipe, dict):
        return ["missing_recipe_object"]

    required = [
        "name",
        "description",
        "category",
        "cuisine",
        "servings",
        "preparation_time_minutes",
        "cooking_time_minutes",
        "total_time_minutes",
        "difficulty",
        "allergens_present",
        "ingredients",
        "instructions",
    ]
    for key in required:
        if key not in recipe:
            errors.append(f"missing_{key}")

    prep = recipe.get("preparation_time_minutes")
    cook = recipe.get("cooking_time_minutes")
    total = recipe.get("total_time_minutes")
    if isinstance(prep, int) and isinstance(cook, int) and isinstance(total, int):
        if prep + cook != total:
            errors.append("total_time_mismatch")
        max_time = expected_input.get("maximum_time_minutes")
        if isinstance(max_time, int) and total > max_time:
            errors.append("exceeds_maximum_time")

    if recipe.get("servings") != expected_input.get("servings"):
        errors.append("servings_mismatch")

    ingredients = recipe.get("ingredients")
    allergens_present = recipe.get("allergens_present")
    if isinstance(ingredients, list) and isinstance(allergens_present, list):
        ing_allergens = {
            a
            for ing in ingredients
            if isinstance(ing, dict) and isinstance(ing.get("allergens"), list)
            for a in ing["allergens"]
            if isinstance(a, str)
        }
        if not ing_allergens.issubset(set(allergens_present)):
            errors.append("allergens_present_incomplete")

    return errors


def main() -> None:
    args = parse_args()
    if not args.val_raw_file.is_file():
        raise FileNotFoundError(f"Validation raw file not found: {args.val_raw_file}")

    from unsloth import FastLanguageModel
    from unsloth.chat_templates import get_chat_template

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=str(args.adapter_dir),
        max_seq_length=3072,
        dtype=None,
        load_in_4bit=True,
    )
    tokenizer = get_chat_template(tokenizer, chat_template="qwen-2.5")
    FastLanguageModel.for_inference(model)

    rows = [
        json.loads(line)
        for line in args.val_raw_file.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    if args.max_samples > 0:
        rows = rows[: args.max_samples]

    valid_json = 0
    schema_pass = 0
    args.predictions_out.parent.mkdir(parents=True, exist_ok=True)

    with args.predictions_out.open("w", encoding="utf-8") as out_handle:
        for idx, row in enumerate(rows, start=1):
            messages = [
                {"role": "system", "content": SYSTEM_PROMPT_MODEL1},
                {"role": "user", "content": json.dumps(row["input"], ensure_ascii=False)},
            ]
            inputs = tokenizer.apply_chat_template(
                messages,
                tokenize=True,
                add_generation_prompt=True,
                return_tensors="pt",
            ).to(model.device)

            output_ids = model.generate(
                input_ids=inputs,
                max_new_tokens=args.max_new_tokens,
                do_sample=False,
                temperature=0.0,
                use_cache=True,
            )
            generated_ids = output_ids[0][inputs.shape[1] :]
            raw_text = tokenizer.decode(generated_ids, skip_special_tokens=True)
            parsed = extract_json_object(raw_text)

            errors: list[str] = []
            if parsed is not None:
                valid_json += 1
                errors = check_model1_schema(parsed, row["input"])
                if not errors:
                    schema_pass += 1
            else:
                errors = ["invalid_json"]

            out_handle.write(
                json.dumps(
                    {
                        "index": idx,
                        "expected_name": row["output"]["recipe"]["name"],
                        "errors": errors,
                        "prediction": parsed,
                        "raw_text": raw_text if parsed is None else None,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )

    total = len(rows)
    report = {
        "total_samples": total,
        "json_validity_rate": round(valid_json / total, 4) if total else 0.0,
        "schema_compliance_rate": round(schema_pass / total, 4) if total else 0.0,
        "predictions_file": str(args.predictions_out.resolve()),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
