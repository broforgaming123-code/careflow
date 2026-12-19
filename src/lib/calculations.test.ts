import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardSummary,
  computePatientBillingsForPeriod,
  computeWorkerPayablesForPeriod,
  getPaymentPeriod,
  getPaymentPeriodForDate,
  getPaymentReminderForDate,
} from './calculations';
import {
  computeReportsBundle,
  createDefaultReportFilters,
} from './reports';
import { createSampleBureauData } from './seedData';
import type { CareFlowData } from '../types/careflow';

function baseData(): CareFlowData {
  return {
    patients: [],
    workers: [],
    assignments: [],
    attendanceExceptions: [],
    replacements: [],
    workerPayments: [],
    patientPayments: [],
    invoices: [],
    notifications: [],
    settings: {
      ownerId: 'owner_1',
      bureauName: 'CareFlow Nursing Bureau',
      bureauPhone: '9820012345',
      bureauAddress: 'Pune',
      bureauEmail: 'sarikabhise02@gmail.com',
      bureauLogoUrl: '/assets/swarali-logo.png',
      bureauUpiId: 'careflow@upi',
      paymentAccounts: [],
      nextInvoiceNumber: 1252,
      ownerName: 'Admin',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  };
}

test('Scenario 1: One patient + one day worker + no absences', () => {
  const data = baseData();
  data.patients.push({
    id: 'p1',
    ownerId: 'owner_1',
    name: 'Mrs. Joshi',
    phone: '9820011111',
    address: 'Kothrud, Pune',
    dutyType: 'day',
    serviceStartDate: '2026-12-01',
    billingMethod: 'calendar_days',
    dailyRate: 1200,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 1200 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.workers.push({
    id: 'w1',
    ownerId: 'owner_1',
    name: 'Sunita Patil',
    phone: '9820022222',
    designation: 'Sister Nurse',
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.assignments.push({
    id: 'a1',
    ownerId: 'owner_1',
    patientId: 'p1',
    workerId: 'w1',
    shift: 'Day',
    startDate: '2026-12-01',
    dailyWage: 800,
    wageHistory: [{ effectiveFrom: '2026-12-01', rate: 800 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });

  const period = getPaymentPeriod(2026, 12, 1); // Dec 1-15 (15 days)
  const payables = computeWorkerPayablesForPeriod(data, period);
  const billings = computePatientBillingsForPeriod(data, period, '2026-12-12');

  assert.equal(payables.length, 1);
  assert.equal(payables[0].presentDays, 15);
  assert.equal(payables[0].absentDays, 0);
  assert.equal(payables[0].payableAmount, 15 * 800);

  assert.equal(billings.length, 1);
  assert.equal(billings[0].billedDays, 15);
  assert.equal(billings[0].totalBill, 15 * 1200);
  assert.equal(billings[0].profit, 15 * 400);
});

test('Scenario 2: One patient + one night worker + one absence (service_days vs calendar_days)', () => {
  const data = baseData();
  data.patients.push({
    id: 'p1',
    ownerId: 'owner_1',
    name: 'Mr. Kulkarni',
    phone: '9820011112',
    address: 'Baner, Pune',
    dutyType: 'night',
    serviceStartDate: '2026-12-01',
    billingMethod: 'service_days',
    dailyRate: 1300,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 1300 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.workers.push({
    id: 'w1',
    ownerId: 'owner_1',
    name: 'Rahul Deshmukh',
    phone: '9820022223',
    designation: 'Male Nurse',
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.assignments.push({
    id: 'a1',
    ownerId: 'owner_1',
    patientId: 'p1',
    workerId: 'w1',
    shift: 'Night',
    startDate: '2026-12-01',
    dailyWage: 800,
    wageHistory: [{ effectiveFrom: '2026-12-01', rate: 800 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.attendanceExceptions.push({
    id: 'ex1',
    ownerId: 'owner_1',
    patientId: 'p1',
    assignmentId: 'a1',
    workerId: 'w1',
    date: '2026-12-05',
    status: 'Absent',
    createdAt: '2026-12-05T00:00:00Z',
  });

  const period = getPaymentPeriod(2026, 12, 1);
  const payables = computeWorkerPayablesForPeriod(data, period);
  const billings = computePatientBillingsForPeriod(data, period, '2026-12-12');

  assert.equal(payables[0].presentDays, 14);
  assert.equal(payables[0].absentDays, 1);
  assert.equal(payables[0].deductionAmount, 800);
  assert.equal(payables[0].payableAmount, 14 * 800);

  // Under service_days with no replacement, patient billed 14 days
  assert.equal(billings[0].billedDays, 14);
  assert.equal(billings[0].totalBill, 14 * 1300);
  assert.equal(billings[0].profit, 14 * 500);
});

test('Scenario 3: 24-hour patient + one worker', () => {
  const data = baseData();
  data.patients.push({
    id: 'p1',
    ownerId: 'owner_1',
    name: 'Mrs. Deshpande',
    phone: '9820011113',
    address: 'Aundh, Pune',
    dutyType: '24h_one',
    serviceStartDate: '2026-12-01',
    billingMethod: 'calendar_days',
    dailyRate: 1600,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 1600 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.workers.push({
    id: 'w1',
    ownerId: 'owner_1',
    name: 'Meena Shinde',
    phone: '9820022224',
    designation: 'Caretaker',
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.assignments.push({
    id: 'a1',
    ownerId: 'owner_1',
    patientId: 'p1',
    workerId: 'w1',
    shift: '24 Hours',
    startDate: '2026-12-01',
    dailyWage: 1100,
    wageHistory: [{ effectiveFrom: '2026-12-01', rate: 1100 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });

  const period = getPaymentPeriod(2026, 12, 1);
  const payables = computeWorkerPayablesForPeriod(data, period);
  const billings = computePatientBillingsForPeriod(data, period, '2026-12-12');

  assert.equal(payables.length, 1);
  assert.equal(payables[0].shift, '24 Hours');
  assert.equal(payables[0].payableAmount, 15 * 1100);
  assert.equal(billings[0].profit, 15 * 500);
});

test('Scenarios 4, 5 & 6: 24h two workers + one absent + replacement with different daily wage', () => {
  const data = baseData();
  data.patients.push({
    id: 'p_sharma',
    ownerId: 'owner_1',
    name: 'Mr. Sharma',
    phone: '9820099999',
    address: 'Shivajinagar, Pune',
    dutyType: '24h_two',
    serviceStartDate: '2026-12-01',
    billingMethod: 'calendar_days',
    dailyRate: 2200,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 2200 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.workers.push(
    {
      id: 'w_priya',
      ownerId: 'owner_1',
      name: 'Priya',
      phone: '9820010001',
      designation: 'Sister Nurse',
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'w_rahul',
      ownerId: 'owner_1',
      name: 'Rahul',
      phone: '9820010002',
      designation: 'Male Nurse',
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'w_amit',
      ownerId: 'owner_1',
      name: 'Amit',
      phone: '9820010003',
      designation: 'Male Nurse',
      status: 'Available',
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    }
  );
  data.assignments.push(
    {
      id: 'a_priya',
      ownerId: 'owner_1',
      patientId: 'p_sharma',
      workerId: 'w_priya',
      shift: 'Day',
      startDate: '2026-12-01',
      dailyWage: 700,
      wageHistory: [{ effectiveFrom: '2026-12-01', rate: 700 }],
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'a_rahul',
      ownerId: 'owner_1',
      patientId: 'p_sharma',
      workerId: 'w_rahul',
      shift: 'Night',
      startDate: '2026-12-01',
      dailyWage: 800,
      wageHistory: [{ effectiveFrom: '2026-12-01', rate: 800 }],
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    }
  );
  // Rahul absent Dec 10-12 (3 days)
  for (const d of ['2026-12-10', '2026-12-11', '2026-12-12']) {
    data.attendanceExceptions.push({
      id: `ex_${d}`,
      ownerId: 'owner_1',
      patientId: 'p_sharma',
      assignmentId: 'a_rahul',
      workerId: 'w_rahul',
      date: d,
      status: 'Absent',
      replacementId: 'rep_amit',
      createdAt: '2026-12-10T00:00:00Z',
    });
  }
  // Amit covers Dec 10-12 at ₹900/day
  data.replacements.push({
    id: 'rep_amit',
    ownerId: 'owner_1',
    patientId: 'p_sharma',
    originalAssignmentId: 'a_rahul',
    originalWorkerId: 'w_rahul',
    replacementWorkerId: 'w_amit',
    replacementWorkerName: 'Amit',
    replacementWorkerPhone: '9820010003',
    replacementWorkerDesignation: 'Male Nurse',
    shift: 'Night',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    days: 3,
    dailyWage: 900,
    createdAt: '2026-12-10T00:00:00Z',
  });

  const period = getPaymentPeriod(2026, 12, 1);
  const payables = computeWorkerPayablesForPeriod(data, period);
  const billings = computePatientBillingsForPeriod(data, period, '2026-12-12');

  // Must produce 3 separate worker payable records (Priya, Rahul, Amit)
  assert.equal(payables.length, 3);
  const priya = payables.find((p) => p.workerId === 'w_priya')!;
  const rahul = payables.find((p) => p.workerId === 'w_rahul')!;
  const amit = payables.find((p) => p.workerId === 'w_amit')!;

  assert.equal(priya.presentDays, 15);
  assert.equal(priya.payableAmount, 15 * 700); // 10,500

  assert.equal(rahul.presentDays, 12);
  assert.equal(rahul.absentDays, 3);
  assert.equal(rahul.payableAmount, 12 * 800); // 9,600

  assert.equal(amit.isReplacement, true);
  assert.equal(amit.presentDays, 3);
  assert.equal(amit.payableAmount, 3 * 900); // 2,700

  // Profit includes replacement wage expense!
  // Bill: 15 * 2200 = 33,000; Expenses: 10,500 + 9,600 + 2,700 = 22,800; Profit = 10,200
  assert.equal(billings[0].totalBill, 33000);
  assert.equal(billings[0].workerCost, 20100);
  assert.equal(billings[0].replacementCost, 2700);
  assert.equal(billings[0].totalExpense, 22800);
  assert.equal(billings[0].profit, 10200);
});

test('Scenario 7: Worker wage changes in a future period without altering past period', () => {
  const data = baseData();
  data.patients.push({
    id: 'p1',
    ownerId: 'owner_1',
    name: 'Mr. Rao',
    phone: '9820055555',
    address: 'Viman Nagar',
    dutyType: 'day',
    serviceStartDate: '2026-11-01',
    billingMethod: 'calendar_days',
    dailyRate: 1400,
    rateHistory: [{ effectiveFrom: '2026-11-01', rate: 1400 }],
    status: 'Active',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  });
  data.workers.push({
    id: 'w1',
    ownerId: 'owner_1',
    name: 'Kavita',
    phone: '9820066666',
    designation: 'Sister Nurse',
    status: 'Active',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  });
  data.assignments.push({
    id: 'a1',
    ownerId: 'owner_1',
    patientId: 'p1',
    workerId: 'w1',
    shift: 'Day',
    startDate: '2026-11-01',
    dailyWage: 900,
    wageHistory: [
      { effectiveFrom: '2026-11-01', rate: 800 },
      { effectiveFrom: '2026-12-01', rate: 900 },
    ],
    status: 'Active',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });

  const novP1 = getPaymentPeriod(2026, 11, 1);
  const decP1 = getPaymentPeriod(2026, 12, 1);

  const novPayables = computeWorkerPayablesForPeriod(data, novP1);
  const decPayables = computeWorkerPayablesForPeriod(data, decP1);

  assert.equal(novPayables[0].dailyWage, 800);
  assert.equal(novPayables[0].payableAmount, 15 * 800);

  assert.equal(decPayables[0].dailyWage, 900);
  assert.equal(decPayables[0].payableAmount, 15 * 900);
});

test('Scenario 8: Patient becomes inactive — preserves history and stops billing after end date', () => {
  const data = baseData();
  data.patients.push({
    id: 'p1',
    ownerId: 'owner_1',
    name: 'Mr. Verma',
    phone: '9820077777',
    address: 'Wakad',
    dutyType: 'day',
    serviceStartDate: '2026-12-01',
    serviceEndDate: '2026-12-10',
    billingMethod: 'calendar_days',
    dailyRate: 1200,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 1200 }],
    status: 'Completed',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  });
  data.workers.push({
    id: 'w1',
    ownerId: 'owner_1',
    name: 'Asha',
    phone: '9820088888',
    designation: 'Caretaker',
    status: 'Available',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  });
  data.assignments.push({
    id: 'a1',
    ownerId: 'owner_1',
    patientId: 'p1',
    workerId: 'w1',
    shift: 'Day',
    startDate: '2026-12-01',
    endDate: '2026-12-10',
    dailyWage: 750,
    wageHistory: [{ effectiveFrom: '2026-12-01', rate: 750 }],
    status: 'Ended',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-10T00:00:00Z',
  });

  const decP1 = getPaymentPeriod(2026, 12, 1);
  const decP2 = getPaymentPeriod(2026, 12, 2);

  const p1Bill = computePatientBillingsForPeriod(data, decP1, '2026-12-12');
  const p2Bill = computePatientBillingsForPeriod(data, decP2, '2026-12-20');

  assert.equal(p1Bill.length, 1);
  assert.equal(p1Bill[0].billedDays, 10);
  assert.equal(p1Bill[0].totalBill, 12000);
  assert.equal(p2Bill.length, 0);
});

test('Scenarios 9 & 10: Month lengths (28, 29, 30, 31 days) and Day-14 / Month-End reminders', () => {
  const feb2025P2 = getPaymentPeriod(2025, 2, 2);
  assert.equal(feb2025P2.startDate, '2025-02-16');
  assert.equal(feb2025P2.endDate, '2025-02-28');
  assert.equal(feb2025P2.totalDays, 13);

  const feb2024P2 = getPaymentPeriod(2024, 2, 2);
  assert.equal(feb2024P2.startDate, '2024-02-16');
  assert.equal(feb2024P2.endDate, '2024-02-29');
  assert.equal(feb2024P2.totalDays, 14);

  const novP2 = getPaymentPeriod(2026, 11, 2);
  assert.equal(novP2.endDate, '2026-11-30');
  assert.equal(novP2.totalDays, 15);

  const decP1 = getPaymentPeriodForDate('2026-12-15');
  const decP2 = getPaymentPeriodForDate('2026-12-16');
  assert.equal(decP1.endDate, '2026-12-15');
  assert.equal(decP2.startDate, '2026-12-16');
  assert.equal(decP2.endDate, '2026-12-31');
  assert.equal(decP2.totalDays, 16);

  // Day-14 reminder and last-day-of-month reminder
  const rem14 = getPaymentReminderForDate('2026-12-14');
  assert.ok(rem14 && rem14.urgency === 'tomorrow');
  const remEndFeb = getPaymentReminderForDate('2025-02-28');
  assert.ok(remEndFeb && remEndFeb.urgency === 'today');
  const remNormal = getPaymentReminderForDate('2026-12-10');
  assert.equal(remNormal, null);
});

test('Case A, B & C: Attendance controls patient billing (Present vs Absent No Replacement vs Absent + Replacement)', () => {
  const data = baseData();
  data.patients.push({
    id: 'p_abc',
    ownerId: 'owner_1',
    name: 'Mrs. Patwardhan',
    phone: '9820012121',
    address: 'Deccan, Pune',
    dutyType: 'day',
    serviceStartDate: '2026-12-01',
    serviceEndDate: '2026-12-03',
    billingMethod: 'service_days',
    dailyRate: 1200,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 1200 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.workers.push(
    {
      id: 'w_orig',
      ownerId: 'owner_1',
      name: 'Sunita',
      phone: '9820011001',
      designation: 'Sister Nurse',
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'w_rep',
      ownerId: 'owner_1',
      name: 'Neha',
      phone: '9820011002',
      designation: 'Sister Nurse',
      status: 'Available',
      createdAt: '2026-12-03T00:00:00Z',
      updatedAt: '2026-12-03T00:00:00Z',
    }
  );
  data.assignments.push({
    id: 'a_orig',
    ownerId: 'owner_1',
    patientId: 'p_abc',
    workerId: 'w_orig',
    shift: 'Day',
    startDate: '2026-12-01',
    dailyWage: 800,
    wageHistory: [{ effectiveFrom: '2026-12-01', rate: 800 }],
    billingRate: 1200,
    billingRateHistory: [{ effectiveFrom: '2026-12-01', rate: 1200 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });

  // Dec 1: Case A (Present) -> Patient ₹1,200, Orig ₹800, Profit ₹400
  // Dec 2: Case B (Absent + NO replacement) -> Patient ₹0, Orig ₹0, Profit ₹0
  data.attendanceExceptions.push({
    id: 'ex_dec2',
    ownerId: 'owner_1',
    patientId: 'p_abc',
    assignmentId: 'a_orig',
    workerId: 'w_orig',
    date: '2026-12-02',
    status: 'Absent',
    createdAt: '2026-12-02T00:00:00Z',
  });
  // Dec 3: Case C (Absent + Replacement at ₹900) -> Patient ₹1,200, Orig ₹0, Rep ₹900, Profit ₹300
  data.attendanceExceptions.push({
    id: 'ex_dec3',
    ownerId: 'owner_1',
    patientId: 'p_abc',
    assignmentId: 'a_orig',
    workerId: 'w_orig',
    date: '2026-12-03',
    status: 'Absent',
    replacementId: 'rep_dec3',
    createdAt: '2026-12-03T00:00:00Z',
  });
  data.replacements.push({
    id: 'rep_dec3',
    ownerId: 'owner_1',
    patientId: 'p_abc',
    originalAssignmentId: 'a_orig',
    originalWorkerId: 'w_orig',
    replacementWorkerId: 'w_rep',
    replacementWorkerName: 'Neha',
    replacementWorkerPhone: '9820011002',
    replacementWorkerDesignation: 'Sister Nurse',
    shift: 'Day',
    startDate: '2026-12-03',
    endDate: '2026-12-03',
    days: 1,
    dailyWage: 900,
    createdAt: '2026-12-03T00:00:00Z',
  });

  const period = getPaymentPeriod(2026, 12, 1);
  const payables = computeWorkerPayablesForPeriod(data, period);
  const billings = computePatientBillingsForPeriod(data, period, '2026-12-12');

  const orig = payables.find((p) => !p.isReplacement)!;
  const rep = payables.find((p) => p.isReplacement)!;
  const bill = billings[0];

  assert.equal(orig.presentDays, 1);
  assert.equal(orig.absentDays, 2);
  assert.deepEqual(orig.absentDates, ['2026-12-02', '2026-12-03']);
  assert.equal(orig.payableAmount, 800);

  assert.equal(rep.presentDays, 1);
  assert.equal(rep.payableAmount, 900);

  // Total across 3 days: Bill = 1200 + 0 + 1200 = 2400; Wages = 800 + 0 + 900 = 1700; Profit = 700
  assert.equal(bill.billedDays, 2);
  assert.equal(bill.noServiceDays, 1);
  assert.equal(bill.replacementDays, 1);
  assert.equal(bill.totalBill, 2400);
  assert.equal(bill.workerCost, 800);
  assert.equal(bill.replacementCost, 900);
  assert.equal(bill.profit, 700);

  // Double-payment safety check: if Dec 3 is restored to Present (exception removed),
  // Neha's replacement must NOT be paid for Dec 3 alongside Sunita!
  data.attendanceExceptions = data.attendanceExceptions.filter((e) => e.date !== '2026-12-03');
  const payablesAfterRestore = computeWorkerPayablesForPeriod(data, period);
  assert.equal(payablesAfterRestore.length, 1);
  assert.equal(payablesAfterRestore[0].workerId, 'w_orig');
  assert.equal(payablesAfterRestore[0].payableAmount, 1600);
});

test('24-hour two-worker independent shift billing (Day ₹1,000 + Night ₹1,000)', () => {
  const data = baseData();
  data.patients.push({
    id: 'p_24h',
    ownerId: 'owner_1',
    name: 'Mr. Joshi',
    phone: '9820033333',
    address: 'Kothrud, Pune',
    dutyType: '24h_two',
    serviceStartDate: '2026-12-01',
    serviceEndDate: '2026-12-01',
    billingMethod: 'service_days',
    dailyRate: 2000,
    rateHistory: [{ effectiveFrom: '2026-12-01', rate: 2000 }],
    status: 'Active',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
  data.workers.push(
    {
      id: 'w_day',
      ownerId: 'owner_1',
      name: 'Priya',
      phone: '9820010101',
      designation: 'Sister Nurse',
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'w_night',
      ownerId: 'owner_1',
      name: 'Rahul',
      phone: '9820010102',
      designation: 'Male Nurse',
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    }
  );
  data.assignments.push(
    {
      id: 'a_day',
      ownerId: 'owner_1',
      patientId: 'p_24h',
      workerId: 'w_day',
      shift: 'Day',
      startDate: '2026-12-01',
      dailyWage: 700,
      wageHistory: [{ effectiveFrom: '2026-12-01', rate: 700 }],
      billingRate: 1000,
      billingRateHistory: [{ effectiveFrom: '2026-12-01', rate: 1000 }],
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'a_night',
      ownerId: 'owner_1',
      patientId: 'p_24h',
      workerId: 'w_night',
      shift: 'Night',
      startDate: '2026-12-01',
      dailyWage: 750,
      wageHistory: [{ effectiveFrom: '2026-12-01', rate: 750 }],
      billingRate: 1000,
      billingRateHistory: [{ effectiveFrom: '2026-12-01', rate: 1000 }],
      status: 'Active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    }
  );

  // Day worker absent with NO replacement; Night worker present
  data.attendanceExceptions.push({
    id: 'ex_day_absent',
    ownerId: 'owner_1',
    patientId: 'p_24h',
    assignmentId: 'a_day',
    workerId: 'w_day',
    date: '2026-12-01',
    status: 'Absent',
    createdAt: '2026-12-01T00:00:00Z',
  });

  const period = getPaymentPeriod(2026, 12, 1);
  const billings = computePatientBillingsForPeriod(data, period, '2026-12-12');
  assert.equal(billings.length, 1);
  // Day billing ₹0 + Night billing ₹1,000 = ₹1,000 total!
  assert.equal(billings[0].totalBill, 1000);
  assert.equal(billings[0].billedDays, 0.5);
  assert.equal(billings[0].noServiceDays, 0.5);
  assert.equal(billings[0].workerCost, 750);
  assert.equal(billings[0].profit, 250);
  const daySb = billings[0].shiftBreakdown?.find((s) => s.shift === 'Day');
  const nightSb = billings[0].shiftBreakdown?.find((s) => s.shift === 'Night');
  assert.equal(daySb?.totalBill, 0);
  assert.equal(daySb?.noServiceDays, 1);
  assert.equal(nightSb?.totalBill, 1000);
  assert.equal(nightSb?.serviceDays, 1);
});

test('Reports engine matches Dashboard, Payments, and Attendance calculations identically', () => {
  const todayISO = '2026-12-12';
  const seed = createSampleBureauData('owner_1', todayISO);
  const dashboard = computeDashboardSummary(seed, todayISO);
  const defaultFilters = createDefaultReportFilters(todayISO);
  const bundle = computeReportsBundle(seed, defaultFilters, todayISO);

  // Financial exact parity with Dashboard & Payments
  assert.equal(bundle.summary.totalPatientRevenue, dashboard.currentPeriod.patientBilling);
  assert.equal(bundle.summary.totalExpenses, dashboard.currentPeriod.workerWages);
  assert.equal(bundle.summary.bureauProfit, dashboard.currentPeriod.bureauProfit);

  // Operational "Today" exact parity with Dashboard
  assert.equal(bundle.summary.activePatients, dashboard.today.activePatients);
  assert.equal(bundle.summary.activeWorkers, dashboard.today.activeWorkers);
  assert.equal(bundle.summary.absentToday, dashboard.today.workersAbsentToday);
  assert.equal(bundle.summary.replacementsToday, dashboard.today.replacementsWorkingToday);

  // Verify Mrs. Sunanda Kulkarni (Dec 12 absent with NO replacement -> 14 service days, 1 no-service day, ₹17,500)
  const kulkarni = bundle.patientServices.find((p) => p.patientId === 'pat_kulkarni')!;
  assert.equal(kulkarni.serviceDays, 14);
  assert.equal(kulkarni.noServiceDays, 1);
  assert.equal(kulkarni.totalBill, 14 * 1250); // 17,500 (Dec 12 excluded!)
  assert.equal(kulkarni.workerExpense, 14 * 800); // 11,200
  assert.equal(kulkarni.profit, 17500 - 11200); // 6,300

  // Verify Mr. Rajesh Sharma (Night absent Dec 10-12 covered by Amit -> full 15 billable days, ₹33,000)
  const sharma = bundle.patientServices.find((p) => p.patientId === 'pat_sharma')!;
  assert.equal(sharma.serviceDays, 15);
  assert.equal(sharma.noServiceDays, 0);
  assert.equal(sharma.replacementDays, 3);
  assert.equal(sharma.totalBill, 33000);
  assert.equal(sharma.workerExpense, 20100);
  assert.equal(sharma.replacementExpense, 2700);
  assert.equal(sharma.profit, 10200);

  // Verify Replacement report has Amit's 3 days at ₹900 = ₹2,700
  assert.equal(bundle.replacements.length, 1);
  assert.equal(bundle.replacements[0].replacementWorkerName, 'Amit Jadhav');
  assert.equal(bundle.replacements[0].days, 3);
  assert.equal(bundle.replacements[0].totalPayment, 2700);

  // Verify Shift filter on Reports (Night shift only on Sharma)
  const nightBundle = computeReportsBundle(
    seed,
    { ...defaultFilters, patientId: 'pat_sharma', shift: 'Night' },
    todayISO
  );
  assert.equal(nightBundle.patientServices.length, 1);
  assert.equal(nightBundle.patientServices[0].totalBill, 15 * 1100); // 16,500 (Night shift only)
  assert.equal(nightBundle.patientServices[0].workerExpense, 12 * 800); // 9,600 (Rahul)
  assert.equal(nightBundle.patientServices[0].replacementExpense, 3 * 900); // 2,700 (Amit)
  assert.equal(nightBundle.patientServices[0].profit, 16500 - 9600 - 2700); // 4,200

  // Verify Today preset on Reports (2026-12-12): Kulkarni ₹0 (absent no rep), Sharma ₹2,200 (Priya + Amit), Deshpande ₹1,650, Gokhale ₹1,350
  const todayBundle = computeReportsBundle(
    seed,
    { ...defaultFilters, preset: 'today' },
    todayISO
  );
  assert.equal(todayBundle.summary.totalPatientRevenue, 2200 + 0 + 1650 + 1350);
});
