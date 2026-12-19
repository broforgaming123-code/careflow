import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTHORIZED_OWNER_EMAIL,
  formatFriendlyError,
  isAuthorizedOwnerEmail,
  isValidISODate,
  makeSafeDocId,
  validateBureauSettingsInput,
  validateNonNegativeAmount,
  validatePatientInput,
  validatePhone,
  validatePositiveAmount,
  validateReplacementInput,
  validateWorkerInput,
} from './validation';
import {
  buildCareFlowBackupJson,
  buildCareFlowBackupPayload,
  buildCareFlowFullCsv,
} from './backup';
import { createSampleBureauData } from './seedData';

describe('CareFlow production validation rules', () => {
  it('enforces single-owner email allowlist case-insensitively', () => {
    assert.equal(isAuthorizedOwnerEmail(AUTHORIZED_OWNER_EMAIL), true);
    assert.equal(isAuthorizedOwnerEmail('  BRO.FOR.GAMING123@GMAIL.COM '), true);
    assert.equal(isAuthorizedOwnerEmail('someone.else@gmail.com'), false);
    assert.equal(isAuthorizedOwnerEmail(''), false);
    assert.equal(isAuthorizedOwnerEmail(null), false);
    assert.equal(isAuthorizedOwnerEmail(undefined), false);
  });

  it('validates ISO calendar dates strictly including leap years and month lengths', () => {
    assert.equal(isValidISODate('2026-04-15'), true);
    assert.equal(isValidISODate('2024-02-29'), true);
    assert.equal(isValidISODate('2026-02-29'), false);
    assert.equal(isValidISODate('2026-02-30'), false);
    assert.equal(isValidISODate('2026-13-01'), false);
    assert.equal(isValidISODate('15-04-2026'), false);
    assert.equal(isValidISODate(''), false);
  });

  it('validates Indian/international phone numbers', () => {
    assert.equal(validatePhone('+91 98220 44100'), null);
    assert.equal(validatePhone('9822044100'), null);
    assert.ok(validatePhone('12345'));
    assert.ok(validatePhone('abcde12345'));
    assert.ok(validatePhone(''));
  });

  it('blocks zero, negative, NaN, and runaway financial amounts', () => {
    assert.equal(validatePositiveAmount(1200, 'Daily rate'), null);
    assert.ok(validatePositiveAmount(0, 'Daily rate'));
    assert.ok(validatePositiveAmount(-500, 'Daily rate'));
    assert.ok(validatePositiveAmount(Number.NaN, 'Daily rate'));
    assert.ok(validatePositiveAmount(Number.POSITIVE_INFINITY, 'Daily rate'));
    assert.ok(validatePositiveAmount(2_000_000, 'Daily rate', 1_000_000));

    assert.equal(validateNonNegativeAmount(0, 'Paid amount'), null);
    assert.ok(validateNonNegativeAmount(-1, 'Paid amount'));
  });

  it('validates patient form inputs including 24-hour two-worker shift rates', () => {
    assert.equal(
      validatePatientInput({
        name: 'Ramesh Deshmukh',
        phone: '+91 98220 11111',
        address: 'Kothrud, Pune',
        dutyType: 'day',
        serviceStartDate: '2026-04-01',
        dailyRate: 1200,
      }),
      null
    );

    assert.ok(
      validatePatientInput({
        name: '',
        phone: '+91 98220 11111',
        address: 'Kothrud, Pune',
        dutyType: 'day',
        serviceStartDate: '2026-04-01',
        dailyRate: 1200,
      })
    );

    assert.ok(
      validatePatientInput({
        name: 'Ramesh Deshmukh',
        phone: '+91 98220 11111',
        address: 'Kothrud, Pune',
        dutyType: '24h_two',
        serviceStartDate: '2026-04-01',
        dailyRate: 2400,
        dayShiftRate: 0,
        nightShiftRate: 1200,
      })
    );
  });

  it('validates worker, replacement, and bureau settings inputs', () => {
    assert.equal(
      validateWorkerInput({
        name: 'Priya Sharma',
        phone: '9822011223',
        designation: 'Caretaker',
        dailyWage: 800,
        upiId: 'priya@okhdfcbank',
      }),
      null
    );
    assert.ok(
      validateWorkerInput({
        name: 'Priya Sharma',
        phone: '9822011223',
        designation: 'Caretaker',
        dailyWage: -10,
      })
    );
    assert.ok(
      validateWorkerInput({
        name: 'Priya Sharma',
        phone: '9822011223',
        designation: 'Caretaker',
        dailyWage: 800,
        upiId: 'invalid-upi',
      })
    );

    assert.equal(
      validateReplacementInput({
        replacementWorkerName: 'Amit Patil',
        replacementWorkerPhone: '9822099887',
        replacementWorkerDesignation: 'Caretaker',
        shift: 'Day',
        startDate: '2026-04-10',
        days: 2,
        dailyWage: 900,
      }),
      null
    );
    assert.ok(
      validateReplacementInput({
        replacementWorkerName: 'Amit Patil',
        replacementWorkerPhone: '9822099887',
        replacementWorkerDesignation: 'Caretaker',
        shift: 'Day',
        startDate: '2026-04-10',
        days: 0,
        dailyWage: 900,
      })
    );

    assert.equal(
      validateBureauSettingsInput({
        bureauName: 'CareFlow Nursing Bureau',
        bureauPhone: '+91 98220 44100',
        bureauAddress: 'FC Road, Pune',
        bureauUpiId: 'careflow@upi',
        ownerName: 'Owner',
      }),
      null
    );
    assert.ok(
      validateBureauSettingsInput({
        bureauName: '',
        bureauPhone: '+91 98220 44100',
        bureauAddress: 'FC Road, Pune',
        bureauUpiId: '',
        ownerName: 'Owner',
      })
    );
  });

  it('generates Firestore-safe deterministic document IDs', () => {
    const id1 = makeSafeDocId('wp', ['asg_123', '2026-04-P1']);
    const id2 = makeSafeDocId('wp', ['asg_123', '2026-04-P1']);
    assert.equal(id1, id2);
    assert.match(id1, /^[a-zA-Z0-9_-]{1,128}$/);

    const longId = makeSafeDocId('inv', ['patient/with spaces & symbols', 'x'.repeat(200)]);
    assert.match(longId, /^[a-zA-Z0-9_-]{1,128}$/);
    assert.ok(longId.length <= 128);
  });

  it('formats Firebase permission and network errors into friendly messages', () => {
    assert.match(
      formatFriendlyError({ code: 'permission-denied', message: 'Missing permissions' }, 'Fallback'),
      /Access denied/i
    );
    assert.match(
      formatFriendlyError({ code: 'unavailable', message: 'Network unavailable' }, 'Fallback'),
      /internet connection/i
    );
  });
});

