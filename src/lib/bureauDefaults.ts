import type { BureauSettings, PaymentAccount } from '../types/careflow';

export const OFFICIAL_BUREAU_LOGO_PATH = '/assets/swarali-logo.png';

export const OFFICIAL_BUREAU_DEFAULTS = {
  bureauName: 'Swarali Nursing Services',
  bureauAddress:
    'D-302 Channel Corner CHS, Plot No.-06, Sector-16, Kamothe, Maharashtra, India – 410209',
  bureauEmail: 'sarikabhise02@gmail.com',
  bureauPhone: '+91 87795 08016',
  bureauLogoUrl: OFFICIAL_BUREAU_LOGO_PATH,
  ownerName: 'Sarika Bhise',
  nextInvoiceNumber: 1252,
} as const;

export const DEFAULT_PAYMENT_ACCOUNTS: PaymentAccount[] = [
  {
    id: 'upi_icici',
    displayName: 'Swarali Nursing Services (ICICI)',
    upiId: 'sarikabhise02@okicici',
    bankName: 'ICICI Bank',
    active: true,
    isDefault: true,
  },
  {
    id: 'upi_hdfc',
    displayName: 'Swarali Nursing Services (HDFC)',
    upiId: 'sarikabhise02-4@okhdfcbank',
    bankName: 'HDFC Bank',
    active: true,
    isDefault: false,
  },
];

export function cloneDefaultPaymentAccounts(): PaymentAccount[] {
  return DEFAULT_PAYMENT_ACCOUNTS.map((acc) => ({ ...acc }));
}

export function createDefaultBureauSettings(
  ownerId: string,
  ownerName?: string
): BureauSettings {
  const accounts = cloneDefaultPaymentAccounts();
  return {
    ownerId,
    bureauName: OFFICIAL_BUREAU_DEFAULTS.bureauName,
    bureauAddress: OFFICIAL_BUREAU_DEFAULTS.bureauAddress,
    bureauEmail: OFFICIAL_BUREAU_DEFAULTS.bureauEmail,
    bureauPhone: OFFICIAL_BUREAU_DEFAULTS.bureauPhone,
    bureauLogoUrl: OFFICIAL_BUREAU_DEFAULTS.bureauLogoUrl,
    bureauUpiId: accounts[0].upiId,
    paymentAccounts: accounts,
    nextInvoiceNumber: OFFICIAL_BUREAU_DEFAULTS.nextInvoiceNumber,
    ownerName: ownerName?.trim() || OFFICIAL_BUREAU_DEFAULTS.ownerName,
    seeded: false,
    updatedAt: new Date().toISOString(),
  };
}

const LEGACY_PLACEHOLDER_BUREAU_NAMES = new Set([
  'careflow nursing bureau',
  'sevacare nursing bureau',
]);

/**
 * Hydrates a Firestore settings document cleanly with Swarali Nursing Services
 * defaults for any missing fields (email, logo, payment accounts) without
 * overwriting custom edits saved by the bureau owner.
 */
export function hydrateBureauSettings(
  raw: Record<string, unknown> | undefined,
  ownerId: string,
  fallbackOwnerName?: string
): BureauSettings {
  const defaults = createDefaultBureauSettings(ownerId, fallbackOwnerName);
  if (!raw) return defaults;

  const rawName = typeof raw.bureauName === 'string' ? raw.bureauName.trim() : '';
  const isLegacyPlaceholder =
    !rawName || LEGACY_PLACEHOLDER_BUREAU_NAMES.has(rawName.toLowerCase());

  const rawAccounts = Array.isArray(raw.paymentAccounts)
    ? (raw.paymentAccounts as PaymentAccount[]).filter(
        (a) => a && typeof a.upiId === 'string' && a.upiId.trim().length > 0
      )
    : [];

  const paymentAccounts =
    rawAccounts.length > 0 ? rawAccounts : cloneDefaultPaymentAccounts();

  const defaultAccount =
    paymentAccounts.find((a) => a.active && a.isDefault) ||
    paymentAccounts.find((a) => a.active) ||
    paymentAccounts[0];

  const bureauUpiId =
    defaultAccount?.upiId ||
    (typeof raw.bureauUpiId === 'string' && raw.bureauUpiId.trim()
      ? raw.bureauUpiId.trim()
      : defaults.bureauUpiId);

  return {
    ownerId,
    bureauName: isLegacyPlaceholder ? defaults.bureauName : rawName,
    bureauAddress: isLegacyPlaceholder
      ? defaults.bureauAddress
      : typeof raw.bureauAddress === 'string' && raw.bureauAddress.trim()
        ? raw.bureauAddress.trim()
        : defaults.bureauAddress,
    bureauEmail:
      typeof raw.bureauEmail === 'string' && raw.bureauEmail.trim()
        ? raw.bureauEmail.trim()
        : defaults.bureauEmail,
    bureauPhone: isLegacyPlaceholder
      ? defaults.bureauPhone
      : typeof raw.bureauPhone === 'string' && raw.bureauPhone.trim()
        ? raw.bureauPhone.trim()
        : defaults.bureauPhone,
    bureauLogoUrl:
      typeof raw.bureauLogoUrl === 'string' && raw.bureauLogoUrl.trim()
        ? raw.bureauLogoUrl.trim()
        : defaults.bureauLogoUrl,
    bureauUpiId,
    paymentAccounts,
    nextInvoiceNumber:
      typeof raw.nextInvoiceNumber === 'number' && Number.isFinite(raw.nextInvoiceNumber)
        ? Math.max(1, Math.floor(raw.nextInvoiceNumber))
        : defaults.nextInvoiceNumber,
    ownerName:
      typeof raw.ownerName === 'string' && raw.ownerName.trim() && !isLegacyPlaceholder
        ? raw.ownerName.trim()
        : defaults.ownerName,
    seeded: typeof raw.seeded === 'boolean' ? raw.seeded : false,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}
