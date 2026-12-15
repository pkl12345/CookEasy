
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  PrimaryButton,
  Screen,
  SecondaryButton,
} from "@/components/ui";
import { colors, radius, spacing, typography } from "@/constants/theme";

export function IngredientScannerScreen() {
  const { source } = useLocalSearchParams<{
    source?: string;
  }>();

  const router = useRouter();

  const [imageUri, setImageUri] = useState<string>();
  const [mimeType, setMimeType] = useState<string>();
  const [opened, setOpened] = useState(false);

  const pick = async (mode: "camera" | "gallery") => {
    try {
      const permission =
        mode === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Cần cấp quyền",
          `Cho phép truy cập ${
            mode === "camera" ? "máy ảnh" : "thư viện ảnh"
          } để quét nguyên liệu.`,
        );
        return;
      }

      const result =
        mode === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.8,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.8,
            });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];

        setImageUri(asset.uri);
        setMimeType(asset.mimeType ?? undefined);
      }
    } catch (error) {
      console.error("Image picker error:", error);

      Alert.alert(
        "Không thể mở ảnh",
        "Không thể mở nguồn ảnh. Vui lòng thử lại.",
      );
    }
  };

  useEffect(() => {
    if (
      !opened &&
      (source === "camera" || source === "gallery")
    ) {
      setOpened(true);
      void pick(source);
    }
  }, [source, opened]);

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.back}
        >
          <Ionicons
            name="arrow-back"
            size={23}
            color={colors.text}
          />
        </Pressable>

        <View style={styles.headerCopy}>
          <Text style={styles.title}>
            Quét nguyên liệu
          </Text>

          <Text style={styles.description}>
            Chụp ảnh rõ nét, đủ sáng để nhận diện chính xác hơn.
          </Text>
        </View>
      </View>

      <View style={styles.preview}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={styles.image}
          />
        ) : (
          <View style={styles.placeholder}>
            <View style={styles.scanIcon}>
              <Ionicons
                name="scan-outline"
                size={42}
                color={colors.primaryDark}
              />
            </View>

            <Text style={styles.placeholderTitle}>
              Đưa nguyên liệu vào khung hình
            </Text>

            <Text style={styles.placeholderText}>
              Đặt nguyên liệu trên bề mặt gọn gàng, tránh bóng đổ quá đậm.
            </Text>
          </View>
        )}

        <View
          style={styles.corners}
          pointerEvents="none"
        />
      </View>

      <View style={styles.actions}>
        <SecondaryButton
          title={imageUri ? "Chụp lại" : "Chụp ảnh"}
          icon="camera-outline"
          onPress={() => void pick("camera")}
          style={styles.action}
        />

        <SecondaryButton
          title="Chọn từ thư viện"
          icon="images-outline"
          onPress={() => void pick("gallery")}
          style={styles.action}
        />
      </View>

      <View style={styles.privacy}>
        <Ionicons
          name="shield-checkmark-outline"
          size={19}
          color={colors.primaryDark}
        />

        <Text style={styles.privacyText}>
          Ảnh bạn chọn sẽ được gửi an toàn đến dịch vụ AI để nhận diện nguyên liệu.
        </Text>
      </View>

      <PrimaryButton
        title="Nhận diện nguyên liệu"
        icon="sparkles"
        disabled={!imageUri}
        onPress={() => {
          if (!imageUri) return;

          router.push({
            pathname: "/ingredients/result",
            params: {
              imageUri,
              mimeType: mimeType ?? "image/jpeg",
            },
          });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerCopy: {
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
  preview: {
    height: 410,
    borderRadius: radius.modal,
    overflow: "hidden",
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxl,
    gap: spacing.sm,
  },
  scanIcon: {
    width: 82,
    height: 82,
    borderRadius: 28,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderTitle: {
    ...typography.section,
    color: colors.text,
    marginTop: spacing.sm,
  },
  placeholderText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  corners: {
    ...StyleSheet.absoluteFill,
    margin: spacing.lg,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.75)",
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  action: {
    flex: 1,
  },
  privacy: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.primaryLight,
    padding: spacing.sm,
    borderRadius: radius.input,
  },
  privacyText: {
    ...typography.caption,
    color: colors.primaryDark,
    flex: 1,
  },
});
