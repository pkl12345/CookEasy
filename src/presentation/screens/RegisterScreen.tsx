
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { CustomTextInput, PrimaryButton, Screen } from "@/components/ui";
import { colors, spacing, typography } from "@/constants/theme";
import { useApp } from "@/contexts/AppContext";

export function RegisterScreen() {
  const router = useRouter();
  const { signUp } = useApp();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setError("");
    setSuccess("");

    if (
      !name.trim() ||
      !email.trim().includes("@") ||
      password.length < 6 ||
      password !== confirm ||
      !accepted
    ) {
      setError(
        "Vui lòng điền đầy đủ thông tin, xác nhận mật khẩu chính xác và đồng ý với các điều khoản.",
      );
      return;
    }

    try {
      setSubmitting(true);

      const result = await signUp(name, email, password);

      if (result.error) {
        setError(result.error);
        return;
      }

      if (result.needsEmailConfirmation) {
        setSuccess(
          "Tài khoản đã được tạo! Vui lòng kiểm tra email và xác nhận tài khoản trước khi đăng nhập.",
        );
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
      <Text style={styles.title}>Tạo tài khoản</Text>

      <Text style={styles.description}>
        Lưu công thức và cá nhân hóa từng gợi ý dành cho bạn.
      </Text>

      <View style={styles.form}>
        <CustomTextInput
          label="Họ và tên"
          icon="person-outline"
          value={name}
          onChangeText={setName}
        />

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
          secureTextEntry
        />

        <CustomTextInput
          label="Xác nhận mật khẩu"
          icon="shield-checkmark-outline"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
        />

        <Pressable
          onPress={() => setAccepted((value) => !value)}
          style={styles.terms}
        >
          <Ionicons
            name={accepted ? "checkbox" : "square-outline"}
            size={22}
            color={colors.primary}
          />

          <Text style={styles.termsText}>
            Tôi đồng ý với Điều khoản dịch vụ và Chính sách quyền riêng tư.
          </Text>
        </Pressable>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {success ? (
          <Text style={styles.success}>{success}</Text>
        ) : null}

        <PrimaryButton
          title={submitting ? "Đang tạo tài khoản..." : "Tạo tài khoản"}
          onPress={submit}
        />
      </View>

      <Pressable onPress={() => router.back()} style={styles.signIn}>
        <Text style={styles.description}>
          Bạn đã có tài khoản?{" "}
          <Text style={styles.link}>Đăng nhập</Text>
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.xxl },
  title: { ...typography.title, color: colors.text },
  description: { ...typography.body, color: colors.textSecondary },
  form: { gap: spacing.md, marginTop: spacing.md },
  terms: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  termsText: {
    ...typography.description,
    color: colors.textSecondary,
    flex: 1,
  },
  error: {
    ...typography.description,
    color: colors.error,
  },
  success: {
    ...typography.description,
    color: colors.success,
  },
  signIn: {
    alignItems: "center",
    marginTop: spacing.sm,
  },
  link: {
    color: colors.primaryDark,
    fontFamily: "Inter_600SemiBold",
  },
});
