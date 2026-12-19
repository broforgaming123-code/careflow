import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  IndianRupee,
  Lock,
  Phone,
  QrCode,
  UserPlus,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  addDaysISO,
  computePatientBillingsForPeriod,
  dutyTypeLabel,
  formatDisplayDate,
  formatINR,
  formatShortDate,
  getAdjacentPeriods,
  getAssignmentBillingRate,
  getPaymentPeriodForDate,
} from '../lib/calculations';
import {
  formatInvoiceDateDDMMYYYY,
  getActivePaymentAccounts,
  resolveInvoiceDisplayStatus,
} from '../lib/invoicing';
import {
  isValidISODate,
  validatePositiveAmount,
  validateWorkerInput,
} from '../lib/validation';
import { MonthlyAttendanceCalendar } from './MonthlyAttendanceCalendar';
import { LoadingState } from './LoadingState';
import {
  DESIGNATION_OPTIONS,
  type Assignment,
  type ComputedPatientBilling,
  type PatientStatus,
} from '../types/careflow';

interface PatientProfileViewProps {
  patientId: string;
  onBack: () => void;
  onOpenInvoice: (
    patientId: string,
    periodKey: string,
    options?: { invoiceId?: string; initialMode?: 'invoice' | 'pay' }
  ) => void;
  onOpenAbsenceModal: (params: {
    patientId: string;
    assignmentId: string;
    workerId: string;
    date: string;
  }) => void;
}

