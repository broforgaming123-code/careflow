import type {
  BureauSettings,
  ComputedPatientBilling,
  InvoiceBilledBySnapshot,
  InvoiceBilledToSnapshot,
  InvoiceLineItem,
  InvoiceRecord,
  InvoiceStatus,
  Patient,
  PatientPaymentStatus,
  PaymentAccount,
  PaymentPeriod,
} from '../types/careflow';
import { OFFICIAL_BUREAU_DEFAULTS } from './bureauDefaults';
import { pad2, parseDateISO } from './calculations';

const ONES = [
  '',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'FIVE',
  'SIX',
  'SEVEN',
  'EIGHT',
  'NINE',
  'TEN',
  'ELEVEN',
  'TWELVE',
  'THIRTEEN',
  'FOURTEEN',
  'FIFTEEN',
  'SIXTEEN',
  'SEVENTEEN',
  'EIGHTEEN',
  'NINETEEN',
];

const TENS = [
  '',
  '',
  'TWENTY',
  'THIRTY',
  'FORTY',
  'FIFTY',
  'SIXTY',
  'SEVENTY',
  'EIGHTY',
  'NINETY',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]}-${ONES[one]}` : TENS[ten];
}

function threeDigitsToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} HUNDRED`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

/**
 * Converts a rupee amount into uppercase Indian English invoice words.
 * Example: 22400 -> "TWENTY-TWO THOUSAND FOUR HUNDRED ONLY"
 * Example: 24000 -> "TWENTY-FOUR THOUSAND ONLY"
 */
export function amountToIndianWords(amount: number): string {
  const rounded = Math.round(Math.max(0, Number.isFinite(amount) ? amount : 0));
  if (rounded === 0) return 'ZERO ONLY';

  const parts: string[] = [];
  let rem = rounded;

  const crore = Math.floor(rem / 10_000_000);
  rem %= 10_000_000;
  if (crore > 0) {
    parts.push(`${threeDigitsToWords(crore)} CRORE`);
  }

  const lakh = Math.floor(rem / 100_000);
  rem %= 100_000;
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} LAKH`);
  }

  const thousand = Math.floor(rem / 1_000);
  rem %= 1_000;
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} THOUSAND`);
  }

  if (rem > 0) {
    parts.push(threeDigitsToWords(rem));
  }

  return `${parts.join(' ')} ONLY`;
}

/**
 * Formats an ISO date YYYY-MM-DD as DD/MM/YYYY matching Swarali Nursing Services invoices.
 */
export function formatInvoiceDateDDMMYYYY(isoDate: string): string {
  if (!isoDate || isoDate.length !== 10) return isoDate || '';
  const { year, month, day } = parseDateISO(isoDate);
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

/**
 * Computes actual duty start and end dates for a patient within a billing period.
 */
export function resolveDutyWindow(
  patient: Pick<Patient, 'serviceStartDate' | 'serviceEndDate'>,
  period: Pick<PaymentPeriod, 'startDate' | 'endDate'>
): { dutyStart: string; dutyEnd: string } {
  const dutyStart =
    patient.serviceStartDate > period.startDate ? patient.serviceStartDate : period.startDate;
  const dutyEnd =
    patient.serviceEndDate && patient.serviceEndDate < period.endDate
      ? patient.serviceEndDate
      : period.endDate;
  return {
    dutyStart,
    dutyEnd: dutyEnd < dutyStart ? dutyStart : dutyEnd,
  };
}

/**
 * Generates the next strictly unique invoice number.
 * Never reuses an existing invoice number and never uses randomness.
 */
export function getNextUniqueInvoiceNumber(
  existingInvoices: Pick<InvoiceRecord, 'invoiceNumber'>[],
  configuredNext?: number
): string {
  const existingSet = new Set(existingInvoices.map((i) => i.invoiceNumber.trim()));
  let maxNumeric = Math.max(
    (configuredNext ?? OFFICIAL_BUREAU_DEFAULTS.nextInvoiceNumber) - 1,
    1251
  );

  for (const inv of existingInvoices) {
    const trimmed = inv.invoiceNumber.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed > maxNumeric) {
        maxNumeric = parsed;
      }
    }
  }

  let candidate = maxNumeric + 1;
  while (existingSet.has(String(candidate))) {
    candidate += 1;
  }
  return String(candidate);
}

