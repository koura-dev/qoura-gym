import { StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { colors, fontFamilies, spacing } from "@/theme/tokens";

interface ScreenPlaceholderProps {
  title: string;
}

export function ScreenPlaceholder({ title }: ScreenPlaceholderProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: fontFamilies.heading,
    writingDirection: "rtl",
  },
});
