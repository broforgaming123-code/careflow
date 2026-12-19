import React, { useEffect, useState } from 'react';
import { RefreshCw, UserX, X } from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import { formatDisplayDate, formatINR } from '../lib/calculations';
import { validateReplacementInput } from '../lib/validation';
import { DESIGNATION_OPTIONS } from '../types/careflow';

interface AbsenceReplacementModalProps {
  target: {
    patientId: string;
    assignmentId: string;
    workerId: string;
    date: string;
  } | null;
  onClose: () => void;
}

export function AbsenceReplacementModal({ target, onClose }: AbsenceReplacementModalProps) {
  const { data, markWorkerAbsent, addReplacementForAbsence } = useCareFlow();

  const [mode, setMode] = useState<'choose' | 'replacement'>('choose');
  const [reason, setReason] = useState('');
  const [repName, setRepName] = useState('');
  const [repPhone, setRepPhone] = useState('');
  const [repDesignation, setRepDesignation] = useState<string>(DESIGNATION_OPTIONS[0]);
  const [repCustomDesig, setRepCustomDesig] = useState('');
  const [repStartDate, setRepStartDate] = useState('');
  const [repDays, setRepDays] = useState('1');
  const [repWage, setRepWage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const patient = target ? data.patients.find((p) => p.id === target.patientId) : null;
  const assignment = target ? data.assignments.find((a) => a.id === target.assignmentId) : null;
  const worker = target ? data.workers.find((w) => w.id === target.workerId) : null;

  useEffect(() => {
    if (target) {
      setMode('choose');
      setReason('');
      setRepName('');
      setRepPhone('');
      setRepDesignation(worker?.designation && (DESIGNATION_OPTIONS as readonly string[]).includes(worker.designation) ? worker.designation : DESIGNATION_OPTIONS[0]);
      setRepCustomDesig('');
      setRepStartDate(target.date);
      setRepDays('1');
      setRepWage(assignment ? String(assignment.dailyWage) : '');
      setError('');
      setSaving(false);
    }
  }, [target, worker?.designation, assignment]);

  if (!target || !patient || !assignment || !worker) return null;

  const handleNoReplacement = async () => {
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      await markWorkerAbsent({
        patientId: target.patientId,
        assignmentId: target.assignmentId,
        workerId: target.workerId,
        date: target.date,
        reason,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark absence. Please check your internet connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReplacement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const finalDesig = repDesignation === 'Other' ? repCustomDesig.trim() : repDesignation;
    const daysNum = Number(repDays);
    const wageNum = Number(repWage);
    const valErr = validateReplacementInput({
      replacementWorkerName: repName,
      replacementWorkerPhone: repPhone,
      replacementWorkerDesignation: finalDesig,
      shift: assignment.shift,
      startDate: repStartDate || target.date,
      days: daysNum,
      dailyWage: wageNum,
    });
    if (valErr) {
      setError(valErr);
      return;
    }

    setError('');
    setSaving(true);
    try {
      await addReplacementForAbsence({
        patientId: target.patientId,
        originalAssignmentId: target.assignmentId,
        originalWorkerId: target.workerId,
        shift: assignment.shift,
        startDate: repStartDate || target.date,
        days: daysNum,
        dailyWage: wageNum,
        replacementWorkerName: repName.trim(),
        replacementWorkerPhone: repPhone.trim(),
        replacementWorkerDesignation: finalDesig,
        reason,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to add replacement. Please check your internet connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="absence-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full my-auto overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="absence-modal-title" className="text-lg font-bold text-slate-900">
              {mode === 'choose' ? 'Mark Worker Absent' : 'Add Replacement Worker'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {worker.name} ({assignment.shift}) · {patient.name} · {formatDisplayDate(target.date)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'choose' ? (
          <div className="p-6 space-y-5">
            {error && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}
            <div>
              <label htmlFor="absence-reason" className="block text-xs font-medium text-slate-700 mb-1">
                Reason for absence (optional)
              </label>
              <input
                id="absence-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Medical leave, personal leave"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="space-y-2.5">
              <p className="text-sm font-semibold text-slate-900">Is there a replacement?</p>
              <div className="grid grid-cols-1 gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleNoReplacement()}
                  className="min-h-[56px] p-4 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-left flex items-center gap-3.5 transition-colors cursor-pointer"
                >
                  <UserX className="w-5 h-5 text-rose-700 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">No replacement</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Not billable: patient charged ₹0 and {worker.name} paid ₹0 ({formatINR(assignment.dailyWage)} deducted) for this shift.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setMode('replacement')}
                  className="min-h-[56px] p-4 rounded-xl border border-[#0F766E] bg-[#F0FDFA] hover:bg-teal-50 text-left flex items-center gap-3.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-5 h-5 text-[#0F766E] shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Add replacement</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Service continues (patient remains billed). Replacement is paid separately without overwriting {worker.name}.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveReplacement} className="p-6 space-y-4">
            {error && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
              {worker.name}&apos;s regular {assignment.shift} assignment stays intact (paid ₹0 on absent days). Patient remains billed for service while the replacement is paid at their own daily wage.
            </p>

            <div className="space-y-3">
              <div>
                <label htmlFor="rep-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Replacement Worker Name
                </label>
                <input
                  id="rep-name"
                  type="text"
                  required
                  value={repName}
                  onChange={(e) => setRepName(e.target.value)}
                  placeholder="e.g., Amit Jadhav"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rep-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    id="rep-phone"
                    type="tel"
                    required
                    value={repPhone}
                    onChange={(e) => setRepPhone(e.target.value)}
                    placeholder="98231 40033"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rep-desig" className="block text-xs font-medium text-slate-700 mb-1">
                    Designation
                  </label>
                  <select
                    id="rep-desig"
                    value={repDesignation}
                    onChange={(e) => setRepDesignation(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {DESIGNATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {repDesignation === 'Other' && (
                <div>
                  <label htmlFor="rep-custom-desig" className="block text-xs font-medium text-slate-700 mb-1">
                    Custom Designation
                  </label>
                  <input
                    id="rep-custom-desig"
                    type="text"
                    required
                    value={repCustomDesig}
                    onChange={(e) => setRepCustomDesig(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="rep-start" className="block text-xs font-medium text-slate-700 mb-1">
                    Start Date
                  </label>
                  <input
                    id="rep-start"
                    type="date"
                    required
                    value={repStartDate}
                    onChange={(e) => setRepStartDate(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="rep-days" className="block text-xs font-medium text-slate-700 mb-1">
                    No. of Days
                  </label>
                  <input
                    id="rep-days"
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={repDays}
                    onChange={(e) => setRepDays(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="rep-wage" className="block text-xs font-medium text-slate-700 mb-1">
                    Daily Wage (₹)
                  </label>
                  <input
                    id="rep-wage"
                    type="number"
                    min={1}
                    required
                    value={repWage}
                    onChange={(e) => setRepWage(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
              </div>

              {Number(repDays) > 0 && Number(repWage) > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                  <span>Temporary replacement total ({repDays} {Number(repDays) === 1 ? 'day' : 'days'})</span>
                  <span className="font-mono font-bold text-amber-950 tabular-nums">
                    {formatINR(Number(repDays) * Number(repWage))}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMode('choose')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Replacement'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
