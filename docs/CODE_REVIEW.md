# Qoura Code Review

**Project**: Qoura - Arabic-first, offline-first gym management app (React Native + Expo + TypeScript)  
**Review Date**: 2026-12-11  
**Scope**: Full codebase at D:\Qoura (src/, app/, assets/, configuration)

---
## 1. Bugs That Would Hit a Real Gym on Day One

### 1.1 Duplicate Member Numbers on Concurrent Adds
**File**: D:\Qoura\app\\(tabs)\\members.tsx (lines 134-137)  
**Code**:
`	ypescript
const maxMemberNumber = data.members.reduce((max, member) => {
  const current = Number.parseInt(member.memberNumber, 10);
  return Number.isFinite(current) ? Math.max(max, current) : max;
}, 0);
const member: Member = {
  id: member--,
  memberNumber: String(maxMemberNumber + 1).padStart(4,  0),
  ...
};
`
**Why it matters**: If two staff members add a member simultaneously (or app restarts mid-write), both read the same maxMemberNumber and generate identical memberNumber. The validation in AddMemberModal only checks phone duplicates, not memberNumber duplicates.
**Suggested fix**: Use a UUID-based memberNumber or append a random suffix; validate uniqueness before commit.

### 1.2 Subscription Status Not Recalculated on Payment
**File**: D:\Qoura\src\features\members\MemberProfileModals.tsx (lines 111-128)  
**Code**: recordPayment adds a payment but never calls summarizeSubscription to update the subscription status field (active/expiring/expired/frozen).
**Why it matters**: A member pays their outstanding balance, but the subscription stays expiring or expired until next midnight refresh or app restart. Dashboard shows wrong status, reminders fire incorrectly.
**Suggested fix**: After addPayment, recalculate and updateSubscription with fresh status.

### 1.3 Freeze Period Extends Subscription but Status Not Set to frozen on Load
**File**: D:\Qoura\src\domain\calculations\freezing.ts (lines 52-60)  
**Code**:
`	ypescript
return {
  subscription: {
    ...subscription,
    endsAt: new Date(subscriptionEnd + (end - start)).toISOString(),
    status: frozen,
  },
  freezePeriod: period,
};
`
**Why it matters**: freezeSubscription correctly sets status: frozen, but migrateQouraData (schema v2 to v3) does not recalculate statuses. Restored backups may have subscriptions with extended endsAt but status active.
**Suggested fix**: Add a migration step that re-evaluates all subscription statuses via summarizeSubscription.

### 1.4 Attendance Duplicate Window Uses Wall-Clock Time
**File**: D:\Qoura\src\domain\calculations\attendance.ts (lines 3, 38)  
**Code**:
`	ypescript
const duplicateWindowMilliseconds = 2 * 60 * 60 * 1000;
...
if (last && nowTime - last.checkedInTime < duplicateWindowMilliseconds) { ... }
`
**Why it matters**: If device clock is changed backward, duplicate detection breaks (negative diff). If changed forward, it blocks legitimate check-ins. Gym staff may change time to fix a wrong date.
**Suggested fix**: Use a monotonic source (e.g., Date.now() is still wall-clock; consider storing a logical counter per member per day).

### 1.5 Member Search Normalization Inconsistency
**File**: D:\Qoura\src\features\members\memberList.ts (lines 102-123) vs AddMemberModal.tsx (lines 80-85)  
**Code (memberList)**:
`	ypescript
const query = toLatinDigits(search.trim()).toLocaleLowerCase(locale);
const queryDigits = query.replace(/[^\\d]/g, );
`
**Code (AddMemberModal)**:
` ypescript
const digits = toLatinDigits(phone).replace(/[^\\d]/g, );
const normalizedPhone = digits.startsWith(00) ? digits.slice(2) : digits;
`
**Why it matters**: Search strips all non-digits; AddMemberModal strips leading 00 but search does not. A member added with +201001234567 (normalized to 201001234567) wont be found by searching 00201001234567.
**Suggested fix**: Centralize phone normalization in one utility; use it everywhere.

