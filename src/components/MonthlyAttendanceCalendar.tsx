import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  UserPlus,
  X,
} from 'lucide-react';
import {
  dutyTypeLabel,
  formatDateISO,
  formatDisplayDate,
  formatINR,
  formatShortDate,
  getApplicableRate,
  getAssignmentBillingRate,
  getAttendanceForDay,
  getDaysInMonth,
  isAssignmentActiveOnDate,
  parseDateISO,
} from '../lib/calculations';
import type {
  Assignment,
  AttendanceException,
  Patient,
  Replacement,
  ShiftType,
  Worker,
} from '../types/careflow';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = [
  { full: 'Sunday', short: 'Sun' },
  { full: 'Monday', short: 'Mon' },
  { full: 'Tuesday', short: 'Tue' },
  { full: 'Wednesday', short: 'Wed' },
  { full: 'Thursday', short: 'Thu' },
  { full: 'Friday', short: 'Fri' },
  { full: 'Saturday', short: 'Sat' },
];

const SHIFT_ORDER: Record<ShiftType, number> = {
  Day: 0,
  Night: 1,
  '24 Hours': 2,
};

function getFirstName(fullName: string | undefined): string {
  if (!fullName) return 'Worker';
  const trimmed = fullName.trim();
  const spaceIdx = trimmed.indexOf(' ');
  return spaceIdx > 0 ? trimmed.slice(0, spaceIdx) : trimmed;
}

function getWeekdayLabel(dateStr: string): string {
  const { year, month, day } = parseDateISO(dateStr);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return WEEKDAYS[dow]?.full || '';
}

interface ResolvedDayShift {
  assignment: Assignment;
  worker?: Worker;
  dailyWage: number;
  status: 'Present' | 'Absent';
  reason?: string;
  replacement?: Replacement;
}

interface MonthlyAttendanceCalendarProps {
  patient: Patient;
  assignments: Assignment[];
  workerMap: Map<string, Worker>;
  attendanceExceptions: AttendanceException[];
  replacements: Replacement[];
  todayISO: string;
  onMarkPresent: (assignmentId: string, date: string) => Promise<void>;
  onOpenAbsenceModal: (params: {
    patientId: string;
    assignmentId: string;
    workerId: string;
    date: string;
  }) => void;
}

