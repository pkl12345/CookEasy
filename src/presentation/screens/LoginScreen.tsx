
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  CustomTextInput,
  PrimaryButton,
  Screen,
} from "@/components/ui";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useApp } from "@/contexts/AppContext";

export function LoginScreen() {
  const router = useRouter();
  const { signIn } = useApp();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSignIn = async () => {
    setError("");

    if (!email.trim().includes("@") || password.length < 6) {
      setError(
        "Vui lòng nhập email hợp lệ và mật khẩu có ít nhất 6 ký tự.",
      );
      return;
    }

    try {
      setSubmitting(true);

      const result = await signIn(email, password);

      if (result.error) {
        setError(result.error);
        return;
      }

      router.replace("/(tabs)/home");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen style={styles.content}>
      <View style={styles.logo}>
        <Ionicons name="leaf" size={34} color={colors.surface} />
      </View>

      <View style={styles.heading}>
        <Text style={styles.title}>Chào mừng bạn quay lại</Text>
        <Text style={styles.description}>
          Đăng nhập để tiếp tục hành trình nấu nướng của bạn.
        </Text>
      </View>

      <View style={styles.form}>
        <CustomTextInput
          label="Địa chỉ email"
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        <CustomTextInput
          label="Mật khẩu"
          icon="lock-closed-outline"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!visible}
          rightAction={
            <Pressable
              onPress={() => setVisible((value) => !value)}
              hitSlop={8}
            >
              <Ionicons
                name={visible ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>
          }
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.options}>
          <Pressable
            onPress={() => setRemember((value) => !value)}
            style={styles.remember}
          >
            <Ionicons
              name={remember ? "checkbox" : "square-outline"}
              size={21}
              color={colors.primary}
            />
            <Text style={styles.optionText}>Ghi nhớ đăng nhập</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/(auth)/forgot-password")}
          >
            <Text style={styles.link}>Quên mật khẩu?</Text>
          </Pressable>
        </View>

        <PrimaryButton
          title={submitting ? "Đang đăng nhập..." : "Đăng nhập"}
          onPress={handleSignIn}
        />
      </View>

      <View style={styles.footer}>
        <Text style={styles.optionText}>Bạn mới biết đến CookEasy AI?</Text>
        <Pressable onPress={() => router.push("/(auth)/register")}>
          <Text style={styles.link}>Tạo tài khoản</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.xxl,
    justifyContent: "center",
  },
  logo: {
    width: 70,
    height: 70,
    borderRadius: radius.modal,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  heading: {
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  title: {
    ...typography.hero,
    color: colors.text,
  },
  description: {
    ...typography.body,
    color: colors.textSecondary,
  },
  form: {
    gap: spacing.md,
  },
  options: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  remember: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  optionText: {
    ...typography.description,
    color: colors.textSecondary,
  },
  link: {
    ...typography.description,
    color: colors.primaryDark,
    fontFamily: "Inter_600SemiBold",
  },
  error: {
    ...typography.description,
    color: colors.error,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
});