### 1.6 Currency Code Validation Too Strict
**File**: D:\Qoura\app\\(tabs)\\settings.tsx to SettingsPageScreen (line 127)  
**Code**:
`	ypescript
if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
  showDialog({ title: t(gymSection), message: t(currencyInvalid), icon: warning-outline });
  return;
}
`
**Why it matters**: Valid ISO 4217 codes include lowercase (e.g., egp), and some apps use symbols (EGP, SAR, USD). User typing egp gets rejected.
**Suggested fix**: Accept case-insensitive; convert to uppercase.

### 1.7 Plan Code Derived from Duration Days - Breaks on Edit
**File**: D:\Qoura\src\features\settings\SettingsPageScreen.tsx (lines 145-153)  
**Code**:
`	ypescript
const code: MembershipPlan[code] =
  durationDays === 30
    ? monthly
    : durationDays === 90
      ? quarterly
      : durationDays === 365
        ? yearly
        : custom;
`
**Why it matters**: Editing a monthly plan to 31 days changes its code to custom, breaking any logic that filters by plan.code === monthly. Also, two plans with same duration get same code.
**Suggested fix**: Make code a user-chosen field (or keep original code on edit).

### 1.8 Notification Permission Prompt Only Once Per Session
**File**: D:\Qoura\src\notifications\expiryReminderScheduler.ts (line 21, 126-130)  
**Code**:
`	ypescript
let permissionPrompted = false;
...
if (approachingReminder && !permissions.granted && permissions.canAskAgain && !permissionPrompted) {
  permissionPrompted = true;
  permissions = await Notifications.requestPermissionsAsync();
}
`
**Why it matters**: permissionPrompted is a module-level variable. If user denies, restarts app, and a reminder is due, it will prompt again (variable resets). But if user denies, then later enables notifications in OS settings, the app wont re-prompt until next restart because permissionPrompted stays true for the session.
**Suggested fix**: Persist permissionPrompted state or check canAskAgain each time.

### 1.9 Backup Restore Does Not Clear In-Memory State Before Replace
**File**: D:\Qoura\src\features\settings\SettingsPageScreen.tsx (lines 245-263)  
**Code**:
`	ypescript
const restored = await importQouraBackup();
if (restored) {
  replaceData(restored);
  showDialog({ title: t(backupSection), message: t(backupRestored), icon: checkmark-circle-outline });
}
`
**Why it matters**: replaceData calls assertQouraData and setData, but any pending writeQueue writes (from previous data reference) may still flush after replace, overwriting restored data with stale state.
**Suggested fix**: Clear writeQueue.current before replaceData, or await all pending writes.

### 1.10 QR Payload Parsing Accepts JSON with memberNumber but Member Lookup Uses memberId
**File**: D:\Qoura\app\attendance\scan.tsx (lines 172-198)  
**Code**:
`	ypescript
if (typeof qr.memberId === string) {
  lookup = qr.memberId;
} else if (typeof qr.memberNumber === string) {
  lookup = qr.memberNumber;
}
...
return data.members.find(
  (member) =>
    !member.archivedAt &&
    (member.id === lookup || toLatinDigits(member.memberNumber) === normalized),
) ?? null;
`
**Why it matters**: If QR contains {memberNumber: 0001}, lookup becomes 0001. The find checks member.id === 0001 (false) OR member.memberNumber === 0001 (true). But if memberNumber has leading zeros stripped elsewhere, mismatch occurs.
**Suggested fix**: Normalize both sides to same format; prefer memberId in QR.

## 2. Offline-First Risks

### 2.1 No Write-Ahead Log / Transaction Semantics
**File**: D:\Qoura\src\data\storage\FileLocalDataStore.ts (lines 38-41)  
**Code**:
`	ypescript
async write<T>(key: string, value: T): Promise<void> {
  assertSupportedKey(key);
  await FileSystem.writeAsStringAsync(dataFileUri(), JSON.stringify(value));
}
`
**Why it matters**: If app crashes mid-write (power loss, OOM kill), the JSON file is truncated/corrupt. On next load, JSON.parse throws and storageError shows, but data is lost.
**Suggested fix**: Write to temp file (qoura-data.json.tmp), then atomic rename (expo-file-system lacks rename; write to new file, then delete old after verify). Or use SQLite (expo-sqlite) for ACID.

