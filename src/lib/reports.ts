import {
  computePatientBillingsForPeriod,
  computeWorkerPayablesForPeriod,
  dutyTypeLabel,
  enumerateDates,
  formatDateISO,
  formatDisplayDate,
  formatShortDate,
  getAdjacentPeriods,
  getApplicableRate,
  getAssignmentBillingRate,
  getAttendanceForDay,
  getDaysInMonth,
  getPaymentPeriodForDate,
  getTodayISO,
  isAssignmentActiveOnDate,
  isReplacementActiveOnDate,
  parseDateISO,
  parsePeriodKey,
} from './calculations';
import type {
  Assignment,
  CareFlowData,
  DutyType,
  Patient,
  PatientPaymentStatus,
  PaymentPeriod,
  ShiftType,
  Worker,
  WorkerPaymentStatus,
} from '../types/careflow';

export type ReportDatePreset =
  | 'today'
  | 'current_period'
  | 'previous_period'
  | 'current_month'
  | 'custom'
  | string; // Also supports explicit PaymentPeriod keys like "2026-11-P2"

export type ReportStatusFilter =
  | 'ALL'
  | 'Present'
  | 'Absent'
  | 'Replacement'
  | 'Active'
  | 'Available'
  | 'Pending'
  | 'Paid'
  | 'Partially Paid'
  | 'Overdue';

export interface ReportFilters {
  preset: ReportDatePreset;
  customStartDate: string;
  customEndDate: string;
  dailyDate: string;
  patientId: string; // 'ALL' or patient.id
  workerId: string; // 'ALL' or worker.id
  shift: 'ALL' | ShiftType;
  designation: string; // 'ALL' or designation string
  status: ReportStatusFilter;
}

export interface ResolvedDateRange {
  startDate: string;
  endDate: string;
  label: string;
  matchedPeriod?: PaymentPeriod;
}

export interface ReportSummaryMetrics {
  totalPatientRevenue: number;
  workerExpenses: number;
  replacementExpenses: number;
  totalExpenses: number;
  bureauProfit: number;
  activePatients: number;
  activeWorkers: number;
  absentToday: number;
  replacementsToday: number;
}

export interface DailyOperationRow {
  key: string;
  date: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  designation: string;
  patientId: string;
  patientName: string;
  shift: ShiftType;
  status: 'Present' | 'Absent' | 'Replacement';
  hasReplacement: boolean;
  replacementWorkerName?: string;
  originalWorkerName?: string;
  billable: boolean;
  shiftBillingRate: number;
  dailyWage: number;
  reason?: string;
}

export interface WorkerDeploymentRow {
  key: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  designation: string;
  patientId?: string;
  patientName: string;
  patientPhone: string;
  patientAddress: string;
  shift: ShiftType | 'Unassigned';
  assignmentStartDate?: string;
  currentDailyWage: number;
  status: 'Active' | 'Available' | 'Replacement';
}

export interface WorkerAttendanceRow {
  key: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  designation: string;
  patientId: string;
  patientName: string;
  shift: ShiftType;
  isReplacement: boolean;
  periodLabel: string;
  presentDays: number;
  absentDays: number;
  absentDates: string[];
  absentCoveredDays: number;
  replacementDays: number;
  payableDays: number;
  dailyWage: number;
  finalWage: number;
  paymentStatus: WorkerPaymentStatus | 'Mixed';
}

export interface WorkerPaymentRow {
  key: string;
  workerId: string;
  workerName: string;
  workerPhone: string;
  designation: string;
  patientId: string;
  patientName: string;
  shift: ShiftType;
  isReplacement: boolean;
  periodLabel: string;
  presentDays: number;
  absentDays: number;
  replacementDays: number;
  dailyWage: number;
  finalPayable: number;
  status: WorkerPaymentStatus | 'Mixed';
  paidDate?: string;
}

export interface ReplacementReportRow {
  id: string;
  originalWorkerId: string;
  originalWorkerName: string;
  replacementWorkerId: string;
  replacementWorkerName: string;
  replacementWorkerPhone: string;
  replacementWorkerDesignation: string;
  patientId: string;
  patientName: string;
  shift: ShiftType;
  startDate: string;
  endDate: string;
  activeDatesInRange: string[];
  days: number;
  dailyWage: number;
  totalPayment: number;
}

export interface PatientServiceReportRow {
  patientId: string;
  patientName: string;
  patientPhone: string;
  dutyType: DutyType;
  patientStatus: Patient['status'];
  workersLabel: string;
  workerNames: string[];
  serviceDays: number;
  noServiceDays: number;
  replacementDays: number;
  dailyRate: number;
  shiftRateLabel?: string;
  totalBill: number;
  amountReceived: number;
  outstandingAmount: number;
  workerExpense: number;
  replacementExpense: number;
  totalExpense: number;
  profit: number;
  paymentStatus: PatientPaymentStatus;
}

export interface ReportsBundle {
  range: ResolvedDateRange;
  dailyDate: string;
  summary: ReportSummaryMetrics;
  dailyOperations: DailyOperationRow[];
  workerDeployments: WorkerDeploymentRow[];
  workerAttendance: WorkerAttendanceRow[];
  workerPayments: WorkerPaymentRow[];
  replacements: ReplacementReportRow[];
  patientServices: PatientServiceReportRow[];
  availableDesignations: string[];
}

