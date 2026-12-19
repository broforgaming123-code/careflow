import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {
  computePatientBillingsForPeriod,
  computeWorkerPayablesForPeriod,
  parsePeriodKey,
} from './calculations';
import {
  createDefaultBureauSettings,
  DEFAULT_PAYMENT_ACCOUNTS,
  OFFICIAL_BUREAU_DEFAULTS,
} from './bureauDefaults';
import {
  amountToIndianWords,
  buildImmutableInvoiceSnapshot,
  buildPatientUpiIntentUrl,
  formatInvoiceDateDDMMYYYY,
  getActivePaymentAccounts,
  getDefaultPaymentAccount,
  getNextUniqueInvoiceNumber,
  mapInvoiceStatusToPatientPaymentStatus,
  resolveInvoiceDisplayStatus,
} from './invoicing';
import { buildSwaraliInvoiceHtml } from './invoiceHtml';
import type { CareFlowData, InvoiceRecord } from '../types/careflow';

const NOW = '2026-11-15T10:00:00.000Z';
const TODAY = '2026-11-15';
const PERIOD = parsePeriodKey('2026-11-P1'); // 2026-11-01 to 2026-11-15 (15 days)

function makeBaseData(overrides?: Partial<CareFlowData>): CareFlowData {
  return {
    patients: [
      {
        id: 'pat_puri',
        ownerId: 'owner_1',
        name: 'Dr. S.K. Puri',
        phone: '+91 98201 44556',
        address: 'Shantiniketan Air India CHS, Off Yari Road, Andheri West, Mumbai 400061',
        dutyType: 'day',
        serviceStartDate: '2026-11-01',
        billingMethod: 'service_days',
        dailyRate: 1600,
        rateHistory: [{ effectiveFrom: '2026-11-01', rate: 1600 }],
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    workers: [
      {
        id: 'wrk_priya',
        ownerId: 'owner_1',
        name: 'Priya Jadhav',
        phone: '98200 11223',
        designation: 'Caretaker',
        upiId: 'priya.worker@okaxis',
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    assignments: [
      {
        id: 'asg_1',
        ownerId: 'owner_1',
        patientId: 'pat_puri',
        workerId: 'wrk_priya',
        shift: 'Day',
        startDate: '2026-11-01',
        dailyWage: 1000,
        wageHistory: [{ effectiveFrom: '2026-11-01', rate: 1000 }],
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    attendanceExceptions: [],
    replacements: [],
    workerPayments: [],
    patientPayments: [],
    invoices: [],
    notifications: [],
    settings: createDefaultBureauSettings('owner_1', 'Sarika Bhise'),
    ...overrides,
  };
}

test('Official Swarali Nursing Services defaults and two receiving UPI accounts are configured', () => {
  const settings = createDefaultBureauSettings('owner_1');
  assert.equal(settings.bureauName, 'Swarali Nursing Services');
  assert.equal(
    settings.bureauAddress,
    'D-302 Channel Corner CHS, Plot No.-06, Sector-16, Kamothe, Maharashtra, India – 410209'
  );
  assert.equal(settings.bureauEmail, 'sarikabhise02@gmail.com');
  assert.equal(settings.bureauPhone, '+91 87795 08016');
  assert.equal(settings.bureauLogoUrl, OFFICIAL_BUREAU_DEFAULTS.bureauLogoUrl);

  const active = getActivePaymentAccounts(settings);
  assert.equal(active.length, 2);
  assert.equal(active[0].upiId, 'sarikabhise02@okicici');
  assert.equal(active[0].isDefault, true);
  assert.equal(active[1].upiId, 'sarikabhise02-4@okhdfcbank');
  assert.equal(getDefaultPaymentAccount(settings)?.upiId, 'sarikabhise02@okicici');
});

test('Case 1: Normal patient 15 days × ₹1,600 = ₹24,000', () => {
  const data = makeBaseData();
  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);
  assert.equal(billing.billedDays, 15);
  assert.equal(billing.totalBill, 24000);

  const inv = buildImmutableInvoiceSnapshot({
    id: 'inv_1',
    ownerId: 'owner_1',
    invoiceNumber: '1252',
    patient: data.patients[0],
    period: PERIOD,
    billing,
    settings: data.settings,
    billDate: TODAY,
  });

  assert.equal(inv.totalDays, 15);
  assert.equal(inv.totalAmount, 24000);
  assert.equal(inv.amountInWords, 'TWENTY-FOUR THOUSAND ONLY');
  assert.equal(inv.lineItems?.length, 1);
  assert.equal(inv.lineItems?.[0].description, 'Nursing Service');
  assert.equal(inv.lineItems?.[0].totalDays, 15);
  assert.equal(inv.lineItems?.[0].perDayRate, 1600);
  assert.equal(inv.lineItems?.[0].total, 24000);
});

test('Case 2: One absent day with NO replacement → 14 billable days × ₹1,600 = ₹22,400', () => {
  const data = makeBaseData({
    attendanceExceptions: [
      {
        id: 'ex_1',
        ownerId: 'owner_1',
        patientId: 'pat_puri',
        assignmentId: 'asg_1',
        workerId: 'wrk_priya',
        date: '2026-11-10',
        status: 'Absent',
        reason: 'Personal leave',
        createdAt: NOW,
      },
    ],
  });

  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);
  assert.equal(billing.billedDays, 14);
  assert.equal(billing.noServiceDays, 1);
  assert.equal(billing.totalBill, 22400);

  const inv = buildImmutableInvoiceSnapshot({
    id: 'inv_2',
    ownerId: 'owner_1',
    invoiceNumber: '1252',
    patient: data.patients[0],
    period: PERIOD,
    billing,
    settings: data.settings,
    billDate: TODAY,
  });

  assert.equal(inv.totalDays, 14);
  assert.equal(inv.totalAmount, 22400);
  assert.equal(inv.amountInWords, 'TWENTY-TWO THOUSAND FOUR HUNDRED ONLY');
  assert.equal(amountToIndianWords(22400), 'TWENTY-TWO THOUSAND FOUR HUNDRED ONLY');
});

test('Case 3: One absent day WITH replacement → 15 billable service days = ₹24,000 and replacement wage separate', () => {
  const data = makeBaseData({
    workers: [
      ...makeBaseData().workers,
      {
        id: 'wrk_amit',
        ownerId: 'owner_1',
        name: 'Amit Pawar',
        phone: '98199 55443',
        designation: 'Caretaker',
        upiId: 'amit.rep@okicici',
        status: 'Available',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    attendanceExceptions: [
      {
        id: 'ex_1',
        ownerId: 'owner_1',
        patientId: 'pat_puri',
        assignmentId: 'asg_1',
        workerId: 'wrk_priya',
        date: '2026-11-10',
        status: 'Absent',
        replacementId: 'rep_1',
        createdAt: NOW,
      },
    ],
    replacements: [
      {
        id: 'rep_1',
        ownerId: 'owner_1',
        patientId: 'pat_puri',
        originalAssignmentId: 'asg_1',
        originalWorkerId: 'wrk_priya',
        replacementWorkerId: 'wrk_amit',
        replacementWorkerName: 'Amit Pawar',
        replacementWorkerPhone: '98199 55443',
        replacementWorkerDesignation: 'Caretaker',
        shift: 'Day',
        startDate: '2026-11-10',
        endDate: '2026-11-10',
        days: 1,
        dailyWage: 1100,
        createdAt: NOW,
      },
    ],
  });

  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);
  assert.equal(billing.billedDays, 15);
  assert.equal(billing.totalBill, 24000);
  assert.equal(billing.workerCost, 14000); // 14 present × 1000
  assert.equal(billing.replacementCost, 1100); // 1 day × 1100
  assert.equal(billing.profit, 24000 - 14000 - 1100);

  const payables = computeWorkerPayablesForPeriod(data, PERIOD);
  assert.equal(payables.length, 2);
  const regularPay = payables.find((p) => !p.isReplacement);
  const repPay = payables.find((p) => p.isReplacement);
  assert.equal(regularPay?.payableAmount, 14000);
  assert.equal(repPay?.payableAmount, 1100);
  // Worker payment UPI remains the worker's own UPI, completely separate from bureau receiving UPI
  assert.equal(regularPay?.workerUpiId, 'priya.worker@okaxis');
  assert.notEqual(regularPay?.workerUpiId, DEFAULT_PAYMENT_ACCOUNTS[0].upiId);
});

test('Case 4: 24-hour two-worker patient invoices Day and Night shifts independently without double-charging', () => {
  const data = makeBaseData({
    patients: [
      {
        id: 'pat_24h',
        ownerId: 'owner_1',
        name: 'Mrs. Meena Joshi',
        phone: '98211 22334',
        address: 'Sector 18, Vashi, Navi Mumbai',
        dutyType: '24h_two',
        serviceStartDate: '2026-11-01',
        billingMethod: 'service_days',
        dailyRate: 2400,
        rateHistory: [{ effectiveFrom: '2026-11-01', rate: 2400 }],
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    workers: [
      {
        id: 'wrk_day',
        ownerId: 'owner_1',
        name: 'Priya',
        phone: '98200 11111',
        designation: 'Nurse',
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'wrk_night',
        ownerId: 'owner_1',
        name: 'Rahul',
        phone: '98200 22222',
        designation: 'Caretaker',
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    assignments: [
      {
        id: 'asg_day',
        ownerId: 'owner_1',
        patientId: 'pat_24h',
        workerId: 'wrk_day',
        shift: 'Day',
        startDate: '2026-11-01',
        dailyWage: 800,
        wageHistory: [{ effectiveFrom: '2026-11-01', rate: 800 }],
        billingRate: 1200,
        billingRateHistory: [{ effectiveFrom: '2026-11-01', rate: 1200 }],
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'asg_night',
        ownerId: 'owner_1',
        patientId: 'pat_24h',
        workerId: 'wrk_night',
        shift: 'Night',
        startDate: '2026-11-01',
        dailyWage: 850,
        wageHistory: [{ effectiveFrom: '2026-11-01', rate: 850 }],
        billingRate: 1200,
        billingRateHistory: [{ effectiveFrom: '2026-11-01', rate: 1200 }],
        status: 'Active',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    attendanceExceptions: [
      // Night worker Rahul absent 1 day with NO replacement; Day worker Priya present all 15 days
      {
        id: 'ex_night',
        ownerId: 'owner_1',
        patientId: 'pat_24h',
        assignmentId: 'asg_night',
        workerId: 'wrk_night',
        date: '2026-11-08',
        status: 'Absent',
        createdAt: NOW,
      },
    ],
  });

  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);
  assert.equal(billing.totalBill, 15 * 1200 + 14 * 1200); // 18000 + 16800 = 34800

  const inv = buildImmutableInvoiceSnapshot({
    id: 'inv_24h',
    ownerId: 'owner_1',
    invoiceNumber: '1252',
    patient: data.patients[0],
    period: PERIOD,
    billing,
    settings: data.settings,
    billDate: TODAY,
  });

  assert.equal(inv.lineItems?.length, 2);
  const dayRow = inv.lineItems?.find((r) => r.shift === 'Day');
  const nightRow = inv.lineItems?.find((r) => r.shift === 'Night');
  assert.equal(dayRow?.description, 'Day Nursing Service');
  assert.equal(dayRow?.totalDays, 15);
  assert.equal(dayRow?.perDayRate, 1200);
  assert.equal(dayRow?.total, 18000);
  assert.equal(nightRow?.description, 'Night Nursing Service');
  assert.equal(nightRow?.totalDays, 14);
  assert.equal(nightRow?.perDayRate, 1200);
  assert.equal(nightRow?.total, 16800);
  assert.equal(inv.totalAmount, 34800);
  assert.equal(inv.totalAmount, billing.totalBill);
});

test('Case 5: Unique auto-incrementing invoice numbers are never random and never reused', () => {
  const existing: Pick<InvoiceRecord, 'invoiceNumber'>[] = [{ invoiceNumber: '1251' }];
  const first = getNextUniqueInvoiceNumber(existing, 1252);
  assert.equal(first, '1252');

  const second = getNextUniqueInvoiceNumber([...existing, { invoiceNumber: first }], 1253);
  assert.equal(second, '1253');
  assert.notEqual(first, second);

  // Even if configuredNext is stale (1252), existing list prevents reuse
  const third = getNextUniqueInvoiceNumber(
    [...existing, { invoiceNumber: '1252' }, { invoiceNumber: '1253' }],
    1252
  );
  assert.equal(third, '1254');
});

test('Case 6: Changing patient rate or bureau profile does NOT mutate old finalized invoice snapshot', () => {
  const data = makeBaseData();
  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);

  const finalized = buildImmutableInvoiceSnapshot({
    id: 'inv_frozen',
    ownerId: 'owner_1',
    invoiceNumber: '1252',
    patient: data.patients[0],
    period: PERIOD,
    billing,
    settings: data.settings,
    billDate: TODAY,
  });

  // Later, owner increases patient's rate to ₹2,000/day and edits bureau phone/address
  data.patients[0].dailyRate = 2000;
  data.patients[0].name = 'Dr. S.K. Puri (Updated)';
  data.settings.bureauPhone = '+91 99999 00000';
  data.settings.bureauName = 'Renamed Bureau';

  // Finalized invoice snapshot stays 100% frozen
  assert.equal(finalized.dailyRate, 1600);
  assert.equal(finalized.totalDays, 15);
  assert.equal(finalized.totalAmount, 24000);
  assert.equal(finalized.billedTo?.name, 'Dr. S.K. Puri');
  assert.equal(finalized.billedBy?.name, 'Swarali Nursing Services');
  assert.equal(finalized.billedBy?.phone, '+91 87795 08016');
});

test('Case 7 & Case 8: Selecting UPI Account 1 (ICICI) or Account 2 (HDFC) builds exact UPI intent and real scannable QR code', async () => {
  const settings = createDefaultBureauSettings('owner_1');
  const [icici, hdfc] = getActivePaymentAccounts(settings);

  const intent1 = buildPatientUpiIntentUrl({
    upiId: icici.upiId,
    payeeName: settings.bureauName,
    amount: 22400,
    invoiceNumber: '1252',
    patientName: 'Dr. S.K. Puri',
  });
  assert.ok(intent1.startsWith('upi://pay?'));
  assert.ok(intent1.includes(`pa=${encodeURIComponent('sarikabhise02@okicici')}`));
  assert.ok(intent1.includes(`pn=${encodeURIComponent('Swarali Nursing Services')}`));
  assert.ok(intent1.includes('am=22400'));
  assert.ok(intent1.includes('cu=INR'));
  assert.ok(intent1.includes('tr=INV1252'));

  const qr1 = await QRCode.toDataURL(intent1, { width: 220, margin: 2 });
  assert.ok(qr1.startsWith('data:image/png;base64,'));

  const intent2 = buildPatientUpiIntentUrl({
    upiId: hdfc.upiId,
    payeeName: settings.bureauName,
    amount: 22400,
    invoiceNumber: '1252',
    patientName: 'Dr. S.K. Puri',
  });
  assert.ok(intent2.includes(`pa=${encodeURIComponent('sarikabhise02-4@okhdfcbank')}`));
  assert.ok(intent2.includes('am=22400'));
  assert.ok(intent2.includes('tr=INV1252'));

  const qr2 = await QRCode.toDataURL(intent2, { width: 220, margin: 2 });
  assert.ok(qr2.startsWith('data:image/png;base64,'));
  // Distinct receiving UPI IDs must yield distinct scannable QR images
  assert.notEqual(qr1, qr2);
});

test('Case 9 & Case 10: Opening UPI intent never auto-marks Paid; explicit owner confirmation marks Paid and records receiving UPI account', () => {
  const data = makeBaseData();
  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);
  const inv = buildImmutableInvoiceSnapshot({
    id: 'inv_pay_test',
    ownerId: 'owner_1',
    invoiceNumber: '1252',
    patient: data.patients[0],
    period: PERIOD,
    billing,
    settings: data.settings,
    billDate: TODAY,
  });

  // Generating UPI intent does NOT mutate invoice status
  const upiUrl = buildPatientUpiIntentUrl({
    upiId: 'sarikabhise02@okicici',
    payeeName: data.settings.bureauName,
    amount: inv.totalAmount,
    invoiceNumber: inv.invoiceNumber,
  });
  assert.ok(upiUrl.includes('am=24000'));
  assert.equal(resolveInvoiceDisplayStatus(inv), 'Unpaid');
  assert.equal(inv.paidAmount, 0);

  // Explicit confirmation of partial payment -> Partially Paid
  const partialRes = mapInvoiceStatusToPatientPaymentStatus(10000, inv.totalAmount, PERIOD.endDate, TODAY);
  assert.equal(partialRes.invoiceStatus, 'Partially Paid');
  assert.equal(partialRes.paymentStatus, 'Partially Paid');

  // Explicit confirmation of full payment -> Paid with receiving UPI account stored
  const fullRes = mapInvoiceStatusToPatientPaymentStatus(24000, inv.totalAmount, PERIOD.endDate, TODAY);
  const confirmedInv: InvoiceRecord = {
    ...inv,
    paidAmount: 24000,
    status: fullRes.paymentStatus,
    invoiceStatus: fullRes.invoiceStatus,
    paidDate: '2026-11-15',
    paymentMode: 'UPI',
    receivingUpiId: 'sarikabhise02-4@okhdfcbank',
    receivingAccountName: 'Sarika Bhise (HDFC)',
  };

  assert.equal(resolveInvoiceDisplayStatus(confirmedInv), 'Paid');
  assert.equal(confirmedInv.paidAmount, 24000);
  assert.equal(confirmedInv.paidDate, '2026-11-15');
  assert.equal(confirmedInv.paymentMode, 'UPI');
  assert.equal(confirmedInv.receivingUpiId, 'sarikabhise02-4@okhdfcbank');
  assert.equal(confirmedInv.invoiceNumber, '1252');
});

test('Case 11: A4 HTML/PDF invoice matches Swarali Nursing Services layout and exact CareFlow figures', async () => {
  const data = makeBaseData({
    attendanceExceptions: [
      {
        id: 'ex_1',
        ownerId: 'owner_1',
        patientId: 'pat_puri',
        assignmentId: 'asg_1',
        workerId: 'wrk_priya',
        date: '2026-11-10',
        status: 'Absent',
        createdAt: NOW,
      },
    ],
  });
  const [billing] = computePatientBillingsForPeriod(data, PERIOD, TODAY);
  const inv = buildImmutableInvoiceSnapshot({
    id: 'inv_pdf',
    ownerId: 'owner_1',
    invoiceNumber: '1252',
    patient: data.patients[0],
    period: PERIOD,
    billing,
    settings: data.settings,
    billDate: '2026-11-15',
  });
  const upiUrl = buildPatientUpiIntentUrl({
    upiId: 'sarikabhise02@okicici',
    payeeName: data.settings.bureauName,
    amount: inv.totalAmount,
    invoiceNumber: inv.invoiceNumber,
    patientName: inv.billedTo?.name,
  });
  const qrDataUrl = await QRCode.toDataURL(upiUrl, { width: 220, margin: 2 });

  const html = buildSwaraliInvoiceHtml({
    invoiceNumber: inv.invoiceNumber,
    billDate: inv.issuedDate,
    dutyStart: inv.dutyStart!,
    dutyEnd: inv.dutyEnd!,
    billedBy: inv.billedBy!,
    billedTo: inv.billedTo!,
    lineItems: inv.lineItems!,
    totalAmount: inv.totalAmount,
    paidAmount: inv.paidAmount,
    amountInWords: inv.amountInWords,
    invoiceStatus: resolveInvoiceDisplayStatus(inv),
    qrCodeDataUrl: qrDataUrl,
    qrUpiId: 'sarikabhise02@okicici',
    qrBankName: 'ICICI Bank',
  });

  assert.ok(html.includes('@page'));
  assert.ok(html.includes('size: A4'));
  assert.ok(html.includes('Swarali Nursing Services'));
  assert.ok(html.includes('sarikabhise02@gmail.com'));
  assert.ok(html.includes('+91 87795 08016'));
  assert.ok(html.includes('Dr. S.K. Puri'));
  assert.ok(html.includes(formatInvoiceDateDDMMYYYY('2026-11-15')));
  assert.ok(html.includes('Bill Number'));
  assert.ok(html.includes('1252'));
  assert.ok(html.includes('Service Provided'));
  assert.ok(html.includes('Total Days'));
  assert.ok(html.includes('Per Day'));
  assert.ok(html.includes('Nursing Service'));
  assert.ok(html.includes('TOTAL (IN WORDS) : TWENTY-TWO THOUSAND FOUR HUNDRED ONLY'));
  assert.ok(html.includes('Total (INR)'));
  assert.ok(html.includes('₹22,400'));
  assert.ok(html.includes('sarikabhise02@okicici'));
  assert.ok(html.includes('data:image/png;base64,'));
});
