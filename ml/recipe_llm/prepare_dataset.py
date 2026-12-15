#!/usr/bin/env python3
"""Validate base_recipes_clean.jsonl and build Kaggle fine-tuning datasets."""

import argparse
import json
import random
from collections import defaultdict
from pathlib import Path
from typing import Any

SYSTEM_PROMPT_MODEL1 = (
    "Bạn là đầu bếp chuyên nghiệp về ẩm thực Việt Nam. "
    "Dựa trên danh sách nguyên liệu có sẵn, gia vị cơ bản, vùng miền, khẩu vị, khẩu phần, "
    "thời gian tối đa và độ khó, hãy tạo đúng 1 công thức nấu ăn hoàn chỉnh dưới dạng JSON hợp lệ. "
    "Giữ nguyên cấu trúc JSON gồm khóa `recipe` với đầy đủ các trường: name, description, category, "
    "cuisine, vietnam_region, servings, preparation_time_minutes, cooking_time_minutes, "
    "total_time_minutes, difficulty, taste_profile, dietary_tags, allergens_present, "
    "ingredients (có `source` và `allergens`), instructions (có `step`, `instruction`, "
    "`duration_minutes`, `doneness_cue`), equipment, storage_and_reheating. "
    "Chỉ trả về duy nhất 1 JSON object hợp lệ, không kèm văn bản bên ngoài."
)

REQUIRED_INPUT_KEYS = (
    "available_ingredients",
    "pantry_staples",
    "preferred_cuisine",
    "dietary_preference",
    "preferred_region",
    "taste_preferences",
    "servings",
    "maximum_time_minutes",
    "difficulty",
)

REQUIRED_RECIPE_KEYS = (
    "name",
    "description",
    "category",
    "cuisine",
    "vietnam_region",
    "servings",
    "preparation_time_minutes",
    "cooking_time_minutes",
    "total_time_minutes",
    "difficulty",
    "taste_profile",
    "dietary_tags",
    "allergens_present",
    "ingredients",
    "instructions",
    "equipment",
    "storage_and_reheating",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Validate base_recipes_clean.jsonl and create train/val JSONL for Kaggle."
    )
    parser.add_argument("--input", "-i", type=Path, required=True, help="Path to base_recipes_clean.jsonl")
    parser.add_argument(
        "--output-dir",
        "-o",
        type=Path,
        default=Path(__file__).resolve().parent / "dataset",
        help="Output directory for prepared JSONL splits",
    )
    parser.add_argument("--val-ratio", type=float, default=0.1, help="Validation split ratio (0 < r < 0.5)")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for stratified split")
    return parser.parse_args()


def require_non_empty_str(value: Any, field: str, line_no: int) -> None:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Dòng {line_no}: {field} phải là chuỗi không rỗng.")


