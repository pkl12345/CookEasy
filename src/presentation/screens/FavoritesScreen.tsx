
import { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { EmptyState, RecipeCard, Screen } from "@/components/ui";
import { colors, spacing, typography } from "@/constants/theme";
import { useApp } from "@/contexts/AppContext";
import { getRecipes } from "@/services/recipeService";
import type { Recipe } from "@/types";

export function FavoritesScreen() {
  const router = useRouter();
  const { user, authLoading, favorites, toggleFavorite } = useApp();

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRecipes = useCallback(async () => {
    if (authLoading) return;

    if (!user) {
      setRecipes([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const result = await getRecipes();

    if (result.error) {
      setError(result.error);
      setRecipes([]);
    } else {
      setRecipes(result.recipes);
    }

    setLoading(false);
  }, [user, authLoading]);

  useFocusEffect(
    useCallback(() => {
      loadRecipes();
    }, [loadRecipes]),
  );

  const saved = useMemo(
    () => recipes.filter((recipe) => favorites.includes(recipe.id)),
    [recipes, favorites],
  );

  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Món yêu thích</Text>
        <Text style={styles.description}>
          {saved.length
            ? `${saved.length} công thức đã lưu`
            : "Sổ tay nấu ăn của bạn"}
        </Text>
      </View>

      {loading || authLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.statusText}>Đang tải món yêu thích...</Text>
        </View>
      ) : error ? (
        <EmptyState
          icon="alert-circle-outline"
          title="Không thể tải món yêu thích"
          description={error}
          action="Thử lại"
          onAction={loadRecipes}
        />
      ) : !user ? (
        <EmptyState
          icon="person-outline"
          title="Đăng nhập để xem món yêu thích"
          description="Đăng nhập để xem sổ tay nấu ăn của bạn."
          action="Đăng nhập"
          onAction={() => router.push("/(auth)/login")}
        />
      ) : saved.length ? (
        <View style={styles.list}>
          {saved.map((recipe) => (
            <RecipeCard
              key={recipe.id}
              recipe={recipe}
              favorite
              onFavorite={() => toggleFavorite(recipe.id)}
              onPress={() => router.push(`/recipes/${recipe.id}`)}
            />
          ))}
        </View>
      ) : (
        <EmptyState
          icon="heart-outline"
          title="Lưu những món bạn yêu thích"
          description="Chạm vào biểu tượng trái tim trên công thức để lưu lại."
          action="Khám phá công thức"
          onAction={() => router.push("/(tabs)/discover")}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: spacing.xxs,
    marginTop: spacing.xs,
  },
  title: {
    ...typography.title,
    color: colors.text,
  },
  description: {
    ...typography.body,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.md,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  statusText: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
