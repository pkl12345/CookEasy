import { supabase } from "@/lib/supabase";
import {
  Difficulty,
  Ingredient,
  Recipe,
  RecipeAdjustmentStatus,
  RecipeGenerationRequest,
  RecipeGenerationResult,
  RecipeInstruction,
} from "@/types";
import { AIRecipeService } from "./contracts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIngredient(value: unknown): value is Ingredient {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    (value.quantity === undefined || typeof value.quantity === "number") &&
    (value.unit === undefined || typeof value.unit === "string")
  );
}

function isInstruction(value: unknown): value is RecipeInstruction {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    (value.duration === undefined || typeof value.duration === "number")
  );
}

function isDifficulty(value: unknown): value is Difficulty {
  return value === "Easy" || value === "Medium" || value === "Hard";
}

function isRecipe(value: unknown): value is Recipe {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.description === "string" &&
    typeof value.imageUrl === "string" &&
    Array.isArray(value.ingredients) &&
    value.ingredients.every(isIngredient) &&
    Array.isArray(value.instructions) &&
    value.instructions.every(isInstruction) &&
    typeof value.preparationTime === "number" &&
    typeof value.cookingTime === "number" &&
    typeof value.totalTime === "number" &&
    typeof value.servings === "number" &&
    isDifficulty(value.difficulty) &&
    typeof value.category === "string" &&
    typeof value.cuisine === "string" &&
    typeof value.authorId === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function readErrorMessage(value: unknown): string | null {
  if (!isRecord(value)) return null;

  if (typeof value.error === "string") return value.error;
  if (typeof value.message === "string") return value.message;

  return null;
}

function isAdjustmentStatus(value: unknown): value is RecipeAdjustmentStatus {
  return value === "Giữ nguyên" || value === "Thay thế" || value === "Cần đổi món";
}

export const aiRecipeService: AIRecipeService & {
  generateDetailed(request: RecipeGenerationRequest): Promise<RecipeGenerationResult>;
} = {
  async generateDetailed(request: RecipeGenerationRequest): Promise<RecipeGenerationResult> {
    const { data, error } = await supabase.functions.invoke<unknown>("generate-recipes", {
      body: request,
    });

    if (error) {
      const response =
        "context" in error && error.context instanceof Response ? error.context : null;

      if (response) {
        let responseBody: unknown;
        try {
          responseBody = await response.clone().json();
        } catch {
          responseBody = null;
        }

        const errorMessage = readErrorMessage(responseBody);
        if (errorMessage) throw new Error(errorMessage);
      }

      throw new Error("Không thể kết nối dịch vụ tạo công thức. Vui lòng thử lại sau.");
    }

    if (!isRecord(data) || !Array.isArray(data.recipes)) {
      throw new Error("Dịch vụ AI trả về dữ liệu công thức không hợp lệ.");
    }

    const status = isAdjustmentStatus(data.status) ? data.status : undefined;
    const warnings = Array.isArray(data.warnings)
      ? data.warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
      : undefined;

    if (status === "Cần đổi món") {
      return { recipes: [], status, warnings };
    }

    if (data.recipes.length < 1 || data.recipes.length > 3) {
      throw new Error("Dịch vụ AI trả về dữ liệu công thức không hợp lệ.");
    }

    const recipes = data.recipes.filter(isRecipe);
    if (recipes.length !== data.recipes.length) {
      throw new Error("Dịch vụ AI trả về dữ liệu công thức không hợp lệ.");
    }

    return { recipes, status, warnings };
  },

  async generate(request: RecipeGenerationRequest) {
    const result = await this.generateDetailed(request);
    return result.recipes;
  },
};
