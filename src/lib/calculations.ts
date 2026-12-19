import type {
  Assignment,
  AttendanceException,
  CareFlowData,
  ComputedPatientBilling,
  ComputedShiftBillingBreakdown,
  ComputedWorkerPayable,
  DutyType,
  Patient,
  PatientPaymentRecord,
  PatientPaymentStatus,
  PaymentPeriod,
  RateHistoryEntry,
  Replacement,
  ShiftType,
  Worker,
  WorkerPaymentRecord,
} from '../types/careflow';

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface CalendarCell {
  dateISO: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function formatMonthYear(year: number, month: number): string {
  return `${MONTH_FULL[month - 1]} ${year}`;
}

export function formatFullDate(dateStr: string): string {
  if (!dateStr || dateStr.length !== 10) return dateStr;
  const { year, month, day } = parseDateISO(dateStr);
  return `${MONTH_FULL[month - 1]} ${day}, ${year}`;
}

/**
 * Builds a standard 7-column (Sunday–Saturday) monthly calendar grid
 * covering all days of the target month plus leading/trailing outside-month cells.
 */
export function buildMonthCalendarGrid(year: number, month: number): CalendarCell[] {
  const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = getDaysInMonth(year, month);

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const daysInPrevMonth = getDaysInMonth(prevYear, prevMonth);

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const cells: CalendarCell[] = [];

  // Leading days from previous month
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const dayNum = daysInPrevMonth - i;
    cells.push({
      dateISO: formatDateISO(prevYear, prevMonth, dayNum),
      dayNumber: dayNum,
      inCurrentMonth: false,
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      dateISO: formatDateISO(year, month, d),
      dayNumber: d,
      inCurrentMonth: true,
    });
  }

  // Trailing days from next month to complete the final 7-day week row
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailingCount = 7 - remainder;
    for (let d = 1; d <= trailingCount; d++) {
      cells.push({
        dateISO: formatDateISO(nextYear, nextMonth, d),
        dayNumber: d,
        inCurrentMonth: false,
      });
    }
  }

  return cells;
}

export function formatINR(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  return `${sign}₹${abs.toLocaleString('en-IN')}`;
}

