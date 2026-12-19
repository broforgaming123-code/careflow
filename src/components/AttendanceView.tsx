import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Undo2,
  X,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  addDaysISO,
  dutyTypeLabel,
  formatDisplayDate,
  formatINR,
  getAssignmentBillingRate,
  getAttendanceForDay,
  isAssignmentActiveOnDate,
} from '../lib/calculations';

import { LoadingState } from './LoadingState';

interface AttendanceViewProps {
  onOpenAbsenceModal: (params: {
    patientId: string;
    assignmentId: string;
    workerId: string;
    date: string;
  }) => void;
  onSelectPatient: (patientId: string) => void;
}

export function AttendanceView({ onOpenAbsenceModal, onSelectPatient }: AttendanceViewProps) {
  const { data, todayISO, loadingCloud, markWorkerPresent } = useCareFlow();
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const workerMap = useMemo(() => new Map(data.workers.map((w) => [w.id, w])), [data.workers]);

  const patientGroups = useMemo(() => {
    return data.patients
      .filter((p) => p.status === 'Active' && selectedDate >= p.serviceStartDate && (!p.serviceEndDate || selectedDate <= p.serviceEndDate))
      .map((patient) => {
        const asgs = data.assignments.filter(
          (a) => a.patientId === patient.id && isAssignmentActiveOnDate(a, patient, selectedDate)
        );
        return {
          patient,
          assignments: asgs.map((asg) => ({
            assignment: asg,
            worker: workerMap.get(asg.workerId),
            state: getAttendanceForDay(
              asg,
              patient,
              selectedDate,
              data.attendanceExceptions,
              data.replacements
            ),
          })),
        };
      })
      .filter((g) => g.assignments.length > 0);
  }, [data.patients, data.assignments, data.attendanceExceptions, data.replacements, workerMap, selectedDate]);

  const counts = useMemo(() => {
    let present = 0;
    let absentNoRep = 0;
    let replaced = 0;
    for (const group of patientGroups) {
      for (const row of group.assignments) {
        if (row.state.status === 'Present') present++;
        else if (row.state.status === 'Absent') {
          if (row.state.replacement) replaced++;
          else absentNoRep++;
        }
      }
    }
    return { present, absentNoRep, replaced };
  }, [patientGroups]);

  const handleMarkPresent = async (assignmentId: string, date: string) => {
    if (updatingId) return;
    setUpdatingId(assignmentId);
    try {
      await markWorkerPresent(assignmentId, date);
    } catch {
      // Global error banner explains failure (e.g. offline or replacement exists)
    } finally {
      setUpdatingId(null);
    }
  };

  if (loadingCloud) {
    return <LoadingState label="Loading attendance records..." />;
  }

  return (
    <div className="space-y-6">
      {/* Date Navigation Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysISO(d, -1))}
            aria-label="Previous day"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex-1 sm:flex-initial">
            <label htmlFor="attendance-date-picker" className="sr-only">
              Select attendance date
            </label>
            <input
              id="attendance-date-picker"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysISO(d, 1))}
            aria-label="Next day"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {selectedDate !== todayISO && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayISO)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
          <span className="text-slate-600">
            Present: <strong className="font-mono text-emerald-700 tabular-nums">{counts.present}</strong>
          </span>
          <span className="text-slate-600">
            Absent (needs replacement):{' '}
            <strong className={`font-mono tabular-nums ${counts.absentNoRep > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
              {counts.absentNoRep}
            </strong>
          </span>
          <span className="text-slate-600">
            Replacement active:{' '}
            <strong className="font-mono text-amber-800 tabular-nums">{counts.replaced}</strong>
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        All active workers on <strong>{formatDisplayDate(selectedDate)}</strong> are <strong>Present by default</strong>. Only tap <strong>Mark Absent</strong> when a worker misses a shift.
      </p>

      {/* Patient Attendance Rows */}
      {patientGroups.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No active worker shifts scheduled for {formatDisplayDate(selectedDate)}.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {patientGroups.map(({ patient, assignments }) => (
            <div key={patient.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectPatient(patient.id)}
                    className="text-sm font-bold text-slate-900 hover:text-[#0F766E] transition-colors cursor-pointer text-left"
                  >
                    {patient.name}
                  </button>
                  <p className="text-xs text-slate-500">{dutyTypeLabel(patient.dutyType)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPatient(patient.id)}
                  className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Open calendar
                </button>
              </div>

              <div className="divide-y divide-slate-200">
                {assignments.map(({ assignment, worker, state }) => {
                  const wName = worker?.name || 'Worker';
                  const shiftRate = getAssignmentBillingRate(
                    assignment,
                    patient,
                    assignments.length,
                    selectedDate
                  );
                  return (
                    <div
                      key={assignment.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {wName} · {assignment.shift} Shift
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {worker?.designation} · Wage {formatINR(assignment.dailyWage)}/day
                          {state.status === 'Present' && (
                            <span className="text-emerald-700 font-medium"> · Billable ({formatINR(shiftRate)})</span>
                          )}
                        </p>
                        {state.status === 'Absent' && state.replacement && (
                          <p className="text-xs font-medium text-amber-900 mt-1.5 flex items-center gap-1.5">
                            <RefreshCw className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            Replacement: {state.replacement.replacementWorkerName} ({formatINR(state.replacement.dailyWage)}/day) · Billable ({formatINR(shiftRate)})
                          </p>
                        )}
                        {state.status === 'Absent' && !state.replacement && (
                          <p className="text-xs font-medium text-rose-700 mt-1">
                            No replacement · Not billable (Patient ₹0 · Worker ₹0)
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {state.status === 'Present' ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 mr-2">
                              <Check className="w-4 h-4" />
                              Present
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAbsenceModal({
                                  patientId: patient.id,
                                  assignmentId: assignment.id,
                                  workerId: assignment.workerId,
                                  date: selectedDate,
                                })
                              }
                              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
                            >
                              Mark Absent
                            </button>
                          </>
                        ) : state.status === 'Absent' ? (
                          <>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 mr-1">
                              <X className="w-4 h-4" />
                              Absent
                            </span>
                            {!state.replacement && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenAbsenceModal({
                                    patientId: patient.id,
                                    assignmentId: assignment.id,
                                    workerId: assignment.workerId,
                                    date: selectedDate,
                                  })
                                }
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] transition-colors cursor-pointer"
                              >
                                Add Replacement
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={updatingId === assignment.id}
                              onClick={() => void handleMarkPresent(assignment.id, selectedDate)}
                              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              {updatingId === assignment.id ? 'Updating...' : 'Mark Present'}
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
