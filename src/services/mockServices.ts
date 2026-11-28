import { recipes } from "@/data/mockData";
import {
  IngredientRecognitionService,
  RecipeService,
} from "./contracts";

export const mockRecipeService: RecipeService = {
  async list() {
    return recipes;
  },
  async getById(id) {
    return recipes.find((recipe) => recipe.id === id) ?? null;
  },
  async search(query) {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return recipes;
    return recipes.filter(
      (recipe) =>
        recipe.name.toLowerCase().includes(normalized) ||
        recipe.ingredients.some((ingredient) => ingredient.name.toLowerCase().includes(normalized)),
    );
  },
};

export const mockIngredientRecognitionService: IngredientRecognitionService = {
  async recognize() {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return [
      { id: "scan-1", name: "Cà chua", quantity: 4, unit: "quả", confidence: 0.96 },
      { id: "scan-2", name: "Rau chân vịt non", quantity: 2, unit: "cốc", confidence: 0.91 },
      { id: "scan-3", name: "Phô mai parmesan", quantity: 120, unit: "g", confidence: 0.84 },
    ];
  },
};
