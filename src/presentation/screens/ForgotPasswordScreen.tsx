
import { useRouter } from "expo-router";
import { useState } from "react";
import * as Linking from "expo-linking";
import { Alert, Platform, StyleSheet, Text, View } from "react-native";

import {
  CustomTextInput,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from "@/components/ui";
import { colors, spacing, typography } from "@/constants/theme";
import { resetPassword } from "@/services/authService";

export function ForgotPasswordScreen() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleResetPassword = async () => {
    setError("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail.includes("@")) {
      setError("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }

    try {
      setSubmitting(true);

      // Web uses the website URL; Android uses the app deep link.
      const redirectTo =
        Platform.OS === "web"
          ? `${window.location.origin}/reset-password`
          : Linking.createURL("reset-password");

      const result = await resetPassword(
        normalizedEmail,
        redirectTo
      );

      if (result.error) {
        setError(result.error);
        return;
      }

      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi. Vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen style={styles.content}>
      <Text style={styles.title}>
        {sent ? "Kiểm tra hộp thư đến" : "Đặt lại mật khẩu"}
      </Text>

      <Text style={styles.description}>
        {sent
          ? `Nếu có tài khoản dùng địa chỉ ${email.trim()}, bạn sẽ sớm nhận được email đặt lại mật khẩu.`
          : "Nhập địa chỉ email đã đăng ký để nhận liên kết đặt lại mật khẩu."}
      </Text>

      {sent ? (
        <SecondaryButton
          title="Quay lại đăng nhập"
          icon="arrow-back"
          onPress={() => router.replace("/(auth)/login")}
        />
      ) : (
        <View style={styles.form}>
          <CustomTextInput
            label="Địa chỉ email"
            icon="mail-outline"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <PrimaryButton
            title={submitting ? "Đang gửi..." : "Gửi liên kết đặt lại"}
            onPress={handleResetPassword}
            disabled={submitting}
          />

          <SecondaryButton
            title="Hủy"
            onPress={() => router.back()}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.xxl,
    justifyContent: "center",
  },
  title: {
    ...typography.title,
    color: colors.text,
  },
  description: {
    ...typography.body,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
  },
  form: {
    gap: spacing.md,
  },
  error: {
    ...typography.description,
    color: colors.error,
  },
});
