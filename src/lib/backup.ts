import type { CareFlowData } from '../types/careflow';

export interface CareFlowBackupPayload {
  schemaVersion: string;
  application: 'CareFlow';
  exportedAt: string;
  ownerEmail: string | null;
  bureau: {
    bureauName: string;
    ownerName: string;
    bureauEmail: string;
    bureauPhone: string;
    bureauAddress: string;
    bureauUpiId: string;
    paymentAccounts: CareFlowData['settings']['paymentAccounts'];
  };
  counts: {
    patients: number;
    workers: number;
    assignments: number;
    attendanceExceptions: number;
    replacements: number;
    workerPayments: number;
    patientPayments: number;
    invoices: number;
    notifications: number;
  };
  collections: {
    patients: CareFlowData['patients'];
    workers: CareFlowData['workers'];
    assignments: CareFlowData['assignments'];
    attendanceExceptions: CareFlowData['attendanceExceptions'];
    replacements: CareFlowData['replacements'];
    workerPayments: CareFlowData['workerPayments'];
    patientPayments: CareFlowData['patientPayments'];
    invoices: CareFlowData['invoices'];
    notifications: CareFlowData['notifications'];
    settings: CareFlowData['settings'];
  };
}

/**
 * Builds a complete, self-contained JSON backup of all CareFlow records.
 * Never mutates or deletes any source data. Structured so it can be uploaded
 * directly to Google Drive or stored offline and used to reconstruct all records.
 */
export function buildCareFlowBackupPayload(
  data: CareFlowData,
  ownerEmail: string | null,
  exportedAt = new Date().toISOString()
): CareFlowBackupPayload {
  return {
    schemaVersion: '1.0.0',
    application: 'CareFlow',
    exportedAt,
    ownerEmail,
    bureau: {
      bureauName: data.settings.bureauName,
      ownerName: data.settings.ownerName,
      bureauEmail: data.settings.bureauEmail,
      bureauPhone: data.settings.bureauPhone,
      bureauAddress: data.settings.bureauAddress,
      bureauUpiId: data.settings.bureauUpiId,
      paymentAccounts: data.settings.paymentAccounts,
    },
    counts: {
      patients: data.patients.length,
      workers: data.workers.length,
      assignments: data.assignments.length,
      attendanceExceptions: data.attendanceExceptions.length,
      replacements: data.replacements.length,
      workerPayments: data.workerPayments.length,
      patientPayments: data.patientPayments.length,
      invoices: data.invoices.length,
      notifications: data.notifications.length,
    },
    collections: {
      patients: data.patients,
      workers: data.workers,
      assignments: data.assignments,
      attendanceExceptions: data.attendanceExceptions,
      replacements: data.replacements,
      workerPayments: data.workerPayments,
      patientPayments: data.patientPayments,
      invoices: data.invoices,
      notifications: data.notifications,
      settings: data.settings,
    },
  };
}

export function buildCareFlowBackupJson(
  data: CareFlowData,
  ownerEmail: string | null,
  exportedAt = new Date().toISOString()
): string {
  return JSON.stringify(buildCareFlowBackupPayload(data, ownerEmail, exportedAt), null, 2);
}

function escapeCsvCell(value: unknown): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(',');
}

/**
 * Builds a structured multi-section CSV backup containing all CareFlow
 * operational and financial tables (Patients, Workers, Assignments, Attendance,
 * Replacements, Worker Payments, Patient Payments, Invoices) suitable for
 * Excel, Google Sheets, or archiving to Google Drive.
 */