### 2.2 No Optimistic Concurrency / Version Vector
**File**: D:\Qoura\src\data\GymDataProvider.tsx (lines 129-144)  
**Code**:
`	ypescript
const write = writeQueue.current
  .catch(() => undefined)
  .then(() => fileLocalDataStore.write(QOURA_DATA_STORE_KEY, data));
writeQueue.current = write;
`
**Why it matters**: Multiple rapid mutations (e.g., check-in + payment + freeze) queue writes. If one fails, later writes still proceed with stale base. No conflict detection if backup restored concurrently.
**Suggested fix**: Include a lastWriteVersion counter in data; reject write if version mismatch (optimistic lock).

### 2.3 Backup Envelope Lacks Integrity Hash
**File**: D:\Qoura\src\backup\backupFormat.ts (lines 5-28)  
**Code**:
`	ypescript
export interface QouraBackupEnvelope {
  appId:  qoura;
  backupVersion: 1;
  schemaVersion: number;
  createdAt: string;
  data: QouraData;
}
`
**Why it matters**: No checksum (SHA-256) of data. Corrupted backup file (bit flip, truncation) passes parseQouraBackup if JSON is valid but data is wrong.
**Suggested fix**: Add dataHash: string (SHA-256 of canonicalized data JSON) to envelope; verify on restore.

### 2.4 Restore Replaces Data Without Preview / Dry-Run
**File**: D:\Qoura\src\backup\fileBackup.ts (lines 36-52)  
**Code**: importQouraBackup reads file, parses, validates, returns QouraData. Caller immediately calls replaceData.
**Why it matters**: User picks wrong file; no preview of what will be overwritten (member count, date range). No dry run to show diff.
**Suggested fix**: Return summary (counts, date range) before replaceData; show confirmation with details.

### 2.5 No Background Sync / Multi-Device Strategy
**File**: D:\Qoura\README.md (lines 17-25)  
**Code**: Data is saved locally on the device. Use Settings to Backup and restore to export a JSON backup... No account or cloud backup configuration is needed.
**Why it matters**: Gym with 2+ devices (front desk + manager office) has no sync. Manual backup/restore is error-prone.
**Suggested fix**: Document as known limitation; consider local-network sync (WebRTC, mDNS) in future.

### 2.6 App Close Mid-Write Loses Data
**File**: D:\Qoura\src\data\GymDataProvider.tsx (lines 129-144)  
**Code**: writeQueue chains promises but does not await on unmount.
**Why it matters**: User taps Save, immediately swipes app away. React Native may kill process before microtask runs. writeQueue.current promise never resolves.
**Suggested fix**: On AppState change to background, await writeQueue.current (with timeout). Or use expo-background-task to flush.

### 2.7 Duplicate Records on Restore + Manual Re-Entry
**File**: D:\Qoura\src\backup\backupFormat.ts (lines 73-75)  
**Code**: parseQouraBackup calls migrateQouraData then assertQouraData. assertQouraData checks unique IDs within arrays but not against existing data.
**Why it matters**: User exports backup, adds new members, then restores old backup. replaceData overwrites entirely — new members lost. But if they merge manually (not supported), duplicate IDs possible.
**Suggested fix**: Add importMode: replace | merge with conflict resolution (by ID, keep newer updatedAt).

## 3. Security and Privacy

### 3.1 PIN Stored in SecureStore but No Biometric Binding
**File**: D:\Qoura\src\security\dashboardPin.ts (lines 20-30)  
**Code**:
`	ypescript
await SecureStore.setItemAsync(dashboardPinKey, pin, {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});
`
**Why it matters**: PIN is stored encrypted but not bound to biometric. If attacker extracts SecureStore data (rooted device), they get plaintext PIN. expo-secure-store on Android uses KeyStore; WHEN_UNLOCKED_THIS_DEVICE_ONLY prevents backup but not extraction on compromised OS.
**Suggested fix**: Use LocalAuthentication to encrypt PIN with biometric-bound key (requires expo-local-authentication crypto). Or at minimum, hash PIN with salt (but then cant verify without storing hash).

