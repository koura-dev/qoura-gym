export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat("en-US", options).format(value);
}

const localizedDigitMap: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

export function toLatinDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => localizedDigitMap[digit]);
}

const EGYPT_MOBILE_PREFIXES = ["10", "11", "12", "15"] as const;

export interface NormalizedPhone {
  /** E.164 format, e.g., +201012345678 */
  e164: string;
  /** National format without country code, e.g., 1012345678 */
  national: string;
  /** Whether the input was a valid Egyptian mobile number */
  isValid: boolean;
}

/**
 * Normalize an Egyptian phone number to E.164 format (+20...).
 * Accepts inputs like:
 *   - 01012345678 (leading 0)
 *   - +201012345678 (E.164)
 *   - 201012345678 (country code without +)
 *   - 00201012345678 (double-zero prefix)
 *   - 1012345678 (national without leading 0)
 * Returns an object with the normalized E.164 number, national number, and validity flag.
 */
export function normalizePhone(input: string): NormalizedPhone {
  const latin = toLatinDigits(input).replace(/[^\d]/g, "");

  // Strip known prefixes
  let national = latin;
  if (national.startsWith("00")) {
    national = national.slice(2);
  }
  if (national.startsWith("20")) {
    national = national.slice(2);
  }
  if (national.startsWith("0")) {
    national = national.slice(1);
  }

  // Validate Egyptian mobile: 10 digits starting with 10, 11, 12, or 15
  const isValid = national.length === 10 && EGYPT_MOBILE_PREFIXES.some((p) => national.startsWith(p));

  return {
    e164: isValid ? `+20${national}` : `+${latin}`,
    national,
    isValid,
  };
}

/**
 * Check if a phone number is a valid Egyptian mobile number.
 * Uses the same normalization logic as normalizePhone.
 */
export function isValidEgyptianPhone(input: string): boolean {
  return normalizePhone(input).isValid;
}
