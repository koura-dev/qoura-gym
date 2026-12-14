export const colors = {
  background: "#050B1A",
  surface: "#141F39",
  surfaceRaised: "#1B2A4A",
  primary: "#F5B719",
  primaryText: "#050B1A",
  text: "#F7F8FC",
  textMuted: "#95A3BF",
  border: "#202D47",
  active: "#19C65C",
  expiring: "#FF9F0A",
  expired: "#F0444D",
  balance: "#AA4AF2",
  accentCool: "#18B9EE",
} as const;

export const radii = {
  card: 24,
  control: 18,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const fontFamilies = {
  body: "TajawalRegular",
  medium: "TajawalMedium",
  bold: "TajawalBold",
  heading: "TajawalExtraBold",
} as const;

export type QouraColor = keyof typeof colors;