### 3.2 PIN Verification Vulnerable to Timing Attack
**File**: D:\Qoura\src\security\dashboardPin.ts (line 37)  
**Code**:
`	ypescript
return savedPin !== null && savedPin === pin;
`
**Why it matters**: String comparison short-circuits. In JS/JSI, timing difference is negligible but theoretically present. Not critical for 4-digit PIN (10k attempts max), but bad practice.
**Suggested fix**: Use constant-time comparison: savedPin.split().reduce((a, c, i) => a | (c.charCodeAt(0) ^ pin.charCodeAt(i)), 0) === 0.

### 3.3 No Rate Limiting on PIN Entry
**File**: D:\Qoura\src\features\security\PinGateModal.tsx (lines 92-126) 
**Code**: No attempt counter, no lockout, no exponential backoff.
**Why it matters**: 4-digit PIN = 10,000 combinations. Attacker with physical device can brute-force in hours.
**Suggested fix**: Track failed attempts in SecureStore; lock for 30s after 5 failures, 5min after 10, wipe after 20 (optional).

### 3.4 Biometric Prompt on Every App Launch (If Configured)
**File**: D:\Qoura\app\_layout.tsx (lines 94-180) to StartupAuthGate 
**Code**: On every cold start, LocalAuthentication.authenticateAsync runs.
**Why it matters**: Annoying for gym staff opening app 20x/day. No remember for N hours option.
**Suggested fix**: Add session timeout setting; skip biometric if last auth < N minutes ago.

### 3.5 WhatsApp Messages Include Member Phone in URL
**File**: D:\Qoura\app\members\\[memberId].tsx (lines 390-402) 
**Code**:
` ypescript
await Linking.openURL(https://wa.me/?text=);
`
**Why it matters**: Phone number sent to WhatsApp (Meta) in URL. If member didnt consent to sharing phone with Meta, this may violate privacy expectations. Also, wa.me links are logged by browser/OS.
**Suggested fix**: Warn user before opening; or use native share sheet with expo-sharing (still sends to WhatsApp but more explicit).

### 3.6 No Data Deletion Feature (GDPR/Privacy)
**File**: D:\Qoura\src\localization\locales\ar\settings.json (lines 82-83) 
**Code**: privacyDeletionBody: No in-app wipe. Uninstall clears app sandbox but not exported backups. No right to be forgotten for member data.
**Why it matters**: App admits no in-app wipe. Uninstall clears app sandbox but not exported backups. No right to be forgotten for member data.
**Suggested fix**: Add Delete all local data button (with confirmation) that calls fileLocalDataStore.remove + clears SecureStore PIN.

### 3.7 Developer Contact Info Hardcoded in App
**File**: D:\Qoura\src\features\settings\SettingsPageScreen.tsx (lines 462-493, 563-595) 
**Code**: Phone 01145237482, email mohmedkoura514@gmail.com, social links hardcoded.
**Why it matters**: If app is rebranded/resold, must rebuild. PII in bundle.
**Suggested fix**: Move to remote config or build-time constants.

### 3.8 Camera Permission Used Only for QR Scan - Clear Purpose
**File**: D:\Qoura\app.json (lines 24-30) 
**Code**: cameraPermission: Allow Qoura to use camera to scan member QR codes.
**Why it matters**: Good - purpose is specific and minimal. No audio, no background camera.
**Status**: Acceptable.

### 3.9 No Network Requests - True Offline-First
**File**: D:\Qoura\package.json - no networking deps (no axios, fetch polyfill, socket.io, etc.) 
**Why it matters**: No telemetry, no analytics, no crash reporting to external servers. All data stays on device.
**Status**: Acceptable.

## 4. Performance

