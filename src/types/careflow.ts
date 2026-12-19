export type DutyType = 'day' | 'night' | '24h_one' | '24h_two';
export type ShiftType = 'Day' | 'Night' | '24 Hours';
export type BillingMethod = 'calendar_days' | 'service_days';
export type PatientStatus = 'Active' | 'Completed' | 'On Hold';
export type WorkerStatus = 'Active' | 'Available' | 'Inactive';
export type AssignmentStatus = 'Active' | 'Ended';
export type WorkerPaymentStatus = 'Pending' | 'Paid';
export type PatientPaymentStatus = 'Paid' | 'Pending' | 'Partially Paid' | 'Overdue';
export type InvoiceStatus = 'Draft' | 'Unpaid' | 'Partially Paid' | 'Paid';

export interface PaymentAccount {
  id: string;
  displayName: string;
  upiId: string;
  bankName: string;
  active: boolean;
  isDefault: boolean;
}

export interface InvoiceLineItem {
  description: string;
  totalDays: number;
  perDayRate: number;
  total: number;
  shift?: ShiftType;
  note?: string;
}

export interface InvoiceBilledBySnapshot {
  name: string;
  address: string;
  email: string;
  phone: string;
  logoUrl: string;
}

export interface InvoiceBilledToSnapshot {
  name: string;
  address: string;
  phone: string;
}

export const DESIGNATION_OPTIONS = [
  'Sister Nurse',
  'Male Nurse',
  'Caretaker',
  'Maushi / Aaya',
  'Other',
] as const;

export interface RateHistoryEntry {
  effectiveFrom: string; // YYYY-MM-DD
  rate: number;
}

