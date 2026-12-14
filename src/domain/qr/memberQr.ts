const memberQrPrefix = "QOURA:MEMBER:";

export function createMemberQrPayload(memberId: string): string {
  const normalizedId = memberId.trim();
  if (!normalizedId) {
    throw new Error("Member ID is required to create a QR code.");
  }
  return `${memberQrPrefix}${normalizedId}`;
}

export function parseMemberQrPayload(value: string): string | null {
  const match = /^QOURA:MEMBER:(.+)$/i.exec(value.trim());
  const memberId = match?.[1]?.trim();
  return memberId || null;
}