### 4.1 Member List Re-renders Entire List on Every Keystroke
**File**: D:\Qoura\app\\(tabs)\\members.tsx (lines 76-95)  
**Code**:
`	ypescript
const listItems = useMemo(() => buildMemberListItems(data, new Date()), [data]);
const filteredItems = useMemo(
  () => filterAndSortMembers(listItems, search, filter, sort, locale, t),
  [filter, listItems, locale, search, sort, t],
);
`
**Why it matters**: search state changes on every keystroke -> filteredItems recomputes -> FlatList re-renders. With 2,000+ members, this drops frames on low-end Android.
**Suggested fix**: Debounce search (300ms); or use useMemo with search only in filterAndSortMembers (already memoized but still recomputes). Better: move filtering to a background worklet (react-native-worklets) or use FlashList (@shopify/flash-list).

### 4.2 PDF Report Generation Blocks JS Thread
**File**: D:\Qoura\src\reports\reportDocuments.ts (lines 263-332) to createReportPdfHtml  
**Code**: Builds huge HTML string (entire table rows) synchronously, then passes to expo-print.
**Why it matters**: For 5,000 attendance records, HTML string > 2MB. JS thread blocked for seconds; UI freezes. expo-print then renders via WebView (also heavy).
**Suggested fix**: Chunk HTML generation with setTimeout yielding; or use native PDF generation (expo-print uses wkhtmltopdf/Android PrintManager - still heavy). Consider pagination: generate per-page HTML.

### 4.3 Cold Start Time: Font Loading + Auth Gate + Data Load
**File**: D:\Qoura\app\_layout.tsx (lines 222-246)  
**Code**: useFonts loads 4 Tajawal weights; StartupAuthGate runs biometric + PIN check; GymDataProvider reads file system.
**Why it matters**: Sequential: fonts -> auth -> data. On low-end device, 3-5s to interactive. Splash screen hides only after fonts load (AppShell).
**Suggested fix**: Load fonts in parallel with data load; show skeleton UI while auth runs; defer non-critical fonts.

### 4.4 FlatList Not Virtualized Properly on Tablet
**File**: D:\Qoura\app\\(tabs)\\members.tsx (lines 258-277)  
**Code**:
`	ypescript
<FlatList
  key={isTablet ?  member-grid : member-list}
  data={visibleItems}
  numColumns={isTablet ? 2 : 1}
  columnWrapperStyle={isTablet ? styles.memberGridRow : undefined}
  ...
  initialNumToRender={12}
  maxToRenderPerBatch={12}
  windowSize={7}
  updateCellsBatchingPeriod={50}
`
**Why it matters**: numColumns={2} with FlatList still renders all rows in memory (just 2 per row). windowSize={7} helps but not true virtualization for grids. Use @shopify/flash-list with numColumns.

### 4.5 buildMemberListItems Recomputes on Every data Change
**File**: D:\Qoura\src\features\members\memberList.ts (lines 30-81)  
**Code**: buildMemberListItems iterates all subscriptions, payments, members - O(NxM) where N=members, M=subscriptions.
**Why it matters**: Called in Dashboard, Members, Finance, Attendance screens. Each screen has its own useMemo but all subscribe to data. Any payment/add triggers recompute in all screens.
**Suggested fix**: Move to GymDataProvider as derived state (single computation per data change) via useMemo in context value.

### 4.6 registerAttendance Called Twice for Preview + Actual
**File**: D:\Qoura\app\attendance\scan.tsx (lines 95-115, 232-271)  
**Code**: registrationPreview memo calls registerAttendance for preview; registerSelectedMember calls again for real.
**Why it matters**: Duplicate logic; preview may show duplicate but real call uses same data.attendance (which hasnt updated yet). Race condition if two rapid scans.
**Suggested fix**: Extract pure function checkDuplicate(attendance[], memberId, now) for preview; only call registerAttendance on confirm.

### 4.7 Image Assets Not Optimized
**File**: D:\Qoura\ - Icon.png, Symbol Only.png, App Brand Logo.png  
**Why it matters**: No WebP/AVIF variants; no multiple densities. Expo handles some but bundler includes all.
**Suggested fix**: Use expo-image with resizeMode; provide multiple resolutions.

