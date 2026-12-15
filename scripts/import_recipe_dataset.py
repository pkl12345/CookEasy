#!/usr/bin/env python3
"""Validate CookEasy JSONL and import its examples into Supabase."""

import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SUCCESS = "Thành công"
UNSAFE = "Không thể đáp ứng an toàn"
VALID_STATUSES = {SUCCESS, UNSAFE}
MAX_BATCH_SIZE = 50


def require_text(value, field, line_number, allow_empty=False):
    if not isinstance(value, str) or (not allow_empty and not value.strip()):
        raise ValueError(f"Dòng {line_number}: trường {field} không hợp lệ.")
    return value.strip()


def normalize_row(row, line_number):
    if not isinstance(row, dict):
        raise ValueError(f"Dòng {line_number}: mỗi dòng phải là một object JSON.")

    source_input = row.get("input")
    output = row.get("output")
    if not isinstance(source_input, dict) or not isinstance(output, dict):
        raise ValueError(f"Dòng {line_number}: thiếu input hoặc output.")

    for field in ("available_ingredients", "pantry_staples"):
        items = source_input.get(field, [])
        if not isinstance(items, list) or any(
            not isinstance(item, dict)
            or not isinstance(item.get("name"), str)
            or not item["name"].strip()
            for item in items
        ):
            raise ValueError(
                f"Dòng {line_number}: input.{field} không hợp lệ."
            )

    status = output.get("status")
    if status not in VALID_STATUSES:
        raise ValueError(f"Dòng {line_number}: trạng thái output không hợp lệ.")

    recipe = output.get("recipe")
    if status == SUCCESS:
        if not isinstance(recipe, dict):
            raise ValueError(f"Dòng {line_number}: mẫu thành công thiếu recipe.")
        name = require_text(recipe.get("name"), "recipe.name", line_number)
        cuisine = require_text(recipe.get("cuisine"), "recipe.cuisine", line_number)
        ingredients = recipe.get("ingredients")
        instructions = recipe.get("instructions")
        if not isinstance(ingredients, list) or not ingredients:
            raise ValueError(f"Dòng {line_number}: recipe.ingredients phải có dữ liệu.")
        if not isinstance(instructions, list) or not instructions:
            raise ValueError(f"Dòng {line_number}: recipe.instructions phải có dữ liệu.")

        ingredient_names = []
        allergens = set()
        for ingredient in ingredients:
            if not isinstance(ingredient, dict):
                raise ValueError(f"Dòng {line_number}: nguyên liệu không hợp lệ.")
            ingredient_names.append(
                require_text(ingredient.get("name"), "ingredient.name", line_number)
            )
            listed_allergens = ingredient.get("allergens", [])
            if not isinstance(listed_allergens, list) or any(
                not isinstance(item, str) for item in listed_allergens
            ):
                raise ValueError(f"Dòng {line_number}: dị nguyên không hợp lệ.")
            allergens.update(item.strip() for item in listed_allergens if item.strip())

        for instruction in instructions:
            if not isinstance(instruction, dict):
                raise ValueError(f"Dòng {line_number}: bước nấu không hợp lệ.")
            require_text(
                instruction.get("instruction"),
                "instruction.instruction",
                line_number,
            )

        region = recipe.get("vietnam_region")
        if region not in (None, "Bắc", "Trung", "Nam"):
            raise ValueError(f"Dòng {line_number}: vietnam_region không hợp lệ.")
        servings = recipe.get("servings")
        total_time = recipe.get("total_time_minutes")
        if not isinstance(servings, int) or servings < 1:
            raise ValueError(f"Dòng {line_number}: servings không hợp lệ.")
        if not isinstance(total_time, int) or total_time < 0:
            raise ValueError(f"Dòng {line_number}: total_time_minutes không hợp lệ.")

        search_text = " ".join(
            [
                name,
                cuisine,
                str(recipe.get("category", "")),
                " ".join(ingredient_names),
                " ".join(
                    step["instruction"].strip()
                    for step in instructions
                    if isinstance(step.get("instruction"), str)
                ),
            ]
        )
        category = require_text(
            recipe.get("category"), "recipe.category", line_number
        )
        difficulty = require_text(
            recipe.get("difficulty"), "recipe.difficulty", line_number
        )
    else:
        if recipe is not None:
            raise ValueError(
                f"Dòng {line_number}: mẫu từ chối an toàn phải có recipe là null."
            )
        name = cuisine = category = difficulty = None
        region = None
        servings = total_time = None
        available = source_input.get("available_ingredients", [])
        pantry = source_input.get("pantry_staples", [])
        ingredient_names = [
            item.get("name")
            for item in [*available, *pantry]
            if isinstance(item, dict) and isinstance(item.get("name"), str)
        ]
        allergens = set()
        search_text = " ".join(ingredient_names)

    available_ingredients = source_input.get("available_ingredients", [])
    pantry_staples = source_input.get("pantry_staples", [])
    available_names = [
        item["name"].strip()
        for item in [*available_ingredients, *pantry_staples]
        if isinstance(item, dict)
        and isinstance(item.get("name"), str)
        and item["name"].strip()
    ]

    canonical = json.dumps(
        {"input": source_input, "output": output},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    record_id = hashlib.sha256(canonical).hexdigest()

    return {
        "id": record_id,
        "status": status,
        "source_input": source_input,
        "recipe": recipe,
        "warnings": output.get("warnings", []),
        "ingredient_names": sorted(
            {item.strip() for item in ingredient_names if item.strip()}
        ),
        "available_ingredient_names": sorted(set(available_names)),
        "cuisine": cuisine,
        "vietnam_region": region,
        "category": category,
        "servings": servings,
        "total_time_minutes": total_time,
        "difficulty": difficulty,
        "allergens": sorted(allergens),
        "search_text": search_text[:12000],
    }


def read_dataset(path):
    records = []
    seen = set()
    duplicates = 0
    with path.open("r", encoding="utf-8-sig") as dataset:
        for line_number, line in enumerate(dataset, start=1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
                record = normalize_row(row, line_number)
            except (json.JSONDecodeError, ValueError, TypeError) as error:
                raise ValueError(f"{error}") from error
            if record["id"] in seen:
                duplicates += 1
                continue
            seen.add(record["id"])
            records.append(record)
    if not records:
        raise ValueError("Không tìm thấy mẫu JSONL hợp lệ.")
    return records, duplicates


def upload_records(records, supabase_url, service_role_key):
    parsed_url = urllib.parse.urlparse(supabase_url)
    if parsed_url.scheme != "https" or not parsed_url.netloc:
        raise RuntimeError("SUPABASE_URL phải là URL HTTPS hợp lệ.")

    endpoint = (
        supabase_url.rstrip("/")
        + "/rest/v1/recipe_knowledge?on_conflict=id"
    )
    headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }

    for start in range(0, len(records), MAX_BATCH_SIZE):
        batch = records[start : start + MAX_BATCH_SIZE]
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(batch, ensure_ascii=False).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                if response.status not in (200, 201, 204):
                    raise RuntimeError(
                        f"Supabase trả về HTTP {response.status} khi nạp dữ liệu."
                    )
        except urllib.error.HTTPError as error:
            detail = error.read(1000).decode("utf-8", errors="replace")
            raise RuntimeError(
                f"Supabase từ chối lô dữ liệu (HTTP {error.code}): {detail}"
            ) from error
        except urllib.error.URLError as error:
            raise RuntimeError(
                f"Không kết nối được Supabase: {error.reason}"
            ) from error

        print(f"Đã nạp {min(start + len(batch), len(records))}/{len(records)} mẫu.")


def main():
    parser = argparse.ArgumentParser(
        description="Kiểm tra và nạp JSONL công thức vào Supabase."
    )
    parser.add_argument("dataset", type=Path, help="Đường dẫn tới file JSONL")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Chỉ kiểm tra và thống kê, không gửi dữ liệu lên Supabase.",
    )
    parser.add_argument(
        "--normalized-output",
        type=Path,
        help="Ghi các bản ghi đã chuẩn hóa thành JSONL để tải xuống/kiểm tra.",
    )
    args = parser.parse_args()

    if not args.dataset.is_file():
        parser.error(f"Không tìm thấy file: {args.dataset}")

    try:
        records, duplicates = read_dataset(args.dataset)
        successful = sum(record["status"] == SUCCESS for record in records)
        rejected = len(records) - successful
        print(
            f"Hợp lệ: {len(records)} mẫu "
            f"({successful} thành công, {rejected} từ chối an toàn), "
            f"đã bỏ {duplicates} mẫu trùng."
        )
        if args.normalized_output:
            args.normalized_output.parent.mkdir(parents=True, exist_ok=True)
            with args.normalized_output.open("w", encoding="utf-8", newline="\n") as output:
                for record in records:
                    output.write(
                        json.dumps(record, ensure_ascii=False, separators=(",", ":"))
                        + "\n"
                    )
            print(f"Đã ghi JSONL đã chuẩn hóa: {args.normalized_output}")
        if args.dry_run:
            return

        supabase_url = os.environ.get("SUPABASE_URL", "").strip()
        service_role_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        if not supabase_url or not service_role_key:
            raise RuntimeError(
                "Cần đặt SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY "
                "trong Kaggle Secrets trước khi nạp dữ liệu."
            )

        upload_records(records, supabase_url, service_role_key)
        print("Hoàn tất nạp dataset vào bảng recipe_knowledge.")
    except (OSError, ValueError, RuntimeError) as error:
        print(f"Lỗi: {error}", file=sys.stderr)
        raise SystemExit(1) from error


if __name__ == "__main__":
    main()
