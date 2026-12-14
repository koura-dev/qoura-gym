# Qoura visual reference

Treat the supplied logo and six screen mockups as the visual source of truth. This document records the initial implementation reference; the hexadecimal values are close visual estimates from the images and can be sampled/refined from original assets when styling begins.

## Brand and palette

- Brand: angular gold Qoura mark with white wordmark/details on a deep navy field.
- App background: `#050B1A`.
- Main card/surface: `#141F39`; raised controls: `#1B2A4A`.
- Primary gold: `#F5B719`; use for primary actions, selected navigation, emphasis, and focus/QR framing.
- Primary text: `#F7F8FC`; secondary text: `#95A3BF`; dividers/borders: `#202D47`.
- Membership states: active green `#19C65C`; expiring amber `#FF9F0A`; expired red `#F0444D`; balance/payment purple `#AA4AF2`; auxiliary cyan `#18B9EE`.
- Use rounded cards and pill-shaped state badges, thin low-contrast borders, and generous spacing. Avoid introducing light surfaces or unrelated accent colors.

## Layout and screen references

- Global navigation: fixed dark bottom bar with five positions (home, members, central floating QR action, finance, settings). Reserve its height in the screen layout so it never covers scroll content.
- Dashboard: club/date and local/offline status header; language and notification controls; four quick actions; two-column KPI cards with colored top edges; up to five attention items; PIN-gated daily income/expense summary; latest attendance list.
- Members: search, colored status filters, member cards with initials/status/due information, and a floating add action.
- Member profile: centered identity and status; contact/WhatsApp/edit/QR actions; subscription timeline; payment totals and payment action.
- Attendance scan: large camera/QR scanning area, manual member search, today's count, and a high-contrast green success state.
- Finance: report/subscription/expense tabs, period filters, highlighted net income, income/expense metrics, chart, and outstanding balances.
- Settings: emphasized backup/restore panel followed by grouped gym, security, messaging, reminders, appearance/language, and app settings.

## Localization and formatting

- Arabic is the default locale and layout direction is RTL.
- Keep numeric digits Latin (`0-9`) by default, including dates, counts, and currency values.
- Apply direction intentionally for mixed Arabic/Latin values such as phone numbers, member IDs, and currency.
- Dashboard and bottom navigation copy live in paired Arabic/English localization resources; the language control switches the dashboard direction and labels.