## 5. Arabic RTL and Layout on Small Screens

### 5.1 writingDirection Set but textAlign Not Always RTL-Aware
**File**: D:\Qoura\src\components\FontText.tsx (lines 45-48)  
**Code**:
`	ypescript
style={[
  style,
  { fontFamily: resolveFontFamily(style), flexShrink: 1, minWidth: 0 },
]}
`
**Why it matters**: Component adds flexShrink: 1, minWidth: 0 but doesnt enforce textAlign: direction === rtl ? right : left. Many screens manually add this (e.g., AddMemberModal.tsx line 177), but some miss it.
**Examples**:
- MemberCard.tsx line 56: writingDirection: direction but no textAlign
- FinanceScreen.tsx line 703: writingDirection: ltr on amount (correct)
- SettingsPageScreen.tsx line 1041: ltrInput forces LTR for numbers (good)
**Suggested fix**: Update FontText to auto-set textAlign based on direction context (via useLocale).

### 5.2 Numbers Always Latin (latn) - Correct for Arabic UI
**File**: D:\Qoura\src\localization\config.ts (line 3)  
**Code**: export const defaultNumberingSystem = latn as const;
**Why it matters**: Arabic UI with Latin digits (0-9) is standard in Gulf/MENA. formatNumbers.ts uses en-US locale.
**Status**: Correct.

### 5.3 Small Screen Overflow: Member Card Actions Wrap
**File**: D:\Qoura\src\features\members\MemberCard.tsx (lines 232-241)  
**Code**:
`	ypescript
actions: {
  flexDirection:  row,
  alignItems: center,
  justifyContent: flex-start,
  flexWrap: wrap,
  gap: spacing.sm,
  ...
}
`
**Why it matters**: On 320px width (old phones), 3 action buttons (Renew, Payment, Resume) wrap to 2 lines, increasing card height. flexBasis: 28% (line 244) helps but text may clip.
**Suggested fix**: Use flex: 1 with minWidth: 70; truncate label with numberOfLines={1}.

### 5.4 Modal Sheets Max Width 620px - OK for Tablet, Wide on Phone
**File**: D:\Qoura\src\features\members\AddMemberModal.tsx (line 303)  
**Code**: maxWidth: 620
**Why it matters**: On phone (360px), width: 100% with maxWidth: 620 = full width. OK. But paddingHorizontal: spacing.md (16) leaves 328px content - tight for RTL labels + inputs.
**Suggested fix**: Reduce padding on small screens (useResponsiveLayout).

### 5.5 Date Inputs Force LTR - Correct
**File**: D:\Qoura\src\features\members\AddMemberModal.tsx (lines 352-355)  
**Code**:
`	ypescript
phoneInput: {
  writingDirection: ltr,
  textAlign: left,
}
`
**Why it matters**: Dates, phones, amounts should always be LTR even in RTL. Consistently applied.
**Status**: Correct.

### 5.6 FlexText / writingDirection on View Not Standard
**File**: D:\Qoura\app\\(tabs)\\index.tsx (line 204)  
**Code**: const directionStyle = { direction } as const;
**Why it matters**: direction is a valid React Native style prop (sets layoutDirection). Works but not widely known. Some components use writingDirection on Text (correct). Mixed usage.
**Suggested fix**: Standardize: use direction on container View, writingDirection on Text.

### 5.7 Long Arabic Strings Clip in Buttons
**File**: D:\Qoura\src\features\members\AddMemberModal.tsx (line 388-391)  
**Code**:
`	ypescript
errorText: {
  color: colors.expired,
  fontSize: 12,
  marginTop: spacing.sm,
}
`
**Why it matters**: Error messages like رقم الهاتف مسجل لعضو آخر. (32 chars) may wrap or clip in narrow modals. No numberOfLines or ellipsizeMode.
**Suggested fix**: Add numberOfLines={2}, ellipsizeMode=tail to error texts.

## 6. Dead Code, Duplicated Logic, and Files That Should Be Split

