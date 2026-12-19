import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  Filter,
  RotateCcw,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  dutyTypeLabel,
  formatDisplayDate,
  formatINR,
  formatShortDate,
  getAdjacentPeriods,
} from '../lib/calculations';
import {
  buildReportsCsv,
  computeReportsBundle,
  createDefaultReportFilters,
  type ReportFilters,
  type ReportStatusFilter,
} from '../lib/reports';
import type { ShiftType } from '../types/careflow';
import { LoadingState } from './LoadingState';

type ReportSectionTab =
  | 'all'
  | 'daily'
  | 'patients'
  | 'attendance'
  | 'payments'
  | 'replacements'
  | 'deployment';

interface ReportsViewProps {
  onSelectPatient?: (patientId: string) => void;
}

const SECTION_TABS: { id: ReportSectionTab; label: string }[] = [
  { id: 'all', label: 'All Reports' },
  { id: 'daily', label: 'Daily Operations' },
  { id: 'patients', label: 'Patient Service' },
  { id: 'attendance', label: 'Worker Attendance' },
  { id: 'payments', label: 'Worker Payments' },
  { id: 'replacements', label: 'Replacements' },
  { id: 'deployment', label: 'Worker Deployment' },
];

export function ReportsView({ onSelectPatient }: ReportsViewProps) {
  const { data, todayISO, loadingCloud } = useCareFlow();
  const [filters, setFilters] = useState<ReportFilters>(() =>
    createDefaultReportFilters(todayISO)
  );
  const [activeSection, setActiveSection] = useState<ReportSectionTab>('all');

  const pastPeriods = useMemo(() => getAdjacentPeriods(todayISO, 5, 0), [todayISO]);

  const bundle = useMemo(
    () => computeReportsBundle(data, filters, todayISO),
    [data, filters, todayISO]
  );

  const hasActiveFilters = useMemo(() => {
    const def = createDefaultReportFilters(todayISO);
    return (
      filters.preset !== def.preset ||
      filters.patientId !== 'ALL' ||
      filters.workerId !== 'ALL' ||
      filters.shift !== 'ALL' ||
      filters.designation !== 'ALL' ||
      filters.status !== 'ALL' ||
      filters.dailyDate !== todayISO
    );
  }, [filters, todayISO]);

  const handleResetFilters = () => {
    setFilters(createDefaultReportFilters(todayISO));
  };

  const handlePresetChange = (nextPreset: string) => {
    setFilters((prev) => ({
      ...prev,
      preset: nextPreset,
      dailyDate: nextPreset === 'today' ? todayISO : prev.dailyDate,
    }));
  };

  const handleDownloadCsv = () => {
    const csv = buildReportsCsv(bundle);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CareFlow_Report_${bundle.range.startDate}_to_${bundle.range.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const showSection = (id: Exclude<ReportSectionTab, 'all'>) =>
    activeSection === 'all' || activeSection === id;

  // Derived table totals
  const patientTotals = useMemo(() => {
    return bundle.patientServices.reduce(
      (acc, r) => ({
        bill: acc.bill + r.totalBill,
        received: acc.received + r.amountReceived,
        outstanding: acc.outstanding + r.outstandingAmount,
        expense: acc.expense + r.totalExpense,
        profit: acc.profit + r.profit,
      }),
      { bill: 0, received: 0, outstanding: 0, expense: 0, profit: 0 }
    );
  }, [bundle.patientServices]);

  const workerAttendanceTotals = useMemo(() => {
    return bundle.workerAttendance.reduce(
      (acc, r) => ({
        present: acc.present + r.presentDays,
        absent: acc.absent + r.absentDays,
        replacement: acc.replacement + r.replacementDays,
        payableDays: acc.payableDays + r.payableDays,
        wage: acc.wage + r.finalWage,
      }),
      { present: 0, absent: 0, replacement: 0, payableDays: 0, wage: 0 }
    );
  }, [bundle.workerAttendance]);

  const workerPaymentTotals = useMemo(() => {
    return bundle.workerPayments.reduce((s, r) => s + r.finalPayable, 0);
  }, [bundle.workerPayments]);

  const replacementTotals = useMemo(() => {
    return bundle.replacements.reduce(
      (acc, r) => ({ days: acc.days + r.days, total: acc.total + r.totalPayment }),
      { days: 0, total: 0 }
    );
  }, [bundle.replacements]);

  if (loadingCloud) {
    return <LoadingState label="Loading operational and financial reports..." />;
  }

  return (
    <div className="space-y-6">
      {/* Report Filters Card */}
      <section
        aria-label="Report filters"
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#0F766E] shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Report Filters</h2>
              <p className="text-xs text-slate-500">
                Showing real records for <strong className="text-slate-700">{bundle.range.label}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filter Controls Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-[1.5fr_1.15fr_1.05fr_0.8fr_1fr_0.9fr] gap-2.5 sm:gap-3">
          <div className="col-span-2 lg:col-span-1">
            <label htmlFor="report-date-preset" className="block text-[11px] font-medium text-slate-600 mb-1">
              Date Range
            </label>
            <select
              id="report-date-preset"
              value={filters.preset}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
            >
              <option value="current_period">Current 15-day period</option>
              <option value="previous_period">Previous 15-day period</option>
              <option value="today">Today</option>
              <option value="current_month">Current month</option>
              <option value="custom">Custom date range</option>
              <optgroup label="Past Payment Periods">
                {pastPeriods.slice(2).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label htmlFor="report-patient-filter" className="block text-[11px] font-medium text-slate-600 mb-1">
              Patient
            </label>
            <select
              id="report-patient-filter"
              value={filters.patientId}
              onChange={(e) => setFilters((f) => ({ ...f, patientId: e.target.value }))}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
            >
              <option value="ALL">All patients</option>
              {data.patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-worker-filter" className="block text-[11px] font-medium text-slate-600 mb-1">
              Worker
            </label>
            <select
              id="report-worker-filter"
              value={filters.workerId}
              onChange={(e) => setFilters((f) => ({ ...f, workerId: e.target.value }))}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
            >
              <option value="ALL">All workers</option>
              {data.workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-shift-filter" className="block text-[11px] font-medium text-slate-600 mb-1">
              Shift
            </label>
            <select
              id="report-shift-filter"
              value={filters.shift}
              onChange={(e) =>
                setFilters((f) => ({ ...f, shift: e.target.value as 'ALL' | ShiftType }))
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
            >
              <option value="ALL">All shifts</option>
              <option value="Day">Day Shift</option>
              <option value="Night">Night Shift</option>
              <option value="24 Hours">24 Hours</option>
            </select>
          </div>

          <div>
            <label htmlFor="report-designation-filter" className="block text-[11px] font-medium text-slate-600 mb-1">
              Designation
            </label>
            <select
              id="report-designation-filter"
              value={filters.designation}
              onChange={(e) => setFilters((f) => ({ ...f, designation: e.target.value }))}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
            >
              <option value="ALL">All designations</option>
              {bundle.availableDesignations.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-status-filter" className="block text-[11px] font-medium text-slate-600 mb-1">
              Status
            </label>
            <select
              id="report-status-filter"
              value={filters.status}
              onChange={(e) =>
                setFilters((f) => ({ ...f, status: e.target.value as ReportStatusFilter }))
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
            >
              <option value="ALL">All statuses</option>
              <option value="Present">Present</option>
              <option value="Absent">Absent</option>
              <option value="Replacement">Replacement</option>
              <option value="Active">Active</option>
              <option value="Available">Available</option>
              <option value="Pending">Pending</option>
              <option value="Paid">Paid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Overdue">Overdue</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Inputs */}
        {filters.preset === 'custom' && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="report-custom-start" className="block text-[11px] font-medium text-slate-600 mb-1">
                From Date
              </label>
              <input
                id="report-custom-start"
                type="date"
                value={filters.customStartDate}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, customStartDate: e.target.value }))
                }
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 bg-white"
              />
            </div>
            <div>
              <label htmlFor="report-custom-end" className="block text-[11px] font-medium text-slate-600 mb-1">
                To Date
              </label>
              <input
                id="report-custom-end"
                type="date"
                value={filters.customEndDate}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, customEndDate: e.target.value }))
                }
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 bg-white"
              />
            </div>
          </div>
        )}
      </section>

      {/* Report Summary (8 KPI Cards: 4 Financial + 4 Operational) */}
      <section aria-label="Report summary" className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Total Patient Revenue</p>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatINR(bundle.summary.totalPatientRevenue)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">{bundle.range.label}</p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Worker Expenses</p>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatINR(bundle.summary.workerExpenses)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Regular assigned staff</p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Replacement Expenses</p>
            <p className="text-xl sm:text-2xl font-bold text-amber-800 font-mono tabular-nums mt-1">
              {formatINR(bundle.summary.replacementExpenses)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Temporary cover wages</p>
          </div>

          <div className="p-4 sm:p-5 bg-[#F0FDFA]/60">
            <p className="text-xs font-semibold text-[#0F766E]">Bureau Profit</p>
            <p
              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
                bundle.summary.bureauProfit >= 0 ? 'text-[#0F766E]' : 'text-rose-700'
              }`}
            >
              {formatINR(bundle.summary.bureauProfit)}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Revenue minus all wages
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Active Patients</p>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {bundle.summary.activePatients}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Currently under care</p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Active Workers</p>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {bundle.summary.activeWorkers}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Assigned today</p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Absent Today</p>
            <p
              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
                bundle.summary.absentToday > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {bundle.summary.absentToday}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">{formatDisplayDate(todayISO)}</p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Replacements Today</p>
            <p
              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
                bundle.summary.replacementsToday > 0 ? 'text-amber-800' : 'text-slate-900'
              }`}
            >
              {bundle.summary.replacementsToday}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Covering active shifts</p>
          </div>
        </div>
      </section>

      {/* Report Section Switcher */}
      <div
        role="tablist"
        aria-label="Report sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {SECTION_TABS.map((tab) => {
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSection(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                active
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. DAILY OPERATIONS REPORT */}
      {showSection('daily') && (
        <section
          aria-label="Daily Operations Report"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                1. Daily Operations Report
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Who is working where on {formatDisplayDate(bundle.dailyDate)} ({bundle.dailyOperations.length}{' '}
                {bundle.dailyOperations.length === 1 ? 'entry' : 'entries'})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <label htmlFor="daily-ops-date" className="text-xs text-slate-600">
                Date:
              </label>
              <input
                id="daily-ops-date"
                type="date"
                value={filters.dailyDate}
                onChange={(e) => setFilters((f) => ({ ...f, dailyDate: e.target.value }))}
                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white"
              />
            </div>
          </div>

          {bundle.dailyOperations.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No shift assignments match your current filters for {formatDisplayDate(bundle.dailyDate)}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 sm:px-5 font-medium whitespace-nowrap">Worker</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Patient</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Shift</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Billing Impact</th>
                    <th className="py-3 px-4 sm:px-5 font-medium text-right whitespace-nowrap">Worker Wage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bundle.dailyOperations.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 sm:px-5 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{row.workerName}</p>
                        <p className="text-xs text-slate-500">{row.designation}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {onSelectPatient ? (
                          <button
                            type="button"
                            onClick={() => onSelectPatient(row.patientId)}
                            className="font-medium text-slate-900 hover:text-[#0F766E] hover:underline cursor-pointer text-left"
                          >
                            {row.patientName}
                          </button>
                        ) : (
                          <span className="font-medium text-slate-900">{row.patientName}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {row.shift}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {row.status === 'Present' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <span className="w-2 h-2 rounded-full bg-emerald-600" />
                            Present
                          </span>
                        ) : row.status === 'Replacement' ? (
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                              <span className="w-2 h-2 rounded-full bg-amber-500" />
                              Replacement
                            </span>
                            {row.originalWorkerName && (
                              <p className="text-[11px] text-slate-500">
                                Covering for {row.originalWorkerName}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                              <span className="w-2 h-2 rounded-full bg-rose-600" />
                              Absent
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {row.hasReplacement
                                ? `Covered by ${row.replacementWorkerName}`
                                : 'No replacement'}
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {row.status === 'Absent' && row.hasReplacement ? (
                          <span className="text-slate-500">Billed via replacement</span>
                        ) : row.billable ? (
                          <span className="text-emerald-700 font-medium font-mono tabular-nums">
                            Billable ({formatINR(row.shiftBillingRate)})
                          </span>
                        ) : (
                          <span className="text-rose-700 font-medium">
                            Not billable (₹0)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={row.dailyWage === 0 ? 'text-slate-400' : 'font-semibold text-slate-900'}>
                          {formatINR(row.dailyWage)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 2. PATIENT SERVICE REPORT */}
      {showSection('patients') && (
        <section
          aria-label="Patient Service Report"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                2. Patient Service & Profitability Report
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Attendance-verified billable days, no-service days, receipts, expenses, and bureau profit ({bundle.range.label})
              </p>
            </div>
            <span className="text-xs text-slate-500">
              {bundle.patientServices.length} {bundle.patientServices.length === 1 ? 'patient' : 'patients'}
            </span>
          </div>

          {bundle.patientServices.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No patient service records found for the selected filters and date range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 sm:px-5 font-medium whitespace-nowrap">Patient & Duty</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Worker(s)</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Billable</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">No Service</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Repl.</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Rate/Day</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Total Bill</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Received</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Outstanding</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Worker Exp.</th>
                    <th className="py-3 px-4 sm:px-5 font-medium text-right whitespace-nowrap">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bundle.patientServices.map((row) => (
                    <tr key={row.patientId} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                        {onSelectPatient ? (
                          <button
                            type="button"
                            onClick={() => onSelectPatient(row.patientId)}
                            className="font-semibold text-slate-900 hover:text-[#0F766E] hover:underline cursor-pointer text-left"
                          >
                            {row.patientName}
                          </button>
                        ) : (
                          <p className="font-semibold text-slate-900">{row.patientName}</p>
                        )}
                        <p className="text-xs text-slate-500">
                          {dutyTypeLabel(row.dutyType)} ·{' '}
                          <span
                            className={
                              row.paymentStatus === 'Paid'
                                ? 'text-emerald-700 font-medium'
                                : row.paymentStatus === 'Overdue'
                                  ? 'text-rose-700 font-medium'
                                  : 'text-amber-800 font-medium'
                            }
                          >
                            {row.paymentStatus}
                          </span>
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 max-w-[200px]">
                        <p className="truncate" title={row.workersLabel}>
                          {row.workersLabel}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                        {row.serviceDays}d
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={row.noServiceDays > 0 ? 'text-rose-700 font-semibold' : 'text-slate-400'}>
                          {row.noServiceDays}d
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={row.replacementDays > 0 ? 'text-amber-800 font-semibold' : 'text-slate-400'}>
                          {row.replacementDays}d
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="text-slate-900">{formatINR(row.dailyRate)}</p>
                        {row.shiftRateLabel && (
                          <p className="text-[10px] text-slate-500">{row.shiftRateLabel}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(row.totalBill)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatINR(row.amountReceived)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={row.outstandingAmount > 0 ? 'text-rose-700 font-medium' : 'text-slate-400'}>
                          {formatINR(row.outstandingAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        <p>{formatINR(row.totalExpense)}</p>
                        {row.replacementExpense > 0 && (
                          <p className="text-[10px] text-amber-800">
                            incl. {formatINR(row.replacementExpense)} repl.
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        <span className={row.profit >= 0 ? 'text-[#0F766E]' : 'text-rose-700'}>
                          {formatINR(row.profit)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                    <td colSpan={6} className="py-3 px-4 sm:px-5">
                      Total ({bundle.patientServices.length} patients)
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatINR(patientTotals.bill)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatINR(patientTotals.received)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-rose-700 tabular-nums whitespace-nowrap">
                      {formatINR(patientTotals.outstanding)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatINR(patientTotals.expense)}
                    </td>
                    <td className="py-3 px-4 sm:px-5 text-right font-mono text-[#0F766E] tabular-nums whitespace-nowrap">
                      {formatINR(patientTotals.profit)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 3. WORKER ATTENDANCE REPORT */}
      {showSection('attendance') && (
        <section
          aria-label="Worker Attendance Report"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                3. Worker Attendance Report
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Present days, absent days with exact absent dates, replacement days, payable days, and earned wages
              </p>
            </div>
            <span className="text-xs text-slate-500">
              {bundle.workerAttendance.length} {bundle.workerAttendance.length === 1 ? 'record' : 'records'}
            </span>
          </div>

          {bundle.workerAttendance.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No worker attendance records match your filters for {bundle.range.label}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 sm:px-5 font-medium whitespace-nowrap">Worker</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Patient & Shift</th>
                    <th className="py-3 px-3 font-medium whitespace-nowrap">Period</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Present</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Absent</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Repl. Days</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Payable</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Daily Wage</th>
                    <th className="py-3 px-4 sm:px-5 font-medium text-right whitespace-nowrap">Final Wage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bundle.workerAttendance.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">
                          {row.workerName}
                          {row.isReplacement && (
                            <span className="ml-1.5 text-[11px] font-medium text-amber-800">
                              (Replacement)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{row.designation}</p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{row.patientName}</p>
                        <p className="text-xs text-slate-500">{row.shift} Shift</p>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {row.periodLabel}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                        {row.presentDays}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className={row.absentDays > 0 ? 'text-rose-700 font-semibold' : 'text-slate-400'}>
                          {row.absentDays}
                        </p>
                        {row.absentDates.length > 0 && (
                          <p className="text-[10px] text-rose-700 font-sans">
                            {row.absentDates.map(formatShortDate).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={row.replacementDays > 0 ? 'text-amber-800 font-semibold' : 'text-slate-400'}>
                          {row.replacementDays}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {row.payableDays}d
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {formatINR(row.dailyWage)}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(row.finalWage)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                    <td colSpan={3} className="py-3 px-4 sm:px-5">
                      Total ({bundle.workerAttendance.length} rows)
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums">
                      {workerAttendanceTotals.present}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-rose-700 tabular-nums">
                      {workerAttendanceTotals.absent}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-amber-800 tabular-nums">
                      {workerAttendanceTotals.replacement}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {workerAttendanceTotals.payableDays}d
                    </td>
                    <td className="py-3 px-3 text-right">—</td>
                    <td className="py-3 px-4 sm:px-5 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatINR(workerAttendanceTotals.wage)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 4. WORKER PAYMENT REPORT */}
      {showSection('payments') && (
        <section
          aria-label="Worker Payment Report"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                4. Worker Payment Report
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Individual wage payouts for regular workers and replacement workers ({bundle.range.label})
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
              Total: {formatINR(workerPaymentTotals)}
            </span>
          </div>

          {bundle.workerPayments.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No worker payment entries match your filters for {bundle.range.label}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 sm:px-5 font-medium whitespace-nowrap">Worker</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Patient</th>
                    <th className="py-3 px-3 font-medium whitespace-nowrap">Shift</th>
                    <th className="py-3 px-3 font-medium whitespace-nowrap">Period</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Present</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Absent</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Repl.</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Rate</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Final Payable</th>
                    <th className="py-3 px-4 sm:px-5 font-medium text-right whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bundle.workerPayments.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{row.workerName}</p>
                        <p className="text-xs text-slate-500">
                          {row.isReplacement ? 'Replacement' : 'Regular'} · {row.designation}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-900 whitespace-nowrap">
                        {row.patientName}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {row.shift}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {row.periodLabel}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                        {row.presentDays}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <span className={row.absentDays > 0 ? 'text-rose-700' : 'text-slate-400'}>
                          {row.absentDays}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <span className={row.replacementDays > 0 ? 'text-amber-800' : 'text-slate-400'}>
                          {row.replacementDays}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {formatINR(row.dailyWage)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(row.finalPayable)}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            row.status === 'Paid'
                              ? 'text-emerald-700'
                              : row.status === 'Mixed'
                                ? 'text-slate-700'
                                : 'text-amber-800'
                          }`}
                        >
                          {row.status}
                        </span>
                        {row.paidDate && row.status === 'Paid' && (
                          <p className="text-[10px] text-slate-500">{formatShortDate(row.paidDate)}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 5. REPLACEMENT REPORT */}
      {showSection('replacements') && (
        <section
          aria-label="Replacement Report"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                5. Replacement Report
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Temporary replacement coverage and separate replacement wage costs ({bundle.range.label})
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-amber-800 tabular-nums">
              {replacementTotals.days} {replacementTotals.days === 1 ? 'day' : 'days'} · {formatINR(replacementTotals.total)}
            </span>
          </div>

          {bundle.replacements.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No temporary replacements recorded in {bundle.range.label} for the current filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 sm:px-5 font-medium whitespace-nowrap">Original Worker</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Replacement Worker</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Patient & Shift</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Replacement Dates</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Days</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Daily Wage</th>
                    <th className="py-3 px-4 sm:px-5 font-medium text-right whitespace-nowrap">Total Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bundle.replacements.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 sm:px-5 font-medium text-slate-900 whitespace-nowrap">
                        {row.originalWorkerName}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{row.replacementWorkerName}</p>
                        <p className="text-xs text-slate-500">
                          {row.replacementWorkerDesignation} · {row.replacementWorkerPhone}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{row.patientName}</p>
                        <p className="text-xs text-slate-500">{row.shift} Shift</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {row.startDate === row.endDate
                          ? formatDisplayDate(row.startDate)
                          : `${formatShortDate(row.startDate)} – ${formatDisplayDate(row.endDate)}`}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-amber-800 tabular-nums whitespace-nowrap">
                        {row.days}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {formatINR(row.dailyWage)}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(row.totalPayment)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 6. WORKER DEPLOYMENT REPORT */}
      {showSection('deployment') && (
        <section
          aria-label="Worker Deployment Report"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                6. Worker Deployment Report
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Current staff roster, assigned patient contacts, addresses, shifts, and daily wages
              </p>
            </div>
            <span className="text-xs text-slate-500">
              {bundle.workerDeployments.length} {bundle.workerDeployments.length === 1 ? 'worker' : 'workers'}
            </span>
          </div>

          {bundle.workerDeployments.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No worker deployment entries match your current filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-4 sm:px-5 font-medium whitespace-nowrap">Worker & Phone</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Designation</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Current Patient & Phone</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Patient Address</th>
                    <th className="py-3 px-3 font-medium whitespace-nowrap">Shift</th>
                    <th className="py-3 px-3 font-medium whitespace-nowrap">Start Date</th>
                    <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Daily Wage</th>
                    <th className="py-3 px-4 sm:px-5 font-medium text-right whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bundle.workerDeployments.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{row.workerName}</p>
                        <p className="text-xs font-mono text-slate-500">{row.workerPhone}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {row.designation}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {row.patientId && onSelectPatient ? (
                          <button
                            type="button"
                            onClick={() => onSelectPatient(row.patientId!)}
                            className="font-medium text-slate-900 hover:text-[#0F766E] hover:underline cursor-pointer text-left"
                          >
                            {row.patientName}
                          </button>
                        ) : (
                          <p className="font-medium text-slate-700">{row.patientName}</p>
                        )}
                        <p className="text-xs font-mono text-slate-500">{row.patientPhone}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-[220px]">
                        <p className="truncate" title={row.patientAddress}>
                          {row.patientAddress}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {row.shift}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {row.assignmentStartDate ? formatDisplayDate(row.assignmentStartDate) : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {row.currentDailyWage > 0 ? formatINR(row.currentDailyWage) : '—'}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            row.status === 'Active'
                              ? 'text-emerald-700'
                              : row.status === 'Replacement'
                                ? 'text-amber-800'
                                : 'text-slate-500'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
