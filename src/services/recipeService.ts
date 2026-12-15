
import { supabase } from "@/lib/supabase";
import {
  Difficulty,
  Ingredient,
  Recipe,
  RecipeInstruction,
} from "@/types";

// ==========================================
// TYPES
// ==========================================

type CategoryRelation = {
  name: string;
} | null;

type IngredientRelation = {
  id: string;
  name: string;
} | null;

type RecipeIngredientRow = {
  id: string;
  quantity: string | null;
  notes: string | null;
  custom_name: string | null;
  ingredients: IngredientRelation;
};

type RecipeStepRow = {
  id: string;
  step_number: number;
  instruction: string;
  image_url: string | null;
  duration_minutes: number | null;
};

type RecipeRow = {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  cooking_time: number | null;
  difficulty: string | null;
  servings: number;
  created_at: string | null;
  updated_at: string;
  owner_id: string | null;
  categories: CategoryRelation;
  recipe_ingredients: RecipeIngredientRow[];
  recipe_steps: RecipeStepRow[];
};

export interface RecipeCategory {
  id: string;
  name: string;
}

export interface SaveRecipeInput {
  recipe: Recipe;
  source?: "ai" | "manual";
  isPublic?: boolean;
}

// ==========================================
// SELECT QUERY
// ==========================================

const RECIPE_SELECT = `
  id,
  title,
  description,
  image_url,
  cooking_time,
  difficulty,
  servings,
  created_at,
  updated_at,
  owner_id,
  categories(name),
  recipe_ingredients(
    id,
    quantity,
    notes,
    custom_name,
    ingredients(id, name)
  ),
  recipe_steps(
    id,
    step_number,
    instruction,
    image_url,
    duration_minutes
  )
`;

// ==========================================
// DATA MAPPING
// ==========================================

function mapDifficulty(value: string | null): Difficulty {
  if (value === "Medium" || value === "Hard") {
    return value;
  }

  return "Easy";
}

function mapQuantity(value: string | null): {
  quantity?: number;
  unit?: string;
} {
  if (!value) return {};

  const match = value.trim().match(/^(\d+(?:\.\d+)?)(?:\s*(.*))$/);

  if (!match || !match[1]) {
    return { unit: value };
  }

  return {
    quantity: Number(match[1]),
    unit: match[2]?.trim() || undefined,
  };
}

function mapIngredients(rows: RecipeIngredientRow[]): Ingredient[] {
  return rows.map((row) => {
    const quantity = mapQuantity(row.quantity);

    return {
      id: row.ingredients?.id ?? row.id,
      name:
        row.ingredients?.name ??
        row.custom_name ??
        "Nguyên liệu chưa rõ",
      ...quantity,
    };
  });
}

function mapInstructions(rows: RecipeStepRow[]): RecipeInstruction[] {
  return [...rows]
    .sort((a, b) => a.step_number - b.step_number)
    .map((step) => ({
      id: step.id,
      title: `Bước ${step.step_number}`,
      description: step.instruction,
      duration: step.duration_minutes ?? undefined,
      imageUrl: step.image_url ?? undefined,
    }));
}

function mapRecipe(row: RecipeRow): Recipe {
  const cookingTime = row.cooking_time ?? 0;

  return {
    id: row.id,
    name: row.title,
    description: row.description ?? "",
    imageUrl: row.image_url ?? "",
    ingredients: mapIngredients(row.recipe_ingredients ?? []),
    instructions: mapInstructions(row.recipe_steps ?? []),
    preparationTime: 0,
    cookingTime,
    totalTime: cookingTime,
    servings: row.servings,
    difficulty: mapDifficulty(row.difficulty),
    category: row.categories?.name ?? "Other",
    cuisine: "Various",
    authorId: row.owner_id ?? "",
    createdAt: row.created_at ?? "",
    updatedAt: row.updated_at,
  };
}

// ==========================================
// GET ALL PUBLIC RECIPES
// ==========================================

