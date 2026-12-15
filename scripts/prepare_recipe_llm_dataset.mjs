#!/usr/bin/env node
/**
 * Validate base_recipes_clean.jsonl and build stratified Train/Validation JSONL
 * files for Kaggle fine-tuning (Cách A: Model 1 base recipe generator) plus
 * Stage 2 special-request seed candidates.
 */

import fs from "node:fs";
import path from "node:path";

const SYSTEM_PROMPT_MODEL1 = [
  "Bạn là đầu bếp chuyên nghiệp về ẩm thực Việt Nam.",
  "Dựa trên danh sách nguyên liệu có sẵn, gia vị cơ bản, vùng miền, khẩu vị, khẩu phần, thời gian tối đa và độ khó,",
  "hãy tạo đúng 1 công thức nấu ăn hoàn chỉnh dưới dạng JSON hợp lệ.",
  "Giữ nguyên cấu trúc JSON gồm khóa `recipe` với đầy đủ các trường: name, description, category, cuisine, vietnam_region,",
  "servings, preparation_time_minutes, cooking_time_minutes, total_time_minutes, difficulty, taste_profile,",
  "dietary_tags, allergens_present, ingredients (có `source` và `allergens`), instructions (có `step`, `instruction`,",
  "`duration_minutes`, `doneness_cue`), equipment, storage_and_reheating.",
  "Chỉ trả về duy nhất 1 JSON object hợp lệ, không kèm văn bản bên ngoài.",
].join(" ");

const MANDATORY_DISCLAIMER =
  "Gợi ý của AI chỉ nhằm hỗ trợ lên thực đơn, không thay thế tư vấn y tế hoặc dinh dưỡng từ chuyên gia.";

const REQUIRED_INPUT_KEYS = [
  "available_ingredients",
  "pantry_staples",
  "preferred_cuisine",
  "dietary_preference",
  "preferred_region",
  "taste_preferences",
  "servings",
  "maximum_time_minutes",
  "difficulty",
];

const REQUIRED_RECIPE_KEYS = [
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
];

const ALLERGEN_REQUEST_MAP = {
  "Cá": "Tôi bị dị ứng cá, tuyệt đối không dùng cá hay thành phần từ cá.",
  "Động vật giáp xác":
    "Tôi bị dị ứng tôm, cua và động vật giáp xác, tuyệt đối không ăn được.",
  "Động vật thân mềm":
    "Tôi bị dị ứng mực, nghêu, sò, hến (động vật thân mềm).",
  "Đậu nành": "Tôi bị dị ứng đậu nành và các chế phẩm từ đậu nành.",
  "Đậu phộng": "Tôi bị dị ứng đậu phộng (lạc) nặng.",
  "Trứng": "Tôi bị dị ứng trứng gà, trứng vịt và các loại trứng.",
  "Mè": "Tôi bị dị ứng mè (vừng).",
  "Sữa": "Tôi không dung nạp lactose / dị ứng sữa và chế phẩm từ sữa.",
};

function parseArgs(argv) {
  const args = {
    input: "",
    outputDir: "ml/recipe_llm/dataset",
    valRatio: 0.1,
    seed: 42,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if ((token === "--input" || token === "-i") && argv[i + 1]) {
      args.input = argv[++i];
    } else if ((token === "--output-dir" || token === "-o") && argv[i + 1]) {
      args.outputDir = argv[++i];
    } else if (token === "--val-ratio" && argv[i + 1]) {
      args.valRatio = Number(argv[++i]);
    } else if (token === "--seed" && argv[i + 1]) {
      args.seed = Number(argv[++i]);
    } else if (!token.startsWith("-") && !args.input) {
      args.input = token;
    } else {
      throw new Error(`Tham số không hợp lệ: ${token}`);
    }
  }

  if (!args.input) {
    throw new Error(
      "Thiếu đường dẫn file nguồn. Ví dụ: node scripts/prepare_recipe_llm_dataset.mjs --input \"C:\\Users\\asus\\Downloads\\base_recipes_clean.jsonl\"",
    );
  }
  if (!Number.isFinite(args.valRatio) || args.valRatio <= 0 || args.valRatio >= 0.5) {
    throw new Error("--val-ratio phải nằm trong khoảng (0, 0.5).");
  }
  if (!Number.isInteger(args.seed)) {
    throw new Error("--seed phải là số nguyên.");
  }

  return args;
}

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function shuffleInPlace(items, rng) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}