export function createDefaultReportFilters(todayISO: string = getTodayISO()): ReportFilters {
  const currentPeriod = getPaymentPeriodForDate(todayISO);
  return {
    preset: 'current_period',
    customStartDate: currentPeriod.startDate,
    customEndDate: currentPeriod.endDate,
    dailyDate: todayISO,
    patientId: 'ALL',
    workerId: 'ALL',
    shift: 'ALL',
    designation: 'ALL',
    status: 'ALL',
  };
}

export function resolveReportDateRange(
  preset: ReportDatePreset,
  todayISO: string = getTodayISO(),
  customStartDate?: string,
  customEndDate?: string
): ResolvedDateRange {
  const currentPeriod = getPaymentPeriodForDate(todayISO);

  if (preset === 'today') {
    return {
      startDate: todayISO,
      endDate: todayISO,
      label: `Today (${formatDisplayDate(todayISO)})`,
    };
  }

  if (preset === 'current_period') {
    return {
      startDate: currentPeriod.startDate,
      endDate: currentPeriod.endDate,
      label: currentPeriod.label,
      matchedPeriod: currentPeriod,
    };
  }

  if (preset === 'previous_period') {
    const adjacent = getAdjacentPeriods(todayISO, 1, 0);
    const prev = adjacent[1] || currentPeriod;
    return {
      startDate: prev.startDate,
      endDate: prev.endDate,
      label: prev.label,
      matchedPeriod: prev,
    };
  }

  if (preset === 'current_month') {
    const { year, month } = parseDateISO(todayISO);
    const lastDay = getDaysInMonth(year, month);
    const startDate = formatDateISO(year, month, 1);
    const endDate = formatDateISO(year, month, lastDay);
    return {
      startDate,
      endDate,
      label: `${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)}`,
    };
  }

  if (/^\d{4}-\d{2}-P[12]$/.test(preset)) {
    const per = parsePeriodKey(preset);
    return {
      startDate: per.startDate,
      endDate: per.endDate,
      label: per.label,
      matchedPeriod: per,
    };
  }

  // Custom date range
  const start = customStartDate || currentPeriod.startDate;
  const end = customEndDate || currentPeriod.endDate;
  const normalizedStart = start <= end ? start : end;
  const normalizedEnd = start <= end ? end : start;

  // Check if custom range happens to match an exact 15-day period
  const startPer = getPaymentPeriodForDate(normalizedStart);
  const matchedPeriod =
    startPer.startDate === normalizedStart && startPer.endDate === normalizedEnd
      ? startPer
      : undefined;

  return {
    startDate: normalizedStart,
    endDate: normalizedEnd,
    label:
      normalizedStart === normalizedEnd
        ? formatDisplayDate(normalizedStart)
        : `${formatDisplayDate(normalizedStart)} – ${formatDisplayDate(normalizedEnd)}`,
    matchedPeriod,
  };
}

function getOverlappingPeriods(startDate: string, endDate: string): PaymentPeriod[] {
  const seen = new Set<string>();
  const periods: PaymentPeriod[] = [];
  const dates = enumerateDates(startDate, endDate);
  for (const d of dates) {
    const per = getPaymentPeriodForDate(d);
    if (!seen.has(per.key)) {
      seen.add(per.key);
      periods.push(per);
    }
  }
  return periods;
}

/**
 * Unified operational reports engine.
 * Every metric and table row is derived strictly from real CareFlowData records
 * using the exact same attendance-controlled billing and wage calculation rules
 * as Dashboard, Attendance Calendar, Patient Profiles, and Payments.
 */
