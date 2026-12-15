
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  LoadingIndicator,
  PrimaryButton,
  RecipeCard,
  Screen,
  SecondaryButton,
} from "@/components/ui";

import { colors, radius, spacing, typography } from "@/constants/theme";
import { useApp } from "@/contexts/AppContext";
import { aiRecipeService } from "@/services/aiRecipeService";
import { saveRecipe } from "@/services/recipeService";
import { Recipe, RecipeAdjustmentStatus, RecipeGenerationRequest } from "@/types";

export function RecipeResultsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    cuisine?: string | string[];
    diet?: string | string[];
    region?: string | string[];
    spiciness?: string | string[];
    saltiness?: string | string[];
    sweetness?: string | string[];
    servings?: string | string[];
    time?: string | string[];
    difficulty?: string | string[];
    specialRequirements?: string | string[];
  }>();

  const { ingredients, favorites, toggleFavorite } = useApp();

  const [results, setResults] = useState<Recipe[]>([]);
  const [adjustmentStatus, setAdjustmentStatus] = useState<RecipeAdjustmentStatus | undefined>(
    undefined,
  );
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingIds, setSavingIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  const getParam = (value: string | string[] | undefined, fallback: string) =>
    Array.isArray(value) ? value[0] ?? fallback : value ?? fallback;

  const generate = async () => {
    setLoading(true);
    setResults([]);
    setAdjustmentStatus(undefined);
    setWarnings([]);
    setSavedIds([]);
    setSavingIds([]);

    try {
      const cuisine = getParam(params.cuisine, "Any cuisine");
      const diet = getParam(params.diet, "No restrictions");
      const region = getParam(params.region, "Any region");
      const spiciness = getParam(params.spiciness, "Mild");
      const saltiness = getParam(params.saltiness, "Medium");
      const sweetness = getParam(params.sweetness, "Medium");
      const servings = Number(getParam(params.servings, "2"));
      const maximumCookingTime = Number.parseInt(
        getParam(params.time, "30 min"),
        10,
      );
      const difficulty = getParam(params.difficulty, "Easy");
      const specialRequirements = getParam(
        params.specialRequirements,
        "",
      ).trim();
      const cuisineLabels: Record<string, string> = {
        Vietnamese: "Ẩm thực Việt Nam",
        Italian: "Ẩm thực Ý",
        Asian: "Ẩm thực châu Á",
        Mexican: "Ẩm thực Mexico",
      };
      const regionLabels: Record<string, "Bắc" | "Trung" | "Nam"> = {
        Northern: "Bắc",
        Central: "Trung",
        Southern: "Nam",
      };
      const dietLabels: Record<string, string> = {
        Vegetarian: "Ăn chay",
        "High protein": "Giàu đạm",
      };
      const tasteLevels: Record<string, number> = {
        "No spicy": 0,
        Mild: 1,
        Low: 1,
        Medium: 3,
        High: 5,
        Spicy: 5,
      };
      const recipeDifficulty =
        difficulty === "Easy" ||
        difficulty === "Medium" ||
        difficulty === "Hard"
          ? difficulty
          : undefined;

      const request: RecipeGenerationRequest = {
        ingredients,
        preferences: {
          dietaryPreferences: dietLabels[diet] ? [dietLabels[diet]] : [],
          preferredCuisine: cuisineLabels[cuisine]
            ? [cuisineLabels[cuisine]]
            : [],
          defaultServings: Number.isInteger(servings) ? servings : 2,
          maximumCookingTime: Number.isInteger(maximumCookingTime)
            ? maximumCookingTime
            : 30,
          preferredRegion: regionLabels[region] ?? null,
          tastePreferences: {
            spicy: tasteLevels[spiciness] ?? 1,
            salty: tasteLevels[saltiness] ?? 3,
            sweet: tasteLevels[sweetness] ?? 3,
          },
          specialRequirements,
        },
        ...(recipeDifficulty ? { difficulty: recipeDifficulty } : {}),
      };
      const value = await aiRecipeService.generateDetailed(request);

      setResults(value.recipes);
      setAdjustmentStatus(value.status);
      setWarnings(value.warnings ?? []);
    } catch (error) {
      Alert.alert(
        "Không thể tạo công thức",
        error instanceof Error
          ? error.message
          : "Không thể tạo công thức. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  // Save one recipe to Supabase
  const handleSaveRecipe = async (recipe: Recipe) => {
    if (savingIds.includes(recipe.id) || savedIds.includes(recipe.id)) {
      return;
    }

    setSavingIds((current) => [...current, recipe.id]);

    try {
      const result = await saveRecipe({
        recipe,
        source: "ai",
        isPublic: false,
      });

      if (result.error || !result.recipeId) {
        Alert.alert(
          "Không thể lưu công thức",
          result.error ?? "Vui lòng thử lại."
        );
        return;
      }

      // Replace the temporary generation ID with the saved Supabase ID.
      setResults((current) =>
        current.map((item) =>
          item.id === recipe.id
            ? { ...item, id: result.recipeId! }
            : item
        )
      );

      setSavedIds((current) => [...current, result.recipeId!]);

      Alert.alert(
        "Đã lưu công thức!",
        `Món ${recipe.name} đã được lưu vào sổ tay của bạn.`
      );
    } catch (error) {
      Alert.alert(
        "Không thể lưu công thức",
        error instanceof Error
          ? error.message
          : "Đã xảy ra lỗi ngoài dự kiến."
      );
    } finally {
      setSavingIds((current) =>
        current.filter((id) => id !== recipe.id)
      );
    }
  };

  // Open recipe details using the real Supabase ID
  const handleViewRecipe = (recipe: Recipe) => {
    if (!savedIds.includes(recipe.id)) {
      Alert.alert(
        "Hãy lưu công thức trước",
        "Vui lòng lưu công thức này trước khi xem chi tiết."
      );
      return;
    }

    router.push(`/recipes/${recipe.id}`);
  };

  useEffect(() => {
    generate();
  }, []);

  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingIndicator label="Đang tạo công thức từ nguyên liệu của bạn..." />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.back}
        >
          <Ionicons
            name="arrow-back"
            size={22}
            color={colors.text}
          />
        </Pressable>

        <View style={styles.heading}>
          <Text style={styles.title}>Công thức dành riêng cho bạn</Text>

          <Text style={styles.description}>
            Dựa trên {ingredients.length} nguyên liệu và sở thích của bạn.
          </Text>
        </View>
      </View>

      {warnings.length > 0 ? (
        <View
          style={[
            styles.notice,
            adjustmentStatus === "Cần đổi món" || adjustmentStatus === "Thay thế"
              ? styles.warningBanner
              : null,
          ]}
        >
          <Ionicons
            name={
              adjustmentStatus === "Cần đổi món"
                ? "alert-circle-outline"
                : "information-circle-outline"
            }
            size={18}
            color={adjustmentStatus === "Cần đổi món" ? colors.error : colors.warning}
          />
          <View style={styles.warningList}>
            {adjustmentStatus ? (
              <Text style={styles.warningTitle}>Trạng thái: {adjustmentStatus}</Text>
            ) : null}
            {warnings.map((warning, idx) => (
              <Text key={`${idx}-${warning}`} style={styles.noticeText}>
                • {warning}
              </Text>
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.notice}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={colors.info}
          />
          <Text style={styles.noticeText}>
            Công thức do AI gợi ý. Hãy kiểm tra dị ứng, nhãn sản phẩm và độ chín
            thực tế; gợi ý này không thay thế tư vấn y tế.
          </Text>
        </View>
      )}

      {results.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons
            name="restaurant-outline"
            size={44}
            color={colors.hint}
          />

          <Text style={styles.emptyTitle}>
            {adjustmentStatus === "Cần đổi món"
              ? "Cần đổi món để đảm bảo an toàn"
              : "Không tìm thấy công thức"}
          </Text>

          <Text style={styles.emptyDescription}>
            {adjustmentStatus === "Cần đổi món"
              ? "Món phù hợp nhất hiện tại xung đột nguyên liệu cốt lõi với yêu cầu đặc biệt của bạn. Hãy chọn nguyên liệu hoặc yêu cầu khác."
              : "Hãy thử lại với nguyên liệu hoặc yêu cầu khác."}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {results.map((recipe) => {
            const isSaved = savedIds.includes(recipe.id);
            const isSaving = savingIds.includes(recipe.id);

            return (
              <View key={recipe.id} style={styles.result}>
                <RecipeCard
                  recipe={recipe}
                  favorite={
                    isSaved && favorites.includes(recipe.id)
                  }
                  onFavorite={() => {
                    if (isSaved) {
                      void toggleFavorite(recipe.id);
                    }
                  }}
                  onPress={() => handleViewRecipe(recipe)}
                />

                {isSaved ? (
                  <>
                    <View style={styles.savedMessage}>
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={colors.success}
                      />
                      <Text style={styles.savedText}>
                        Đã lưu vào công thức của bạn
                      </Text>
                    </View>

                    <PrimaryButton
                      title="Xem công thức"
                      icon="book-outline"
                      onPress={() => handleViewRecipe(recipe)}
                    />
                  </>
                ) : (
                  <PrimaryButton
                    title={isSaving ? "Đang lưu..." : "Lưu công thức"}
                    icon="bookmark-outline"
                    disabled={isSaving}
                    onPress={() => handleSaveRecipe(recipe)}
                  />
                )}
              </View>
            );
          })}
        </View>
      )}

      <SecondaryButton
        title="Tạo lại công thức"
        icon="refresh-outline"
        onPress={generate}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },

  back: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  heading: {
    flex: 1,
  },

  title: {
    ...typography.title,
    color: colors.text,
  },

  description: {
    ...typography.description,
    color: colors.textSecondary,
  },

  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
    backgroundColor: colors.primaryLight,
    padding: spacing.sm,
    borderRadius: radius.input,
  },

  warningBanner: {
    backgroundColor: colors.orangeLight,
  },

  warningList: {
    flex: 1,
    gap: spacing.xxs,
  },

  warningTitle: {
    ...typography.caption,
    fontFamily: "Inter_600SemiBold",
    color: colors.text,
  },

  noticeText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },

  list: {
    gap: spacing.lg,
  },

  result: {
    gap: spacing.sm,
  },

  savedMessage: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },

  savedText: {
    ...typography.description,
    color: colors.success,
  },

  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },

  emptyTitle: {
    ...typography.cardTitle,
    color: colors.text,
  },

  emptyDescription: {
    ...typography.description,
    color: colors.textSecondary,
    textAlign: "center",
  },
});