/**
 * Builds invoice service table rows directly from CareFlow's attendance-controlled
 * billing computation. Never double-charges 24-hour two-worker patients.
 */
export function buildInvoiceLineItems(
  patient: Pick<Patient, 'dutyType'>,
  billing: Pick<
    ComputedPatientBilling,
    'billedDays' | 'dailyRate' | 'totalBill' | 'noServiceDays' | 'replacementDays' | 'shiftBreakdown'
  >
): InvoiceLineItem[] {
  if (
    patient.dutyType === '24h_two' &&
    billing.shiftBreakdown &&
    billing.shiftBreakdown.length > 1
  ) {
    return billing.shiftBreakdown.map((sb) => ({
      description: `${sb.shift} Nursing Service`,
      totalDays: sb.serviceDays,
      perDayRate: sb.billingRate,
      total: sb.totalBill,
      shift: sb.shift,
      note:
        sb.noServiceDays > 0
          ? `${sb.noServiceDays} no-service day(s) excluded`
          : sb.replacementDays > 0
            ? `${sb.replacementDays} day(s) covered by replacement`
            : undefined,
    }));
  }

  return [
    {
      description: 'Nursing Service',
      totalDays: billing.billedDays,
      perDayRate: billing.dailyRate,
      total: billing.totalBill,
      note:
        billing.noServiceDays > 0
          ? `${billing.noServiceDays} no-service day(s) excluded`
          : undefined,
    },
  ];
}

export function buildBilledBySnapshot(settings: BureauSettings): InvoiceBilledBySnapshot {
  return {
    name: settings.bureauName.trim(),
    address: settings.bureauAddress.trim(),
    email: settings.bureauEmail.trim(),
    phone: settings.bureauPhone.trim(),
    logoUrl: settings.bureauLogoUrl.trim() || OFFICIAL_BUREAU_DEFAULTS.bureauLogoUrl,
  };
}

export function buildBilledToSnapshot(
  patient: Pick<Patient, 'name' | 'address' | 'phone'>
): InvoiceBilledToSnapshot {
  return {
    name: patient.name.trim(),
    address: patient.address.trim(),
    phone: patient.phone.trim(),
  };
}

export function resolveInvoiceDisplayStatus(invoice: {
  invoiceStatus?: InvoiceStatus;
  status: PatientPaymentStatus;
  paidAmount: number;
  totalAmount: number;
  finalizedAt?: string;
}): InvoiceStatus {
  if (invoice.invoiceStatus === 'Draft' && !invoice.finalizedAt) return 'Draft';
  if (invoice.status === 'Paid' || (invoice.totalAmount > 0 && invoice.paidAmount >= invoice.totalAmount)) {
    return 'Paid';
  }
  if (invoice.paidAmount > 0 && invoice.paidAmount < invoice.totalAmount) {
    return 'Partially Paid';
  }
  return 'Unpaid';
}

export function mapInvoiceStatusToPatientPaymentStatus(
  paidAmount: number,
  totalAmount: number,
  periodEndDate: string,
  todayISO: string
): { paymentStatus: PatientPaymentStatus; invoiceStatus: InvoiceStatus } {
  if (totalAmount > 0 && paidAmount >= totalAmount) {
    return { paymentStatus: 'Paid', invoiceStatus: 'Paid' };
  }
  if (paidAmount > 0 && paidAmount < totalAmount) {
    return { paymentStatus: 'Partially Paid', invoiceStatus: 'Partially Paid' };
  }
  return {
    paymentStatus: periodEndDate < todayISO ? 'Overdue' : 'Pending',
    invoiceStatus: 'Unpaid',
  };
}