### 6.1 Duplicate summarizeSubscription Logic in Dashboard + Members
**File**: D:\Qoura\app\\(tabs)\\index.tsx (lines 66-78) vs D:\Qoura\src\features\members\memberList.ts (lines 62-66)  
**Code**: Both compute subscription summaries from raw data.
**Why it matters**: Dashboard uses summarizeSubscriptionWithBalance; Members uses buildMemberListItems -> summarizeSubscription. Same logic, two places.
**Suggested fix**: Single source: GymDataProvider exposes memberSummaries derived state.

### 6.2 formatMoney Duplicated in 5+ Files
**Files**: 
- D:\Qoura\app\\(tabs)\\index.tsx (lines 156-161)
- D:\Qoura\app\\(tabs)\\finance.tsx (lines 150-152)
- D:\Qoura\app\members\\[memberId].tsx (lines 172-174)
- D:\Qoura\app\attendance\scan.tsx (not directly, uses formatNumber)
- D:\Qoura\src\reports\reportDocuments.ts (line 114-116)
**Code**: All do formatNumber(amount) + currency with RTL/LTR prefix logic.
**Suggested fix**: Centralize in @/localization/formatNumbers.ts as formatMoney(amount, currency, locale).

### 6.3 toLatinDigits Used Inconsistently
**File**: D:\Qoura\src\localization\formatNumbers.ts (lines 28-30)  
**Code**: Only converts Arabic-Indic and Extended Arabic-Indic digits.
**Why it matters**: Persian/Urdu digits covered, but not other scripts. Input from non-standard keyboards may bypass.
**Suggested fix**: Use value.replace(/\p{Number}/gu, ...) with Unicode property escape (requires regex u flag).

### 6.4 MemberProfileModals.tsx - 320 Lines, 3 Modals in One
**File**: D:\Qoura\src\features\members\MemberProfileModals.tsx  
**Why it matters**: Edit, Payment, Freeze modals all in one file with shared state. Hard to test, modify.
**Suggested fix**: Split into EditMemberModal, RecordPaymentModal, FreezeSubscriptionModal.

### 6.5 SettingsPageScreen.tsx - 1,400+ Lines, 9 Sections
**File**: D:\Qoura\src\features\settings\SettingsPageScreen.tsx  
**Why it matters**: Monolithic component handling gym, plans, security, locale, backup, developer, privacy, terms, about. Each section renders conditionally (section === x ? ... : null).
**Suggested fix**: Split into lazy-loaded screens via Expo Router: /settings/gym, /settings/plans, etc. (Already uses dynamic route /settings/[section] but renders all in one component).

### 6.6 DashboardScreen.tsx - 1,100+ Lines
**File**: D:\Qoura\app\\(tabs)\\index.tsx  
**Why it matters**: All dashboard logic in one component: stats, quick actions, attention list, financial summary, attendance history.
**Suggested fix**: Extract StatsGrid, AttentionList, FinancialSummary, AttendanceHistory as separate components.

### 6.7 Unused Export: memberQrPrefix Constant
**File**: D:\Qoura\src\domain\qr\memberQr.ts (line 1)  
**Code**: const memberQrPrefix = QOURA:MEMBER:; - used internally only.
**Status**: Not dead, but not exported (good).

### 6.8 expo-constants Used Only for Version in About Screen
**File**: D:\Qoura\app\members\\[memberId].tsx (line 574-576)  
**Code**: Constants.expoConfig?.version ?? 1.0.0
**Why it matters**: Heavy dep for one string. expo-constants pulls expo-manifests, etc.
**Suggested fix**: Read version from app.json at build time via babel-plugin-transform-inline-environment-variables or expo-constants is fine (tree-shaken).

### 6.9 useSecuredAction Hook Duplicates PIN Gate Logic
**File**: D:\Qoura\src\security\useSecuredAction.ts vs PinGateModal  
**Why it matters**: useSecuredAction manages modal visibility + pending action. PinGateModal also used directly in _layout.tsx for startup auth. Two patterns.
**Suggested fix**: Unify: PinGateModal should accept onSuccess callback; useSecuredAction wraps it.

