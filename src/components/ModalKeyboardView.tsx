import type { PropsWithChildren } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spacing } from "@/theme/tokens";

interface ModalKeyboardViewProps extends PropsWithChildren {
  style: StyleProp<ViewStyle>;
}

export function ModalKeyboardView({
  children,
  style,
}: ModalKeyboardViewProps) {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={[
        style,
        {
          paddingTop: Math.max(spacing.md, insets.top),
          paddingBottom: Math.max(spacing.md, insets.bottom),
        },
      ]}
    >
      {children}
    </KeyboardAvoidingView>
  );
}
