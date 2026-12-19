import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  Database,
  Plus,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  computeDashboardSummary,
  formatDisplayDate,
  formatINR,
  getPaymentReminderForDate,
} from '../lib/calculations';
import type { NavTab } from '../types/careflow';
import { LoadingState } from './LoadingState';

interface DashboardViewProps {
  onNavigate: (
    tab: NavTab,
    options?: { patientId?: string; paymentTab?: 'workers' | 'patients'; periodKey?: string }
  ) => void;
  onOpenAddPatient: () => void;
}

export function DashboardView({ onNavigate, onOpenAddPatient }: DashboardViewProps) {
  const { data, todayISO, isCloudSynced, loadingCloud, loadSampleDataToCloud } = useCareFlow();
  const [seeding, setSeeding] = React.useState(false);

  const summary = useMemo(() => computeDashboardSummary(data, todayISO), [data, todayISO]);
  const reminder = useMemo(() => getPaymentReminderForDate(todayISO), [todayISO]);

  if (loadingCloud) {
    return <LoadingState label="Loading bureau dashboard..." />;
  }

  // Empty cloud workspace onboarding
  if (isCloudSynced && data.patients.length === 0) {
    const handleSeed = async () => {
      if (seeding) return;
      setSeeding(true);
      try {
        await loadSampleDataToCloud();
      } catch {
        // Error banner is displayed globally by OfflineBanner
      } finally {
        setSeeding(false);
      }
    };

    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-5 mt-8">
        <div className="w-12 h-12 rounded-2xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center mx-auto">
          <Database className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-slate-900">Your private CareFlow bureau is ready</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Add your first patient to start tracking real daily attendance, worker wages, billing, and profit. If you want to practice first, you can optionally load sample data.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onOpenAddPatient}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Patient
          </button>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {seeding ? 'Loading Sample Data...' : 'Load Optional Sample Data'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Day-14 / Month-End Payment Reminder Banner (when active) */}
      {reminder && (
        <div className="bg-[#FFFBEB] border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-amber-950">{reminder.title}</h2>
              <p className="text-sm text-amber-900/80 mt-0.5">{reminder.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-900 text-white text-sm font-medium hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Payment Preparation
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Section 1: Today */}
      <section aria-labelledby="dashboard-today-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 id="dashboard-today-heading" className="text-base font-semibold text-slate-900">
              Today
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{formatDisplayDate(todayISO)}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            Manage attendance
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigate('patients')}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Active patients</p>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
              {summary.today.activePatients}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('workers')}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Active workers</p>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
              {summary.today.activeWorkers}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Workers present</p>
            <p className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums mt-2">
              {summary.today.workersPresentToday}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Workers absent</p>
            <p className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${summary.today.workersAbsentToday > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
              {summary.today.workersAbsentToday}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="col-span-2 sm:col-span-1 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Replacements working</p>
            <p className={`text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${summary.today.replacementsWorkingToday > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
              {summary.today.replacementsWorkingToday}
            </p>
          </button>
        </div>
      </section>

      {/* Section 2: Current Payment Period */}
      <section aria-labelledby="dashboard-period-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="dashboard-period-heading" className="text-base font-semibold text-slate-900">
              Current payment period
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {summary.currentPeriod.period.label} · {summary.currentPeriod.period.totalDays} days
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            Open payments
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5 sm:p-6">
              <p className="text-xs font-medium text-slate-500">Patient billing</p>
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
                {formatINR(summary.currentPeriod.patientBilling)}
              </p>
              <p className="text-xs text-slate-500 mt-1.5">Total billed to patients</p>
            </div>

            <div className="p-5 sm:p-6">
              <p className="text-xs font-medium text-slate-500">Worker wages</p>
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums mt-2">
                {formatINR(summary.currentPeriod.workerWages)}
              </p>
              <p className="text-xs text-slate-500 mt-1.5">Includes regular & replacement wages</p>
            </div>

            <div className="p-5 sm:p-6 bg-[#F0FDFA]/50">
              <p className="text-xs font-medium text-[#0F766E]">Bureau profit</p>
              <p className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums mt-2 ${summary.currentPeriod.bureauProfit >= 0 ? 'text-[#0F766E]' : 'text-rose-700'}`}>
                {formatINR(summary.currentPeriod.bureauProfit)}
              </p>
              <p className="text-xs text-slate-600 mt-1.5">Patient billing minus worker wages</p>
            </div>
          </div>

          <div className="border-t border-slate-200 bg-slate-50/70 px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Pending worker payments</p>
                <p className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                  {formatINR(summary.currentPeriod.pendingWorkerPayments)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments', { paymentTab: 'workers' })}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                Prepare Wages
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 sm:border-l sm:border-slate-200 sm:pl-6">
              <div>
                <p className="text-xs text-slate-500">Pending patient payments</p>
                <p className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                  {formatINR(summary.currentPeriod.pendingPatientPayments)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments', { paymentTab: 'patients' })}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                View Bills
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Attention */}
      <section aria-labelledby="dashboard-attention-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="dashboard-attention-heading" className="text-base font-semibold text-slate-900">
            Attention
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {summary.alerts.length} {summary.alerts.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {summary.alerts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center gap-3.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <p className="text-sm font-medium text-slate-900">Everything looks on track today</p>
              <p className="text-xs text-slate-500 mt-0.5">
                All active shifts are covered and no urgent payment reminders are pending.
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
            {summary.alerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {alert.severity === 'urgent' ? (
                    <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                  ) : alert.severity === 'warning' ? (
                    <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  ) : (
                    <Bell className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{alert.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{alert.detail}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(alert.targetTab, {
                      patientId: alert.patientId,
                      paymentTab:
                        alert.category === 'overdue' || alert.category === 'patient_bill'
                          ? 'patients'
                          : 'workers',
                      periodKey: alert.periodKey,
                    })
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                >
                  {alert.actionLabel}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