### 6.10 CustomDialog and useAppDialog - Two Dialog Systems
**Files**: D:\Qoura\src\components\CustomDialog.tsx, D:\Qoura\src\components\useAppDialog.ts  
**Why it matters**: CustomDialog is a component; useAppDialog is a hook that stores dialog state globally. Both used interchangeably.
**Suggested fix**: Pick one. useAppDialog + single CustomDialog at root is better for stacking.

## 7. Top 10 Fixes Ordered by Impact vs Effort

| # | Issue | File(s) | Impact | Effort | Fix Summary |
|---|-------|---------|--------|--------|-------------|
| 1 | Atomic writes / crash-safe persistence | FileLocalDataStore.ts, GymDataProvider.tsx | Critical (data loss) | Medium | Write to temp file -> verify -> atomic replace; await queue on background |
| 2 | Subscription status not updated on payment | MemberProfileModals.tsx, GymDataProvider.tsx | Critical (wrong numbers) | Low | Call summarizeSubscription + updateSubscription after addPayment |
| 3 | Single source for member summaries | GymDataProvider.tsx, memberList.ts, Dashboard, Finance, Members | High (perf + consistency) | Medium | Derive memberSummaries in provider; expose via context |
| 4 | Backup integrity hash | backupFormat.ts, fileBackup.ts | High (corrupt restore) | Low | Add SHA-256 of canonical data to envelope; verify on parse |
| 5 | Debounced search + virtualized list | MembersScreen.tsx, AttendanceScanScreen.tsx | High (perf) | Medium | Add 300ms debounce; migrate to @shopify/flash-list |
| 6 | PIN rate limiting + lockout | PinGateModal.tsx, dashboardPin.ts | High (security) | Low | Track attempts in SecureStore; exponential backoff |
| 7 | Centralize formatMoney | 5+ files | Medium (maintenance) | Low | Add formatMoney(amount, currency, locale) to formatNumbers.ts |
| 8 | Phone normalization utility | AddMemberModal.tsx, memberList.ts, scan.tsx | Medium (bugs) | Low | Export normalizePhone(phone) from formatNumbers.ts; use everywhere |
| 9 | Split monolithic screens | SettingsPageScreen.tsx, DashboardScreen.tsx, MemberProfileModals.tsx | Medium (maintainability) | High | Lazy-load sub-routes via Expo Router; extract components |
| 10 | Session timeout for biometric | StartupAuthGate in _layout.tsx | Low (UX) | Low | Add skip biometric for N minutes setting; store timestamp |

---

## Appendix: Files Reviewed

- src/domain/models.ts - Core TypeScript interfaces
- src/domain/validation.ts - Runtime validation for backup/restore
- src/domain/dateInput.ts - Date parsing/formatting utilities
- src/domain/calculations/*.ts - Business logic (subscriptions, freezing, payments, attendance, expiry)
- src/domain/qr/memberQr.ts - QR payload encoding/decoding
- src/data/GymDataProvider.tsx - Global state, persistence, notifications
- src/data/storage/*.ts - FileSystem persistence layer
- src/data/schema/*.ts - Migration, JSON schema
- src/data/seed/initialData.ts - Empty/initial state
- src/backup/*.ts - Export/import, envelope format
- src/features/members/*.tsx - Member CRUD, modals, cards, list logic
- src/features/finance/*.tsx - Expenses, reports
- src/features/settings/*.tsx - All settings sections
- src/features/security/*.tsx - PIN gate, biometric
- src/notifications/expiryReminderScheduler.ts - Local notification scheduling
- src/reports/reportDocuments.ts - PDF HTML generation
- src/localization/*.ts - i18n, RTL, number formatting
- src/security/*.ts - PIN storage, secured actions
- src/components/*.tsx - Shared UI primitives
- src/theme/*.ts - Design tokens, responsive layout
- app/**/*.tsx - Expo Router screens (tabs, modals, scan, notifications)
- app.json, package.json, tsconfig.json - Config

---

*End of review.*

