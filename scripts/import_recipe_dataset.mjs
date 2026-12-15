#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const SUCCESS = "Thành công";
const UNSAFE = "Không thể đáp ứng an toàn";
const VALID_STATUSES = new Set([SUCCESS, UNSAFE]);
const MAX_BATCH_SIZE = 50;

function requireText(value, field, lineNumber) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Dòng ${lineNumber}: trường ${field} không hợp lệ.`);
  }
  return value.trim();
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function normalizeRow(row, lineNumber) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new Error(`Dòng ${lineNumber}: mỗi dòng phải là một object JSON.`);
  }
  const { input, output } = row;
  if (!input || typeof input !== "object" || !output || typeof output !== "object") {
    throw new Error(`Dòng ${lineNumber}: thiếu input hoặc output.`);
  }

  for (const field of ["available_ingredients", "pantry_staples"]) {
    const items = input[field] ?? [];
    if (
      !Array.isArray(items) ||
      items.some(
        (item) =>
          !item || typeof item !== "object" || typeof item.name !== "string" || !item.name.trim(),
      )
    ) {
      throw new Error(`Dòng ${lineNumber}: input.${field} không hợp lệ.`);
    }
  }

  const { status, recipe } = output;
  if (!VALID_STATUSES.has(status)) {
    throw new Error(`Dòng ${lineNumber}: trạng thái output không hợp lệ.`);
  }

  let name = null;
  let cuisine = null;
  let category = null;
  let region = null;
  let servings = null;
  let totalTime = null;
  let difficulty = null;
  let ingredientNames = [];
  const allergens = new Set();
  let searchText = "";

  if (status === SUCCESS) {
    if (!recipe || typeof recipe !== "object" || Array.isArray(recipe)) {
      throw new Error(`Dòng ${lineNumber}: mẫu thành công thiếu recipe.`);
    }
    name = requireText(recipe.name, "recipe.name", lineNumber);
    cuisine = requireText(recipe.cuisine, "recipe.cuisine", lineNumber);
    category = requireText(recipe.category, "recipe.category", lineNumber);
    difficulty = requireText(recipe.difficulty, "recipe.difficulty", lineNumber);
    if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
      throw new Error(`Dòng ${lineNumber}: recipe.ingredients phải có dữ liệu.`);
    }
    if (!Array.isArray(recipe.instructions) || recipe.instructions.length === 0) {
      throw new Error(`Dòng ${lineNumber}: recipe.instructions phải có dữ liệu.`);
    }

    for (const ingredient of recipe.ingredients) {
      if (!ingredient || typeof ingredient !== "object") {
        throw new Error(`Dòng ${lineNumber}: nguyên liệu không hợp lệ.`);
      }
      ingredientNames.push(requireText(ingredient.name, "ingredient.name", lineNumber));
      const listedAllergens = ingredient.allergens ?? [];
      if (
        !Array.isArray(listedAllergens) ||
        listedAllergens.some((item) => typeof item !== "string")
      ) {
        throw new Error(`Dòng ${lineNumber}: dị nguyên không hợp lệ.`);
      }
      for (const allergen of listedAllergens) {
        if (allergen.trim()) allergens.add(allergen.trim());
      }
    }

    const instructions = recipe.instructions.map((instruction) => {
      if (!instruction || typeof instruction !== "object") {
        throw new Error(`Dòng ${lineNumber}: bước nấu không hợp lệ.`);
      }
      return requireText(instruction.instruction, "instruction.instruction", lineNumber);
    });

    region = recipe.vietnam_region ?? null;
    if (![null, "Bắc", "Trung", "Nam"].includes(region)) {
      throw new Error(`Dòng ${lineNumber}: vietnam_region không hợp lệ.`);
    }
    servings = recipe.servings;
    totalTime = recipe.total_time_minutes;
    if (!Number.isInteger(servings) || servings < 1) {
      throw new Error(`Dòng ${lineNumber}: servings không hợp lệ.`);
    }
    if (!Number.isInteger(totalTime) || totalTime < 0) {
      throw new Error(`Dòng ${lineNumber}: total_time_minutes không hợp lệ.`);
    }
    searchText = [name, cuisine, category, ...ingredientNames, ...instructions].join(" ");
  } else {
    if (recipe !== null) {
      throw new Error(`Dòng ${lineNumber}: mẫu từ chối an toàn phải có recipe là null.`);
    }
    ingredientNames = [...(input.available_ingredients ?? []), ...(input.pantry_staples ?? [])].map(
      (item) => item.name.trim(),
    );
    searchText = ingredientNames.join(" ");
  }

  const availableIngredientNames = [
    ...(input.available_ingredients ?? []),
    ...(input.pantry_staples ?? []),
  ].map((item) => item.name.trim());
  const canonical = stableStringify({ input, output });
  const id = createHash("sha256").update(canonical, "utf8").digest("hex");

  return {
    id,
    status,
    source_input: input,
    recipe,
    warnings: Array.isArray(output.warnings) ? output.warnings : [],
    ingredient_names: [...new Set(ingredientNames)].sort(),
    available_ingredient_names: [...new Set(availableIngredientNames)].sort(),
    cuisine,
    vietnam_region: region,
    category,
    servings,
    total_time_minutes: totalTime,
    difficulty,
    allergens: [...allergens].sort(),
    search_text: searchText.slice(0, 12000),
  };
}

async function readDataset(path) {
  const contents = await readFile(path, "utf8");
  const lines = contents.replace(/^\uFEFF/, "").split(/\r?\n/);
  const records = [];
  const seen = new Set();
  let duplicates = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch (error) {
      throw new Error(`Dòng ${index + 1}: JSON không hợp lệ (${error.message}).`);
    }
    const record = normalizeRow(row, index + 1);
    if (seen.has(record.id)) {
      duplicates += 1;
      continue;
    }
    seen.add(record.id);
    records.push(record);
  }

  if (records.length === 0) {
    throw new Error("Không tìm thấy mẫu JSONL hợp lệ.");
  }
  return { records, duplicates };
}

async function writeNormalizedOutput(path, records) {
  const target = resolve(path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(
    target,
    `${records.map((record) => JSON.stringify(record)).join("\n")}\n`,
    "utf8",
  );
  console.log(`Đã ghi JSONL đã chuẩn hóa: ${target}`);
}

async function uploadRecords(records) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Cần đặt SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY trong môi trường.");
  }

  const parsedUrl = new URL(supabaseUrl);
  if (parsedUrl.protocol !== "https:") {
    throw new Error("SUPABASE_URL phải là URL HTTPS hợp lệ.");
  }

  const endpoint = new URL("/rest/v1/recipe_knowledge", parsedUrl);
  endpoint.searchParams.set("on_conflict", "id");
  for (let start = 0; start < records.length; start += MAX_BATCH_SIZE) {
    const batch = records.slice(start, start + MAX_BATCH_SIZE);
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(batch),
      });
    } catch (error) {
      throw new Error(`Không kết nối được Supabase: ${error.message}`);
    }

    if (![200, 201, 204].includes(response.status)) {
      const detail = (await response.text()).slice(0, 1000);
      throw new Error(`Supabase từ chối lô dữ liệu (HTTP ${response.status}): ${detail}`);
    }
    console.log(`Đã nạp ${Math.min(start + batch.length, records.length)}/${records.length} mẫu.`);
  }
  console.log("Hoàn tất nạp dataset vào bảng recipe_knowledge.");
}

function parseArguments(args) {
  const positional = [];
  let dryRun = false;
  let normalizedOutput = null;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--normalized-output") {
      normalizedOutput = args[index + 1];
      if (!normalizedOutput) {
        throw new Error("--normalized-output cần có đường dẫn.");
      }
      index += 1;
    } else if (arg.startsWith("--")) {
      throw new Error(`Tham số không được hỗ trợ: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) {
    throw new Error(
      "Cách dùng: node scripts/import_recipe_dataset.mjs <dataset.jsonl> [--dry-run] [--normalized-output <path>]",
    );
  }
  return { dataset: positional[0], dryRun, normalizedOutput };
}

try {
  const { dataset, dryRun, normalizedOutput } = parseArguments(process.argv.slice(2));
  const { records, duplicates } = await readDataset(dataset);
  const successful = records.filter((record) => record.status === SUCCESS).length;
  console.log(
    `Hợp lệ: ${records.length} mẫu (${successful} thành công, ${
      records.length - successful
    } từ chối an toàn), đã bỏ ${duplicates} mẫu trùng.`,
  );
  if (normalizedOutput) {
    await writeNormalizedOutput(normalizedOutput, records);
  }
  if (!dryRun) {
    await uploadRecords(records);
  }
} catch (error) {
  console.error(`Lỗi: ${error.message}`);
  process.exitCode = 1;
}