export function dutyTypeLabel(dutyType: DutyType): string {
  switch (dutyType) {
    case 'day':
      return 'Day Shift';
    case 'night':
      return 'Night Shift';
    case '24h_one':
      return '24 Hours — One Worker';
    case '24h_two':
      return '24 Hours — Two Workers';
  }
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function getDaysInMonth(year: number, month: number): number {
  // month is 1-12; day 0 of next month gives last day of month
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatDateISO(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseDateISO(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function addDaysISO(dateStr: string, offsetDays: number): string {
  const { year, month, day } = parseDateISO(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return formatDateISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || dateStr.length !== 10) return dateStr;
  const { year, month, day } = parseDateISO(dateStr);
  return `${day} ${MONTH_SHORT[month - 1]} ${year}`;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr || dateStr.length !== 10) return dateStr;
  const { month, day } = parseDateISO(dateStr);
  return `${MONTH_SHORT[month - 1]} ${day}`;
}

export function getTodayISO(): string {
  const now = new Date();
  return formatDateISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getPaymentPeriod(year: number, month: number, half: 1 | 2): PaymentPeriod {
  const daysInMonth = getDaysInMonth(year, month);
  const startDay = half === 1 ? 1 : 16;
  const endDay = half === 1 ? 15 : daysInMonth;
  const startDate = formatDateISO(year, month, startDay);
  const endDate = formatDateISO(year, month, endDay);
  const monthName = MONTH_SHORT[month - 1];
  return {
    key: `${year}-${pad2(month)}-P${half}`,
    year,
    month,
    half,
    startDate,
    endDate,
    totalDays: endDay - startDay + 1,
    label: `${startDay} ${monthName} – ${endDay} ${monthName} ${year}`,
    shortLabel: `${monthName} ${startDay}–${endDay}`,
  };
}

export function getPaymentPeriodForDate(dateStr: string): PaymentPeriod {
  const { year, month, day } = parseDateISO(dateStr);
  return getPaymentPeriod(year, month, day <= 15 ? 1 : 2);
}

export function parsePeriodKey(periodKey: string): PaymentPeriod {
  const match = periodKey.match(/^(\d{4})-(\d{2})-P([12])$/);
  if (!match) {
    return getPaymentPeriodForDate(getTodayISO());
  }
  return getPaymentPeriod(Number(match[1]), Number(match[2]), Number(match[3]) as 1 | 2);
}

export function getAdjacentPeriods(anchorDateStr: string, pastCount = 5, futureCount = 1): PaymentPeriod[] {
  const anchor = getPaymentPeriodForDate(anchorDateStr);
  const periods: PaymentPeriod[] = [];

  let y = anchor.year;
  let m = anchor.month;
  let h: 1 | 2 = anchor.half;

  // Step forward to futureCount
  for (let i = 0; i < futureCount; i++) {
    if (h === 1) {
      h = 2;
    } else {
      h = 1;
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }

  const total = pastCount + futureCount + 1;
  for (let i = 0; i < total; i++) {
    periods.push(getPaymentPeriod(y, m, h));
    if (h === 2) {
      h = 1;
    } else {
      h = 2;
      m -= 1;
      if (m < 1) {
        m = 12;
        y -= 1;
      }
    }
  }

  return periods;
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  if (startDate > endDate) return [];
  const dates: string[] = [];
  let cursor = startDate;
  let safety = 0;
  while (cursor <= endDate && safety < 400) {
    dates.push(cursor);
    cursor = addDaysISO(cursor, 1);
    safety++;
  }
  return dates;
}

/**
 * Day-14 and End-of-Month reminder check (Section 17).
 * On the 14th -> reminder for Period 1 (1st–15th) due tomorrow (15th).
 * On the last day of the month (28/29/30/31) -> reminder for Period 2 (16th–end) due tomorrow (1st).
 */
export function getPaymentReminderForDate(dateStr: string): {
  active: boolean;
  urgency: 'tomorrow' | 'today';
  period: PaymentPeriod;
  title: string;
  message: string;
} | null {
  const { year, month, day } = parseDateISO(dateStr);
  const lastDay = getDaysInMonth(year, month);
  const period = getPaymentPeriodForDate(dateStr);

  if (day === 14) {
    return {
      active: true,
      urgency: 'tomorrow',
      period,
      title: 'Worker payments due tomorrow (15th)',
      message: `Worker payments for ${period.label} are due tomorrow. Review attendance and payment calculations.`,
    };
  }
  if (day === 15) {
    return {
      active: true,
      urgency: 'today',
      period,
      title: 'Worker payments due today (15th)',
      message: `Payment period ${period.label} closes today. Finalize and disburse worker wages.`,
    };
  }
  if (day === lastDay - 1) {
    return {
      active: true,
      urgency: 'tomorrow',
      period,
      title: `Worker payments due tomorrow (${lastDay}th)`,
      message: `Worker payments for ${period.label} are due tomorrow. Review attendance and payment calculations.`,
    };
  }
  if (day === lastDay) {
    return {
      active: true,
      urgency: 'today',
      period,
      title: 'Worker payments due today (Month End)',
      message: `Worker payments for ${period.label} are due now. Review attendance and payment calculations.`,
    };
  }
  return null;
}

/**
 * Resolves the historical rate applicable on a specific YYYY-MM-DD date.
 * Ensures future wage or billing rate changes NEVER retroactively recalculate older periods.
 */
export function getApplicableRate(
  history: RateHistoryEntry[] | undefined,
  fallbackRate: number,
  dateStr: string
): number {
  if (!history || history.length === 0) return fallbackRate;
  const sorted = [...history].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let chosen = sorted[0].rate;
  for (const entry of sorted) {
    if (entry.effectiveFrom <= dateStr) {
      chosen = entry.rate;
    } else {
      break;
    }
  }
  return chosen;
}

export function isAssignmentActiveOnDate(
  assignment: Assignment,
  patient: Patient | undefined,
  dateStr: string
): boolean {
  if (dateStr < assignment.startDate) return false;
  if (assignment.endDate && dateStr > assignment.endDate) return false;
  if (patient && dateStr < patient.serviceStartDate) return false;
  if (patient?.serviceEndDate && dateStr > patient.serviceEndDate) return false;
  return true;
}

/**
 * Resolves the patient billing amount attributable to a single shift assignment on a specific date.
 * - Uses the assignment's explicit per-shift billingRateHistory / billingRate when configured (e.g. Day ₹1,000, Night ₹1,000).
 * - Falls back to dividing the patient's dailyRate cleanly across Day & Night shifts for 24h_two patients.
 * - Uses the full patient dailyRate for single-worker patients (day, night, 24h_one).
 */
export function getAssignmentBillingRate(
  assignment: Assignment,
  patient: Patient,
  activeAssignmentsCountOnDay: number,
  dateStr: string
): number {
  if (assignment.billingRateHistory && assignment.billingRateHistory.length > 0) {
    return getApplicableRate(
      assignment.billingRateHistory,
      assignment.billingRate ?? 0,
      dateStr
    );
  }
  if (typeof assignment.billingRate === 'number' && assignment.billingRate >= 0) {
    return assignment.billingRate;
  }

  const patientDayRate = getApplicableRate(patient.rateHistory, patient.dailyRate, dateStr);
  if (patient.dutyType === '24h_two' || activeAssignmentsCountOnDay > 1) {
    const half = Math.floor(patientDayRate / 2);
    return assignment.shift === 'Night' ? patientDayRate - half : half;
  }
  return patientDayRate;
}

/**
 * Returns true ONLY if the replacement is active on dateStr AND the original worker
 * is actually marked Absent on dateStr (guarantees original + replacement are never both paid).
 */
export function isReplacementActiveOnDate(
  rep: Replacement,
  patient: Patient | undefined,
  originalAssignment: Assignment | undefined,
  exceptions: AttendanceException[],
  dateStr: string
): boolean {
  if (!patient) return false;
  if (dateStr < rep.startDate || dateStr > rep.endDate) return false;
  if (dateStr < patient.serviceStartDate) return false;
  if (patient.serviceEndDate && dateStr > patient.serviceEndDate) return false;
  if (originalAssignment && !isAssignmentActiveOnDate(originalAssignment, patient, dateStr)) {
    return false;
  }
  return exceptions.some(
    (e) =>
      e.assignmentId === rep.originalAssignmentId &&
      e.date === dateStr &&
      e.status === 'Absent'
  );
}

export type DayAttendanceState =
  | { status: 'Not Started' }
  | { status: 'Present'; wage: number }
  | {
      status: 'Absent';
      exception: AttendanceException;
      replacement?: Replacement;
    };

export function getAttendanceForDay(
  assignment: Assignment,
  patient: Patient | undefined,
  dateStr: string,
  exceptions: AttendanceException[],
  replacements: Replacement[]
): DayAttendanceState {
  if (!isAssignmentActiveOnDate(assignment, patient, dateStr)) {
    return { status: 'Not Started' };
  }
  const ex = exceptions.find(
    (e) => e.assignmentId === assignment.id && e.date === dateStr && e.status === 'Absent'
  );
  if (!ex) {
    const wage = getApplicableRate(assignment.wageHistory, assignment.dailyWage, dateStr);
    return { status: 'Present', wage };
  }
  const rep = replacements.find(
    (r) =>
      r.originalAssignmentId === assignment.id &&
      dateStr >= r.startDate &&
      dateStr <= r.endDate
  );
  return { status: 'Absent', exception: ex, replacement: rep };
}

export function makeWorkerPaymentKey(
  periodKey: string,
  patientId: string,
  workerId: string,
  assignmentOrReplacementId: string,
  isReplacement: boolean
): string {
  return `${periodKey}_${patientId}_${workerId}_${isReplacement ? 'rep' : 'reg'}_${assignmentOrReplacementId}`;
}

/**
 * Computes individual payable wages for every regular assignment and every temporary replacement
 * active during the given payment period.
 * - Regular workers and replacement workers are ALWAYS computed as separate payment rows.
 * - If a locked 'Paid' WorkerPaymentRecord exists for this key, its historical figures are preserved.
 */
export function computeWorkerPayablesForPeriod(
  data: Pick<CareFlowData, 'patients' | 'workers' | 'assignments' | 'attendanceExceptions' | 'replacements' | 'workerPayments'>,
  period: PaymentPeriod
): ComputedWorkerPayable[] {
  const dates = enumerateDates(period.startDate, period.endDate);
  const patientMap = new Map<string, Patient>(data.patients.map((p) => [p.id, p]));
  const workerMap = new Map<string, Worker>(data.workers.map((w) => [w.id, w]));

  const savedByKey = new Map<string, WorkerPaymentRecord>();
  for (const wp of data.workerPayments) {
    if (wp.periodKey !== period.key) continue;
    const refId = wp.isReplacement ? wp.replacementId || '' : wp.assignmentId || '';
    const k = makeWorkerPaymentKey(wp.periodKey, wp.patientId, wp.workerId, refId, wp.isReplacement);
    savedByKey.set(k, wp);
  }

  const assignmentMap = new Map<string, Assignment>(data.assignments.map((a) => [a.id, a]));
  const results: ComputedWorkerPayable[] = [];

  // 1. Regular assignments
  for (const assignment of data.assignments) {
    const patient = patientMap.get(assignment.patientId);
    const worker = workerMap.get(assignment.workerId);
    if (!patient || !worker) continue;

    let scheduledDays = 0;
    let presentDays = 0;
    let absentDays = 0;
    const absentDates: string[] = [];
    let replacementDaysCovered = 0;
    let grossAmount = 0;
    let deductionAmount = 0;
    let payableAmount = 0;
    let lastRate = assignment.dailyWage;

    for (const dateStr of dates) {
      if (!isAssignmentActiveOnDate(assignment, patient, dateStr)) continue;
      scheduledDays += 1;
      const rate = getApplicableRate(assignment.wageHistory, assignment.dailyWage, dateStr);
      lastRate = rate;
      grossAmount += rate;

      const dayState = getAttendanceForDay(
        assignment,
        patient,
        dateStr,
        data.attendanceExceptions,
        data.replacements
      );
      if (dayState.status === 'Present') {
        presentDays += 1;
        payableAmount += rate;
      } else if (dayState.status === 'Absent') {
        absentDays += 1;
        absentDates.push(dateStr);
        deductionAmount += rate;
        if (dayState.replacement) {
          replacementDaysCovered += 1;
        }
      }
    }

    if (scheduledDays === 0) continue;

    const key = makeWorkerPaymentKey(period.key, patient.id, worker.id, assignment.id, false);
    const saved = savedByKey.get(key);

    // If already Paid, lock historical amounts from the saved record (Data Integrity)
    if (saved && saved.status === 'Paid') {
      results.push({
        key,
        workerId: worker.id,
        workerName: saved.workerName,
        workerPhone: worker.phone,
        workerDesignation: worker.designation,
        workerUpiId: worker.upiId,
        patientId: patient.id,
        patientName: saved.patientName,
        assignmentId: assignment.id,
        isReplacement: false,
        shift: saved.shift,
        periodKey: period.key,
        periodLabel: period.label,
        dailyWage: saved.dailyWage,
        scheduledDays: saved.presentDays + saved.absentDays,
        presentDays: saved.presentDays,
        absentDays: saved.absentDays,
        absentDates,
        replacementDaysCovered,
        grossAmount: saved.grossAmount,
        deductionAmount: saved.deductionAmount,
        payableAmount: saved.payableAmount,
        status: 'Paid',
        paidDate: saved.paidDate,
        paymentMethod: saved.paymentMethod,
        upiRef: saved.upiRef,
        savedRecordId: saved.id,
      });
    } else {
      const effectiveDisplayWage =
        presentDays > 0 ? Math.round(payableAmount / presentDays) : lastRate;
      results.push({
        key,
        workerId: worker.id,
        workerName: worker.name,
        workerPhone: worker.phone,
        workerDesignation: worker.designation,
        workerUpiId: worker.upiId,
        patientId: patient.id,
        patientName: patient.name,
        assignmentId: assignment.id,
        isReplacement: false,
        shift: assignment.shift,
        periodKey: period.key,
        periodLabel: period.label,
        dailyWage: effectiveDisplayWage,
        scheduledDays,
        presentDays,
        absentDays,
        absentDates,
        replacementDaysCovered,
        grossAmount,
        deductionAmount,
        payableAmount,
        status: saved?.status || 'Pending',
        paidDate: saved?.paidDate,
        paymentMethod: saved?.paymentMethod,
        upiRef: saved?.upiRef,
        savedRecordId: saved?.id,
      });
    }
  }

  // 2. Temporary replacement assignments (only payable on dates where original worker is Absent)
  for (const rep of data.replacements) {
    const patient = patientMap.get(rep.patientId);
    if (!patient) continue;
    const worker = workerMap.get(rep.replacementWorkerId);
    const originalAssignment = assignmentMap.get(rep.originalAssignmentId);

    let repDaysInPeriod = 0;
    for (const dateStr of dates) {
      if (
        isReplacementActiveOnDate(
          rep,
          patient,
          originalAssignment,
          data.attendanceExceptions,
          dateStr
        )
      ) {
        repDaysInPeriod += 1;
      }
    }

    if (repDaysInPeriod === 0) continue;

    const amount = repDaysInPeriod * rep.dailyWage;
    const key = makeWorkerPaymentKey(period.key, patient.id, rep.replacementWorkerId, rep.id, true);
    const saved = savedByKey.get(key);

    if (saved && saved.status === 'Paid') {
      results.push({
        key,
        workerId: rep.replacementWorkerId,
        workerName: saved.workerName,
        workerPhone: worker?.phone || rep.replacementWorkerPhone,
        workerDesignation: worker?.designation || rep.replacementWorkerDesignation,
        workerUpiId: worker?.upiId,
        patientId: patient.id,
        patientName: saved.patientName,
        replacementId: rep.id,
        isReplacement: true,
        shift: saved.shift,
        periodKey: period.key,
        periodLabel: period.label,
        dailyWage: saved.dailyWage,
        scheduledDays: saved.presentDays,
        presentDays: saved.presentDays,
        absentDays: 0,
        absentDates: [],
        replacementDaysCovered: saved.presentDays,
        grossAmount: saved.grossAmount,
        deductionAmount: 0,
        payableAmount: saved.payableAmount,
        status: 'Paid',
        paidDate: saved.paidDate,
        paymentMethod: saved.paymentMethod,
        upiRef: saved.upiRef,
        savedRecordId: saved.id,
      });
    } else {
      results.push({
        key,
        workerId: rep.replacementWorkerId,
        workerName: rep.replacementWorkerName,
        workerPhone: worker?.phone || rep.replacementWorkerPhone,
        workerDesignation: worker?.designation || rep.replacementWorkerDesignation,
        workerUpiId: worker?.upiId,
        patientId: patient.id,
        patientName: patient.name,
        replacementId: rep.id,
        isReplacement: true,
        shift: rep.shift,
        periodKey: period.key,
        periodLabel: period.label,
        dailyWage: rep.dailyWage,
        scheduledDays: repDaysInPeriod,
        presentDays: repDaysInPeriod,
        absentDays: 0,
        absentDates: [],
        replacementDaysCovered: repDaysInPeriod,
        grossAmount: amount,
        deductionAmount: 0,
        payableAmount: amount,
        status: saved?.status || 'Pending',
        paidDate: saved?.paidDate,
        paymentMethod: saved?.paymentMethod,
        upiRef: saved?.upiRef,
        savedRecordId: saved?.id,
      });
    }
  }

  return results;
}

/**
 * Computes patient billing, worker expense, replacement expense, and bureau profit for a period.
 * ATTENDANCE CONTROLS PATIENT BILLING:
 * - Present shift -> patient charged that shift's billing rate.
 * - Absent + Replacement -> patient charged that shift's billing rate (replacement provides service).
 * - Absent + NO Replacement -> patient charged ₹0 for that shift (non-billable / no service).
 * - 24h two-worker patients evaluate Day and Night shifts independently using their respective shift billing rates.
 * - Profit = Actual Patient Revenue - (Regular Worker Expenses + Replacement Worker Expenses).
 */
export function computePatientBillingsForPeriod(
  data: Pick<CareFlowData, 'patients' | 'workers' | 'assignments' | 'attendanceExceptions' | 'replacements' | 'workerPayments' | 'patientPayments'>,
  period: PaymentPeriod,
  todayISO: string = getTodayISO()
): ComputedPatientBilling[] {
  const dates = enumerateDates(period.startDate, period.endDate);
  const workerPayables = computeWorkerPayablesForPeriod(data, period);
  const workerMap = new Map<string, Worker>(data.workers.map((w) => [w.id, w]));

  const savedByPatient = new Map<string, PatientPaymentRecord>();
  for (const pp of data.patientPayments) {
    if (pp.periodKey === period.key) {
      savedByPatient.set(pp.patientId, pp);
    }
  }

  const results: ComputedPatientBilling[] = [];

  for (const patient of data.patients) {
    const patientAssignments = data.assignments.filter((a) => a.patientId === patient.id);

    let scheduledDays = 0;
    let billedDays = 0;
    let noServiceDays = 0;
    let replacementDays = 0;
    let totalBill = 0;
    let lastFullDayRate = patient.dailyRate;

    const shiftStats = new Map<
      ShiftType,
      {
        shift: ShiftType;
        workerName: string;
        billingRate: number;
        serviceDays: number;
        noServiceDays: number;
        replacementDays: number;
        totalBill: number;
      }
    >();

    for (const dateStr of dates) {
      if (dateStr < patient.serviceStartDate) continue;
      if (patient.serviceEndDate && dateStr > patient.serviceEndDate) continue;

      const activeAssignmentsOnDay = patientAssignments.filter((a) =>
        isAssignmentActiveOnDate(a, patient, dateStr)
      );
      if (activeAssignmentsOnDay.length === 0) continue;

      scheduledDays += 1;
      let dayFullRate = 0;
      let dayBill = 0;
      let coveredShifts = 0;
      let uncoveredShifts = 0;
      let dayReplacementShifts = 0;

      for (const asg of activeAssignmentsOnDay) {
        const shiftRate = getAssignmentBillingRate(
          asg,
          patient,
          activeAssignmentsOnDay.length,
          dateStr
        );
        dayFullRate += shiftRate;

        const wName = workerMap.get(asg.workerId)?.name || 'Worker';
        const sb = shiftStats.get(asg.shift) || {
          shift: asg.shift,
          workerName: wName,
          billingRate: shiftRate,
          serviceDays: 0,
          noServiceDays: 0,
          replacementDays: 0,
          totalBill: 0,
        };
        sb.workerName = wName;
        sb.billingRate = shiftRate;

        const st = getAttendanceForDay(
          asg,
          patient,
          dateStr,
          data.attendanceExceptions,
          data.replacements
        );
        if (st.status === 'Present') {
          coveredShifts += 1;
          dayBill += shiftRate;
          sb.serviceDays += 1;
          sb.totalBill += shiftRate;
        } else if (st.status === 'Absent' && st.replacement) {
          coveredShifts += 1;
          dayReplacementShifts += 1;
          dayBill += shiftRate;
          sb.serviceDays += 1;
          sb.replacementDays += 1;
          sb.totalBill += shiftRate;
        } else if (st.status === 'Absent') {
          // Absent + NO replacement -> ₹0 billed for this shift
          uncoveredShifts += 1;
          sb.noServiceDays += 1;
        }

        shiftStats.set(asg.shift, sb);
      }

      lastFullDayRate = dayFullRate || getApplicableRate(patient.rateHistory, patient.dailyRate, dateStr);
      totalBill += dayBill;
      billedDays += coveredShifts / activeAssignmentsOnDay.length;
      noServiceDays += uncoveredShifts / activeAssignmentsOnDay.length;
      replacementDays += dayReplacementShifts;
    }

    const patientWorkerRows = workerPayables.filter((wp) => wp.patientId === patient.id);
    if (scheduledDays === 0 && patientWorkerRows.length === 0) continue;

    const workerCost = patientWorkerRows
      .filter((r) => !r.isReplacement)
      .reduce((sum, r) => sum + r.payableAmount, 0);
    const replacementCost = patientWorkerRows
      .filter((r) => r.isReplacement)
      .reduce((sum, r) => sum + r.payableAmount, 0);
    const totalExpense = workerCost + replacementCost;

    const saved = savedByPatient.get(patient.id);
    // Preserve locked Paid bill if already settled (Data Integrity)
    const finalTotalBill = saved && saved.status === 'Paid' ? saved.totalAmount : totalBill;
    const finalBilledDays =
      saved && saved.status === 'Paid' ? saved.billedDays : Number(billedDays.toFixed(1));
    const finalNoServiceDays = Number(noServiceDays.toFixed(1));
    const finalDailyRate =
      saved && saved.status === 'Paid'
        ? saved.dailyRate
        : billedDays > 0
          ? Math.round(totalBill / billedDays)
          : lastFullDayRate;

    const paidAmount = saved?.paidAmount ?? 0;
    const outstandingAmount = Math.max(0, finalTotalBill - paidAmount);

    let status: PatientPaymentStatus = saved?.status || 'Pending';
    if (saved?.status === 'Paid' || (finalTotalBill > 0 && paidAmount >= finalTotalBill)) {
      status = 'Paid';
    } else if (finalTotalBill === 0) {
      status = paidAmount > 0 ? 'Paid' : 'Pending';
    } else if (paidAmount > 0 && paidAmount < finalTotalBill) {
      status = 'Partially Paid';
    } else if (period.endDate < todayISO && outstandingAmount > 0) {
      status = 'Overdue';
    } else {
      status = 'Pending';
    }

    const shiftBreakdown: ComputedShiftBillingBreakdown[] = Array.from(shiftStats.values()).sort(
      (a, b) => (a.shift === 'Day' ? -1 : b.shift === 'Day' ? 1 : 0)
    );

    results.push({
      patientId: patient.id,
      patientName: patient.name,
      periodKey: period.key,
      periodLabel: period.label,
      billingMethod: 'service_days',
      billedDays: finalBilledDays,
      noServiceDays: finalNoServiceDays,
      replacementDays,
      dailyRate: finalDailyRate,
      totalBill: finalTotalBill,
      workerCost,
      replacementCost,
      totalExpense,
      profit: finalTotalBill - totalExpense,
      paidAmount,
      outstandingAmount,
      status,
      paidDate: saved?.paidDate,
      paymentMode: saved?.paymentMode,
      savedRecordId: saved?.id,
      shiftBreakdown,
    });
  }

  return results;
}

export interface DashboardSummary {
  today: {
    activePatients: number;
    activeWorkers: number;
    workersPresentToday: number;
    workersAbsentToday: number;
    replacementsWorkingToday: number;
  };
  currentPeriod: {
    period: PaymentPeriod;
    patientBilling: number;
    workerWages: number;
    bureauProfit: number;
    pendingWorkerPayments: number;
    pendingPatientPayments: number;
  };
  alerts: {
    id: string;
    severity: 'urgent' | 'warning' | 'info';
    category: 'absence' | 'replacement' | 'payment_reminder' | 'patient_bill' | 'overdue';
    title: string;
    detail: string;
    actionLabel: string;
    targetTab: 'attendance' | 'payments' | 'patients';
    patientId?: string;
    periodKey?: string;
  }[];
}

export function computeDashboardSummary(
  data: CareFlowData,
  todayISO: string = getTodayISO()
): DashboardSummary {
  const currentPeriod = getPaymentPeriodForDate(todayISO);
  const activePatientsList = data.patients.filter((p) => p.status === 'Active');
  const patientMap = new Map(data.patients.map((p) => [p.id, p]));
  const workerMap = new Map(data.workers.map((w) => [w.id, w]));

  const activeAssignmentsToday = data.assignments.filter((a) => {
    const p = patientMap.get(a.patientId);
    return a.status === 'Active' && p?.status === 'Active' && isAssignmentActiveOnDate(a, p, todayISO);
  });

  const activeWorkerIds = new Set(activeAssignmentsToday.map((a) => a.workerId));
  let workersPresentToday = 0;
  let workersAbsentToday = 0;
  const absentUnreplaced: { assignment: Assignment; patient: Patient; worker: Worker }[] = [];
  const absentAll: { assignment: Assignment; patient: Patient; worker: Worker; hasReplacement: boolean }[] = [];

  for (const asg of activeAssignmentsToday) {
    const p = patientMap.get(asg.patientId)!;
    const w = workerMap.get(asg.workerId);
    if (!w) continue;
    const st = getAttendanceForDay(asg, p, todayISO, data.attendanceExceptions, data.replacements);
    if (st.status === 'Present') {
      workersPresentToday += 1;
    } else if (st.status === 'Absent') {
      workersAbsentToday += 1;
      absentAll.push({ assignment: asg, patient: p, worker: w, hasReplacement: Boolean(st.replacement) });
      if (!st.replacement) {
        absentUnreplaced.push({ assignment: asg, patient: p, worker: w });
      }
    }
  }

  const assignmentMap = new Map(data.assignments.map((a) => [a.id, a]));
  const replacementsWorkingToday = data.replacements.filter((r) => {
    const p = patientMap.get(r.patientId);
    const origAsg = assignmentMap.get(r.originalAssignmentId);
    return (
      p?.status === 'Active' &&
      isReplacementActiveOnDate(r, p, origAsg, data.attendanceExceptions, todayISO)
    );
  }).length;

  const workerPayables = computeWorkerPayablesForPeriod(data, currentPeriod);
  const patientBillings = computePatientBillingsForPeriod(data, currentPeriod, todayISO);

  const patientBilling = patientBillings.reduce((s, b) => s + b.totalBill, 0);
  const workerWages = workerPayables.reduce((s, w) => s + w.payableAmount, 0);
  const bureauProfit = patientBilling - workerWages;
  const pendingWorkerPayments = workerPayables
    .filter((w) => w.status !== 'Paid')
    .reduce((s, w) => s + w.payableAmount, 0);

  // Include current and previous periods for pending/overdue patient payments
  const recentPeriods = getAdjacentPeriods(todayISO, 3, 0);
  let totalPendingPatientPayments = 0;
  const overdueBills: ComputedPatientBilling[] = [];
  const pendingCurrentBills: ComputedPatientBilling[] = [];

  for (const per of recentPeriods) {
    const bills = per.key === currentPeriod.key
      ? patientBillings
      : computePatientBillingsForPeriod(data, per, todayISO);
    for (const b of bills) {
      if (b.outstandingAmount > 0) {
        if (per.key === currentPeriod.key) {
          totalPendingPatientPayments += b.outstandingAmount;
          pendingCurrentBills.push(b);
        }
        if (b.status === 'Overdue') {
          overdueBills.push(b);
        }
      }
    }
  }

  const alerts: DashboardSummary['alerts'] = [];

  // 1. Day-14 / Month-end payment reminder
  const reminder = getPaymentReminderForDate(todayISO);
  if (reminder) {
    alerts.push({
      id: `reminder-${currentPeriod.key}`,
      severity: reminder.urgency === 'today' ? 'urgent' : 'warning',
      category: 'payment_reminder',
      title: reminder.title,
      detail: reminder.message,
      actionLabel: 'Review Payments',
      targetTab: 'payments',
    });
  }

  // 2. Replacement required today
  for (const item of absentUnreplaced) {
    alerts.push({
      id: `rep-needed-${item.assignment.id}-${todayISO}`,
      severity: 'urgent',
      category: 'replacement',
      title: `Replacement required for ${item.patient.name}`,
      detail: `${item.worker.name} (${item.assignment.shift} shift) is marked absent today with no replacement assigned.`,
      actionLabel: 'Add Replacement',
      targetTab: 'attendance',
      patientId: item.patient.id,
    });
  }

  // 3. Workers absent today (covered)
  for (const item of absentAll.filter((x) => x.hasReplacement)) {
    alerts.push({
      id: `absent-covered-${item.assignment.id}-${todayISO}`,
      severity: 'info',
      category: 'absence',
      title: `${item.worker.name} absent today (Replacement active)`,
      detail: `${item.patient.name} · ${item.assignment.shift} shift is covered by a temporary replacement.`,
      actionLabel: 'View Attendance',
      targetTab: 'attendance',
      patientId: item.patient.id,
    });
  }

  // 4. Overdue patient payments
  for (const ob of overdueBills) {
    alerts.push({
      id: `overdue-${ob.patientId}-${ob.periodKey}`,
      severity: 'urgent',
      category: 'overdue',
      title: `Overdue payment: ${ob.patientName}`,
      detail: `${formatINR(ob.outstandingAmount)} pending from ${ob.periodLabel}.`,
      actionLabel: 'Collect Payment',
      targetTab: 'payments',
      patientId: ob.patientId,
      periodKey: ob.periodKey,
    });
  }

  // 5. Pending patient bills in current period
  if (pendingCurrentBills.length > 0 && overdueBills.length === 0) {
    alerts.push({
      id: `pending-bills-${currentPeriod.key}`,
      severity: 'warning',
      category: 'patient_bill',
      title: `${pendingCurrentBills.length} patient ${pendingCurrentBills.length === 1 ? 'bill' : 'bills'} pending in ${currentPeriod.shortLabel}`,
      detail: `${formatINR(totalPendingPatientPayments)} outstanding across active patients for the current period.`,
      actionLabel: 'View Billing',
      targetTab: 'payments',
    });
  }

  return {
    today: {
      activePatients: activePatientsList.length,
      activeWorkers: activeWorkerIds.size,
      workersPresentToday,
      workersAbsentToday,
      replacementsWorkingToday,
    },
    currentPeriod: {
      period: currentPeriod,
      patientBilling,
      workerWages,
      bureauProfit,
      pendingWorkerPayments,
      pendingPatientPayments: totalPendingPatientPayments,
    },
    alerts,
  };
}

export function buildUpiPaymentUrl(params: {
  upiId?: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const pa = encodeURIComponent(params.upiId?.trim() || 'worker@upi');
  const pn = encodeURIComponent(params.payeeName.trim());
  const am = encodeURIComponent(Math.round(params.amount).toString());
  const tn = encodeURIComponent(params.note.slice(0, 80));
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}
