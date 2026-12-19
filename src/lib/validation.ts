import type { DutyType, ShiftType } from '../types/careflow';

/**
 * Single authorized CareFlow bureau owner email.
 * Must stay synchronized with `firestore.rules`.
 */
export const AUTHORIZED_OWNER_EMAIL = 'bro.for.gaming123@gmail.com';

export function isAuthorizedOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase();
}

export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidISODate(dateStr: string | null | undefined): boolean {
  if (!dateStr || !ISO_DATE_PATTERN.test(dateStr.trim())) return false;
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

/**
 * Validates a phone number for Indian/international formats.
 * Must contain between 7 and 15 numeric digits and total length <= 24 chars,
 * allowing only digits, spaces, +, -, and parentheses.
 */
export function validatePhone(phone: string, fieldLabel = 'Phone number'): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return `${fieldLabel} is required.`;
  if (trimmed.length > 24) return `${fieldLabel} must be 24 characters or fewer.`;
  if (!/^[0-9+\-\s()]+$/.test(trimmed)) {
    return `${fieldLabel} contains invalid characters.`;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return `${fieldLabel} must contain 7 to 15 digits.`;
  }
  return null;
}

export function validatePositiveAmount(
  amount: number,
  fieldLabel: string,
  max = 1_000_000
): string | null {
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    return `${fieldLabel} must be a valid number.`;
  }
  if (amount <= 0) {
    return `${fieldLabel} must be greater than ₹0.`;
  }
  if (amount > max) {
    return `${fieldLabel} cannot exceed ₹${max.toLocaleString('en-IN')}.`;
  }
  return null;
}

export function validateNonNegativeAmount(
  amount: number,
  fieldLabel: string,
  max = 1_000_000
): string | null {
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    return `${fieldLabel} must be a valid number.`;
  }
  if (amount < 0) {
    return `${fieldLabel} cannot be negative.`;
  }
  if (amount > max) {
    return `${fieldLabel} cannot exceed ₹${max.toLocaleString('en-IN')}.`;
  }
  return null;
}

export interface PatientValidationInput {
  name: string;
  phone: string;
  address: string;
  dutyType: DutyType;
  serviceStartDate: string;
  dailyRate: number;
  dayShiftRate?: number;
  nightShiftRate?: number;
}

export function validatePatientInput(input: PatientValidationInput): string | null {
  const name = input.name.trim();
  if (!name || name.length > 120) {
    return 'Patient name is required (up to 120 characters).';
  }
  const phoneErr = validatePhone(input.phone, 'Patient phone number');
  if (phoneErr) return phoneErr;

  const address = input.address.trim();
  if (address.length < 2 || address.length > 300) {
    return 'Patient address is required (2 to 300 characters).';
  }
  if (!['day', 'night', '24h_one', '24h_two'].includes(input.dutyType)) {
    return 'Please select a valid duty type.';
  }
  if (!isValidISODate(input.serviceStartDate)) {
    return 'Please select a valid service start date.';
  }
  if (input.dutyType === '24h_two') {
    const dayErr = validatePositiveAmount(input.dayShiftRate ?? 0, 'Day shift daily rate');
    if (dayErr) return dayErr;
    const nightErr = validatePositiveAmount(input.nightShiftRate ?? 0, 'Night shift daily rate');
    if (nightErr) return nightErr;
  } else {
    const rateErr = validatePositiveAmount(input.dailyRate, 'Patient daily rate');
    if (rateErr) return rateErr;
  }
  return null;
}

export interface WorkerValidationInput {
  name: string;
  phone: string;
  designation: string;
  dailyWage?: number;
  upiId?: string;
}

export function validateWorkerInput(
  input: WorkerValidationInput,
  label = 'Worker',
  requireWage = true
): string | null {
  const name = input.name.trim();
  if (!name || name.length > 120) {
    return `${label} name is required (up to 120 characters).`;
  }
  const phoneErr = validatePhone(input.phone, `${label} phone number`);
  if (phoneErr) return phoneErr;

  const designation = input.designation.trim();
  if (!designation || designation.length > 80) {
    return `${label} designation is required.`;
  }
  if (input.upiId && input.upiId.trim()) {
    const upi = input.upiId.trim();
    if (upi.length > 100 || !/^[^\s@]+@[^\s@]+$/.test(upi)) {
      return `${label} UPI ID must be in valid format (for example, name@upi).`;
    }
  }
  if (requireWage) {
    const wageErr = validatePositiveAmount(input.dailyWage ?? NaN, `${label} daily wage`);
    if (wageErr) return wageErr;
  } else if (input.dailyWage !== undefined) {
    const wageErr = validateNonNegativeAmount(input.dailyWage, `${label} daily wage`);
    if (wageErr) return wageErr;
  }
  return null;
}

