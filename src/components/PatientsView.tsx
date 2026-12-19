import React, { useMemo, useState } from 'react';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  computePatientBillingsForPeriod,
  dutyTypeLabel,
  formatINR,
  getApplicableRate,
  getPaymentPeriodForDate,
} from '../lib/calculations';
import type { PatientStatus } from '../types/careflow';
import { LoadingState } from './LoadingState';

interface PatientsViewProps {
  onSelectPatient: (patientId: string) => void;
  onOpenAddPatient: () => void;
}

const STATUS_FILTERS: ('All' | PatientStatus)[] = ['All', 'Active', 'On Hold', 'Completed'];

export function PatientsView({ onSelectPatient, onOpenAddPatient }: PatientsViewProps) {
  const { data, todayISO, loadingCloud } = useCareFlow();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | PatientStatus>('All');

  const currentPeriod = useMemo(() => getPaymentPeriodForDate(todayISO), [todayISO]);
  const currentBillings = useMemo(
    () => computePatientBillingsForPeriod(data, currentPeriod, todayISO),
    [data, currentPeriod, todayISO]
  );

  const workerMap = useMemo(() => new Map(data.workers.map((w) => [w.id, w])), [data.workers]);
  const billingMap = useMemo(
    () => new Map(currentBillings.map((b) => [b.patientId, b])),
    [currentBillings]
  );

  const enrichedPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.patients
      .map((patient) => {
        const activeAssignments = data.assignments.filter(
          (a) => a.patientId === patient.id && a.status === 'Active'
        );
        const allAssignments = data.assignments.filter((a) => a.patientId === patient.id);
        const currentWorkerNames = activeAssignments
          .map((a) => {
            const w = workerMap.get(a.workerId);
            return w ? `${w.name} (${a.shift})` : null;
          })
          .filter(Boolean) as string[];
        const allWorkerNames = allAssignments
          .map((a) => workerMap.get(a.workerId)?.name || '')
          .join(' ')
          .toLowerCase();
        const billing = billingMap.get(patient.id);
        return {
          patient,
          currentWorkerNames,
          allWorkerNames,
          billing,
        };
      })
      .filter(({ patient, allWorkerNames }) => {
        if (statusFilter !== 'All' && patient.status !== statusFilter) return false;
        if (!q) return true;
        return (
          patient.name.toLowerCase().includes(q) ||
          patient.phone.toLowerCase().includes(q) ||
          allWorkerNames.includes(q)
        );
      });
  }, [data.patients, data.assignments, workerMap, billingMap, searchQuery, statusFilter]);

  if (loadingCloud) {
    return <LoadingState label="Loading patients..." />;
  }

  return (
    <div className="space-y-5">
      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="patient-search" className="sr-only">
            Search patients by name, phone, or worker
          </label>
          <input
            id="patient-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by patient name, phone, or worker..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto overflow-x-auto max-w-full">
          {STATUS_FILTERS.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            );
          })}
        </div>
      </div>

      {/* Patient List */}
      {enrichedPatients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
          <p className="text-base font-semibold text-slate-900">
            {data.patients.length === 0 ? 'No patients added yet' : 'No matching patients found'}
          </p>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            {data.patients.length === 0
              ? 'Create your first patient record and assign a nurse or caretaker to begin tracking attendance and billing.'
              : 'Try adjusting your search or switching the status filter.'}
          </p>
          {data.patients.length === 0 && (
            <button
              type="button"
              onClick={onOpenAddPatient}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Patient
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
          {enrichedPatients.map(({ patient, currentWorkerNames, billing }) => {
            const payStatus = billing?.status || (patient.status === 'Completed' ? 'Paid' : 'Pending');
            const payColor =
              payStatus === 'Paid'
                ? 'text-emerald-700'
                : payStatus === 'Overdue'
                  ? 'text-rose-700'
                  : 'text-amber-700';

            const statusColor =
              patient.status === 'Active'
                ? 'text-[#0F766E]'
                : patient.status === 'On Hold'
                  ? 'text-amber-700'
                  : 'text-slate-500';

            return (
              <button
                key={patient.id}
                type="button"
                onClick={() => onSelectPatient(patient.id)}
                className="w-full p-4 sm:px-6 sm:py-5 text-left hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="text-base font-semibold text-slate-900">{patient.name}</span>
                    <span className={`text-xs font-semibold ${statusColor}`}>{patient.status}</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {dutyTypeLabel(patient.dutyType)}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono">{patient.phone}</span>
                  </p>
                  <p className="text-sm text-slate-700">
                    {currentWorkerNames.length > 0
                      ? currentWorkerNames.join(' · ')
                      : 'No active worker assigned'}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  <div className="sm:text-right">
                    <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                      {formatINR(getApplicableRate(patient.rateHistory, patient.dailyRate, todayISO))}/day
                    </p>
                    <p className={`text-xs font-medium mt-0.5 ${payColor}`}>
                      {currentPeriod.shortLabel}: {payStatus}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
