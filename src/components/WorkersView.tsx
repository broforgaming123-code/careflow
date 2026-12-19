import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Phone, Search } from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  computeWorkerPayablesForPeriod,
  formatDisplayDate,
  formatINR,
  formatShortDate,
  getAdjacentPeriods,
  getPaymentPeriodForDate,
} from '../lib/calculations';
import { validateWorkerInput } from '../lib/validation';
import { LoadingState } from './LoadingState';
import { DESIGNATION_OPTIONS, type Worker } from '../types/careflow';

export function WorkersView() {
  const { data, todayISO, loadingCloud, updateWorkerProfile } = useCareFlow();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDesig, setEditDesig] = useState('');
  const [editUpi, setEditUpi] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const patientMap = useMemo(() => new Map(data.patients.map((p) => [p.id, p])), [data.patients]);
  const periods = useMemo(() => getAdjacentPeriods(todayISO, 4, 0), [todayISO]);
  const currentPeriod = useMemo(() => getPaymentPeriodForDate(todayISO), [todayISO]);

  const enrichedWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.workers
      .map((worker) => {
        const activeAsg = data.assignments.find(
          (a) => a.workerId === worker.id && a.status === 'Active'
        );
        const currentPatient = activeAsg ? patientMap.get(activeAsg.patientId) : undefined;
        return {
          worker,
          activeAsg,
          currentPatient,
        };
      })
      .filter(({ worker, currentPatient }) => {
        if (!q) return true;
        return (
          worker.name.toLowerCase().includes(q) ||
          worker.phone.toLowerCase().includes(q) ||
          worker.designation.toLowerCase().includes(q) ||
          (currentPatient?.name.toLowerCase().includes(q) ?? false)
        );
      });
  }, [data.workers, data.assignments, patientMap, searchQuery]);

  const selectedWorker = selectedWorkerId
    ? data.workers.find((w) => w.id === selectedWorkerId)
    : null;

  const handleSaveWorkerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorker || savingEdit) return;
    const valErr = validateWorkerInput(
      { name: editName, phone: editPhone, designation: editDesig, upiId: editUpi },
      'Worker',
      false
    );
    if (valErr) {
      setEditError(valErr);
      return;
    }
    setEditError('');
    setSavingEdit(true);
    try {
      await updateWorkerProfile(editingWorker.id, {
        name: editName,
        phone: editPhone,
        designation: editDesig,
        upiId: editUpi,
      });
      setEditingWorker(null);
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : 'Unable to update worker details. Please check your connection and try again.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  if (loadingCloud) {
    return <LoadingState label="Loading workers..." />;
  }

  if (selectedWorker) {
    const allAssignments = data.assignments
      .filter((a) => a.workerId === selectedWorker.id)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
    const activeAssignments = allAssignments.filter((a) => a.status === 'Active');
    const previousAssignments = allAssignments.filter((a) => a.status === 'Ended');
    const replacementJobs = data.replacements
      .filter((r) => r.replacementWorkerId === selectedWorker.id)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
    const absences = data.attendanceExceptions
      .filter((ex) => ex.workerId === selectedWorker.id)
      .sort((a, b) => b.date.localeCompare(a.date));

    const periodPayables = periods.flatMap((per) =>
      computeWorkerPayablesForPeriod(data, per).filter((p) => p.workerId === selectedWorker.id)
    );
    const totalEarned = periodPayables.reduce((s, p) => s + p.payableAmount, 0);
    const totalPaid = periodPayables
      .filter((p) => p.status === 'Paid')
      .reduce((s, p) => s + p.payableAmount, 0);
    const totalPending = totalEarned - totalPaid;

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedWorkerId(null)}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Workers
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingWorker(selectedWorker);
              setEditName(selectedWorker.name);
              setEditPhone(selectedWorker.phone);
              setEditDesig(selectedWorker.designation);
              setEditUpi(selectedWorker.upiId || '');
              setEditError('');
            }}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Edit Details
          </button>
        </div>

        {/* Worker Header & Earnings Summary */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{selectedWorker.name}</h2>
              <p className="text-sm text-slate-600 mt-0.5">
                {selectedWorker.designation} · {selectedWorker.status}
              </p>
              <p className="text-xs text-slate-500 font-mono mt-1.5 flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {selectedWorker.phone}
                {selectedWorker.upiId && <span>· UPI: {selectedWorker.upiId}</span>}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
              <div>
                <p className="text-xs text-slate-500">Recent earnings</p>
                <p className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                  {formatINR(totalEarned)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Paid</p>
                <p className="text-base font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                  {formatINR(totalPaid)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Pending</p>
                <p className="text-base font-bold text-amber-800 font-mono tabular-nums mt-0.5">
                  {formatINR(totalPending)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Assignments & Replacements */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Assignments History</h3>
            </div>
            <div className="divide-y divide-slate-200">
              {activeAssignments.map((a) => (
                <div key={a.id} className="p-4 sm:px-5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {patientMap.get(a.patientId)?.name || 'Patient'} · {a.shift}
                    </p>
                    <p className="text-xs text-[#0F766E] font-medium mt-0.5">
                      Active since {formatDisplayDate(a.startDate)}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {formatINR(a.dailyWage)}/day
                  </span>
                </div>
              ))}
              {previousAssignments.map((a) => (
                <div key={a.id} className="p-4 sm:px-5 bg-slate-50/60 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-700">
                      {patientMap.get(a.patientId)?.name || 'Patient'} · {a.shift}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDisplayDate(a.startDate)} – {a.endDate ? formatDisplayDate(a.endDate) : 'Ended'}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    {formatINR(a.dailyWage)}/day
                  </span>
                </div>
              ))}
              {allAssignments.length === 0 && (
                <p className="p-5 text-sm text-slate-500">No regular assignments yet.</p>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Replacement Duties & Absences</h3>
            </div>
            <div className="divide-y divide-slate-200">
              {replacementJobs.map((r) => (
                <div key={r.id} className="p-4 sm:px-5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Replacement at {patientMap.get(r.patientId)?.name || 'Patient'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.shift} · {formatShortDate(r.startDate)} – {formatShortDate(r.endDate)} ({r.days} days)
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-amber-800 tabular-nums">
                    {formatINR(r.days * r.dailyWage)}
                  </span>
                </div>
              ))}
              {absences.map((ex) => (
                <div key={ex.id} className="p-4 sm:px-5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-rose-800">
                      Absent on {formatDisplayDate(ex.date)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {patientMap.get(ex.patientId)?.name || 'Patient'}
                      {ex.reason ? ` · ${ex.reason}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">Unpaid day</span>
                </div>
              ))}
              {replacementJobs.length === 0 && absences.length === 0 && (
                <p className="p-5 text-sm text-slate-500">Perfect attendance with no absences recorded.</p>
              )}
            </div>
          </section>
        </div>

        {/* Payment History */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Earnings & Payment History</h3>
          </div>
          {periodPayables.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No wage calculations yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {periodPayables.map((pay) => (
                <div key={pay.key} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {pay.periodLabel} · {pay.patientName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {pay.isReplacement ? 'Temporary replacement' : `${pay.shift} shift`} · {pay.presentDays} present
                      {pay.absentDays > 0 ? `, ${pay.absentDays} absent` : ''} · {formatINR(pay.dailyWage)}/day
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatINR(pay.payableAmount)}
                    </span>
                    <span className={`text-xs font-semibold ${pay.status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {pay.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Edit Worker Modal (No Address Field) */}
        {editingWorker && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
            <form onSubmit={handleSaveWorkerEdit} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-lg font-bold text-slate-900">Edit Worker Details</h3>
              {editError && (
                <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {editError}
                </div>
              )}
              <div className="space-y-3">
                <div>
                  <label htmlFor="ew-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Worker Name
                  </label>
                  <input
                    id="ew-name"
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ew-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    id="ew-phone"
                    type="tel"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ew-desig" className="block text-xs font-medium text-slate-700 mb-1">
                    Designation
                  </label>
                  <input
                    id="ew-desig"
                    type="text"
                    list="designation-suggestions"
                    required
                    value={editDesig}
                    onChange={(e) => setEditDesig(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <datalist id="designation-suggestions">
                    {DESIGNATION_OPTIONS.filter((d) => d !== 'Other').map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="ew-upi" className="block text-xs font-medium text-slate-700 mb-1">
                    UPI ID (optional)
                  </label>
                  <input
                    id="ew-upi"
                    type="text"
                    value={editUpi}
                    onChange={(e) => setEditUpi(e.target.value)}
                    placeholder="worker@upi"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingWorker(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="worker-search" className="sr-only">
            Search workers by name, phone, designation, or patient
          </label>
          <input
            id="worker-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by worker name, phone, role, or patient..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>
        <p className="text-xs text-slate-500">
          Showing {enrichedWorkers.length} workers · Period: {currentPeriod.shortLabel}
        </p>
      </div>

      {enrichedWorkers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-slate-700">No workers found matching your search.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
          {enrichedWorkers.map(({ worker, activeAsg, currentPatient }) => (
            <button
              key={worker.id}
              type="button"
              onClick={() => setSelectedWorkerId(worker.id)}
              className="w-full p-4 sm:px-6 sm:py-4 text-left hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-slate-900">{worker.name}</span>
                  <span className="text-xs text-slate-500">· {worker.designation}</span>
                </div>
                <p className="text-xs text-slate-500 font-mono">{worker.phone}</p>
                <p className="text-sm text-slate-700 pt-0.5">
                  {currentPatient && activeAsg
                    ? `${currentPatient.name} · ${activeAsg.shift} Shift`
                    : 'Not currently assigned (Available for duty / replacement)'}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <div className="sm:text-right">
                  <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                    {activeAsg ? `${formatINR(activeAsg.dailyWage)}/day` : 'Per duty'}
                  </p>
                  <p className={`text-xs font-medium mt-0.5 ${activeAsg ? 'text-[#0F766E]' : 'text-slate-500'}`}>
                    {activeAsg ? 'Active' : worker.status}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
