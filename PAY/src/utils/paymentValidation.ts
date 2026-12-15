export type CardNetwork =
  | 'Visa'
  | 'Mastercard'
  | 'American Express'
  | 'Discover'
  | 'Card';

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function detectCardBrand(cardNumber: string): CardNetwork {
  const d = digitsOnly(cardNumber);
  if (!d) return 'Card';
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9][0-9]|2[3-6][0-9]{2}|27[01][0-9]|2720)/.test(d)) {
    return 'Mastercard';
  }
  if (/^3[47]/.test(d)) return 'American Express';
  if (/^(6011|65|64[4-9])/.test(d)) return 'Discover';
  return 'Card';
}

export function formatCardNumberInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 19);
  const brand = detectCardBrand(d);
  if (brand === 'American Express') {
    const p1 = d.slice(0, 4);
    const p2 = d.slice(4, 10);
    const p3 = d.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return d.replace(/(.{4})/g, '$1 ').trim();
}

export function formatExpiryInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}`;
}

export function isValidLuhn(cardNumber: string): boolean {
  const d = digitsOnly(cardNumber);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let digit = Number.parseInt(d[i], 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function validateCardExpiry(mmYy: string): { valid: boolean; reason?: string } {
  const match = /^([0-9]{2})\/([0-9]{2})$/.exec(mmYy.trim());
  if (!match) {
    return { valid: false, reason: 'Enter expiration in MM/YY format.' };
  }
  const month = Number.parseInt(match[1], 10);
  const year = 2000 + Number.parseInt(match[2], 10);
  if (month < 1 || month > 12) {
    return { valid: false, reason: 'Expiration month must be between 01 and 12.' };
  }
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return { valid: false, reason: 'This card expiration date is in the past.' };
  }
  return { valid: true };
}

export function validateCvv(cvv: string, brand: CardNetwork): boolean {
  const d = digitsOnly(cvv);
  if (brand === 'American Express') {
    return d.length === 4;
  }
  return d.length === 3;
}

export function isValidAbaRouting(routing: string): boolean {
  const d = digitsOnly(routing);
  if (d.length !== 9) return false;
  const nums = d.split('').map((ch) => Number.parseInt(ch, 10));
  const checksum =
    3 * (nums[0] + nums[3] + nums[6]) +
    7 * (nums[1] + nums[4] + nums[7]) +
    (nums[2] + nums[5] + nums[8]);
  return checksum % 10 === 0;
}

export function normalizeEmailLookupKey(email: string): string {
  const clean = email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `email_${clean}`.slice(0, 120);
}

export function normalizeHandleLookupKey(handle: string): string {
  const clean = handle.trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9]/g, '_');
  return `handle_${clean}`.slice(0, 120);
}
