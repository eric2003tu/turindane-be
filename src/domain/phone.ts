/**
 * Rwandan mobile numbers, which people write in many ways: 0788 123 456, 250788123456, +250 788-123-456.
 * Accounts made since phone sign-in keep the one form +250788123456; older ones keep what was typed.
 */

/** +2507XXXXXXXX, or undefined when the text is not a Rwandan mobile number. */
export function normalizePhone(input: string): string | undefined {
  let digits = input.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(digits)) return undefined;
  digits = digits.replace(/^\+/, '');
  if (digits.startsWith('250')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return /^7\d{8}$/.test(digits) ? `+250${digits}` : undefined;
}

/** The forms a number may have been saved in before numbers were kept in one form. */
export function phoneVariants(phone: string): string[] {
  const local = phone.slice(4);
  const spaced = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return [...new Set([phone, `+250 ${spaced}`, `250${local}`, `0${local}`, `0${spaced}`])];
}

/** +250 ••• ••• 456: enough for someone to recognize their own number, not to learn anyone else's. */
export const maskPhone = (phone: string) => `${phone.slice(0, 4)} ••• ••• ${phone.slice(-3)}`;