export interface Patient {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  dutyType: DutyType;
  serviceStartDate: string; // YYYY-MM-DD
  serviceEndDate?: string;
  billingMethod: BillingMethod;
  dailyRate: number;
  rateHistory: RateHistoryEntry[];
  status: PatientStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Worker {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  designation: string;
  upiId?: string;
  status: WorkerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Assignment {
  id: string;
  ownerId: string;
  patientId: string;
  workerId: string;
  shift: ShiftType;
  startDate: string; // YYYY-MM-DD
  endDate?: string;
  dailyWage: number;
  wageHistory: RateHistoryEntry[];
  billingRate?: number; // Per-shift patient billing amount (e.g. Day ₹1,000 / Night ₹1,000 on 24h_two)
  billingRateHistory?: RateHistoryEntry[];
  status: AssignmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceException {
  id: string;
  ownerId: string;
  patientId: string;
  assignmentId: string;
  workerId: string;
  date: string; // YYYY-MM-DD
  status: 'Absent';
  reason?: string;
  replacementId?: string;
  createdAt: string;
}

export interface Replacement {
  id: string;
  ownerId: string;
  patientId: string;
  originalAssignmentId: string;
  originalWorkerId: string;
  replacementWorkerId: string;
  replacementWorkerName: string;
  replacementWorkerPhone: string;
  replacementWorkerDesignation: string;
  shift: ShiftType;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  days: number;
  dailyWage: number;
  createdAt: string;
}

export interface WorkerPaymentRecord {
  id: string;
  ownerId: string;
  workerId: string;
  workerName: string;
  patientId: string;
  patientName: string;
  assignmentId?: string;
  replacementId?: string;
  isReplacement: boolean;
  shift: ShiftType;
  periodKey: string; // YYYY-MM-P1 or YYYY-MM-P2
  periodLabel: string;
  dailyWage: number;
  presentDays: number;
  absentDays: number;
  grossAmount: number;
  deductionAmount: number;
  payableAmount: number;
  status: WorkerPaymentStatus;
  paidDate?: string;
  paymentMethod?: string;
  upiRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientPaymentRecord {
  id: string;
  ownerId: string;
  patientId: string;
  patientName: string;
  periodKey: string;
  periodLabel: string;
  billedDays: number;
  dailyRate: number;
  totalAmount: number;
  paidAmount: number;
  status: PatientPaymentStatus;
  paidDate?: string;
  paymentMode?: string;
  receivingUpiId?: string;
  receivingAccountName?: string;
  invoiceNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  patientId: string;
  periodKey: string;
  periodLabel: string;
  billingMethod: BillingMethod;
  totalDays: number;
  dailyRate: number;
  totalAmount: number;
  paidAmount: number;
  status: PatientPaymentStatus;
  invoiceStatus?: InvoiceStatus;
  issuedDate: string; // Bill Date (YYYY-MM-DD)
  dutyStart?: string; // YYYY-MM-DD
  dutyEnd?: string;   // YYYY-MM-DD
  lineItems?: InvoiceLineItem[];
  amountInWords?: string;
  billedBy?: InvoiceBilledBySnapshot;
  billedTo?: InvoiceBilledToSnapshot;
  paidDate?: string;
  paymentMode?: string;
  receivingUpiId?: string;
  receivingAccountName?: string;
  finalizedAt?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface BureauNotification {
  id: string;
  ownerId: string;
  type: 'payment_reminder' | 'absence' | 'replacement' | 'overdue';
  title: string;
  message: string;
  date: string;
  read: boolean;
  createdAt: string;
}

export interface BureauSettings {
  ownerId: string;
  bureauName: string;
  bureauPhone: string;
  bureauAddress: string;
  bureauEmail: string;
  bureauLogoUrl: string;
  bureauUpiId: string;
  paymentAccounts: PaymentAccount[];
  nextInvoiceNumber?: number;
  ownerName: string;
  seeded?: boolean;
  updatedAt: string;
}

export interface PaymentPeriod {
  key: string;       // e.g. "2026-12-P1"
  year: number;
  month: number;     // 1-12
  half: 1 | 2;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  totalDays: number;
  label: string;     // e.g. "1 Dec – 15 Dec 2026"
  shortLabel: string; // e.g. "Dec 1–15"
}

export interface ComputedWorkerPayable {
  key: string; // deterministic key for matching saved WorkerPaymentRecord
  workerId: string;
  workerName: string;
  workerPhone: string;
  workerDesignation: string;
  workerUpiId?: string;
  patientId: string;
  patientName: string;
  assignmentId?: string;
  replacementId?: string;
  isReplacement: boolean;
  shift: ShiftType;
  periodKey: string;
  periodLabel: string;
  dailyWage: number; // display rate (current or weighted avg if changed mid-period)
  scheduledDays: number;
  presentDays: number;
  absentDays: number;
  absentDates?: string[];
  replacementDaysCovered: number;
  grossAmount: number;
  deductionAmount: number;
  payableAmount: number;
  status: WorkerPaymentStatus;
  paidDate?: string;
  paymentMethod?: string;
  upiRef?: string;
  savedRecordId?: string;
}

export interface ComputedShiftBillingBreakdown {
  shift: ShiftType;
  workerName: string;
  billingRate: number;
  serviceDays: number;
  noServiceDays: number;
  replacementDays: number;
  totalBill: number;
}

export interface ComputedPatientBilling {
  patientId: string;
  patientName: string;
  periodKey: string;
  periodLabel: string;
  billingMethod: BillingMethod;
  billedDays: number;
  noServiceDays: number;
  replacementDays: number;
  dailyRate: number;
  totalBill: number;
  workerCost: number;
  replacementCost: number;
  totalExpense: number;
  profit: number;
  paidAmount: number;
  outstandingAmount: number;
  status: PatientPaymentStatus;
  paidDate?: string;
  paymentMode?: string;
  savedRecordId?: string;
  shiftBreakdown?: ComputedShiftBillingBreakdown[];
}

export interface CareFlowData {
  patients: Patient[];
  workers: Worker[];
  assignments: Assignment[];
  attendanceExceptions: AttendanceException[];
  replacements: Replacement[];
  workerPayments: WorkerPaymentRecord[];
  patientPayments: PatientPaymentRecord[];
  invoices: InvoiceRecord[];
  notifications: BureauNotification[];
  settings: BureauSettings;
}

export type NavTab = 'dashboard' | 'patients' | 'workers' | 'attendance' | 'payments' | 'reports';