def validate_base_row(row: Any, line_no: int) -> None:
    if not isinstance(row, dict):
        raise ValueError(f"Dòng {line_no}: mỗi dòng phải là một JSON object.")

    source_input = row.get("input")
    output = row.get("output")
    if not isinstance(source_input, dict) or not isinstance(output, dict):
        raise ValueError(f"Dòng {line_no}: thiếu 'input' hoặc 'output'.")

    for key in REQUIRED_INPUT_KEYS:
        if key not in source_input:
            raise ValueError(f"Dòng {line_no}: input thiếu '{key}'.")

    if not isinstance(source_input.get("available_ingredients"), list) or not source_input["available_ingredients"]:
        raise ValueError(f"Dòng {line_no}: input.available_ingredients không hợp lệ.")
    if not isinstance(source_input.get("pantry_staples"), list):
        raise ValueError(f"Dòng {line_no}: input.pantry_staples không hợp lệ.")

    recipe = output.get("recipe")
    if not isinstance(recipe, dict):
        raise ValueError(f"Dòng {line_no}: thiếu 'output.recipe'.")

    for key in REQUIRED_RECIPE_KEYS:
        if key not in recipe:
            raise ValueError(f"Dòng {line_no}: output.recipe thiếu '{key}'.")

    require_non_empty_str(recipe.get("name"), "recipe.name", line_no)
    require_non_empty_str(recipe.get("description"), "recipe.description", line_no)
    require_non_empty_str(recipe.get("category"), "recipe.category", line_no)
    require_non_empty_str(recipe.get("cuisine"), "recipe.cuisine", line_no)

    for time_key in ("preparation_time_minutes", "cooking_time_minutes", "total_time_minutes", "servings"):
        val = recipe.get(time_key)
        if not isinstance(val, int) or isinstance(val, bool) or val < 0:
            raise ValueError(f"Dòng {line_no}: recipe.{time_key} không hợp lệ.")

    allergens_present = recipe.get("allergens_present")
    ingredients = recipe.get("ingredients")
    instructions = recipe.get("instructions")

    if not isinstance(allergens_present, list):
        raise ValueError(f"Dòng {line_no}: allergens_present phải là mảng.")
    if not isinstance(ingredients, list) or not ingredients:
        raise ValueError(f"Dòng {line_no}: ingredients phải là mảng không rỗng.")
    if not isinstance(instructions, list) or not instructions:
        raise ValueError(f"Dòng {line_no}: instructions phải là mảng không rỗng.")

    ingredient_allergens: set[str] = set()
    for idx, ing in enumerate(ingredients):
        if not isinstance(ing, dict):
            raise ValueError(f"Dòng {line_no}: ingredients[{idx}] không hợp lệ.")
        require_non_empty_str(ing.get("name"), f"ingredients[{idx}].name", line_no)
        qty = ing.get("quantity")
        if not isinstance(qty, (int, float)) or isinstance(qty, bool) or qty <= 0:
            raise ValueError(f"Dòng {line_no}: ingredients[{idx}].quantity không hợp lệ.")
        require_non_empty_str(ing.get("unit"), f"ingredients[{idx}].unit", line_no)
        ing_allergens = ing.get("allergens")
        if not isinstance(ing_allergens, list):
            raise ValueError(f"Dòng {line_no}: ingredients[{idx}].allergens phải là mảng.")
        for item in ing_allergens:
            require_non_empty_str(item, f"ingredients[{idx}].allergens[]", line_no)
            ingredient_allergens.add(item.strip())

    for allergen in ingredient_allergens:
        if allergen not in allergens_present:
            raise ValueError(
                f"Dòng {line_no}: allergens_present thiếu dị nguyên '{allergen}' từ ingredients."
            )

    for idx, step in enumerate(instructions):
        if not isinstance(step, dict):
            raise ValueError(f"Dòng {line_no}: instructions[{idx}] không hợp lệ.")
        if not isinstance(step.get("step"), int) or step["step"] < 1:
            raise ValueError(f"Dòng {line_no}: instructions[{idx}].step không hợp lệ.")
        require_non_empty_str(step.get("instruction"), f"instructions[{idx}].instruction", line_no)


def stratified_split(rows: list[dict[str, Any]], val_ratio: float, seed: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    rng = random.Random(seed)
    by_category: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        by_category[row["output"]["recipe"]["category"]].append(row)

    train_rows: list[dict[str, Any]] = []
    val_rows: list[dict[str, Any]] = []

    for category in sorted(by_category):
        group = list(by_category[category])
        rng.shuffle(group)
        val_count = round(len(group) * val_ratio)
        if len(group) >= 2 and val_count == 0:
            val_count = 1
        if val_count >= len(group):
            val_count = max(0, len(group) - 1)
        val_rows.extend(group[:val_count])
        train_rows.extend(group[val_count:])

    rng.shuffle(train_rows)
    rng.shuffle(val_rows)
    return train_rows, val_rows


def to_chatml_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT_MODEL1},
            {"role": "user", "content": json.dumps(row["input"], ensure_ascii=False)},
            {"role": "assistant", "content": json.dumps(row["output"], ensure_ascii=False)},
        ]
    }


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def main() -> None:
    args = parse_args()
    if not (0.0 < args.val_ratio < 0.5):
        raise ValueError("--val-ratio phải nằm trong khoảng (0, 0.5).")
    if not args.input.is_file():
        raise FileNotFoundError(f"Không tìm thấy file nguồn: {args.input}")

    rows: list[dict[str, Any]] = []
    with args.input.open("r", encoding="utf-8") as handle:
        for line_no, raw in enumerate(handle, start=1):
            stripped = raw.strip()
            if not stripped:
                continue
            row = json.loads(stripped)
            validate_base_row(row, line_no)
            rows.append(row)

    if not rows:
        raise ValueError("File nguồn không có dữ liệu.")

    train_rows, val_rows = stratified_split(rows, args.val_ratio, args.seed)
    args.output_dir.mkdir(parents=True, exist_ok=True)

    write_jsonl(args.output_dir / "model1_train.jsonl", [to_chatml_row(r) for r in train_rows])
    write_jsonl(args.output_dir / "model1_val.jsonl", [to_chatml_row(r) for r in val_rows])
    write_jsonl(args.output_dir / "model1_val_raw.jsonl", val_rows)

    print(
        json.dumps(
            {
                "total_valid_rows": len(rows),
                "train_rows": len(train_rows),
                "val_rows": len(val_rows),
                "output_dir": str(args.output_dir.resolve()),
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
