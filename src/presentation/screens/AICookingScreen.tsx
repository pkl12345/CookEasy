
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  FilterChip,
  IngredientChip,
  IngredientInput,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from "@/components/ui";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useApp } from "@/contexts/AppContext";
import { localizeLabel } from "@/lib/locale";

export function AICookingScreen() {
  const router = useRouter();
  const { ingredients, setIngredients } = useApp();

  const [cuisine, setCuisine] = useState("Any cuisine");
  const [diet, setDiet] = useState("No restrictions");
  const [region, setRegion] = useState("Any region");
  const [spiciness, setSpiciness] = useState("Mild");
  const [saltiness, setSaltiness] = useState("Medium");
  const [sweetness, setSweetness] = useState("Medium");
  const [servings, setServings] = useState(2);
  const [time, setTime] = useState("30 min");
  const [difficulty, setDifficulty] = useState("Easy");
  const [specialRequirements, setSpecialRequirements] = useState("");

  const addIngredient = (name: string) => {
    const existingNames = new Set(
      ingredients.map((item) => item.name.trim().toLocaleLowerCase("vi-VN")),
    );
    const additions = name
      .split(/[,;\n]+/)
      .map((item) => item.trim())
      .filter((item) => {
        const key = item.toLocaleLowerCase("vi-VN");
        if (!key || existingNames.has(key)) return false;
        existingNames.add(key);
        return true;
      })
      .map((item, index) => ({
        id: `manual-${Date.now()}-${index}`,
        name: item,
      }));

    if (additions.some((item) => item.name.length > 100) || ingredients.length + additions.length > 30) {
      Alert.alert("Danh sách nguyên liệu quá dài", "Nhập tối đa 30 nguyên liệu, mỗi tên tối đa 100 ký tự.");
      return;
    }

    if (additions.length > 0) {
      setIngredients([...ingredients, ...additions]);
    }
  };

  const removeIngredient = (id: string) => {
    setIngredients(ingredients.filter((item) => item.id !== id));
  };

  const generateRecipes = () => {
    router.push({
      pathname: "/recipes/results",
      params: {
        cuisine,
        diet,
        region,
        spiciness,
        saltiness,
        sweetness,
        servings: String(servings),
        time,
        difficulty,
        specialRequirements: specialRequirements.trim(),
      },
    });
  };

  return (
    <Screen>
      <View style={styles.heading}>
        <View style={styles.aiMark}>
          <Ionicons name="sparkles" size={24} color={colors.orange} />
        </View>

        <View style={styles.headingCopy}>
          <Text style={styles.title}>Trợ lý nấu ăn AI</Text>
          <Text style={styles.description}>
            Cùng tạo nên những món ăn thật ngon nhé.
          </Text>
        </View>
      </View>

      <View style={styles.tip}>
        <Ionicons name="bulb-outline" size={20} color={colors.warning} />
        <Text style={styles.tipText}>
          Thêm những nguyên liệu bạn đang có. Bạn sẽ xem lại trước khi tạo công thức.
        </Text>
      </View>

      {/* Ingredients */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Nguyên liệu của bạn</Text>

        <IngredientInput onAdd={addIngredient} />

        {ingredients.length ? (
          <View style={styles.wrap}>
            {ingredients.map((ingredient) => (
              <IngredientChip
                key={ingredient.id}
                label={ingredient.name}
                onRemove={() => removeIngredient(ingredient.id)}
              />
            ))}
          </View>
        ) : (
          <Text style={styles.helper}>
            Thêm nguyên liệu thủ công hoặc dùng máy ảnh để quét.
          </Text>
        )}
      </View>

      {/* Ingredient scanning */}
      <View style={styles.scanActions}>
        <SecondaryButton
          title="Chụp ảnh"
          icon="camera-outline"
          onPress={() =>
            router.push({
              pathname: "/ingredients/scanner",
              params: { source: "camera" },
            })
          }
          style={styles.scanButton}
        />

        <SecondaryButton
          title="Thư viện ảnh"
          icon="images-outline"
          onPress={() =>
            router.push({
              pathname: "/ingredients/scanner",
              params: { source: "gallery" },
            })
          }
          style={styles.scanButton}
        />
      </View>

      {/* Existing preferences */}
      <PreferenceRow
        title="Ẩm thực"
        items={["Any cuisine", "Vietnamese", "Italian", "Asian", "Mexican"]}
        selected={cuisine}
        onSelect={setCuisine}
      />

      <PreferenceRow
        title="Chế độ ăn"
        items={["No restrictions", "Vegetarian", "High protein"]}
        selected={diet}
        onSelect={setDiet}
      />

      {/* Vietnamese taste */}
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Ionicons
            name="restaurant-outline"
            size={20}
            color={colors.primaryDark}
          />
          <Text style={styles.sectionTitle}>Khẩu vị Việt</Text>
        </View>

        <Text style={styles.fieldLabel}>Vùng miền yêu thích</Text>

        <PreferenceRow
          title=""
          items={[
            "Any region",
            "Northern",
            "Central",
            "Southern",
          ]}
          selected={region}
          onSelect={setRegion}
        />

        <Text style={styles.helper}>
          Chọn hương vị vùng miền bạn yêu thích.
        </Text>
      </View>

      {/* Taste preferences */}
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Ionicons
            name="options-outline"
            size={20}
            color={colors.primaryDark}
          />
          <Text style={styles.sectionTitle}>Khẩu vị</Text>
        </View>

        <PreferenceRow
          title="Độ cay"
          items={["No spicy", "Mild", "Medium", "Spicy"]}
          selected={spiciness}
          onSelect={setSpiciness}
        />

        <PreferenceRow
          title="Độ mặn"
          items={["Low", "Medium", "High"]}
          selected={saltiness}
          onSelect={setSaltiness}
        />

        <PreferenceRow
          title="Độ ngọt"
          items={["Low", "Medium", "High"]}
          selected={sweetness}
          onSelect={setSweetness}
        />
      </View>

      {/* Servings */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Số khẩu phần</Text>

        <View style={styles.counter}>
          <Pressable
            onPress={() => setServings(Math.max(1, servings - 1))}
            style={styles.counterButton}
          >
            <Ionicons name="remove" size={21} color={colors.primaryDark} />
          </Pressable>

          <Text style={styles.counterValue}>{servings}</Text>

          <Pressable
            onPress={() => setServings(Math.min(8, servings + 1))}
            style={styles.counterButton}
          >
            <Ionicons name="add" size={21} color={colors.primaryDark} />
          </Pressable>
        </View>
      </View>

      {/* Cooking time */}
      <PreferenceRow
        title="Thời gian nấu tối đa"
        items={["20 min", "30 min", "45 min", "60 min"]}
        selected={time}
        onSelect={setTime}
      />

      {/* Difficulty */}
      <PreferenceRow
        title="Độ khó"
        items={["Easy", "Medium", "Any level"]}
        selected={difficulty}
        onSelect={setDifficulty}
      />

      {/* Special requirements */}
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Ionicons
            name="create-outline"
            size={20}
            color={colors.primaryDark}
          />
          <Text style={styles.sectionTitle}>Yêu cầu đặc biệt</Text>
        </View>

        <Text style={styles.helper}>
          Cho AI biết chế độ ăn, dị ứng hoặc những yêu cầu khác của bạn.
        </Text>

        <TextInput
          value={specialRequirements}
          onChangeText={setSpecialRequirements}
          placeholder={
            "Ví dụ:\n- Phù hợp với người mắc bệnh tiểu đường\n- Món ăn tốt cho tim mạch\n- Không thêm đường\n- Tránh đậu phộng và hải sản"
          }
          placeholderTextColor={colors.hint}
          multiline
          textAlignVertical="top"
          maxLength={1000}
          style={styles.requirementsInput}
        />

        <Text style={styles.characterCount}>
          {specialRequirements.length}/1000
        </Text>

        <View style={styles.notice}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={colors.info}
          />
          <Text style={styles.noticeText}>
            Gợi ý của AI chỉ nhằm hỗ trợ lên thực đơn, không thay thế tư vấn
            y tế hoặc dinh dưỡng từ chuyên gia.
          </Text>
        </View>
      </View>

      <PrimaryButton
        title="Tạo công thức"
        icon="sparkles"
        disabled={!ingredients.length}
        onPress={generateRecipes}
      />
    </Screen>
  );
}

function PreferenceRow({
  title,
  items,
  selected,
  onSelect,
}: {
  title: string;
  items: string[];
  selected: string;
  onSelect: (item: string) => void;
}) {
  return (
    <View style={styles.section}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {items.map((item) => (
          <FilterChip
            key={item}
            label={localizeLabel(item)}
            selected={selected === item}
            onPress={() => onSelect(item)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  aiMark: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.orangeLight,
    alignItems: "center",
    justifyContent: "center",
  },
  headingCopy: { flex: 1 },
  title: { ...typography.title, color: colors.text },
  description: {
    ...typography.description,
    color: colors.textSecondary,
  },
  tip: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.orangeLight,
    borderRadius: radius.input,
    padding: spacing.sm,
  },
  tipText: {
    ...typography.description,
    color: colors.warning,
    flex: 1,
  },
  section: { gap: spacing.sm },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  sectionTitle: {
    ...typography.cardTitle,
    color: colors.text,
  },
  fieldLabel: {
    ...typography.description,
    color: colors.textSecondary,
  },
  helper: {
    ...typography.description,
    color: colors.hint,
  },
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  scanActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  scanButton: { flex: 1 },
  chips: {
    gap: spacing.xs,
    paddingRight: spacing.lg,
  },
  counter: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
  },
  counterButton: {
    width: 42,
    height: 42,
    borderRadius: radius.input,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  counterValue: {
    ...typography.section,
    color: colors.text,
    minWidth: 28,
    textAlign: "center",
  },
  requirementsInput: {
    minHeight: 125,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.input,
    backgroundColor: colors.input,
    padding: spacing.md,
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
  },
  characterCount: {
    ...typography.caption,
    color: colors.hint,
    textAlign: "right",
  },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
    backgroundColor: colors.primaryLight,
    padding: spacing.sm,
    borderRadius: radius.input,
  },
  noticeText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
});