export function MonthlyAttendanceCalendar({
  patient,
  assignments,
  workerMap,
  attendanceExceptions,
  replacements,
  todayISO,
  onMarkPresent,
  onOpenAbsenceModal,
}: MonthlyAttendanceCalendarProps) {
  const todayParts = useMemo(() => parseDateISO(todayISO), [todayISO]);
  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [updatingAssignmentId, setUpdatingAssignmentId] = useState<string | null>(null);
  const [dayModalError, setDayModalError] = useState('');

  // Reset viewed month and close modal when switching patients
  useEffect(() => {
    setViewYear(todayParts.year);
    setViewMonth(todayParts.month);
    setSelectedDate(null);
    setDayModalError('');
  }, [patient.id, todayParts.year, todayParts.month]);

  // Close date modal on Escape key
  useEffect(() => {
    if (!selectedDate) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDate(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDate]);

  const isCurrentMonth = viewYear === todayParts.year && viewMonth === todayParts.month;

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    setViewYear(todayParts.year);
    setViewMonth(todayParts.month);
  };

  const getDayShifts = useMemo(() => {
    return (dateStr: string): ResolvedDayShift[] => {
      const activeForDay = assignments
        .filter((asg) => isAssignmentActiveOnDate(asg, patient, dateStr))
        .sort((a, b) => SHIFT_ORDER[a.shift] - SHIFT_ORDER[b.shift]);

      const resolved: ResolvedDayShift[] = [];
      for (const asg of activeForDay) {
        const state = getAttendanceForDay(
          asg,
          patient,
          dateStr,
          attendanceExceptions,
          replacements
        );
        if (state.status === 'Not Started') continue;

        const dailyWage = getApplicableRate(asg.wageHistory, asg.dailyWage, dateStr);
        resolved.push({
          assignment: asg,
          worker: workerMap.get(asg.workerId),
          dailyWage,
          status: state.status,
          reason: state.status === 'Absent' ? state.exception.reason : undefined,
          replacement: state.status === 'Absent' ? state.replacement : undefined,
        });
      }
      return resolved;
    };
  }, [assignments, patient, attendanceExceptions, replacements, workerMap]);

  // Build calendar grid cells (leading padding + days of month + trailing padding)
  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    const totalDays = getDaysInMonth(viewYear, viewMonth);
    const totalGridSlots = Math.ceil((firstWeekday + totalDays) / 7) * 7;

    const cells: (
      | { kind: 'empty'; key: string }
      | {
          kind: 'day';
          key: string;
          day: number;
          dateStr: string;
          isToday: boolean;
          shifts: ResolvedDayShift[];
        }
    )[] = [];

    for (let idx = 0; idx < totalGridSlots; idx++) {
      const dayNum = idx - firstWeekday + 1;
      if (dayNum < 1 || dayNum > totalDays) {
        cells.push({ kind: 'empty', key: `empty-${viewYear}-${viewMonth}-${idx}` });
      } else {
        const dateStr = formatDateISO(viewYear, viewMonth, dayNum);
        cells.push({
          kind: 'day',
          key: dateStr,
          day: dayNum,
          dateStr,
          isToday: dateStr === todayISO,
          shifts: getDayShifts(dateStr),
        });
      }
    }

    return cells;
  }, [viewYear, viewMonth, todayISO, getDayShifts]);

  const selectedDayShifts = useMemo(
    () => (selectedDate ? getDayShifts(selectedDate) : []),
    [selectedDate, getDayShifts]
  );

  const isMultiWorkerDuty = patient.dutyType === '24h_two';

  const handleMarkPresentClick = async (assignmentId: string, dateStr: string) => {
    setUpdatingAssignmentId(assignmentId);
    setDayModalError('');
    try {
      await onMarkPresent(assignmentId, dateStr);
    } catch (err) {
      setDayModalError(
        err instanceof Error ? err.message : 'Unable to update attendance right now.'
      );
    } finally {
      setUpdatingAssignmentId(null);
    }
  };

  const handleTriggerAbsenceOrReplacement = (shiftItem: ResolvedDayShift, dateStr: string) => {
    setSelectedDate(null);
    onOpenAbsenceModal({
      patientId: patient.id,
      assignmentId: shiftItem.assignment.id,
      workerId: shiftItem.assignment.workerId,
      date: dateStr,
    });
  };

  return (
    <section
      aria-label="Monthly Attendance Calendar"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Calendar Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span>Attendance Calendar</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Workers default to Present. Select any date to view shifts, mark absent, or add a replacement.
          </p>
        </div>

        {/* Month Navigation Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span
              aria-live="polite"
              className="min-w-[132px] sm:min-w-[148px] text-center text-sm font-semibold text-slate-900 px-2 select-none"
            >
              {MONTH_NAMES[viewMonth - 1]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleGoToday}
            disabled={isCurrentMonth}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-default transition-colors cursor-pointer"
          >
            Today
          </button>
        </div>
      </div>

      {/* Compact Legend */}
      <div className="px-4 sm:px-6 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
            <span>Present (Billable)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0" aria-hidden="true" />
            <span>Absent · No replacement (Not billable)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
            <span>Replacement (Billable)</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-500 sm:hidden">Tap any date for details</span>
      </div>

      {/* 7-Column Weekday Header */}
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
        {WEEKDAYS.map((day) => (
          <div
            key={day.full}
            className="py-2.5 px-1 sm:px-3 text-center text-[11px] sm:text-xs font-semibold text-slate-600 border-r last:border-r-0 border-slate-200/80"
          >
            <span className="hidden md:inline">{day.full}</span>
            <span className="md:hidden">{day.short}</span>
          </div>
        ))}
      </div>

      {/* 7-Column Calendar Grid */}
      <div className="grid grid-cols-7 bg-slate-200/80 gap-px">
        {calendarCells.map((cell) => {
          if (cell.kind === 'empty') {
            return (
              <div
                key={cell.key}
                aria-hidden="true"
                className="bg-slate-50/70 min-h-[64px] sm:min-h-[108px]"
              />
            );
          }

          const hasActiveService = cell.shifts.length > 0;
          const hasAbsence = cell.shifts.some((s) => s.status === 'Absent');
          const hasReplacement = cell.shifts.some((s) => Boolean(s.replacement));
          const isSingleWorkerDay = !isMultiWorkerDuty && cell.shifts.length === 1;
          const singleShift = isSingleWorkerDay ? cell.shifts[0] : null;

          // Build accessible summary for screen readers & testing
          const statusSummary = !hasActiveService
            ? 'No active service'
            : cell.shifts
                .map((s) => {
                  const wName = s.worker?.name || 'Worker';
                  if (s.status === 'Present') {
                    return `${s.assignment.shift} ${wName} Present`;
                  }
                  if (s.replacement) {
                    return `${s.assignment.shift} ${wName} Absent, Replacement ${s.replacement.replacementWorkerName}`;
                  }
                  return `${s.assignment.shift} ${wName} Absent`;
                })
                .join('; ');

          if (!hasActiveService) {
            return (
              <div
                key={cell.key}
                aria-label={`${formatDisplayDate(cell.dateStr)}, No active service`}
                className="bg-slate-50/50 min-h-[64px] sm:min-h-[108px] p-1.5 sm:p-2.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      cell.isToday
                        ? 'inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {cell.day}
                  </span>
                </div>
                <span className="hidden sm:block text-[11px] text-slate-400">—</span>
              </div>
            );
          }

          const cellBgClass = cell.isToday
            ? 'bg-[#F0FDFA]/80 hover:bg-[#CCFBF1]/45'
            : hasAbsence && !hasReplacement
              ? 'bg-rose-50/30 hover:bg-rose-50/60'
              : hasReplacement
                ? 'bg-amber-50/30 hover:bg-amber-50/55'
                : 'bg-white hover:bg-slate-50/90';

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => {
                setDayModalError('');
                setSelectedDate(cell.dateStr);
              }}
              aria-label={`${formatDisplayDate(cell.dateStr)}: ${statusSummary}`}
              className={`group relative text-left min-h-[64px] sm:min-h-[112px] p-1.5 sm:p-2.5 flex flex-col justify-between gap-1.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E] ${cellBgClass}`}
            >
              {/* Date Number Row */}
              <div className="w-full flex items-center justify-between gap-1">
                <span
                  className={`font-mono text-xs sm:text-[13px] tabular-nums leading-none ${
                    cell.isToday
                      ? 'inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#0F766E] text-white font-bold'
                      : 'font-semibold text-slate-800'
                  }`}
                >
                  {cell.day}
                </span>
                {cell.isToday && (
                  <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-wide text-[#0F766E]">
                    Today
                  </span>
                )}
              </div>

              {/* Mobile Compact Indicator View (< sm) */}
              <div className="sm:hidden flex flex-col gap-1 w-full">
                {isSingleWorkerDay && singleShift ? (
                  <div className="flex items-center gap-1">
                    {singleShift.status === 'Present' ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                        <span className="text-[10px] font-medium text-emerald-800 truncate">P</span>
                      </>
                    ) : singleShift.replacement ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                        <span className="text-[10px] font-medium text-amber-800 truncate">R</span>
                      </>
                    ) : (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                        <span className="text-[10px] font-medium text-rose-800 truncate">A</span>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    {cell.shifts.map((shiftItem) => {
                      const shortShift =
                        shiftItem.assignment.shift === 'Day'
                          ? 'D'
                          : shiftItem.assignment.shift === 'Night'
                            ? 'N'
                            : '24';
                      const dotColor =
                        shiftItem.status === 'Present'
                          ? 'bg-emerald-600'
                          : 'bg-rose-600';
                      return (
                        <React.Fragment key={shiftItem.assignment.id}>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-700">
                            <span>{shortShift}</span>
                            <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                          </span>
                          {shiftItem.replacement && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-800">
                              <span>R</span>
                              <span className="w-2 h-2 rounded-full bg-amber-500" />
                            </span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Desktop / Tablet Compact Cell Content (>= sm) */}
              <div className="hidden sm:flex flex-col gap-1 w-full min-w-0">
                {isSingleWorkerDay && singleShift ? (
                  <>
                    {singleShift.status === 'Present' ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200/70 rounded-md px-1.5 py-0.5 w-fit max-w-full">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
                        <span className="truncate">Present</span>
                      </div>
                    ) : (
                      <>
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200/80 rounded-md px-1.5 py-0.5 w-fit max-w-full">
                          <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" aria-hidden="true" />
                          <span className="truncate">Absent</span>
                        </div>
                        {singleShift.replacement ? (
                          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200/80 rounded-md px-1.5 py-0.5 max-w-full">
                            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              Repl: {getFirstName(singleShift.replacement.replacementWorkerName)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] font-medium text-rose-700 leading-tight truncate">
                            Not billable
                          </span>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  cell.shifts.map((shiftItem) => {
                    const firstName = getFirstName(shiftItem.worker?.name);
                    const shiftLabel =
                      shiftItem.assignment.shift === '24 Hours'
                        ? '24h'
                        : shiftItem.assignment.shift;

                    return (
                      <div key={shiftItem.assignment.id} className="space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-1 text-[11px] leading-tight min-w-0">
                          <span className="truncate text-slate-700">
                            <span className="text-slate-400 font-medium">{shiftLabel}:</span>{' '}
                            <span className="font-medium text-slate-900">{firstName}</span>
                          </span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              shiftItem.status === 'Present' ? 'bg-emerald-600' : 'bg-rose-600'
                            }`}
                            title={shiftItem.status}
                            aria-hidden="true"
                          />
                        </div>
                        {shiftItem.status === 'Absent' && shiftItem.replacement && (
                          <div className="flex items-center justify-between gap-1 text-[11px] leading-tight text-amber-900 bg-amber-50/90 border border-amber-200/70 rounded px-1 py-0.5 min-w-0">
                            <span className="truncate">
                              <span className="text-amber-700">Repl:</span>{' '}
                              <span className="font-medium">
                                {getFirstName(shiftItem.replacement.replacementWorkerName)}
                              </span>
                            </span>
                            <span
                              className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                              title="Replacement active (Billable)"
                              aria-hidden="true"
                            />
                          </div>
                        )}
                        {shiftItem.status === 'Absent' && !shiftItem.replacement && (
                          <p className="text-[10px] font-medium text-rose-700 leading-tight truncate">
                            No service · ₹0
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Date Detail Modal */}
      {selectedDate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedDate(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="attendance-day-modal-title"
            className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-xl"
          >
            {/* Mobile bottom-sheet grab handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 bg-white sticky top-0 z-20" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-slate-300" />
            </div>

            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-start justify-between gap-4 sticky top-0 sm:top-0 bg-white z-10">
              <div>
                <p className="text-xs font-medium text-[#0F766E]">
                  {getWeekdayLabel(selectedDate)}
                  {selectedDate === todayISO ? ' · Today' : ''}
                </p>
                <h4
                  id="attendance-day-modal-title"
                  className="text-lg font-bold text-slate-900 mt-0.5"
                >
                  {formatDisplayDate(selectedDate)}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {patient.name} · {dutyTypeLabel(patient.dutyType)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                aria-label="Close date attendance details"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Assigned Workers List */}
            <div className="p-5 sm:p-6 space-y-4">
              {dayModalError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
                >
                  {dayModalError}
                </div>
              )}
              {selectedDayShifts.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No assigned workers scheduled on {formatDisplayDate(selectedDate)}.
                </p>
              ) : (
                selectedDayShifts.map((shiftItem) => {
                  const workerName = shiftItem.worker?.name || 'Assigned Worker';
                  const isBusy = updatingAssignmentId === shiftItem.assignment.id;
                  const shiftBillingRate = getAssignmentBillingRate(
                    shiftItem.assignment,
                    patient,
                    selectedDayShifts.length,
                    selectedDate
                  );
                  const isBillable =
                    shiftItem.status === 'Present' || Boolean(shiftItem.replacement);

                  return (
                    <div
                      key={shiftItem.assignment.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{workerName}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {shiftItem.assignment.shift} Shift
                            {shiftItem.worker?.designation
                              ? ` · ${shiftItem.worker.designation}`
                              : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatINR(shiftItem.dailyWage)}/day
                          </p>
                          <div className="mt-1 flex justify-end">
                            {shiftItem.status === 'Present' ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
                                <Check className="w-3.5 h-3.5" />
                                Present
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-2 py-0.5">
                                <X className="w-3.5 h-3.5" />
                                Absent
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Attendance-Controlled Billing Impact Banner */}
                      <div
                        className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
                          isBillable
                            ? 'bg-white border-slate-200 text-slate-700'
                            : 'bg-rose-50/70 border-rose-200 text-rose-800'
                        }`}
                      >
                        <span className="font-medium">
                          {shiftItem.status === 'Present'
                            ? 'Service provided · Billable'
                            : shiftItem.replacement
                              ? 'Covered by replacement · Billable'
                              : 'No replacement · Not billable (No service)'}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          Patient: {isBillable ? formatINR(shiftBillingRate) : '₹0'}
                        </span>
                      </div>

                      {shiftItem.reason && (
                        <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
                          Reason: {shiftItem.reason}
                        </p>
                      )}

                      {/* Active Replacement Details (if any) */}
                      {shiftItem.replacement && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                              Replacement Worker: {shiftItem.replacement.replacementWorkerName}
                            </p>
                            <p className="text-xs text-amber-800">
                              {shiftItem.replacement.replacementWorkerDesignation} ·{' '}
                              {shiftItem.replacement.replacementWorkerPhone}
                            </p>
                            <p className="text-[11px] text-amber-700">
                              Temporary coverage: {formatShortDate(shiftItem.replacement.startDate)} –{' '}
                              {formatShortDate(shiftItem.replacement.endDate)} ({shiftItem.replacement.days}{' '}
                              {shiftItem.replacement.days === 1 ? 'day' : 'days'})
                            </p>
                          </div>
                          <span className="font-mono text-xs font-semibold text-amber-900 tabular-nums shrink-0">
                            {formatINR(shiftItem.replacement.dailyWage)}/day
                          </span>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        {shiftItem.status === 'Present' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleTriggerAbsenceOrReplacement(shiftItem, selectedDate)
                            }
                            className="flex-1 sm:flex-none min-h-[46px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Mark Absent
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleMarkPresentClick(shiftItem.assignment.id, selectedDate)
                              }
                              className="flex-1 sm:flex-none min-h-[46px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {isBusy ? 'Updating...' : 'Mark Present'}
                            </button>

                            {!shiftItem.replacement && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleTriggerAbsenceOrReplacement(shiftItem, selectedDate)
                                }
                                className="flex-1 sm:flex-none min-h-[46px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] transition-colors cursor-pointer"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                Add Replacement
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">
                Patient billing and worker wages recalculate automatically from attendance.
              </p>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
