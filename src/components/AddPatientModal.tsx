import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Moon, Sun, Clock, X } from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import { formatINR } from '../lib/calculations';
import { validatePatientInput, validateWorkerInput } from '../lib/validation';
import {
  DESIGNATION_OPTIONS,
  type DutyType,
  type ShiftType,
} from '../types/careflow';

interface AddPatientModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (patientId: string) => void;
}

interface WorkerDraft {
  name: string;
  phone: string;
  designation: string;
  customDesignation: string;
  upiId: string;
  dailyWage: string;
}

function emptyWorkerDraft(): WorkerDraft {
  return {
    name: '',
    phone: '',
    designation: DESIGNATION_OPTIONS[0],
    customDesignation: '',
    upiId: '',
    dailyWage: '',
  };
}

export function AddPatientModal({ open, onClose, onCreated }: AddPatientModalProps) {
  const { addPatientWithWorkers, todayISO } = useCareFlow();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [dutyChoice, setDutyChoice] = useState<'day' | 'night' | '24h'>('day');
  const [coverage24h, setCoverage24h] = useState<'one' | 'two'>('two');

  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientAddress, setPatientAddress] = useState('');
  const [serviceStartDate, setServiceStartDate] = useState(todayISO);
  const [dailyRate, setDailyRate] = useState('');
  const [dayShiftRate, setDayShiftRate] = useState('');
  const [nightShiftRate, setNightShiftRate] = useState('');
  const [notes, setNotes] = useState('');

  const [primaryWorker, setPrimaryWorker] = useState<WorkerDraft>(emptyWorkerDraft);
  const [nightWorker, setNightWorker] = useState<WorkerDraft>({
    ...emptyWorkerDraft(),
    designation: 'Male Nurse',
  });

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resolvedDutyType: DutyType =
    dutyChoice === 'day'
      ? 'day'
      : dutyChoice === 'night'
        ? 'night'
        : coverage24h === 'one'
          ? '24h_one'
          : '24h_two';

  const isTwoWorkers = resolvedDutyType === '24h_two';

  const primaryShift: ShiftType =
    resolvedDutyType === 'day'
      ? 'Day'
      : resolvedDutyType === 'night'
        ? 'Night'
        : resolvedDutyType === '24h_one'
          ? '24 Hours'
          : 'Day';

  const totalWorkerWages = useMemo(() => {
    const w1 = Number(primaryWorker.dailyWage) || 0;
    const w2 = isTwoWorkers ? Number(nightWorker.dailyWage) || 0 : 0;
    return w1 + w2;
  }, [primaryWorker.dailyWage, nightWorker.dailyWage, isTwoWorkers]);

  const dayShiftRateNum = Number(dayShiftRate) || 0;
  const nightShiftRateNum = Number(nightShiftRate) || 0;
  const patientDailyRateNum = isTwoWorkers
    ? dayShiftRateNum + nightShiftRateNum
    : Number(dailyRate) || 0;
  const dailyProfit = patientDailyRateNum - totalWorkerWages;

  if (!open) return null;

  const resetAndClose = () => {
    setStep(1);
    setDutyChoice('day');
    setCoverage24h('two');
    setPatientName('');
    setPatientPhone('');
    setPatientAddress('');
    setServiceStartDate(todayISO);
    setDailyRate('');
    setDayShiftRate('');
    setNightShiftRate('');
    setNotes('');
    setPrimaryWorker(emptyWorkerDraft());
    setNightWorker({ ...emptyWorkerDraft(), designation: 'Male Nurse' });
    setError('');
    setSubmitting(false);
    onClose();
  };

  const handleNextFromStep2 = () => {
    const valErr = validatePatientInput({
      name: patientName,
      phone: patientPhone,
      address: patientAddress,
      dutyType: resolvedDutyType,
      serviceStartDate,
      dailyRate: patientDailyRateNum,
      dayShiftRate: dayShiftRateNum,
      nightShiftRate: nightShiftRateNum,
    });
    if (valErr) {
      setError(valErr);
      return;
    }
    setError('');
    setStep(3);
  };

  const validateWorker = (w: WorkerDraft, label: string): string | null => {
    const desig = w.designation === 'Other' ? w.customDesignation.trim() : w.designation;
    return validateWorkerInput(
      {
        name: w.name,
        phone: w.phone,
        designation: desig,
        dailyWage: Number(w.dailyWage),
        upiId: w.upiId,
      },
      label,
      true
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err1 = validateWorker(primaryWorker, isTwoWorkers ? 'Day worker' : 'worker');
    if (err1) {
      setError(err1);
      return;
    }
    if (isTwoWorkers) {
      const err2 = validateWorker(nightWorker, 'Night worker');
      if (err2) {
        setError(err2);
        return;
      }
    }

    setError('');
    setSubmitting(true);
    try {
      const workersPayload: {
        name: string;
        phone: string;
        designation: string;
        upiId?: string;
        shift: ShiftType;
        dailyWage: number;
        billingRate?: number;
      }[] = [
        {
          name: primaryWorker.name.trim(),
          phone: primaryWorker.phone.trim(),
          designation:
            primaryWorker.designation === 'Other'
              ? primaryWorker.customDesignation.trim()
              : primaryWorker.designation,
          upiId: primaryWorker.upiId.trim() || undefined,
          shift: primaryShift,
          dailyWage: Number(primaryWorker.dailyWage),
          billingRate: isTwoWorkers ? dayShiftRateNum : patientDailyRateNum,
        },
      ];

      if (isTwoWorkers) {
        workersPayload.push({
          name: nightWorker.name.trim(),
          phone: nightWorker.phone.trim(),
          designation:
            nightWorker.designation === 'Other'
              ? nightWorker.customDesignation.trim()
              : nightWorker.designation,
          upiId: nightWorker.upiId.trim() || undefined,
          shift: 'Night',
          dailyWage: Number(nightWorker.dailyWage),
          billingRate: nightShiftRateNum,
        });
      }

      const newId = await addPatientWithWorkers({
        dutyType: resolvedDutyType,
        name: patientName,
        phone: patientPhone,
        address: patientAddress,
        serviceStartDate,
        billingMethod: 'service_days',
        dailyRate: patientDailyRateNum,
        notes,
        workers: workersPayload,
      });

      resetAndClose();
      onCreated(newId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save patient.');
      setSubmitting(false);
    }
  };

  const renderWorkerForm = (
    title: string,
    draft: WorkerDraft,
    setDraft: React.Dispatch<React.SetStateAction<WorkerDraft>>,
    idPrefix: string
  ) => (
    <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40">
      <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-xs font-medium text-slate-700 mb-1">
            Worker Name
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="e.g., Priya Nair"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-phone`} className="block text-xs font-medium text-slate-700 mb-1">
            Worker Phone
          </label>
          <input
            id={`${idPrefix}-phone`}
            type="tel"
            required
            value={draft.phone}
            onChange={(e) => setDraft((prev) => ({ ...prev, phone: e.target.value }))}
            placeholder="98230 11223"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-desig`} className="block text-xs font-medium text-slate-700 mb-1">
            Designation
          </label>
          <select
            id={`${idPrefix}-desig`}
            value={draft.designation}
            onChange={(e) => setDraft((prev) => ({ ...prev, designation: e.target.value }))}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          >
            {DESIGNATION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-wage`} className="block text-xs font-medium text-slate-700 mb-1">
            Daily Wage Paid by Bureau (₹)
          </label>
          <input
            id={`${idPrefix}-wage`}
            type="number"
            min={1}
            required
            value={draft.dailyWage}
            onChange={(e) => setDraft((prev) => ({ ...prev, dailyWage: e.target.value }))}
            placeholder="e.g., 800"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
          />
        </div>
        {draft.designation === 'Other' && (
          <div className="sm:col-span-2">
            <label htmlFor={`${idPrefix}-custom-desig`} className="block text-xs font-medium text-slate-700 mb-1">
              Custom Designation
            </label>
            <input
              id={`${idPrefix}-custom-desig`}
              type="text"
              required
              value={draft.customDesignation}
              onChange={(e) => setDraft((prev) => ({ ...prev, customDesignation: e.target.value }))}
              placeholder="e.g., Physiotherapist Assistant"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
        )}
        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-upi`} className="block text-xs font-medium text-slate-700 mb-1">
            UPI ID (optional, for fast wage payments)
          </label>
          <input
            id={`${idPrefix}-upi`}
            type="text"
            value={draft.upiId}
            onChange={(e) => setDraft((prev) => ({ ...prev, upiId: e.target.value }))}
            placeholder="worker@upi"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-patient-title"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full my-auto overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="add-patient-title" className="text-lg font-bold text-slate-900">
              Add New Patient
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Step {step} of 3 ·{' '}
              {step === 1
                ? 'Select Duty Type'
                : step === 2
                  ? 'Patient & Billing Details'
                  : 'Assign Worker & Confirm Profit'}
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close Add Patient modal"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-slate-900">Select Duty Type</p>
                <div className="grid grid-cols-1 gap-3">
                  <button
                    type="button"
                    onClick={() => setDutyChoice('day')}
                    className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3.5 cursor-pointer ${
                      dutyChoice === 'day'
                        ? 'border-[#0F766E] bg-[#F0FDFA]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Sun className={`w-5 h-5 mt-0.5 shrink-0 ${dutyChoice === 'day' ? 'text-[#0F766E]' : 'text-slate-400'}`} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Day Shift</p>
                      <p className="text-xs text-slate-600 mt-0.5">One worker provides daytime service.</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDutyChoice('night')}
                    className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3.5 cursor-pointer ${
                      dutyChoice === 'night'
                        ? 'border-[#0F766E] bg-[#F0FDFA]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Moon className={`w-5 h-5 mt-0.5 shrink-0 ${dutyChoice === 'night' ? 'text-[#0F766E]' : 'text-slate-400'}`} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Night Shift</p>
                      <p className="text-xs text-slate-600 mt-0.5">One worker provides nighttime service.</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDutyChoice('24h')}
                    className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3.5 cursor-pointer ${
                      dutyChoice === '24h'
                        ? 'border-[#0F766E] bg-[#F0FDFA]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Clock className={`w-5 h-5 mt-0.5 shrink-0 ${dutyChoice === '24h' ? 'text-[#0F766E]' : 'text-slate-400'}`} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">24 Hours</p>
                      <p className="text-xs text-slate-600 mt-0.5">Continuous 24-hour home nursing or caretaker care.</p>
                    </div>
                  </button>
                </div>
              </div>

              {dutyChoice === '24h' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <p className="text-sm font-semibold text-slate-900">24-Hour Coverage</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setCoverage24h('one')}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        coverage24h === 'one'
                          ? 'border-[#0F766E] bg-[#F0FDFA]'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-sm font-semibold text-slate-900">One Worker</p>
                      <p className="text-xs text-slate-600 mt-1">
                        One worker provides the complete 24-hour service.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCoverage24h('two')}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        coverage24h === 'two'
                          ? 'border-[#0F766E] bg-[#F0FDFA]'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-sm font-semibold text-slate-900">Two Workers</p>
                      <p className="text-xs text-slate-600 mt-1">
                        One Day worker and one Night worker managed separately.
                      </p>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="add-pat-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Patient Name
                  </label>
                  <input
                    id="add-pat-name"
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="e.g., Mr. Mohan Kulkarni"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="add-pat-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Patient / Family Phone
                  </label>
                  <input
                    id="add-pat-phone"
                    type="tel"
                    required
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="98220 12345"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="add-pat-start" className="block text-xs font-medium text-slate-700 mb-1">
                    Service Start Date
                  </label>
                  <input
                    id="add-pat-start"
                    type="date"
                    required
                    value={serviceStartDate}
                    onChange={(e) => setServiceStartDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="add-pat-address" className="block text-xs font-medium text-slate-700 mb-1">
                    Patient Address
                  </label>
                  <input
                    id="add-pat-address"
                    type="text"
                    required
                    value={patientAddress}
                    onChange={(e) => setPatientAddress(e.target.value)}
                    placeholder="Flat / House no, Society, Locality, City"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                {isTwoWorkers ? (
                  <>
                    <div>
                      <label htmlFor="add-pat-day-rate" className="block text-xs font-medium text-slate-700 mb-1">
                        Day Shift Charge / Day (₹)
                      </label>
                      <input
                        id="add-pat-day-rate"
                        type="number"
                        min={1}
                        required
                        value={dayShiftRate}
                        onChange={(e) => setDayShiftRate(e.target.value)}
                        placeholder="e.g., 1000"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="add-pat-night-rate" className="block text-xs font-medium text-slate-700 mb-1">
                        Night Shift Charge / Day (₹)
                      </label>
                      <input
                        id="add-pat-night-rate"
                        type="number"
                        min={1}
                        required
                        value={nightShiftRate}
                        onChange={(e) => setNightShiftRate(e.target.value)}
                        placeholder="e.g., 1000"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-600">
                        Total 24-hour patient charge (billed per shift provided)
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(patientDailyRateNum)}/day
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label htmlFor="add-pat-rate" className="block text-xs font-medium text-slate-700 mb-1">
                      Amount Charged to Patient / Day (₹)
                    </label>
                    <input
                      id="add-pat-rate"
                      type="number"
                      min={1}
                      required
                      value={dailyRate}
                      onChange={(e) => setDailyRate(e.target.value)}
                      placeholder="e.g., 1200"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Patient is billed only on days when service is provided (worker present or replacement active).
                    </p>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label htmlFor="add-pat-notes" className="block text-xs font-medium text-slate-700 mb-1">
                    Notes (optional)
                  </label>
                  <textarea
                    id="add-pat-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Medical instructions, mobility needs, or family contact preferences"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {renderWorkerForm(
                isTwoWorkers
                  ? 'Day Worker'
                  : primaryShift === '24 Hours'
                    ? '24-Hour Worker'
                    : `${primaryShift} Worker`,
                primaryWorker,
                setPrimaryWorker,
                'w1'
              )}

              {isTwoWorkers &&
                renderWorkerForm('Night Worker', nightWorker, setNightWorker, 'w2')}

              {/* Live Bureau Profit Calculation */}
              <div className="rounded-xl border border-slate-200 bg-[#F0FDFA]/60 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#0F766E]">Automatic Daily Profit Calculation</p>
                {isTwoWorkers && (
                  <div className="space-y-1 pb-1.5 border-b border-teal-200/50 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span>Day shift ({formatINR(dayShiftRateNum)} − {formatINR(Number(primaryWorker.dailyWage) || 0)})</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatINR(dayShiftRateNum - (Number(primaryWorker.dailyWage) || 0))}/day
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Night shift ({formatINR(nightShiftRateNum)} − {formatINR(Number(nightWorker.dailyWage) || 0)})</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatINR(nightShiftRateNum - (Number(nightWorker.dailyWage) || 0))}/day
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Patient pays per day</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {formatINR(patientDailyRateNum)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">
                    Total worker wages per day ({isTwoWorkers ? '2 workers' : '1 worker'})
                  </span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    −{formatINR(totalWorkerWages)}
                  </span>
                </div>
                <div className="pt-2 border-t border-teal-200/70 flex items-center justify-between text-sm font-bold">
                  <span className="text-[#0F766E]">Bureau profit per day</span>
                  <span className={`font-mono tabular-nums ${dailyProfit >= 0 ? 'text-[#0F766E]' : 'text-rose-700'}`}>
                    {formatINR(dailyProfit)}/day
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep((s) => (s === 3 ? 2 : 1));
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            )}

            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] cursor-pointer"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                onClick={handleNextFromStep2}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] cursor-pointer"
              >
                Assign Worker{isTwoWorkers ? 's' : ''}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === 3 && (
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Saving...' : 'Save Patient & Assignment'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