export function computeReportsBundle(
  data: CareFlowData,
  filters: ReportFilters,
  todayISO: string = getTodayISO()
): ReportsBundle {
  const range = resolveReportDateRange(
    filters.preset,
    todayISO,
    filters.customStartDate,
    filters.customEndDate
  );
  const dailyDate = filters.dailyDate || todayISO;

  const patientMap = new Map<string, Patient>(data.patients.map((p) => [p.id, p]));
  const workerMap = new Map<string, Worker>(data.workers.map((w) => [w.id, w]));
  const assignmentMap = new Map<string, Assignment>(data.assignments.map((a) => [a.id, a]));

  const designationSet = new Set<string>();
  for (const w of data.workers) {
    if (w.designation) designationSet.add(w.designation);
  }
  for (const r of data.replacements) {
    if (r.replacementWorkerDesignation) designationSet.add(r.replacementWorkerDesignation);
  }
  const availableDesignations = Array.from(designationSet).sort((a, b) => a.localeCompare(b));

  const matchesPatient = (patientId?: string) =>
    filters.patientId === 'ALL' || patientId === filters.patientId;
  const matchesWorker = (workerId?: string) =>
    filters.workerId === 'ALL' || workerId === filters.workerId;
  const matchesShift = (shift?: ShiftType | 'Unassigned') =>
    filters.shift === 'ALL' || shift === filters.shift;
  const matchesDesignation = (desig?: string) =>
    filters.designation === 'ALL' || desig === filters.designation;

  // =========================================================================
  // 1. DAILY OPERATIONS REPORT (for filters.dailyDate)
  // =========================================================================
  const dailyOperationsAll: DailyOperationRow[] = [];
  const activeAssignmentsOnDailyDate = data.assignments.filter((a) => {
    const p = patientMap.get(a.patientId);
    return p && p.status === 'Active' && isAssignmentActiveOnDate(a, p, dailyDate);
  });

  // Group count of active assignments per patient on dailyDate for accurate shift billing split
  const activeCountByPatientDaily = new Map<string, number>();
  for (const a of activeAssignmentsOnDailyDate) {
    activeCountByPatientDaily.set(
      a.patientId,
      (activeCountByPatientDaily.get(a.patientId) || 0) + 1
    );
  }

  for (const asg of activeAssignmentsOnDailyDate) {
    const patient = patientMap.get(asg.patientId);
    const worker = workerMap.get(asg.workerId);
    if (!patient || !worker) continue;

    const st = getAttendanceForDay(
      asg,
      patient,
      dailyDate,
      data.attendanceExceptions,
      data.replacements
    );
    if (st.status === 'Not Started') continue;

    const shiftRate = getAssignmentBillingRate(
      asg,
      patient,
      activeCountByPatientDaily.get(patient.id) || 1,
      dailyDate
    );
    const wage = getApplicableRate(asg.wageHistory, asg.dailyWage, dailyDate);

    if (st.status === 'Present') {
      dailyOperationsAll.push({
        key: `daily-reg-${asg.id}`,
        date: dailyDate,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        designation: worker.designation,
        patientId: patient.id,
        patientName: patient.name,
        shift: asg.shift,
        status: 'Present',
        hasReplacement: false,
        billable: true,
        shiftBillingRate: shiftRate,
        dailyWage: wage,
      });
    } else if (st.status === 'Absent') {
      const rep = st.replacement;
      dailyOperationsAll.push({
        key: `daily-reg-${asg.id}`,
        date: dailyDate,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        designation: worker.designation,
        patientId: patient.id,
        patientName: patient.name,
        shift: asg.shift,
        status: 'Absent',
        hasReplacement: Boolean(rep),
        replacementWorkerName: rep?.replacementWorkerName,
        billable: Boolean(rep),
        shiftBillingRate: rep ? shiftRate : 0,
        dailyWage: 0,
        reason: st.exception.reason,
      });

      if (rep) {
        const repWorker = workerMap.get(rep.replacementWorkerId);
        dailyOperationsAll.push({
          key: `daily-rep-${rep.id}`,
          date: dailyDate,
          workerId: rep.replacementWorkerId,
          workerName: rep.replacementWorkerName,
          workerPhone: repWorker?.phone || rep.replacementWorkerPhone,
          designation: repWorker?.designation || rep.replacementWorkerDesignation,
          patientId: patient.id,
          patientName: patient.name,
          shift: rep.shift,
          status: 'Replacement',
          hasReplacement: true,
          originalWorkerName: worker.name,
          billable: true,
          shiftBillingRate: shiftRate,
          dailyWage: rep.dailyWage,
        });
      }
    }
  }

  const dailyOperations = dailyOperationsAll
    .filter(
      (row) =>
        matchesPatient(row.patientId) &&
        matchesWorker(row.workerId) &&
        matchesShift(row.shift) &&
        matchesDesignation(row.designation) &&
        (filters.status === 'ALL' ||
          filters.status === row.status ||
          (filters.status === 'Active' && row.status !== 'Absent'))
    )
    .sort((a, b) => {
      const pCmp = a.patientName.localeCompare(b.patientName);
      if (pCmp !== 0) return pCmp;
      if (a.shift !== b.shift) return a.shift.localeCompare(b.shift);
      return a.status === 'Replacement' ? 1 : -1;
    });

  // =========================================================================
  // 2. WORKER DEPLOYMENT REPORT (Current deployment as of todayISO)
  // =========================================================================
  const workerDeploymentsAll: WorkerDeploymentRow[] = [];
  for (const worker of data.workers) {
    const activeAsgs = data.assignments.filter((a) => {
      const p = patientMap.get(a.patientId);
      return (
        a.workerId === worker.id &&
        a.status === 'Active' &&
        p?.status === 'Active' &&
        isAssignmentActiveOnDate(a, p, todayISO)
      );
    });

    if (activeAsgs.length > 0) {
      for (const asg of activeAsgs) {
        const p = patientMap.get(asg.patientId)!;
        workerDeploymentsAll.push({
          key: `dep-${worker.id}-${asg.id}`,
          workerId: worker.id,
          workerName: worker.name,
          workerPhone: worker.phone,
          designation: worker.designation,
          patientId: p.id,
          patientName: p.name,
          patientPhone: p.phone,
          patientAddress: p.address,
          shift: asg.shift,
          assignmentStartDate: asg.startDate,
          currentDailyWage: getApplicableRate(asg.wageHistory, asg.dailyWage, todayISO),
          status: 'Active',
        });
      }
    } else {
      // Check if working as a replacement today
      const activeRep = data.replacements.find((r) => {
        const p = patientMap.get(r.patientId);
        const orig = assignmentMap.get(r.originalAssignmentId);
        return (
          r.replacementWorkerId === worker.id &&
          p?.status === 'Active' &&
          isReplacementActiveOnDate(r, p, orig, data.attendanceExceptions, todayISO)
        );
      });

      if (activeRep) {
        const p = patientMap.get(activeRep.patientId)!;
        workerDeploymentsAll.push({
          key: `dep-rep-${worker.id}-${activeRep.id}`,
          workerId: worker.id,
          workerName: worker.name,
          workerPhone: worker.phone,
          designation: worker.designation,
          patientId: p.id,
          patientName: p.name,
          patientPhone: p.phone,
          patientAddress: p.address,
          shift: activeRep.shift,
          assignmentStartDate: activeRep.startDate,
          currentDailyWage: activeRep.dailyWage,
          status: 'Replacement',
        });
      } else {
        const lastAsg = data.assignments
          .filter((a) => a.workerId === worker.id)
          .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
        const lastRep = data.replacements
          .filter((r) => r.replacementWorkerId === worker.id)
          .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
        workerDeploymentsAll.push({
          key: `dep-avail-${worker.id}`,
          workerId: worker.id,
          workerName: worker.name,
          workerPhone: worker.phone,
          designation: worker.designation,
          patientName: 'Not assigned',
          patientPhone: '—',
          patientAddress: '—',
          shift: 'Unassigned',
          currentDailyWage: lastAsg?.dailyWage ?? lastRep?.dailyWage ?? 0,
          status: 'Available',
        });
      }
    }
  }

  const workerDeployments = workerDeploymentsAll
    .filter(
      (row) =>
        (filters.patientId === 'ALL' || row.patientId === filters.patientId) &&
        matchesWorker(row.workerId) &&
        matchesShift(row.shift) &&
        matchesDesignation(row.designation) &&
        (filters.status === 'ALL' ||
          filters.status === row.status ||
          (filters.status === 'Present' && row.status === 'Active'))
    )
    .sort((a, b) => {
      const rank = (s: WorkerDeploymentRow['status']) =>
        s === 'Active' ? 0 : s === 'Replacement' ? 1 : 2;
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      return a.workerName.localeCompare(b.workerName);
    });

  // =========================================================================
  // 3 & 4. WORKER ATTENDANCE + WORKER PAYMENTS (for resolved date range)
  // =========================================================================
  const rangeDates = enumerateDates(range.startDate, range.endDate);
  const workerAttendanceAll: WorkerAttendanceRow[] = [];
  const workerPaymentsAll: WorkerPaymentRow[] = [];

  if (range.matchedPeriod) {
    // Exact 15-day period: reuse canonical calculation directly for 100% parity with Payments & Dashboard
    const payables = computeWorkerPayablesForPeriod(data, range.matchedPeriod);
    for (const wp of payables) {
      workerAttendanceAll.push({
        key: wp.key,
        workerId: wp.workerId,
        workerName: wp.workerName,
        workerPhone: wp.workerPhone,
        designation: wp.workerDesignation,
        patientId: wp.patientId,
        patientName: wp.patientName,
        shift: wp.shift,
        isReplacement: wp.isReplacement,
        periodLabel: wp.periodLabel,
        presentDays: wp.isReplacement ? 0 : wp.presentDays,
        absentDays: wp.absentDays,
        absentDates: wp.absentDates || [],
        absentCoveredDays: wp.isReplacement ? 0 : wp.replacementDaysCovered,
        replacementDays: wp.isReplacement ? wp.presentDays : 0,
        payableDays: wp.presentDays,
        dailyWage: wp.dailyWage,
        finalWage: wp.payableAmount,
        paymentStatus: wp.status,
      });

      workerPaymentsAll.push({
        key: wp.key,
        workerId: wp.workerId,
        workerName: wp.workerName,
        workerPhone: wp.workerPhone,
        designation: wp.workerDesignation,
        patientId: wp.patientId,
        patientName: wp.patientName,
        shift: wp.shift,
        isReplacement: wp.isReplacement,
        periodLabel: wp.periodLabel,
        presentDays: wp.isReplacement ? 0 : wp.presentDays,
        absentDays: wp.absentDays,
        replacementDays: wp.isReplacement ? wp.presentDays : 0,
        dailyWage: wp.dailyWage,
        finalPayable: wp.payableAmount,
        status: wp.status,
        paidDate: wp.paidDate,
      });
    }
  } else {
    // Arbitrary date range (Today, Current Month, Custom): day-by-day using identical rules
    const overlappingPeriods = getOverlappingPeriods(range.startDate, range.endDate);
    const overlappingPeriodKeys = new Set(overlappingPeriods.map((p) => p.key));

    // Regular assignments
    for (const assignment of data.assignments) {
      const patient = patientMap.get(assignment.patientId);
      const worker = workerMap.get(assignment.workerId);
      if (!patient || !worker) continue;

      let scheduledDays = 0;
      let presentDays = 0;
      let absentDays = 0;
      let absentCoveredDays = 0;
      const absentDates: string[] = [];
      let payableAmount = 0;
      let lastRate = assignment.dailyWage;

      for (const dateStr of rangeDates) {
        if (!isAssignmentActiveOnDate(assignment, patient, dateStr)) continue;
        scheduledDays += 1;
        const rate = getApplicableRate(assignment.wageHistory, assignment.dailyWage, dateStr);
        lastRate = rate;

        const st = getAttendanceForDay(
          assignment,
          patient,
          dateStr,
          data.attendanceExceptions,
          data.replacements
        );
        if (st.status === 'Present') {
          presentDays += 1;
          payableAmount += rate;
        } else if (st.status === 'Absent') {
          absentDays += 1;
          absentDates.push(dateStr);
          if (st.replacement) absentCoveredDays += 1;
        }
      }

      if (scheduledDays === 0) continue;

      const matchingSaved = data.workerPayments.filter(
        (wp) =>
          !wp.isReplacement &&
          wp.assignmentId === assignment.id &&
          overlappingPeriodKeys.has(wp.periodKey)
      );
      const paidCount = matchingSaved.filter((s) => s.status === 'Paid').length;
      const paymentStatus: WorkerPaymentStatus | 'Mixed' =
        paidCount === 0
          ? 'Pending'
          : paidCount >= overlappingPeriods.length
            ? 'Paid'
            : 'Mixed';

      const displayWage = presentDays > 0 ? Math.round(payableAmount / presentDays) : lastRate;
      const rowKey = `range-reg-${assignment.id}`;

      workerAttendanceAll.push({
        key: rowKey,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        designation: worker.designation,
        patientId: patient.id,
        patientName: patient.name,
        shift: assignment.shift,
        isReplacement: false,
        periodLabel: range.label,
        presentDays,
        absentDays,
        absentDates,
        absentCoveredDays,
        replacementDays: 0,
        payableDays: presentDays,
        dailyWage: displayWage,
        finalWage: payableAmount,
        paymentStatus,
      });

      workerPaymentsAll.push({
        key: rowKey,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        designation: worker.designation,
        patientId: patient.id,
        patientName: patient.name,
        shift: assignment.shift,
        isReplacement: false,
        periodLabel: range.label,
        presentDays,
        absentDays,
        replacementDays: 0,
        dailyWage: displayWage,
        finalPayable: payableAmount,
        status: paymentStatus,
        paidDate: matchingSaved.find((s) => s.paidDate)?.paidDate,
      });
    }

    // Temporary replacements
    for (const rep of data.replacements) {
      const patient = patientMap.get(rep.patientId);
      if (!patient) continue;
      const origAsg = assignmentMap.get(rep.originalAssignmentId);
      const worker = workerMap.get(rep.replacementWorkerId);

      let repDays = 0;
      for (const dateStr of rangeDates) {
        if (
          isReplacementActiveOnDate(rep, patient, origAsg, data.attendanceExceptions, dateStr)
        ) {
          repDays += 1;
        }
      }
      if (repDays === 0) continue;

      const amount = repDays * rep.dailyWage;
      const matchingSaved = data.workerPayments.filter(
        (wp) =>
          wp.isReplacement &&
          wp.replacementId === rep.id &&
          overlappingPeriodKeys.has(wp.periodKey)
      );
      const paymentStatus: WorkerPaymentStatus | 'Mixed' = matchingSaved.some(
        (s) => s.status === 'Paid'
      )
        ? 'Paid'
        : 'Pending';

      const rowKey = `range-rep-${rep.id}`;
      const desig = worker?.designation || rep.replacementWorkerDesignation;
      const phone = worker?.phone || rep.replacementWorkerPhone;

      workerAttendanceAll.push({
        key: rowKey,
        workerId: rep.replacementWorkerId,
        workerName: rep.replacementWorkerName,
        workerPhone: phone,
        designation: desig,
        patientId: patient.id,
        patientName: patient.name,
        shift: rep.shift,
        isReplacement: true,
        periodLabel: range.label,
        presentDays: 0,
        absentDays: 0,
        absentDates: [],
        absentCoveredDays: 0,
        replacementDays: repDays,
        payableDays: repDays,
        dailyWage: rep.dailyWage,
        finalWage: amount,
        paymentStatus,
      });

      workerPaymentsAll.push({
        key: rowKey,
        workerId: rep.replacementWorkerId,
        workerName: rep.replacementWorkerName,
        workerPhone: phone,
        designation: desig,
        patientId: patient.id,
        patientName: patient.name,
        shift: rep.shift,
        isReplacement: true,
        periodLabel: range.label,
        presentDays: 0,
        absentDays: 0,
        replacementDays: repDays,
        dailyWage: rep.dailyWage,
        finalPayable: amount,
        status: paymentStatus,
        paidDate: matchingSaved.find((s) => s.paidDate)?.paidDate,
      });
    }
  }

  const workerAttendance = workerAttendanceAll
    .filter(
      (row) =>
        matchesPatient(row.patientId) &&
        matchesWorker(row.workerId) &&
        matchesShift(row.shift) &&
        matchesDesignation(row.designation) &&
        (filters.status === 'ALL' ||
          (filters.status === 'Absent' && row.absentDays > 0) ||
          (filters.status === 'Present' && row.presentDays > 0) ||
          (filters.status === 'Replacement' && row.isReplacement) ||
          filters.status === row.paymentStatus)
    )
    .sort((a, b) => a.workerName.localeCompare(b.workerName));

  const workerPayments = workerPaymentsAll
    .filter(
      (row) =>
        matchesPatient(row.patientId) &&
        matchesWorker(row.workerId) &&
        matchesShift(row.shift) &&
        matchesDesignation(row.designation) &&
        (filters.status === 'ALL' ||
          (filters.status === 'Replacement' && row.isReplacement) ||
          (filters.status === 'Absent' && row.absentDays > 0) ||
          filters.status === row.status)
    )
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'Pending' ? -1 : 1;
      return a.workerName.localeCompare(b.workerName);
    });

  // =========================================================================
  // 5. REPLACEMENT REPORT (for resolved date range)
  // =========================================================================
  const replacementsAll: ReplacementReportRow[] = [];
  for (const rep of data.replacements) {
    const patient = patientMap.get(rep.patientId);
    if (!patient) continue;
    const origAsg = assignmentMap.get(rep.originalAssignmentId);
    const origWorker = workerMap.get(rep.originalWorkerId);
    const repWorker = workerMap.get(rep.replacementWorkerId);

    const activeDatesInRange = rangeDates.filter((d) =>
      isReplacementActiveOnDate(rep, patient, origAsg, data.attendanceExceptions, d)
    );
    if (activeDatesInRange.length === 0) continue;

    replacementsAll.push({
      id: rep.id,
      originalWorkerId: rep.originalWorkerId,
      originalWorkerName: origWorker?.name || 'Regular Worker',
      replacementWorkerId: rep.replacementWorkerId,
      replacementWorkerName: rep.replacementWorkerName,
      replacementWorkerPhone: repWorker?.phone || rep.replacementWorkerPhone,
      replacementWorkerDesignation: repWorker?.designation || rep.replacementWorkerDesignation,
      patientId: patient.id,
      patientName: patient.name,
      shift: rep.shift,
      startDate: activeDatesInRange[0],
      endDate: activeDatesInRange[activeDatesInRange.length - 1],
      activeDatesInRange,
      days: activeDatesInRange.length,
      dailyWage: rep.dailyWage,
      totalPayment: activeDatesInRange.length * rep.dailyWage,
    });
  }

  const replacements = replacementsAll
    .filter(
      (row) =>
        matchesPatient(row.patientId) &&
        (filters.workerId === 'ALL' ||
          row.replacementWorkerId === filters.workerId ||
          row.originalWorkerId === filters.workerId) &&
        matchesShift(row.shift) &&
        matchesDesignation(row.replacementWorkerDesignation)
    )
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  // =========================================================================
  // 6. PATIENT SERVICE REPORT (for resolved date range)
  // =========================================================================
  const patientServicesAll: PatientServiceReportRow[] = [];

  const hasSubPatientFilter =
    filters.workerId !== 'ALL' || filters.shift !== 'ALL' || filters.designation !== 'ALL';

  if (range.matchedPeriod && !hasSubPatientFilter) {
    // Canonical exact 15-day period calculation (100% parity with Payments & Dashboard)
    const billings = computePatientBillingsForPeriod(data, range.matchedPeriod, todayISO);
    for (const bill of billings) {
      const patient = patientMap.get(bill.patientId);
      if (!patient) continue;

      const patAsgs = data.assignments.filter((a) => a.patientId === patient.id);
      const activeNames = Array.from(
        new Set(
          patAsgs
            .filter((a) => a.status === 'Active')
            .map((a) => {
              const w = workerMap.get(a.workerId);
              return w ? `${w.name} (${a.shift})` : a.shift;
            })
        )
      );
      const fallbackNames =
        activeNames.length > 0
          ? activeNames
          : Array.from(
              new Set(
                patAsgs.map((a) => {
                  const w = workerMap.get(a.workerId);
                  return w ? `${w.name} (${a.shift})` : a.shift;
                })
              )
            );

      const shiftRateLabel =
        patient.dutyType === '24h_two' && bill.shiftBreakdown && bill.shiftBreakdown.length > 1
          ? bill.shiftBreakdown
              .map((sb) => `${sb.shift} ₹${sb.billingRate.toLocaleString('en-IN')}`)
              .join(' · ')
          : undefined;

      patientServicesAll.push({
        patientId: patient.id,
        patientName: patient.name,
        patientPhone: patient.phone,
        dutyType: patient.dutyType,
        patientStatus: patient.status,
        workersLabel: fallbackNames.join(', ') || '—',
        workerNames: fallbackNames,
        serviceDays: bill.billedDays,
        noServiceDays: bill.noServiceDays,
        replacementDays: bill.replacementDays,
        dailyRate: bill.dailyRate,
        shiftRateLabel,
        totalBill: bill.totalBill,
        amountReceived: bill.paidAmount,
        outstandingAmount: bill.outstandingAmount,
        workerExpense: bill.workerCost,
        replacementExpense: bill.replacementCost,
        totalExpense: bill.totalExpense,
        profit: bill.profit,
        paymentStatus: bill.status,
      });
    }
  } else {
    // Day-by-day attendance-controlled billing for arbitrary ranges or shift/worker/designation slices
    const overlappingPeriods = getOverlappingPeriods(range.startDate, range.endDate);
    const overlappingKeys = new Set(overlappingPeriods.map((p) => p.key));

    for (const patient of data.patients) {
      const patientAssignments = data.assignments.filter((a) => a.patientId === patient.id);

      let scheduledShiftSlots = 0;
      let serviceDays = 0;
      let noServiceDays = 0;
      let replacementDays = 0;
      let totalBill = 0;
      let workerExpense = 0;
      let replacementExpense = 0;
      let lastDayRate = patient.dailyRate;
      const involvedWorkers = new Set<string>();
      const shiftRateMap = new Map<ShiftType, number>();

      for (const dateStr of rangeDates) {
        if (dateStr < patient.serviceStartDate) continue;
        if (patient.serviceEndDate && dateStr > patient.serviceEndDate) continue;

        const allActiveOnDay = patientAssignments.filter((a) =>
          isAssignmentActiveOnDate(a, patient, dateStr)
        );
        if (allActiveOnDay.length === 0) continue;

        const filteredOnDay = allActiveOnDay.filter((a) => {
          const w = workerMap.get(a.workerId);
          const repForDay = data.replacements.find(
            (r) =>
              r.originalAssignmentId === a.id &&
              isReplacementActiveOnDate(r, patient, a, data.attendanceExceptions, dateStr)
          );
          const repWorker = repForDay ? workerMap.get(repForDay.replacementWorkerId) : undefined;
          const workerMatch =
            filters.workerId === 'ALL' ||
            a.workerId === filters.workerId ||
            repForDay?.replacementWorkerId === filters.workerId;
          const desigMatch =
            filters.designation === 'ALL' ||
            w?.designation === filters.designation ||
            (repWorker?.designation || repForDay?.replacementWorkerDesignation) ===
              filters.designation;
          return matchesShift(a.shift) && workerMatch && desigMatch;
        });

        if (filteredOnDay.length === 0) continue;

        let dayRateSum = 0;
        let coveredCount = 0;
        let uncoveredCount = 0;

        for (const asg of filteredOnDay) {
          scheduledShiftSlots += 1;
          const w = workerMap.get(asg.workerId);
          if (w) involvedWorkers.add(`${w.name} (${asg.shift})`);

          const shiftRate = getAssignmentBillingRate(
            asg,
            patient,
            allActiveOnDay.length,
            dateStr
          );
          shiftRateMap.set(asg.shift, shiftRate);
          dayRateSum += shiftRate;

          const wage = getApplicableRate(asg.wageHistory, asg.dailyWage, dateStr);
          const st = getAttendanceForDay(
            asg,
            patient,
            dateStr,
            data.attendanceExceptions,
            data.replacements
          );

          if (st.status === 'Present') {
            coveredCount += 1;
            totalBill += shiftRate;
            workerExpense += wage;
          } else if (st.status === 'Absent' && st.replacement) {
            coveredCount += 1;
            replacementDays += 1;
            totalBill += shiftRate;
            replacementExpense += st.replacement.dailyWage;
          } else if (st.status === 'Absent') {
            uncoveredCount += 1;
          }
        }

        lastDayRate = dayRateSum;
        serviceDays += coveredCount / filteredOnDay.length;
        noServiceDays += uncoveredCount / filteredOnDay.length;
      }

      if (scheduledShiftSlots === 0) continue;

      // Aggregate recorded payments across overlapping periods (capped to range bill when partial slice)
      const recordedPaid = hasSubPatientFilter
        ? 0
        : data.patientPayments
            .filter((pp) => pp.patientId === patient.id && overlappingKeys.has(pp.periodKey))
            .reduce((sum, pp) => sum + pp.paidAmount, 0);

      const amountReceived = Math.min(totalBill, recordedPaid);
      const outstandingAmount = Math.max(0, totalBill - amountReceived);

      let paymentStatus: PatientPaymentStatus = 'Pending';
      if (totalBill > 0 && amountReceived >= totalBill) {
        paymentStatus = 'Paid';
      } else if (amountReceived > 0 && amountReceived < totalBill) {
        paymentStatus = 'Partially Paid';
      } else if (range.endDate < todayISO && outstandingAmount > 0) {
        paymentStatus = 'Overdue';
      }

      const finalServiceDays = Number(serviceDays.toFixed(1));
      const finalNoServiceDays = Number(noServiceDays.toFixed(1));
      const totalExpense = workerExpense + replacementExpense;
      const shiftRateLabel =
        patient.dutyType === '24h_two' && shiftRateMap.size > 1
          ? Array.from(shiftRateMap.entries())
              .sort((a, b) => (a[0] === 'Day' ? -1 : 1))
              .map(([sh, rt]) => `${sh} ₹${rt.toLocaleString('en-IN')}`)
              .join(' · ')
          : undefined;

      patientServicesAll.push({
        patientId: patient.id,
        patientName: patient.name,
        patientPhone: patient.phone,
        dutyType: patient.dutyType,
        patientStatus: patient.status,
        workersLabel: Array.from(involvedWorkers).join(', ') || '—',
        workerNames: Array.from(involvedWorkers),
        serviceDays: finalServiceDays,
        noServiceDays: finalNoServiceDays,
        replacementDays,
        dailyRate:
          finalServiceDays > 0 ? Math.round(totalBill / finalServiceDays) : lastDayRate,
        shiftRateLabel,
        totalBill,
        amountReceived,
        outstandingAmount,
        workerExpense,
        replacementExpense,
        totalExpense,
        profit: totalBill - totalExpense,
        paymentStatus,
      });
    }
  }

  const patientServices = patientServicesAll
    .filter(
      (row) =>
        matchesPatient(row.patientId) &&
        (filters.status === 'ALL' ||
          filters.status === row.paymentStatus ||
          filters.status === row.patientStatus ||
          (filters.status === 'Replacement' && row.replacementDays > 0) ||
          (filters.status === 'Absent' && (row.noServiceDays > 0 || row.replacementDays > 0)))
    )
    .sort((a, b) => b.totalBill - a.totalBill);

  // =========================================================================
  // REPORT SUMMARY (8 Top-Level Operational & Financial Metrics)
  // =========================================================================
  const totalPatientRevenue = patientServices.reduce((s, r) => s + r.totalBill, 0);
  const workerExpenses = patientServices.reduce((s, r) => s + r.workerExpense, 0);
  const replacementExpenses = patientServices.reduce((s, r) => s + r.replacementExpense, 0);
  const totalExpenses = workerExpenses + replacementExpenses;
  const bureauProfit = totalPatientRevenue - totalExpenses;

  // Live "Today" headcount metrics (respecting patient / worker / shift / designation filters)
  const activePatientsCount = data.patients.filter(
    (p) => p.status === 'Active' && matchesPatient(p.id)
  ).length;

  const activeAssignmentsToday = data.assignments.filter((a) => {
    const p = patientMap.get(a.patientId);
    const w = workerMap.get(a.workerId);
    return (
      a.status === 'Active' &&
      p?.status === 'Active' &&
      isAssignmentActiveOnDate(a, p, todayISO) &&
      matchesPatient(a.patientId) &&
      matchesWorker(a.workerId) &&
      matchesShift(a.shift) &&
      matchesDesignation(w?.designation)
    );
  });

  const activeWorkersToday = new Set(activeAssignmentsToday.map((a) => a.workerId)).size;
  let absentToday = 0;
  for (const asg of activeAssignmentsToday) {
    const p = patientMap.get(asg.patientId);
    const st = getAttendanceForDay(asg, p, todayISO, data.attendanceExceptions, data.replacements);
    if (st.status === 'Absent') absentToday += 1;
  }

  const replacementsToday = data.replacements.filter((r) => {
    const p = patientMap.get(r.patientId);
    const orig = assignmentMap.get(r.originalAssignmentId);
    const repW = workerMap.get(r.replacementWorkerId);
    return (
      p?.status === 'Active' &&
      isReplacementActiveOnDate(r, p, orig, data.attendanceExceptions, todayISO) &&
      matchesPatient(r.patientId) &&
      (filters.workerId === 'ALL' ||
        r.replacementWorkerId === filters.workerId ||
        r.originalWorkerId === filters.workerId) &&
      matchesShift(r.shift) &&
      matchesDesignation(repW?.designation || r.replacementWorkerDesignation)
    );
  }).length;

  return {
    range,
    dailyDate,
    summary: {
      totalPatientRevenue,
      workerExpenses,
      replacementExpenses,
      totalExpenses,
      bureauProfit,
      activePatients: activePatientsCount,
      activeWorkers: activeWorkersToday,
      absentToday,
      replacementsToday,
    },
    dailyOperations,
    workerDeployments,
    workerAttendance,
    workerPayments,
    replacements,
    patientServices,
    availableDesignations,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildReportsCsv(bundle: ReportsBundle): string {
  const lines: string[] = [];
  const pushRow = (cols: (string | number)[]) => {
    lines.push(cols.map(escapeCsvCell).join(','));
  };

  pushRow(['CareFlow Operational Report', bundle.range.label]);
  pushRow([
    'Total Patient Revenue',
    bundle.summary.totalPatientRevenue,
    'Worker Expenses',
    bundle.summary.workerExpenses,
    'Replacement Expenses',
    bundle.summary.replacementExpenses,
    'Bureau Profit',
    bundle.summary.bureauProfit,
  ]);
  lines.push('');

  pushRow(['--- PATIENT SERVICE REPORT ---']);
  pushRow([
    'Patient',
    'Duty Type',
    'Workers',
    'Billable Service Days',
    'No-Service Days',
    'Replacement Days',
    'Daily Rate',
    'Total Bill',
    'Amount Received',
    'Outstanding',
    'Worker Expense',
    'Replacement Expense',
    'Profit',
    'Status',
  ]);
  for (const r of bundle.patientServices) {
    pushRow([
      r.patientName,
      dutyTypeLabel(r.dutyType),
      r.workersLabel,
      r.serviceDays,
      r.noServiceDays,
      r.replacementDays,
      r.dailyRate,
      r.totalBill,
      r.amountReceived,
      r.outstandingAmount,
      r.workerExpense,
      r.replacementExpense,
      r.profit,
      r.paymentStatus,
    ]);
  }
  lines.push('');

  pushRow(['--- WORKER ATTENDANCE & PAYMENT REPORT ---']);
  pushRow([
    'Worker',
    'Type',
    'Designation',
    'Patient',
    'Shift',
    'Period',
    'Present Days',
    'Absent Days',
    'Absent Dates',
    'Replacement Days',
    'Daily Wage',
    'Final Payable',
    'Payment Status',
  ]);
  for (const r of bundle.workerAttendance) {
    pushRow([
      r.workerName,
      r.isReplacement ? 'Replacement' : 'Regular',
      r.designation,
      r.patientName,
      r.shift,
      r.periodLabel,
      r.presentDays,
      r.absentDays,
      r.absentDates.map(formatShortDate).join('; '),
      r.replacementDays,
      r.dailyWage,
      r.finalWage,
      r.paymentStatus,
    ]);
  }
  lines.push('');

  pushRow(['--- REPLACEMENT REPORT ---']);
  pushRow([
    'Original Worker',
    'Replacement Worker',
    'Phone',
    'Patient',
    'Shift',
    'Start Date',
    'End Date',
    'Days',
    'Daily Wage',
    'Total Payment',
  ]);
  for (const r of bundle.replacements) {
    pushRow([
      r.originalWorkerName,
      r.replacementWorkerName,
      r.replacementWorkerPhone,
      r.patientName,
      r.shift,
      r.startDate,
      r.endDate,
      r.days,
      r.dailyWage,
      r.totalPayment,
    ]);
  }
  lines.push('');

  pushRow(['--- WORKER DEPLOYMENT REPORT ---']);
  pushRow([
    'Worker',
    'Phone',
    'Designation',
    'Current Patient',
    'Patient Phone',
    'Patient Address',
    'Shift',
    'Assignment Start',
    'Current Daily Wage',
    'Status',
  ]);
  for (const r of bundle.workerDeployments) {
    pushRow([
      r.workerName,
      r.workerPhone,
      r.designation,
      r.patientName,
      r.patientPhone,
      r.patientAddress,
      r.shift,
      r.assignmentStartDate || '',
      r.currentDailyWage,
      r.status,
    ]);
  }

  return lines.join('\n');
}
