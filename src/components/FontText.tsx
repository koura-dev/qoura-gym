import { forwardRef } from "react";
import type { ComponentRef } from "react";
import {
  Text as NativeText,
  TextInput as NativeTextInput,
  StyleSheet,
} from "react-native";
import type {
  TextInputProps,
  TextProps,
  TextStyle,
  StyleProp,
} from "react-native";
import { fontFamilies } from "@/theme/tokens";

function resolveFontFamily(style: StyleProp<TextStyle>): string {
  const flattenedStyle = StyleSheet.flatten(style);
  if (flattenedStyle?.fontFamily) {
    return flattenedStyle.fontFamily;
  }

  switch (flattenedStyle?.fontWeight) {
    case "500":
    case "600":
      return fontFamilies.medium;
    case "700":
      return fontFamilies.bold;
    case "800":
    case "900":
      return fontFamilies.heading;
    default:
      return fontFamilies.body;
  }
}

export const Text = forwardRef<
  ComponentRef<typeof NativeText>,
  TextProps
>(({ style, allowFontScaling = true, maxFontSizeMultiplier = 1.35, ...props }, ref) => (
  <NativeText
    {...props}
    ref={ref}
    allowFontScaling={allowFontScaling}
    maxFontSizeMultiplier={maxFontSizeMultiplier}
    style={[
      style,
      { fontFamily: resolveFontFamily(style), flexShrink: 1, minWidth: 0 },
    ]}
  />
));
Text.displayName = "Text";

export const TextInput = forwardRef<
  ComponentRef<typeof NativeTextInput>,
  TextInputProps
>(({ style, allowFontScaling = true, maxFontSizeMultiplier = 1.25, ...props }, ref) => (
  <NativeTextInput
    {...props}
    ref={ref}
    allowFontScaling={allowFontScaling}
    maxFontSizeMultiplier={maxFontSizeMultiplier}
    style={[
      style,
      { fontFamily: resolveFontFamily(style), flexShrink: 1, minWidth: 0 },
    ]}
  />
));
TextInput.displayName = "TextInput";
