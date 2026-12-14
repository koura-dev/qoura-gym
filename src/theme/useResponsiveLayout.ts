import { useWindowDimensions, type ViewStyle } from "react-native";

export function useResponsiveLayout(maxContentWidth = 1120) {
  const { width } = useWindowDimensions();
  const isTablet = width >= 600;
  const isWide = width >= 1000;

  const contentStyle: ViewStyle = {
    width: "100%",
    maxWidth: isTablet ? maxContentWidth : undefined,
    alignSelf: "center",
    paddingHorizontal: isWide ? 32 : isTablet ? 24 : 16,
    gap: isWide ? 28 : isTablet ? 22 : 16,
  };

  return { width, isTablet, isWide, contentStyle };
}
