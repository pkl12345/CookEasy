
import { useEffect, useRef, useState } from "react";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import {
  CustomTextInput,
  PrimaryButton,
  SecondaryButton,
  Screen,
} from "@/components/ui";
import { colors, spacing, typography } from "@/constants/theme";
import {
  completePasswordRecovery,
  updatePassword,
} from "@/services/authService";

export function ResetPasswordScreen() {
  const router = useRouter();
  const callbackUrl = Linking.useURL();
  const handledUrl = useRef<string | null>(null);

  const [verifying, setVerifying] = useState(true);
  const [verified, setVerified] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!callbackUrl || handledUrl.current === callbackUrl) return;

    handledUrl.current = callbackUrl;
    let active = true;

    const verifyLink = async () => {
      setVerifying(true);
      setError("");

      try {
        const result = await completePasswordRecovery(callbackUrl);

        if (!active) return;

        if (result.error) {
          setError(result.error);
          setVerified(false);
        } else {
          setVerified(true);
        }
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Không thể xác minh liên kết khôi phục."
        );
      } finally {
        if (active) setVerifying(false);
      }
    };

    verifyLink();

    return () => {
      active = false;
    };
  }, [callbackUrl]);

  const handleUpdatePassword = async () => {
    setError("");

    if (password.length < 6) {
      setError("Mật khẩu phải có ít nhất 6 ký tự.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }

    try {
      setSubmitting(true);

      const result = await updatePassword(password);

      if (result.error) {
        setError(result.error);
        return;
      }

      setCompleted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật mật khẩu. Vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (verifying) {
    return (
      <Screen style={styles.content}>
        <Text style={styles.title}>Đang xác minh liên kết...</Text>
        <Text style={styles.description}>
          Vui lòng chờ trong khi chúng tôi xác minh yêu cầu khôi phục mật khẩu.
        </Text>
      </Screen>
    );
  }

  if (completed) {
    return (
      <Screen style={styles.content}>
        <Text style={styles.title}>Đã cập nhật mật khẩu!</Text>
        <Text style={styles.description}>
          Mật khẩu đã được thay đổi thành công. Bạn có thể đăng nhập bằng mật khẩu mới.
        </Text>

        <PrimaryButton
          title="Quay lại đăng nhập"
          onPress={() => router.replace("/(auth)/login")}
        />
      </Screen>
    );
  }

  if (!verified) {
    return (
      <Screen style={styles.content}>
        <Text style={styles.title}>Liên kết khôi phục không hợp lệ</Text>
        <Text style={styles.description}>
          {error || "Liên kết khôi phục có thể đã hết hạn."}
        </Text>

        <PrimaryButton
          title="Yêu cầu liên kết mới"
          onPress={() => router.replace("/(auth)/forgot-password")}
        />

        <SecondaryButton
          title="Quay lại đăng nhập"
          onPress={() => router.replace("/(auth)/login")}
        />
      </Screen>
    );
  }

  return (
    <Screen style={styles.content}>
      <Text style={styles.title}>Tạo mật khẩu mới</Text>

      <Text style={styles.description}>
        Nhập mật khẩu mới bên dưới. Mật khẩu cần có ít nhất 6 ký tự.
      </Text>

      <View style={styles.form}>
        <CustomTextInput
          label="Mật khẩu mới"
          icon="lock-closed-outline"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
        />

        <CustomTextInput
          label="Xác nhận mật khẩu mới"
          icon="lock-closed-outline"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoCapitalize="none"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <PrimaryButton
          title={submitting ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
          onPress={handleUpdatePassword}
          disabled={submitting}
        />
      </View>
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