export function PatientProfileView({
  patientId,
  onBack,
  onOpenInvoice,
  onOpenAbsenceModal,
}: PatientProfileViewProps) {
  const {
    data,
    todayISO,
    loadingCloud,
    updatePatientStatus,
    schedulePatientRateChange,
    scheduleWorkerWageChange,
    handoverWorkerAssignment,
    markWorkerPresent,
    recordPatientPayment,
  } = useCareFlow();

  const patient = data.patients.find((p) => p.id === patientId);
  const periods = useMemo(() => getAdjacentPeriods(todayISO, 4, 1), [todayISO]);
  const defaultPeriod = useMemo(() => getPaymentPeriodForDate(todayISO), [todayISO]);
  const [selectedPeriodKey, setSelectedPeriodKey] = useState(defaultPeriod.key);

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [targetStatus, setTargetStatus] = useState<PatientStatus>('Completed');
  const [endDateInput, setEndDateInput] = useState(todayISO);

  const [showRateModal, setShowRateModal] = useState(false);
  const [newRateAmount, setNewRateAmount] = useState('');
  const [newDayShiftRate, setNewDayShiftRate] = useState('');
  const [newNightShiftRate, setNewNightShiftRate] = useState('');
  const [newRateEffective, setNewRateEffective] = useState(todayISO);

  const [wageModalAssignment, setWageModalAssignment] = useState<Assignment | null>(null);
  const [newWageAmount, setNewWageAmount] = useState('');
  const [newWageEffective, setNewWageEffective] = useState(todayISO);

  const [handoverAssignment, setHandoverAssignment] = useState<Assignment | null>(null);
  const [handoverEndDate, setHandoverEndDate] = useState(todayISO);
  const [handoverStartDate, setHandoverStartDate] = useState(addDaysISO(todayISO, 1));
  const [handoverName, setHandoverName] = useState('');
  const [handoverPhone, setHandoverPhone] = useState('');
  const [handoverDesignation, setHandoverDesignation] = useState<string>(DESIGNATION_OPTIONS[0]);
  const [handoverCustomDesig, setHandoverCustomDesig] = useState('');
  const [handoverWage, setHandoverWage] = useState('');
  const [handoverError, setHandoverError] = useState('');

  const [payModalBilling, setPayModalBilling] = useState<ComputedPatientBilling | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payModeInput, setPayModeInput] = useState('UPI');
  const [payAccountId, setPayAccountId] = useState('');
  const [payNotesInput, setPayNotesInput] = useState('');
  const [modalError, setModalError] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  const activePaymentAccounts = useMemo(
    () => getActivePaymentAccounts(data.settings),
    [data.settings]
  );

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.key === selectedPeriodKey) || defaultPeriod,
    [periods, selectedPeriodKey, defaultPeriod]
  );

  const workerMap = useMemo(() => new Map(data.workers.map((w) => [w.id, w])), [data.workers]);

  if (loadingCloud) {
    return <LoadingState label="Loading patient profile..." />;
  }

  if (!patient) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <p className="text-base font-semibold text-slate-900">Patient record not found</p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Back to Patients
        </button>
      </div>
    );
  }

  const patientAssignments = data.assignments.filter((a) => a.patientId === patient.id);
  const activeAssignments = patientAssignments.filter((a) => a.status === 'Active');
  const endedAssignments = patientAssignments.filter((a) => a.status === 'Ended');
  const patientReplacements = data.replacements
    .filter((r) => r.patientId === patient.id)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  const currentPeriodBilling = computePatientBillingsForPeriod(data, selectedPeriod, todayISO).find(
    (b) => b.patientId === patient.id
  );

  // Payment history across recent periods
  const paymentHistory = periods
    .map((per) =>
      computePatientBillingsForPeriod(data, per, todayISO).find((b) => b.patientId === patient.id)
    )
    .filter(Boolean) as ComputedPatientBilling[];

  // Permanent finalized invoices for this patient (newest first)
  const patientInvoices = data.invoices
    .filter((inv) => inv.patientId === patient.id)
    .slice()
    .sort((a, b) =>
      b.issuedDate.localeCompare(a.issuedDate) || b.invoiceNumber.localeCompare(a.invoiceNumber)
    );

  const handleConfirmStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingModal) return;
    if (targetStatus === 'Completed' && !isValidISODate(endDateInput)) {
      setModalError('Please choose a valid last service date.');
      return;
    }
    setModalError('');
    setSavingModal(true);
    try {
      await updatePatientStatus(
        patient.id,
        targetStatus,
        targetStatus === 'Completed' ? endDateInput : undefined
      );
      setShowStatusModal(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to update patient status.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingModal) return;
    if (!isValidISODate(newRateEffective)) {
      setModalError('Please choose a valid effective date.');
      return;
    }
    setModalError('');
    setSavingModal(true);
    try {
      if (patient.dutyType === '24h_two') {
        const dVal = Number(newDayShiftRate);
        const nVal = Number(newNightShiftRate);
        const dErr = validatePositiveAmount(dVal, 'Day shift rate');
        if (dErr) {
          setModalError(dErr);
          return;
        }
        const nErr = validatePositiveAmount(nVal, 'Night shift rate');
        if (nErr) {
          setModalError(nErr);
          return;
        }
        await schedulePatientRateChange(patient.id, newRateEffective, dVal + nVal, {
          Day: dVal,
          Night: nVal,
        });
      } else {
        const val = Number(newRateAmount);
        const err = validatePositiveAmount(val, 'Patient daily rate');
        if (err) {
          setModalError(err);
          return;
        }
        await schedulePatientRateChange(patient.id, newRateEffective, val);
      }
      setShowRateModal(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save new rate.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmWage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wageModalAssignment || savingModal) return;
    if (!isValidISODate(newWageEffective)) {
      setModalError('Please choose a valid effective date.');
      return;
    }
    const val = Number(newWageAmount);
    const err = validatePositiveAmount(val, 'Worker daily wage');
    if (err) {
      setModalError(err);
      return;
    }
    setModalError('');
    setSavingModal(true);
    try {
      await scheduleWorkerWageChange(wageModalAssignment.id, newWageEffective, val);
      setWageModalAssignment(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to update worker wage.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverAssignment || savingModal) return;
    const finalDesig =
      handoverDesignation === 'Other' ? handoverCustomDesig.trim() : handoverDesignation;
    if (!isValidISODate(handoverEndDate) || !isValidISODate(handoverStartDate)) {
      setHandoverError('Please select valid handover dates.');
      return;
    }
    const wErr = validateWorkerInput(
      {
        name: handoverName,
        phone: handoverPhone,
        designation: finalDesig,
        dailyWage: Number(handoverWage),
      },
      'New worker',
      true
    );
    if (wErr) {
      setHandoverError(wErr);
      return;
    }
    setHandoverError('');
    setSavingModal(true);
    try {
      await handoverWorkerAssignment({
        oldAssignmentId: handoverAssignment.id,
        endDate: handoverEndDate,
        newStartDate: handoverStartDate,
        name: handoverName,
        phone: handoverPhone,
        designation: finalDesig,
        dailyWage: Number(handoverWage),
      });
      setHandoverAssignment(null);
      setHandoverName('');
      setHandoverPhone('');
      setHandoverWage('');
    } catch (err) {
      setHandoverError(err instanceof Error ? err.message : 'Unable to save worker handover.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalBilling || savingModal) return;
    const amt = Number(payAmountInput);
    const amtErr = validatePositiveAmount(amt, 'Amount received', 10_000_000);
    if (amtErr) {
      setModalError(amtErr);
      return;
    }
    const chosenAcc =
      payModeInput === 'UPI'
        ? activePaymentAccounts.find((a) => a.id === payAccountId) || activePaymentAccounts[0]
        : undefined;
    setModalError('');
    setSavingModal(true);
    try {
      await recordPatientPayment(payModalBilling, {
        amountReceived: amt,
        paymentMode: payModeInput,
        paidDate: todayISO,
        receivingUpiId: chosenAcc?.upiId,
        receivingAccountName: chosenAcc?.displayName,
        notes: payNotesInput,
      });
      setPayModalBilling(null);
      setPayAmountInput('');
      setPayNotesInput('');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to record patient payment.');
    } finally {
      setSavingModal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar Back & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Patients
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNewRateAmount(String(patient.dailyRate));
              if (patient.dutyType === '24h_two') {
                const dayAsg = activeAssignments.find((a) => a.shift === 'Day');
                const nightAsg = activeAssignments.find((a) => a.shift === 'Night');
                const dRate = dayAsg
                  ? getAssignmentBillingRate(dayAsg, patient, 2, todayISO)
                  : Math.floor(patient.dailyRate / 2);
                const nRate = nightAsg
                  ? getAssignmentBillingRate(nightAsg, patient, 2, todayISO)
                  : patient.dailyRate - dRate;
                setNewDayShiftRate(String(dRate));
                setNewNightShiftRate(String(nRate));
              }
              setNewRateEffective(todayISO);
              setModalError('');
              setShowRateModal(true);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Change Daily Rate
          </button>
          <button
            type="button"
            onClick={() => {
              setTargetStatus(patient.status === 'Active' ? 'Completed' : 'Active');
              setEndDateInput(todayISO);
              setModalError('');
              setShowStatusModal(true);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Update Status ({patient.status})
          </button>
          <button
            type="button"
            onClick={() => onOpenInvoice(patient.id, selectedPeriod.key)}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Generate Invoice
          </button>
        </div>
      </div>

      {/* Patient Information & Current Billing Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{patient.name}</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                {dutyTypeLabel(patient.dutyType)} · {patient.status}
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                {formatINR(patient.dailyRate)}/day
              </p>
              {patient.dutyType === '24h_two' && activeAssignments.length > 0 ? (
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {activeAssignments
                    .slice()
                    .sort((a, b) => (a.shift === 'Day' ? -1 : 1))
                    .map(
                      (a) =>
                        `${a.shift} ${formatINR(getAssignmentBillingRate(a, patient, activeAssignments.length, todayISO))}`
                    )
                    .join(' · ')}
                </p>
              ) : (
                <p className="text-xs text-slate-500">Attendance-based billing</p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Phone</dt>
              <dd className="font-mono text-slate-900 mt-0.5 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {patient.phone}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Service Start Date</dt>
              <dd className="text-slate-900 mt-0.5">
                {formatDisplayDate(patient.serviceStartDate)}
                {patient.serviceEndDate && ` – ${formatDisplayDate(patient.serviceEndDate)}`}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Address</dt>
              <dd className="text-slate-900 mt-0.5">{patient.address}</dd>
            </div>
            {patient.notes && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Care Notes</dt>
                <dd className="text-slate-700 mt-0.5">{patient.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Selected Period Financial Summary */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Billing Summary</h3>
            <label htmlFor="profile-period-select" className="sr-only">
              Select billing period
            </label>
            <select
              id="profile-period-select"
              value={selectedPeriod.key}
              onChange={(e) => setSelectedPeriodKey(e.target.value)}
              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
            >
              {periods.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.shortLabel} ({p.year})
                </option>
              ))}
            </select>
          </div>

          {currentPeriodBilling ? (
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  Patient bill ({currentPeriodBilling.billedDays} service {currentPeriodBilling.billedDays === 1 ? 'day' : 'days'})
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatINR(currentPeriodBilling.totalBill)}
                </span>
              </div>
              {currentPeriodBilling.shiftBreakdown && currentPeriodBilling.shiftBreakdown.length > 1 && (
                <div className="pl-3 border-l border-slate-200 space-y-1 text-xs text-slate-500">
                  {currentPeriodBilling.shiftBreakdown.map((sb) => (
                    <div key={sb.shift} className="flex items-center justify-between gap-2">
                      <span>
                        {sb.shift}: {sb.serviceDays}d × {formatINR(sb.billingRate)}
                        {sb.noServiceDays > 0 ? ` (${sb.noServiceDays}d no service)` : ''}
                      </span>
                      <span className="font-mono tabular-nums">{formatINR(sb.totalBill)}</span>
                    </div>
                  ))}
                </div>
              )}
              {currentPeriodBilling.noServiceDays > 0 && (
                <div className="flex items-center justify-between text-xs text-rose-700">
                  <span>No-service days (not billed)</span>
                  <span className="font-mono tabular-nums">{currentPeriodBilling.noServiceDays} {currentPeriodBilling.noServiceDays === 1 ? 'day' : 'days'} · ₹0</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Regular worker cost</span>
                <span className="font-mono text-slate-700 tabular-nums">
                  −{formatINR(currentPeriodBilling.workerCost)}
                </span>
              </div>
              {currentPeriodBilling.replacementCost > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-amber-800">Replacement worker cost</span>
                  <span className="font-mono text-amber-800 tabular-nums">
                    −{formatINR(currentPeriodBilling.replacementCost)}
                  </span>
                </div>
              )}
              <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between">
                <span className="font-semibold text-[#0F766E]">Estimated bureau profit</span>
                <span className="font-mono text-base font-bold text-[#0F766E] tabular-nums">
                  {formatINR(currentPeriodBilling.profit)}
                </span>
              </div>
              <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Paid: <strong className="font-mono text-slate-900">{formatINR(currentPeriodBilling.paidAmount)}</strong> · Status:{' '}
                  <strong className={currentPeriodBilling.status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'}>
                    {currentPeriodBilling.status}
                  </strong>
                </span>
                {currentPeriodBilling.outstandingAmount > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInvoice(patient.id, selectedPeriod.key, { initialMode: 'pay' })
                      }
                      className="font-semibold text-[#6D28D9] hover:underline cursor-pointer"
                    >
                      Pay via UPI / QR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPayModalBilling(currentPeriodBilling);
                        setPayAmountInput(String(currentPeriodBilling.outstandingAmount));
                        setPayAccountId(activePaymentAccounts[0]?.id || '');
                        setModalError('');
                      }}
                      className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                    >
                      Record payment
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">No billable days in {selectedPeriod.label}.</p>
          )}
        </div>
      </div>

      {/* Current Workers & Historical Assignments */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Assigned Workers</h3>
          <span className="text-xs text-slate-500">
            {activeAssignments.length} active · {endedAssignments.length} previous
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {activeAssignments.map((asg) => {
            const w = workerMap.get(asg.workerId);
            return (
              <div
                key={asg.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {w?.name || 'Worker'} · {asg.shift} Shift
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {w?.designation} · {w?.phone} · Started {formatDisplayDate(asg.startDate)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums mr-1">
                    {formatINR(asg.dailyWage)}/day
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setWageModalAssignment(asg);
                      setNewWageAmount(String(asg.dailyWage));
                      setNewWageEffective(todayISO);
                      setModalError('');
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    Update Wage
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHandoverAssignment(asg);
                      setHandoverEndDate(todayISO);
                      setHandoverStartDate(addDaysISO(todayISO, 1));
                      setHandoverWage(String(asg.dailyWage));
                      setHandoverError('');
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Change Worker
                  </button>
                </div>
              </div>
            );
          })}

          {endedAssignments.map((asg) => {
            const w = workerMap.get(asg.workerId);
            return (
              <div
                key={asg.id}
                className="p-4 sm:px-6 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-medium text-slate-700">
                    {w?.name || 'Worker'} · {asg.shift} Shift (Previous assignment)
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDisplayDate(asg.startDate)} – {asg.endDate ? formatDisplayDate(asg.endDate) : 'Ended'}
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  {formatINR(asg.dailyWage)}/day
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Monthly Attendance Calendar */}
      <MonthlyAttendanceCalendar
        patient={patient}
        assignments={patientAssignments}
        workerMap={workerMap}
        attendanceExceptions={data.attendanceExceptions}
        replacements={data.replacements}
        todayISO={todayISO}
        onMarkPresent={markWorkerPresent}
        onOpenAbsenceModal={onOpenAbsenceModal}
      />

      {/* Permanent Invoice History for this Patient */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Invoice History</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Finalized invoices are permanent and preserve original rates, service days, and bureau info.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono">
            {patientInvoices.length} {patientInvoices.length === 1 ? 'invoice' : 'invoices'}
          </span>
        </div>
        {patientInvoices.length === 0 ? (
          <div className="p-5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              No finalized invoices generated yet for {patient.name}.
            </p>
            <button
              type="button"
              onClick={() => onOpenInvoice(patient.id, selectedPeriod.key)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Generate Invoice ({selectedPeriod.shortLabel})
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 sm:px-6 font-medium">Invoice #</th>
                  <th className="py-3 px-4 font-medium">Bill Date</th>
                  <th className="py-3 px-4 font-medium">Duty Period</th>
                  <th className="py-3 px-4 font-medium text-right">Billable Days</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 sm:px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {patientInvoices.map((inv) => {
                  const invStatus = resolveInvoiceDisplayStatus(inv);
                  const balanceDue = Math.max(0, inv.totalAmount - (inv.paidAmount || 0));
                  const statusTone =
                    invStatus === 'Paid'
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : invStatus === 'Partially Paid'
                        ? 'text-amber-800 bg-amber-50 border-amber-200'
                        : 'text-purple-800 bg-purple-50 border-purple-200';
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 sm:px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3 text-slate-400" />#{inv.invoiceNumber}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatInvoiceDateDDMMYYYY(inv.issuedDate)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {inv.dutyStart && inv.dutyEnd
                          ? `${formatInvoiceDateDDMMYYYY(inv.dutyStart)} – ${formatInvoiceDateDDMMYYYY(inv.dutyEnd)}`
                          : inv.periodLabel}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums">
                        {inv.totalDays}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(inv.totalAmount)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusTone}`}
                        >
                          {invStatus}
                        </span>
                        {inv.receivingUpiId && (
                          <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                            {inv.receivingUpiId}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 sm:px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenInvoice(inv.patientId, inv.periodKey, {
                                invoiceId: inv.id,
                                initialMode: 'invoice',
                              })
                            }
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            View / PDF
                          </button>
                          {balanceDue > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenInvoice(inv.patientId, inv.periodKey, {
                                  invoiceId: inv.id,
                                  initialMode: 'pay',
                                })
                              }
                              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
                            >
                              <QrCode className="w-3 h-3" />
                              Pay Invoice
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Replacements & Payment History Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Replacement History</h3>
          </div>
          {patientReplacements.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No replacement workers recorded for this patient.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {patientReplacements.map((rep) => {
                const orig = workerMap.get(rep.originalWorkerId);
                return (
                  <div key={rep.id} className="p-4 sm:px-5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {rep.replacementWorkerName} ({rep.shift})
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Covered for {orig?.name || 'Regular worker'} · {formatShortDate(rep.startDate)} – {formatShortDate(rep.endDate)} ({rep.days} {rep.days === 1 ? 'day' : 'days'})
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-sm font-semibold text-slate-900">
                        {formatINR(rep.days * rep.dailyWage)}
                      </p>
                      <p className="text-xs text-slate-500">{formatINR(rep.dailyWage)}/day</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Patient Billing &amp; Payment History</h3>
          </div>
          {paymentHistory.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No billing periods yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {paymentHistory.map((bill) => {
                const linkedInv = data.invoices.find(
                  (i) => i.patientId === patient.id && i.periodKey === bill.periodKey
                );
                return (
                  <div key={bill.periodKey} className="p-4 sm:px-5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {bill.periodLabel}
                        {linkedInv ? (
                          <span className="ml-2 text-xs font-mono text-[#6D28D9]">
                            #{linkedInv.invoiceNumber}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {bill.billedDays} days · Paid {formatINR(bill.paidAmount)} ·{' '}
                        <span className={bill.status === 'Paid' ? 'text-emerald-700 font-medium' : bill.status === 'Overdue' ? 'text-rose-700 font-medium' : 'text-amber-700 font-medium'}>
                          {bill.status}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatINR(linkedInv ? linkedInv.totalAmount : bill.totalBill)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenInvoice(patient.id, bill.periodKey, {
                            invoiceId: linkedInv?.id,
                          })
                        }
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {linkedInv ? 'View' : 'Invoice'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Status Confirmation Modal */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmStatus} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Update Patient Status</h3>
            <p className="text-xs text-slate-600">
              Historical attendance, wages, and invoices are always preserved when a patient becomes inactive or completed.
            </p>
            {modalError && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {modalError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label htmlFor="status-select" className="block text-xs font-medium text-slate-700 mb-1">
                  New Status
                </label>
                <select
                  id="status-select"
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as PatientStatus)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  <option value="Active">Active</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed (End Service)</option>
                </select>
              </div>
              {targetStatus === 'Completed' && (
                <div>
                  <label htmlFor="service-end-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Last Service Date
                  </label>
                  <input
                    id="service-end-date"
                    type="date"
                    required
                    value={endDateInput}
                    onChange={(e) => setEndDateInput(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {savingModal ? 'Saving...' : 'Confirm Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Future Daily Rate Modal */}
      {showRateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmRate} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Change Patient Daily Rate</h3>
            <p className="text-xs text-slate-600">
              Previous billing periods will keep their original rate. The new rate applies only from the effective date onward.
            </p>
            {modalError && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {modalError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label htmlFor="new-rate-effective" className="block text-xs font-medium text-slate-700 mb-1">
                  Effective From
                </label>
                <input
                  id="new-rate-effective"
                  type="date"
                  required
                  value={newRateEffective}
                  onChange={(e) => setNewRateEffective(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              {patient.dutyType === '24h_two' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="new-day-rate" className="block text-xs font-medium text-slate-700 mb-1">
                      Day Shift Rate (₹/day)
                    </label>
                    <input
                      id="new-day-rate"
                      type="number"
                      min={1}
                      required
                      value={newDayShiftRate}
                      onChange={(e) => setNewDayShiftRate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-night-rate" className="block text-xs font-medium text-slate-700 mb-1">
                      Night Shift Rate (₹/day)
                    </label>
                    <input
                      id="new-night-rate"
                      type="number"
                      min={1}
                      required
                      value={newNightShiftRate}
                      onChange={(e) => setNewNightShiftRate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <p className="col-span-2 text-xs text-slate-600">
                    Total 24-hour charge:{' '}
                    <strong className="font-mono text-slate-900">
                      {formatINR((Number(newDayShiftRate) || 0) + (Number(newNightShiftRate) || 0))}/day
                    </strong>
                  </p>
                </div>
              ) : (
                <div>
                  <label htmlFor="new-rate-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    New Patient Rate per Day (₹)
                  </label>
                  <input
                    id="new-rate-amount"
                    type="number"
                    min={1}
                    required
                    value={newRateAmount}
                    onChange={(e) => setNewRateAmount(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRateModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {savingModal ? 'Saving...' : 'Save New Rate'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Future Worker Wage Modal */}
      {wageModalAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmWage} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Update Worker Daily Wage</h3>
            <p className="text-xs text-slate-600">
              Older payment periods remain calculated at the previous wage rate.
            </p>
            {modalError && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {modalError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label htmlFor="wage-eff-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Effective From
                </label>
                <input
                  id="wage-eff-date"
                  type="date"
                  required
                  value={newWageEffective}
                  onChange={(e) => setNewWageEffective(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label htmlFor="wage-new-amt" className="block text-xs font-medium text-slate-700 mb-1">
                  New Daily Wage (₹)
                </label>
                <input
                  id="wage-new-amt"
                  type="number"
                  min={1}
                  required
                  value={newWageAmount}
                  onChange={(e) => setNewWageAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWageModalAssignment(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {savingModal ? 'Saving...' : 'Save Wage Change'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Permanent Worker Handover Modal (Preserves History) */}
      {handoverAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleConfirmHandover} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Change Assigned Worker ({handoverAssignment.shift})</h3>
            <p className="text-xs text-slate-600">
              The previous worker&apos;s assignment record will be closed on their last day and kept permanently in history.
            </p>
            {handoverError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {handoverError}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ho-end" className="block text-xs font-medium text-slate-700 mb-1">
                  Previous Worker Last Day
                </label>
                <input
                  id="ho-end"
                  type="date"
                  required
                  value={handoverEndDate}
                  onChange={(e) => setHandoverEndDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ho-start" className="block text-xs font-medium text-slate-700 mb-1">
                  New Worker Start Date
                </label>
                <input
                  id="ho-start"
                  type="date"
                  required
                  value={handoverStartDate}
                  onChange={(e) => setHandoverStartDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ho-name" className="block text-xs font-medium text-slate-700 mb-1">
                New Worker Name
              </label>
              <input
                id="ho-name"
                type="text"
                required
                value={handoverName}
                onChange={(e) => setHandoverName(e.target.value)}
                placeholder="e.g., Asha Kulkarni"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ho-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                id="ho-phone"
                type="tel"
                required
                value={handoverPhone}
                onChange={(e) => setHandoverPhone(e.target.value)}
                placeholder="98230 12345"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ho-desig" className="block text-xs font-medium text-slate-700 mb-1">
                  Designation
                </label>
                <select
                  id="ho-desig"
                  value={handoverDesignation}
                  onChange={(e) => setHandoverDesignation(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  {DESIGNATION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ho-wage" className="block text-xs font-medium text-slate-700 mb-1">
                  Daily Wage (₹)
                </label>
                <input
                  id="ho-wage"
                  type="number"
                  min={1}
                  required
                  value={handoverWage}
                  onChange={(e) => setHandoverWage(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>
            {handoverDesignation === 'Other' && (
              <div>
                <label htmlFor="ho-custom-desig" className="block text-xs font-medium text-slate-700 mb-1">
                  Custom Designation
                </label>
                <input
                  id="ho-custom-desig"
                  type="text"
                  required
                  value={handoverCustomDesig}
                  onChange={(e) => setHandoverCustomDesig(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHandoverAssignment(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {savingModal ? 'Saving...' : 'Save Handover'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Patient Payment Modal */}
      {payModalBilling && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmPayment} className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Record Patient Payment</h3>
            <p className="text-xs text-slate-600">
              {payModalBilling.patientName} · {payModalBilling.periodLabel} · Outstanding{' '}
              <strong className="font-mono text-slate-900">{formatINR(payModalBilling.outstandingAmount)}</strong>
            </p>
            {modalError && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {modalError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label htmlFor="pat-pay-amt" className="block text-xs font-medium text-slate-700 mb-1">
                  Amount Received (₹)
                </label>
                <input
                  id="pat-pay-amt"
                  type="number"
                  min={1}
                  required
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="pat-pay-mode" className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Mode
                </label>
                <select
                  id="pat-pay-mode"
                  value={payModeInput}
                  onChange={(e) => setPayModeInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              {payModeInput === 'UPI' && activePaymentAccounts.length > 0 && (
                <div>
                  <label htmlFor="pat-pay-upi-acc" className="block text-xs font-medium text-slate-700 mb-1">
                    Receiving Bureau UPI Account
                  </label>
                  <select
                    id="pat-pay-upi-acc"
                    value={payAccountId || activePaymentAccounts[0]?.id || ''}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {activePaymentAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.displayName} — {acc.upiId} ({acc.bankName})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="pat-pay-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <input
                  id="pat-pay-notes"
                  type="text"
                  value={payNotesInput}
                  onChange={(e) => setPayNotesInput(e.target.value)}
                  placeholder="Reference number or remark"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalBilling(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {savingModal ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