export async function getRecipeLibrary(userId: string, favoriteIds: string[]) {
  const owned = supabase.from("recipes").select(RECIPE_SELECT).eq("owner_id", userId);
  const favorites = favoriteIds.length
    ? supabase.from("recipes").select(RECIPE_SELECT).in("id", favoriteIds)
    : Promise.resolve({ data: [], error: null });
  const [ownedResult, favoriteResult] = await Promise.all([owned, favorites]);
  const error = ownedResult.error ?? favoriteResult.error;
  if (error) return { recipes: [] as Recipe[], error: error.message };

  const entries = [...(ownedResult.data ?? []), ...(favoriteResult.data ?? [])] as unknown as RecipeRow[];
  const unique = new Map(entries.map((row) => [row.id, mapRecipe(row)]));
  return {
    recipes: [...unique.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    error: null,
  };
}

export async function getRecipes() {
  const { data, error } = await supabase
    .from("recipes")
    .select(RECIPE_SELECT)
    .eq("is_public", true)
    .order("created_at", { ascending: false });

  if (error) {
    return {
      recipes: [] as Recipe[],
      error: error.message,
    };
  }

  return {
    recipes: ((data ?? []) as unknown as RecipeRow[]).map(mapRecipe),
    error: null,
  };
}

// ==========================================
// GET ONE RECIPE BY ID
// ==========================================

export async function getRecipeById(recipeId: string) {
  const { data, error } = await supabase
    .from("recipes")
    .select(RECIPE_SELECT)
    .eq("id", recipeId)
    .maybeSingle();

  if (error) {
    return {
      recipe: null,
      error: error.message,
    };
  }

  return {
    recipe: data
      ? mapRecipe(data as unknown as RecipeRow)
      : null,
    error: null,
  };
}

// ==========================================
// GET RECIPES BY CATEGORY
// ==========================================

export async function getRecipesByCategory(categoryName: string) {
  const { data, error } = await supabase
    .from("recipes")
    .select(RECIPE_SELECT)
    .eq("is_public", true)
    .order("created_at", { ascending: false });

  if (error) {
    return {
      recipes: [] as Recipe[],
      error: error.message,
    };
  }

  const recipes = ((data ?? []) as unknown as RecipeRow[])
    .map(mapRecipe)
    .filter(
      (recipe) =>
        recipe.category.toLowerCase() === categoryName.toLowerCase()
    );

  return {
    recipes,
    error: null,
  };
}

// ==========================================
// GET CATEGORIES
// ==========================================

export async function getCategories() {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name")
    .order("name", { ascending: true });

  if (error) {
    return {
      categories: [] as RecipeCategory[],
      error: error.message,
    };
  }

  return {
    categories: (data ?? []) as RecipeCategory[],
    error: null,
  };
}

// ==========================================
// SAVE RECIPE
// ==========================================

export async function saveRecipe({
  recipe,
  source = "manual",
  isPublic = false,
}: SaveRecipeInput) {
  // 1. Get authenticated user
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      recipeId: null,
      error: authError?.message ?? "Vui lòng đăng nhập để lưu công thức.",
    };
  }

  // 2. Find category ID
  let categoryId: string | null = null;

  if (recipe.category && recipe.category !== "Other") {
    const { data: category, error: categoryError } = await supabase
      .from("categories")
      .select("id")
      .eq("name", recipe.category)
      .maybeSingle();

    if (categoryError) {
      return {
        recipeId: null,
        error: categoryError.message,
      };
    }

    categoryId = category?.id ?? null;
  }

  const { data: recipeId, error } = await supabase.rpc("save_cookeasy_recipe", {
    recipe_data: {
      title: recipe.name,
      description: recipe.description || null,
      image_url: recipe.imageUrl || null,
      cooking_time: recipe.totalTime || recipe.cookingTime || null,
      difficulty: recipe.difficulty,
      servings: recipe.servings || 1,
      category_id: categoryId,
      is_public: isPublic,
      source,
    },
    ingredients_data: recipe.ingredients.map((ingredient) => ({
      custom_name: ingredient.name,
      quantity:
        ingredient.quantity !== undefined
          ? `${ingredient.quantity}${ingredient.unit ? ` ${ingredient.unit}` : ""}`
          : ingredient.unit ?? null,
    })),
    steps_data: recipe.instructions.map((step, index) => ({
      step_number: index + 1,
      instruction: step.description,
      image_url: step.imageUrl ?? null,
      duration_minutes: step.duration ?? null,
    })),
  });

  return {
    recipeId: typeof recipeId === "string" ? recipeId : null,
    error: error?.message ?? null,
  };
}