export function buildCareFlowFullCsv(data: CareFlowData, exportedDate: string): string {
  const lines: string[] = [];

  lines.push(toCsvRow(['CareFlow Complete Data Export', data.settings.bureauName, `Exported: ${exportedDate}`]));
  lines.push('');

  lines.push('=== PATIENTS ===');
  lines.push(toCsvRow(['ID', 'Name', 'Phone', 'Address', 'Duty Type', 'Start Date', 'End Date', 'Daily Rate (INR)', 'Status', 'Notes']));
  for (const p of data.patients) {
    lines.push(toCsvRow([p.id, p.name, p.phone, p.address, p.dutyType, p.serviceStartDate, p.serviceEndDate || '', p.dailyRate, p.status, p.notes || '']));
  }
  lines.push('');

  lines.push('=== WORKERS ===');
  lines.push(toCsvRow(['ID', 'Name', 'Phone', 'Designation', 'UPI ID', 'Status']));
  for (const w of data.workers) {
    lines.push(toCsvRow([w.id, w.name, w.phone, w.designation, w.upiId || '', w.status]));
  }
  lines.push('');

  lines.push('=== WORKER ASSIGNMENTS ===');
  lines.push(toCsvRow(['ID', 'Patient ID', 'Worker ID', 'Shift', 'Start Date', 'End Date', 'Daily Wage (INR)', 'Shift Billing Rate (INR)', 'Status']));
  for (const a of data.assignments) {
    lines.push(toCsvRow([a.id, a.patientId, a.workerId, a.shift, a.startDate, a.endDate || '', a.dailyWage, a.billingRate ?? '', a.status]));
  }
  lines.push('');

  lines.push('=== ATTENDANCE ABSENCES ===');
  lines.push(toCsvRow(['ID', 'Date', 'Patient ID', 'Assignment ID', 'Worker ID', 'Status', 'Reason', 'Replacement ID']));
  for (const ex of data.attendanceExceptions) {
    lines.push(toCsvRow([ex.id, ex.date, ex.patientId, ex.assignmentId, ex.workerId, ex.status, ex.reason || '', ex.replacementId || '']));
  }
  lines.push('');

  lines.push('=== REPLACEMENTS ===');
  lines.push(toCsvRow(['ID', 'Patient ID', 'Original Worker ID', 'Replacement Worker', 'Phone', 'Designation', 'Shift', 'Start Date', 'End Date', 'Days', 'Daily Wage (INR)', 'Total Wage (INR)']));
  for (const r of data.replacements) {
    lines.push(toCsvRow([r.id, r.patientId, r.originalWorkerId, r.replacementWorkerName, r.replacementWorkerPhone, r.replacementWorkerDesignation, r.shift, r.startDate, r.endDate, r.days, r.dailyWage, r.days * r.dailyWage]));
  }
  lines.push('');

  lines.push('=== WORKER PAYMENTS ===');
  lines.push(toCsvRow(['ID', 'Period', 'Worker', 'Patient', 'Shift', 'Type', 'Present Days', 'Absent Days', 'Daily Wage (INR)', 'Payable (INR)', 'Status', 'Paid Date', 'Method', 'UPI Ref']));
  for (const wp of data.workerPayments) {
    lines.push(toCsvRow([wp.id, wp.periodLabel, wp.workerName, wp.patientName, wp.shift, wp.isReplacement ? 'Replacement' : 'Regular', wp.presentDays, wp.absentDays, wp.dailyWage, wp.payableAmount, wp.status, wp.paidDate || '', wp.paymentMethod || '', wp.upiRef || '']));
  }
  lines.push('');

  lines.push('=== PATIENT PAYMENTS ===');
  lines.push(toCsvRow(['ID', 'Period', 'Patient', 'Invoice Number', 'Billed Days', 'Daily Rate (INR)', 'Total Bill (INR)', 'Paid Amount (INR)', 'Status', 'Paid Date', 'Payment Mode', 'Receiving UPI Account', 'Notes']));
  for (const pp of data.patientPayments) {
    lines.push(toCsvRow([pp.id, pp.periodLabel, pp.patientName, pp.invoiceNumber || '', pp.billedDays, pp.dailyRate, pp.totalAmount, pp.paidAmount, pp.status, pp.paidDate || '', pp.paymentMode || '', pp.receivingUpiId || '', pp.notes || '']));
  }
  lines.push('');

  lines.push('=== INVOICES ===');
  lines.push(toCsvRow(['Invoice Number', 'Patient ID', 'Patient Name', 'Period', 'Duty Start', 'Duty End', 'Billable Days', 'Daily Rate (INR)', 'Total Amount (INR)', 'Paid Amount (INR)', 'Status', 'Bill Date', 'Receiving UPI']));
  for (const inv of data.invoices) {
    lines.push(toCsvRow([inv.invoiceNumber, inv.patientId, inv.billedTo?.name || '', inv.periodLabel, inv.dutyStart || '', inv.dutyEnd || '', inv.totalDays, inv.dailyRate, inv.totalAmount, inv.paidAmount, inv.invoiceStatus || inv.status, inv.issuedDate, inv.receivingUpiId || '']));
  }

  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