describe('CareFlow backup and CSV export utilities', () => {
  it('produces complete structured JSON and CSV backups without mutating source data', () => {
    const sample = createSampleBureauData('owner_uid_test');
    const patientCountBefore = sample.patients.length;

    const payload = buildCareFlowBackupPayload(sample, AUTHORIZED_OWNER_EMAIL);
    assert.equal(payload.application, 'CareFlow');
    assert.equal(payload.ownerEmail, AUTHORIZED_OWNER_EMAIL);
    assert.equal(payload.counts.patients, sample.patients.length);
    assert.equal(payload.counts.workers, sample.workers.length);
    assert.equal(payload.counts.assignments, sample.assignments.length);
    assert.equal(payload.counts.replacements, sample.replacements.length);

    const json = buildCareFlowBackupJson(sample, AUTHORIZED_OWNER_EMAIL);
    const parsed = JSON.parse(json) as typeof payload;
    assert.equal(parsed.collections.patients.length, sample.patients.length);
    assert.equal(parsed.collections.settings.bureauName, sample.settings.bureauName);

    const csv = buildCareFlowFullCsv(sample, '2026-04-15');
    assert.match(csv, /=== PATIENTS ===/);
    assert.match(csv, /=== WORKERS ===/);
    assert.match(csv, /=== WORKER ASSIGNMENTS ===/);
    assert.match(csv, /=== ATTENDANCE ABSENCES ===/);
    assert.match(csv, /=== REPLACEMENTS ===/);
    assert.match(csv, /=== WORKER PAYMENTS ===/);
    assert.match(csv, /=== PATIENT PAYMENTS ===/);
    assert.match(csv, /=== INVOICES ===/);

    // Non-destructive verification
    assert.equal(sample.patients.length, patientCountBefore);
  });
});