/**
 * Builds an immutable invoice snapshot ready to store in Firestore.
 * Once finalized, its figures, patient details, bureau details, and invoice number
 * remain frozen regardless of future rate or profile changes.
 */
export function buildImmutableInvoiceSnapshot(params: {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  patient: Patient;
  period: PaymentPeriod;
  billing: ComputedPatientBilling;
  settings: BureauSettings;
  billDate: string;
  nowIso?: string;
}): InvoiceRecord {
  const {
    id,
    ownerId,
    invoiceNumber,
    patient,
    period,
    billing,
    settings,
    billDate,
    nowIso = new Date().toISOString(),
  } = params;

  const { dutyStart, dutyEnd } = resolveDutyWindow(patient, period);
  const lineItems = buildInvoiceLineItems(patient, billing);
  const totalAmount = Math.round(
    lineItems.reduce((sum, item) => sum + item.total, 0)
  );
  const { paymentStatus, invoiceStatus } = mapInvoiceStatusToPatientPaymentStatus(
    billing.paidAmount,
    totalAmount,
    period.endDate,
    billDate
  );

  return {
    id,
    ownerId,
    invoiceNumber,
    patientId: patient.id,
    periodKey: period.key,
    periodLabel: period.label.slice(0, 60),
    billingMethod: billing.billingMethod,
    totalDays: billing.billedDays,
    dailyRate: billing.dailyRate,
    totalAmount,
    paidAmount: billing.paidAmount,
    status: paymentStatus,
    invoiceStatus,
    issuedDate: billDate,
    dutyStart,
    dutyEnd,
    lineItems,
    amountInWords: amountToIndianWords(totalAmount),
    billedBy: buildBilledBySnapshot(settings),
    billedTo: buildBilledToSnapshot(patient),
    paidDate: billing.paidDate,
    paymentMode: billing.paymentMode,
    finalizedAt: nowIso,
    updatedAt: nowIso,
    createdAt: nowIso,
  };
}

/**
 * Returns active receiving UPI accounts configured in Bureau Payment Accounts,
 * with the default account ordered first.
 */
export function getActivePaymentAccounts(
  settings: Pick<BureauSettings, 'paymentAccounts'>
): PaymentAccount[] {
  return (settings.paymentAccounts || [])
    .filter((a) => a.active && a.upiId.trim().length > 0)
    .slice()
    .sort((a, b) => (a.isDefault === b.isDefault ? 0 : a.isDefault ? -1 : 1));
}

export function getDefaultPaymentAccount(
  settings: Pick<BureauSettings, 'paymentAccounts'>
): PaymentAccount | null {
  const active = getActivePaymentAccounts(settings);
  return active[0] || null;
}

/**
 * Builds a standards-compliant UPI payment intent URL for incoming Patient -> Bureau payments.
 * Uses the exact configured UPI ID, payee name, exact amount, and invoice reference.
 */
export function buildPatientUpiIntentUrl(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  invoiceNumber: string;
  patientName?: string;
}): string {
  const pa = encodeURIComponent(params.upiId.trim());
  const pn = encodeURIComponent(params.payeeName.trim());
  const exactAmount = Math.max(0, Math.round(params.amount * 100) / 100);
  const am = encodeURIComponent(
    Number.isInteger(exactAmount) ? String(exactAmount) : exactAmount.toFixed(2)
  );
  const noteRaw = params.patientName
    ? `Invoice ${params.invoiceNumber} - ${params.patientName}`
    : `Invoice ${params.invoiceNumber}`;
  const tn = encodeURIComponent(noteRaw.slice(0, 80));
  const tr = encodeURIComponent(`INV${params.invoiceNumber.replace(/[^a-zA-Z0-9]/g, '')}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}&tr=${tr}`;
}
