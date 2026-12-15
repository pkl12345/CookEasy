import {
  Ingredient,
  Recipe,
  RecipeGenerationRequest,
  RecipeGenerationResult,
  User,
} from "@/types";

export interface AuthService {
  signIn(email: string, password: string): Promise<User>;
  signUp(name: string, email: string, password: string): Promise<User>;
  signOut(): Promise<void>;
}

export interface RecipeService {
  list(): Promise<Recipe[]>;
  getById(id: string): Promise<Recipe | null>;
  search(query: string): Promise<Recipe[]>;
}

export interface IngredientRecognitionService {
  recognize(imageUri: string): Promise<Ingredient[]>;
}

export interface AIRecipeService {
  generate(request: RecipeGenerationRequest): Promise<Recipe[]>;
  generateDetailed?(request: RecipeGenerationRequest): Promise<RecipeGenerationResult>;
}