export interface ReplacementValidationInput {
  replacementWorkerName: string;
  replacementWorkerPhone: string;
  replacementWorkerDesignation: string;
  shift: ShiftType;
  startDate: string;
  days: number;
  dailyWage: number;
}

export function validateReplacementInput(input: ReplacementValidationInput): string | null {
  const workerErr = validateWorkerInput(
    {
      name: input.replacementWorkerName,
      phone: input.replacementWorkerPhone,
      designation: input.replacementWorkerDesignation,
      dailyWage: input.dailyWage,
    },
    'Replacement worker',
    true
  );
  if (workerErr) return workerErr;

  if (!['Day', 'Night', '24 Hours'].includes(input.shift)) {
    return 'Please choose a valid shift.';
  }
  if (!isValidISODate(input.startDate)) {
    return 'Please select a valid replacement start date.';
  }
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > 31) {
    return 'Replacement days must be a whole number between 1 and 31.';
  }
  return null;
}

export function validateEmail(email: string, fieldLabel = 'Email address'): string | null {
  const trimmed = email.trim();
  if (!trimmed) return `${fieldLabel} is required.`;
  if (trimmed.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return `${fieldLabel} must be a valid email address.`;
  }
  return null;
}

export function validatePaymentAccountInput(input: {
  displayName: string;
  upiId: string;
  bankName?: string;
}): string | null {
  if (!input.displayName.trim() || input.displayName.trim().length > 100) {
    return 'Account display name is required (up to 100 characters).';
  }
  const upi = input.upiId.trim();
  if (!upi || upi.length > 100 || !/^[^\s@]+@[^\s@]+$/.test(upi)) {
    return 'A valid UPI ID is required (for example, name@okicici).';
  }
  if (input.bankName && input.bankName.trim().length > 80) {
    return 'Bank / provider name must be 80 characters or fewer.';
  }
  return null;
}

export function validateBureauSettingsInput(input: {
  bureauName: string;
  ownerName: string;
  bureauPhone: string;
  bureauAddress: string;
  bureauEmail?: string;
  bureauLogoUrl?: string;
  bureauUpiId?: string;
}): string | null {
  if (!input.bureauName.trim() || input.bureauName.trim().length > 120) {
    return 'Bureau name is required (up to 120 characters).';
  }
  if (!input.ownerName.trim() || input.ownerName.trim().length > 100) {
    return 'Owner / Admin name is required.';
  }
  if (input.bureauEmail !== undefined) {
    const emailErr = validateEmail(input.bureauEmail, 'Bureau email');
    if (emailErr) return emailErr;
  }
  const phoneErr = validatePhone(input.bureauPhone, 'Bureau phone number');
  if (phoneErr) return phoneErr;
  if (input.bureauAddress.trim().length < 2 || input.bureauAddress.trim().length > 300) {
    return 'Bureau address is required (2 to 300 characters).';
  }
  if (input.bureauLogoUrl && input.bureauLogoUrl.length > 250_000) {
    return 'Logo image is too large. Please choose a smaller logo file.';
  }
  if (input.bureauUpiId && input.bureauUpiId.trim()) {
    const upi = input.bureauUpiId.trim();
    if (upi.length > 100 || !/^[^\s@]+@[^\s@]+$/.test(upi)) {
      return 'Bureau UPI ID must be in valid format (for example, bureau@upi).';
    }
  }
  return null;
}

/**
 * Produces a deterministic, Firestore-safe document ID matching ^[a-zA-Z0-9_-]{1,128}$.
 * Used for payment & invoice records to guarantee idempotency and prevent duplicate documents.
 */
export function makeSafeDocId(prefix: string, parts: string[]): string {
  const raw = [prefix, ...parts]
    .map((p) => p.replace(/[^a-zA-Z0-9_-]/g, '_'))
    .join('__');
  return raw.slice(0, 128);
}

/**
 * Converts a Firestore/network error into a clear, non-technical message for the bureau owner.
 */
export function formatFriendlyError(error: unknown, fallback = 'Unable to save changes. Please check your internet connection and try again.'): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Please reconnect to the internet and try again.';
  }
  const errCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const errMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');
  const raw = errMessage;
  const lower = `${errCode} ${errMessage}`.toLowerCase();

  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return 'Unable to reach CareFlow cloud storage. Please check your internet connection and try again.';
  }
  if (lower.includes('permission') || lower.includes('missing or insufficient')) {
    return 'Access denied by database security rules. Please make sure you are signed in with the authorized CareFlow owner account.';
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return 'Database usage limit reached temporarily. Please try again in a few minutes.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing login. Please try again.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in window. Please allow pop-ups for CareFlow and try again.';
  }
  // Surface our own plain-language validation messages directly (never raw JSON dumps)
  if (error instanceof Error && raw && !raw.startsWith('{') && !raw.includes('FirebaseError')) {
    return raw;
  }
  return fallback;
}