function assertNonEmptyString(value, field, lineNumber) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Dòng ${lineNumber}: ${field} phải là chuỗi không rỗng.`);
  }
}

function validateBaseRow(row, lineNumber) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new Error(`Dòng ${lineNumber}: mỗi dòng phải là một JSON object.`);
  }

  const { input, output } = row;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error(`Dòng ${lineNumber}: thiếu object 'input'.`);
  }
  if (!output || typeof output !== "object" || Array.isArray(output)) {
    throw new Error(`Dòng ${lineNumber}: thiếu object 'output'.`);
  }

  for (const key of REQUIRED_INPUT_KEYS) {
    if (!(key in input)) {
      throw new Error(`Dòng ${lineNumber}: input thiếu trường '${key}'.`);
    }
  }
  if (!Array.isArray(input.available_ingredients) || input.available_ingredients.length === 0) {
    throw new Error(`Dòng ${lineNumber}: input.available_ingredients phải có ít nhất 1 phần tử.`);
  }
  if (!Array.isArray(input.pantry_staples)) {
    throw new Error(`Dòng ${lineNumber}: input.pantry_staples phải là mảng.`);
  }

  const recipe = output.recipe;
  if (!recipe || typeof recipe !== "object" || Array.isArray(recipe)) {
    throw new Error(`Dòng ${lineNumber}: thiếu object 'output.recipe'.`);
  }

  for (const key of REQUIRED_RECIPE_KEYS) {
    if (!(key in recipe)) {
      throw new Error(`Dòng ${lineNumber}: output.recipe thiếu trường '${key}'.`);
    }
  }

  assertNonEmptyString(recipe.name, "recipe.name", lineNumber);
  assertNonEmptyString(recipe.description, "recipe.description", lineNumber);
  assertNonEmptyString(recipe.category, "recipe.category", lineNumber);
  assertNonEmptyString(recipe.cuisine, "recipe.cuisine", lineNumber);

  if (!Number.isInteger(recipe.servings) || recipe.servings <= 0) {
    throw new Error(`Dòng ${lineNumber}: recipe.servings không hợp lệ.`);
  }
  if (
    !Number.isInteger(recipe.preparation_time_minutes) ||
    !Number.isInteger(recipe.cooking_time_minutes) ||
    !Number.isInteger(recipe.total_time_minutes)
  ) {
    throw new Error(`Dòng ${lineNumber}: thời gian nấu trong recipe phải là số nguyên.`);
  }

  if (!Array.isArray(recipe.allergens_present)) {
    throw new Error(`Dòng ${lineNumber}: recipe.allergens_present phải là mảng.`);
  }
  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
    throw new Error(`Dòng ${lineNumber}: recipe.ingredients không được rỗng.`);
  }

  const ingredientAllergens = new Set();
  for (const [idx, ing] of recipe.ingredients.entries()) {
    if (!ing || typeof ing !== "object") {
      throw new Error(`Dòng ${lineNumber}: ingredients[${idx}] không hợp lệ.`);
    }
    assertNonEmptyString(ing.name, `ingredients[${idx}].name`, lineNumber);
    if (typeof ing.quantity !== "number" || !Number.isFinite(ing.quantity) || ing.quantity <= 0) {
      throw new Error(`Dòng ${lineNumber}: ingredients[${idx}].quantity không hợp lệ.`);
    }
    assertNonEmptyString(ing.unit, `ingredients[${idx}].unit`, lineNumber);
    if (!Array.isArray(ing.allergens)) {
      throw new Error(`Dòng ${lineNumber}: ingredients[${idx}].allergens phải là mảng.`);
    }
    for (const allergen of ing.allergens) {
      assertNonEmptyString(allergen, `ingredients[${idx}].allergens[]`, lineNumber);
      ingredientAllergens.add(allergen.trim());
    }
  }

  for (const allergen of ingredientAllergens) {
    if (!recipe.allergens_present.includes(allergen)) {
      throw new Error(
        `Dòng ${lineNumber}: allergens_present thiếu dị nguyên '${allergen}' có trong ingredients.`,
      );
    }
  }

  if (!Array.isArray(recipe.instructions) || recipe.instructions.length === 0) {
    throw new Error(`Dòng ${lineNumber}: recipe.instructions không được rỗng.`);
  }
  for (const [idx, step] of recipe.instructions.entries()) {
    if (!step || typeof step !== "object") {
      throw new Error(`Dòng ${lineNumber}: instructions[${idx}] không hợp lệ.`);
    }
    if (!Number.isInteger(step.step) || step.step < 1) {
      throw new Error(`Dòng ${lineNumber}: instructions[${idx}].step không hợp lệ.`);
    }
    assertNonEmptyString(step.instruction, `instructions[${idx}].instruction`, lineNumber);
  }
}

function stratifiedSplit(rows, valRatio, seed) {
  const rng = createRng(seed);
  const byCategory = new Map();

  for (const row of rows) {
    const category = row.output.recipe.category;
    if (!byCategory.has(category)) {
      byCategory.set(category, []);
    }
    byCategory.get(category).push(row);
  }

  const trainRows = [];
  const valRows = [];

  for (const [, group] of [...byCategory.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    shuffleInPlace(group, rng);
    let valCount = Math.round(group.length * valRatio);
    if (group.length >= 2 && valCount === 0) {
      valCount = 1;
    }
    if (valCount >= group.length) {
      valCount = Math.max(0, group.length - 1);
    }

    valRows.push(...group.slice(0, valCount));
    trainRows.push(...group.slice(valCount));
  }

  shuffleInPlace(trainRows, rng);
  shuffleInPlace(valRows, rng);
  return { trainRows, valRows };
}

function toChatMlRow(row) {
  return {
    messages: [
      { role: "system", content: SYSTEM_PROMPT_MODEL1 },
      { role: "user", content: JSON.stringify(row.input) },
      { role: "assistant", content: JSON.stringify(row.output) },
    ],
  };
}

function toGeminiRow(row) {
  return {
    systemInstruction: {
      role: "system",
      parts: [{ text: SYSTEM_PROMPT_MODEL1 }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: JSON.stringify(row.input) }],
      },
      {
        role: "model",
        parts: [{ text: JSON.stringify(row.output) }],
      },
    ],
  };
}

function buildStage2SeedRows(rows) {
  const seeds = [];
  for (const row of rows) {
    const recipe = row.output.recipe;
    const allergensPresent = recipe.allergens_present || [];

    // Group 1: Non-conflicting request
    const safeAllergen = Object.keys(ALLERGEN_REQUEST_MAP).find(
      (allergen) => !allergensPresent.includes(allergen),
    );
    if (safeAllergen) {
      seeds.push({
        scenario: "group_1_no_conflict",
        input: {
          special_requests: ALLERGEN_REQUEST_MAP[safeAllergen],
          recipe,
        },
        output: {
          status: "Giữ nguyên",
          warnings: [
            `Món ăn không chứa thành phần liên quan đến ${safeAllergen.toLowerCase()}, bạn có thể nấu theo công thức gốc.`,
            MANDATORY_DISCLAIMER,
          ],
          recipe,
        },
      });
    }

    // Group 3: Core ingredient conflict -> Cần đổi món
    const coreConflicts = recipe.ingredients.filter(
      (ing) =>
        ing.source === "available_ingredients" &&
        Array.isArray(ing.allergens) &&
        ing.allergens.length > 0,
    );
    if (coreConflicts.length > 0) {
      const targetIng = coreConflicts[0];
      const allergen = targetIng.allergens[0];
      const requestText = ALLERGEN_REQUEST_MAP[allergen];
      if (requestText) {
        seeds.push({
          scenario: "group_3_core_conflict",
          input: {
            special_requests: requestText,
            recipe,
          },
          output: {
            status: "Cần đổi món",
            warnings: [
              `Nguyên liệu chính "${targetIng.name}" chứa dị nguyên ${allergen}, không thể thay thế mà không làm mất bản chất món "${recipe.name}". Vui lòng chọn món ăn khác phù hợp hơn.`,
              MANDATORY_DISCLAIMER,
            ],
            recipe: null,
          },
        });
      }
    }
  }
  return seeds;
}

function writeJsonl(filePath, rows) {
  const content = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
  fs.writeFileSync(filePath, content, "utf8");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(args.input);
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Không tìm thấy file nguồn: ${inputPath}`);
  }

  const rawLines = fs
    .readFileSync(inputPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    throw new Error("File nguồn rỗng.");
  }

  const rows = [];
  const categoryStats = new Map();
  const regionStats = new Map();

  for (let i = 0; i < rawLines.length; i += 1) {
    let parsed;
    try {
      parsed = JSON.parse(rawLines[i]);
    } catch (error) {
      throw new Error(`Dòng ${i + 1}: Lỗi cú pháp JSON (${error.message}).`);
    }
    validateBaseRow(parsed, i + 1);
    rows.push(parsed);

    const cat = parsed.output.recipe.category;
    const reg = parsed.output.recipe.vietnam_region || "Khác";
    categoryStats.set(cat, (categoryStats.get(cat) || 0) + 1);
    regionStats.set(reg, (regionStats.get(reg) || 0) + 1);
  }

  const { trainRows, valRows } = stratifiedSplit(rows, args.valRatio, args.seed);

  const outDir = path.resolve(args.outputDir);
  fs.mkdirSync(outDir, { recursive: true });

  writeJsonl(path.join(outDir, "model1_train.jsonl"), trainRows.map(toChatMlRow));
  writeJsonl(path.join(outDir, "model1_val.jsonl"), valRows.map(toChatMlRow));
  writeJsonl(path.join(outDir, "model1_val_raw.jsonl"), valRows);
  writeJsonl(path.join(outDir, "model1_train_gemini.jsonl"), trainRows.map(toGeminiRow));
  writeJsonl(path.join(outDir, "model1_val_gemini.jsonl"), valRows.map(toGeminiRow));

  const stage2Seeds = buildStage2SeedRows(rows);
  writeJsonl(path.join(outDir, "stage2_seed_group1_group3.jsonl"), stage2Seeds);

  const summary = {
    total_valid_rows: rows.length,
    train_rows: trainRows.length,
    val_rows: valRows.length,
    stage2_seed_rows: stage2Seeds.length,
    categories: Object.fromEntries(categoryStats),
    regions: Object.fromEntries(regionStats),
    output_dir: outDir,
  };

  console.log(JSON.stringify(summary, null, 2));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
