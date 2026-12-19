import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  IndianRupee,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  buildUpiPaymentUrl,
  computePatientBillingsForPeriod,
  computeWorkerPayablesForPeriod,
  dutyTypeLabel,
  formatDisplayDate,
  formatINR,
  getAdjacentPeriods,
  getPaymentPeriodForDate,
} from '../lib/calculations';
import { getActivePaymentAccounts } from '../lib/invoicing';
import { validatePositiveAmount } from '../lib/validation';
import { LoadingState } from './LoadingState';
import type { ComputedPatientBilling, ComputedWorkerPayable } from '../types/careflow';

interface PaymentsViewProps {
  onOpenInvoice: (
    patientId: string,
    periodKey: string,
    options?: { invoiceId?: string; initialMode?: 'invoice' | 'pay' }
  ) => void;
  initialSubTab?: 'workers' | 'patients';
  initialPeriodKey?: string;
}

export function PaymentsView({
  onOpenInvoice,
  initialSubTab,
  initialPeriodKey,
}: PaymentsViewProps) {
  const {
    data,
    todayISO,
    loadingCloud,
    markWorkerPaymentPaid,
    recordPatientPayment,
  } = useCareFlow();

  const periods = useMemo(() => getAdjacentPeriods(todayISO, 5, 1), [todayISO]);
  const defaultPeriod = useMemo(() => getPaymentPeriodForDate(todayISO), [todayISO]);

  const [selectedPeriodKey, setSelectedPeriodKey] = useState(initialPeriodKey || defaultPeriod.key);
  const [subTab, setSubTab] = useState<'workers' | 'patients'>(initialSubTab || 'workers');

  React.useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  React.useEffect(() => {
    if (initialPeriodKey) setSelectedPeriodKey(initialPeriodKey);
  }, [initialPeriodKey]);

  // Worker UPI / Payment Confirmation Modal
  const [payingWorker, setPayingWorker] = useState<ComputedWorkerPayable | null>(null);
  const [payMethod, setPayMethod] = useState('UPI');
  const [upiRef, setUpiRef] = useState('');
  const [paidDate, setPaidDate] = useState(todayISO);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payError, setPayError] = useState('');

  // Patient Payment Recording Modal
  const [collectingBill, setCollectingBill] = useState<ComputedPatientBilling | null>(null);
  const [receiveAmount, setReceiveAmount] = useState('');
  const [receiveMode, setReceiveMode] = useState('UPI');
  const [receiveAccountId, setReceiveAccountId] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');
  const [savingBill, setSavingBill] = useState(false);
  const [billError, setBillError] = useState('');

  const activePaymentAccounts = useMemo(
    () => getActivePaymentAccounts(data.settings),
    [data.settings]
  );

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.key === selectedPeriodKey) || defaultPeriod,
    [periods, selectedPeriodKey, defaultPeriod]
  );

  const patientMap = useMemo(() => new Map(data.patients.map((p) => [p.id, p])), [data.patients]);

  const workerPayables = useMemo(
    () => computeWorkerPayablesForPeriod(data, selectedPeriod),
    [data, selectedPeriod]
  );

  const patientBillings = useMemo(
    () => computePatientBillingsForPeriod(data, selectedPeriod, todayISO),
    [data, selectedPeriod, todayISO]
  );

  // Group worker payables by patient (Section 19: show each worker separately under their patient)
  const groupedWorkerPayables = useMemo(() => {
    const groups = new Map<
      string,
      {
        patientId: string;
        patientName: string;
        dutyLabel: string;
        items: ComputedWorkerPayable[];
        totalPayable: number;
      }
    >();

    for (const item of workerPayables) {
      const existing = groups.get(item.patientId);
      if (existing) {
        existing.items.push(item);
        existing.totalPayable += item.payableAmount;
      } else {
        const pat = patientMap.get(item.patientId);
        groups.set(item.patientId, {
          patientId: item.patientId,
          patientName: item.patientName,
          dutyLabel: pat ? dutyTypeLabel(pat.dutyType) : '',
          items: [item],
          totalPayable: item.payableAmount,
        });
      }
    }

    return Array.from(groups.values());
  }, [workerPayables, patientMap]);

  const workerTotals = useMemo(() => {
    const total = workerPayables.reduce((s, w) => s + w.payableAmount, 0);
    const paid = workerPayables.filter((w) => w.status === 'Paid').reduce((s, w) => s + w.payableAmount, 0);
    return { total, paid, pending: total - paid };
  }, [workerPayables]);

  const patientTotals = useMemo(() => {
    const total = patientBillings.reduce((s, b) => s + b.totalBill, 0);
    const received = patientBillings.reduce((s, b) => s + b.paidAmount, 0);
    return { total, received, outstanding: total - received };
  }, [patientBillings]);

  const handleConfirmWorkerPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingWorker || savingPay) return;
    setPayError('');
    setSavingPay(true);
    try {
      await markWorkerPaymentPaid(payingWorker, {
        paymentMethod: payMethod,
        upiRef,
        paidDate,
      });
      setPayingWorker(null);
      setUpiRef('');
    } catch (err) {
      setPayError(
        err instanceof Error
          ? err.message
          : 'Unable to save payment. Please check your internet connection and try again.'
      );
    } finally {
      setSavingPay(false);
    }
  };

  const handleConfirmPatientPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingBill || savingBill) return;
    const amt = Number(receiveAmount);
    const amtErr = validatePositiveAmount(amt, 'Amount received', 10_000_000);
    if (amtErr) {
      setBillError(amtErr);
      return;
    }
    const chosenAcc =
      receiveMode === 'UPI'
        ? activePaymentAccounts.find((a) => a.id === receiveAccountId) || activePaymentAccounts[0]
        : undefined;
    setBillError('');
    setSavingBill(true);
    try {
      await recordPatientPayment(collectingBill, {
        amountReceived: amt,
        paymentMode: receiveMode,
        paidDate: todayISO,
        receivingUpiId: chosenAcc?.upiId,
        receivingAccountName: chosenAcc?.displayName,
        notes: receiveNotes,
      });
      setCollectingBill(null);
      setReceiveAmount('');
      setReceiveNotes('');
    } catch (err) {
      setBillError(
        err instanceof Error
          ? err.message
          : 'Unable to record patient payment. Please check your internet connection and try again.'
      );
    } finally {
      setSavingBill(false);
    }
  };

  const handleCopyUpi = async (upi: string) => {
    try {
      await navigator.clipboard.writeText(upi);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  if (loadingCloud) {
    return <LoadingState label="Loading payments and billing..." />;
  }

  return (
    <div className="space-y-6">
      {/* Top Controls: Period Selector + Separate Worker/Patient Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Payment views"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'workers'}
            onClick={() => setSubTab('workers')}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'workers'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Worker Payments
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'patients'}
            onClick={() => setSubTab('patients')}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'patients'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Patient Billing & Receipts
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="payments-period-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Payment period:
          </label>
          <select
            id="payments-period-select"
            value={selectedPeriod.key}
            onChange={(e) => setSelectedPeriodKey(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900"
          >
            {periods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label} ({p.totalDays} days)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sub-tab 1: Worker Payments */}
      {subTab === 'workers' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Total worker wages ({selectedPeriod.shortLabel})</p>
              <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                {formatINR(workerTotals.total)}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Paid so far</p>
              <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
                {formatINR(workerTotals.paid)}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Pending disbursement</p>
              <p className="text-2xl font-bold text-amber-800 font-mono tabular-nums mt-1">
                {formatINR(workerTotals.pending)}
              </p>
            </div>
          </div>

          {groupedWorkerPayables.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No worker wage entries for {selectedPeriod.label}.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedWorkerPayables.map((group) => (
                <section
                  key={group.patientId}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
                >
                  <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">{group.patientName}</h2>
                      <p className="text-xs text-slate-500">
                        {group.dutyLabel} · {selectedPeriod.label}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Total worker payments</p>
                      <p className="text-base font-bold text-slate-900 font-mono tabular-nums">
                        {formatINR(group.totalPayable)}
                      </p>
                    </div>
                  </div>

                  {/* Each worker displayed separately with individual PAY button */}
                  <div className="divide-y divide-slate-200">
                    {group.items.map((item) => (
                      <div
                        key={item.key}
                        className="p-5 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h3 className="text-base font-semibold text-slate-900">{item.workerName}</h3>
                            <span className="text-xs font-medium text-slate-500">
                              · {item.isReplacement ? `Replacement (${item.shift})` : `${item.shift} Worker`}
                            </span>
                            <span className="text-xs text-slate-500">· {item.workerDesignation}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                            <span>
                              Daily wage: <strong className="font-mono text-slate-900">{formatINR(item.dailyWage)}</strong>
                            </span>
                            <span>
                              Present: <strong className="font-mono text-emerald-700">{item.presentDays} days</strong>
                            </span>
                            {!item.isReplacement && (
                              <span>
                                Absent: <strong className={`font-mono ${item.absentDays > 0 ? 'text-rose-700' : 'text-slate-900'}`}>{item.absentDays} days</strong>
                              </span>
                            )}
                            {!item.isReplacement && item.replacementDaysCovered > 0 && (
                              <span className="text-amber-800">
                                Replacement covered: <strong className="font-mono">{item.replacementDaysCovered} {item.replacementDaysCovered === 1 ? 'day' : 'days'}</strong>
                              </span>
                            )}
                            {item.isReplacement && (
                              <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                                <RefreshCw className="w-3 h-3" />
                                Replacement days: <strong className="font-mono">{item.presentDays}</strong>
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                            <span>Gross: {formatINR(item.grossAmount)}</span>
                            {item.deductionAmount > 0 && (
                              <span className="text-rose-700">Absence deduction: −{formatINR(item.deductionAmount)}</span>
                            )}
                            {item.status === 'Paid' && item.paidDate && (
                              <span className="text-emerald-700 font-sans">
                                Paid on {formatDisplayDate(item.paidDate)} via {item.paymentMethod || 'UPI'}
                                {item.upiRef ? ` (${item.upiRef})` : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-4 shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                          <div className="md:text-right">
                            <p className="text-xs text-slate-500">Final payable</p>
                            <p className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                              {formatINR(item.payableAmount)}
                            </p>
                          </div>

                          {item.status === 'Paid' ? (
                            <span className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold whitespace-nowrap">
                              <CheckCircle2 className="w-4 h-4" />
                              Paid
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingWorker(item);
                                setPayMethod('UPI');
                                setUpiRef('');
                                setPaidDate(todayISO);
                                setCopiedUpi(false);
                                setPayError('');
                              }}
                              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              PAY {formatINR(item.payableAmount)}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Patient Billing & Payments */}
      {subTab === 'patients' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Total billed ({selectedPeriod.shortLabel})</p>
              <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                {formatINR(patientTotals.total)}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Amount received</p>
              <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
                {formatINR(patientTotals.received)}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Outstanding from patients</p>
              <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${patientTotals.outstanding > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                {formatINR(patientTotals.outstanding)}
              </p>
            </div>
          </div>

          {patientBillings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No patient bills generated for {selectedPeriod.label}.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
              {patientBillings.map((bill) => {
                const existingInv = data.invoices.find(
                  (inv) => inv.patientId === bill.patientId && inv.periodKey === bill.periodKey
                );
                const statusColor =
                  bill.status === 'Paid'
                    ? 'text-emerald-700'
                    : bill.status === 'Overdue'
                      ? 'text-rose-700'
                      : 'text-amber-800';

                return (
                  <div
                    key={bill.patientId}
                    className="p-5 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <h3 className="text-base font-semibold text-slate-900">{bill.patientName}</h3>
                        <span className={`text-xs font-semibold ${statusColor}`}>· {bill.status}</span>
                        {existingInv && (
                          <span className="text-xs font-mono font-semibold text-[#6D28D9]">
                            · Invoice #{existingInv.invoiceNumber}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {bill.billedDays} service {bill.billedDays === 1 ? 'day' : 'days'} ×{' '}
                        <span className="font-mono">{formatINR(bill.dailyRate)}/day</span>
                        {bill.noServiceDays > 0 && (
                          <span className="text-rose-700 font-medium">
                            {' '}· {bill.noServiceDays} no-service {bill.noServiceDays === 1 ? 'day' : 'days'} (₹0)
                          </span>
                        )}
                      </p>
                      {bill.shiftBreakdown && bill.shiftBreakdown.length > 1 && (
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {bill.shiftBreakdown
                            .map((sb) => `${sb.shift}: ${sb.serviceDays}d × ${formatINR(sb.billingRate)}`)
                            .join(' · ')}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Received: {formatINR(bill.paidAmount)} · Outstanding: {formatINR(bill.outstandingAmount)} · Bureau profit: {formatINR(bill.profit)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="mr-auto lg:mr-2 text-left lg:text-right">
                        <p className="text-xs text-slate-500">Total bill</p>
                        <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                          {formatINR(existingInv ? existingInv.totalAmount : bill.totalBill)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onOpenInvoice(bill.patientId, bill.periodKey, {
                            invoiceId: existingInv?.id,
                            initialMode: 'invoice',
                          })
                        }
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {existingInv ? 'View Invoice' : 'Generate Invoice'}
                      </button>

                      {bill.outstandingAmount > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenInvoice(bill.patientId, bill.periodKey, {
                                invoiceId: existingInv?.id,
                                initialMode: 'pay',
                              })
                            }
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Pay Invoice
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCollectingBill(bill);
                              setReceiveAmount(String(bill.outstandingAmount));
                              setReceiveMode('UPI');
                              setReceiveAccountId(activePaymentAccounts[0]?.id || '');
                              setReceiveNotes('');
                              setBillError('');
                            }}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] cursor-pointer"
                          >
                            <IndianRupee className="w-3.5 h-3.5" />
                            Record Payment
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Explicit Worker UPI & Confirmation Modal (Never silently transfers money) */}
      {payingWorker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pay-worker-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl max-w-md w-full sm:my-auto max-h-[92dvh] overflow-y-auto shadow-xl">
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 bg-white sticky top-0 z-20" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-slate-300" />
            </div>
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
              <div>
                <h2 id="pay-worker-title" className="text-lg font-bold text-slate-900">
                  Pay {payingWorker.workerName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {payingWorker.patientName} · {payingWorker.periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingWorker(null)}
                aria-label="Close payment modal"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmWorkerPaid} className="p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
              {payError && (
                <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {payError}
                </div>
              )}

              {/* Explicit 9-Field Payment Verification Summary */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  <dt className="text-slate-500">Worker</dt>
                  <dd className="text-right font-semibold text-slate-900 truncate">
                    {payingWorker.workerName}
                    {payingWorker.isReplacement ? ' (Replacement)' : ''}
                  </dd>

                  <dt className="text-slate-500">Patient</dt>
                  <dd className="text-right font-medium text-slate-900 truncate">
                    {payingWorker.patientName}
                  </dd>

                  <dt className="text-slate-500">Shift</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {payingWorker.shift}
                  </dd>

                  <dt className="text-slate-500">Payment period</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {payingWorker.periodLabel}
                  </dd>

                  <dt className="text-slate-500">Present days</dt>
                  <dd className="text-right font-mono font-semibold text-emerald-700 tabular-nums">
                    {payingWorker.isReplacement ? 0 : payingWorker.presentDays}
                  </dd>

                  <dt className="text-slate-500">Absent days</dt>
                  <dd className="text-right font-mono font-semibold text-rose-700 tabular-nums">
                    {payingWorker.isReplacement ? 0 : payingWorker.absentDays}
                  </dd>

                  <dt className="text-slate-500">Replacement days</dt>
                  <dd className="text-right font-mono font-semibold text-amber-800 tabular-nums">
                    {payingWorker.isReplacement
                      ? payingWorker.presentDays
                      : payingWorker.replacementDaysCovered}
                  </dd>

                  <dt className="text-slate-500">Daily rate</dt>
                  <dd className="text-right font-mono font-medium text-slate-900 tabular-nums">
                    {formatINR(payingWorker.dailyWage)}/day
                  </dd>
                </dl>

                <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-slate-200">
                  <span className="font-semibold text-slate-900">Final amount</span>
                  <span className="font-mono font-bold text-lg text-[#0F766E] tabular-nums">
                    {formatINR(payingWorker.payableAmount)}
                  </span>
                </div>

                {payingWorker.workerUpiId && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
                    <span className="text-slate-600 truncate">
                      UPI ID: <strong className="font-mono text-slate-900">{payingWorker.workerUpiId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyUpi(payingWorker.workerUpiId!)}
                      className="inline-flex items-center gap-1 text-[#0F766E] font-medium whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-900">Step 1: Complete payment in your UPI / bank app</p>
                <p className="text-xs text-slate-600">
                  CareFlow never transfers money automatically. Review the breakdown above, pay via UPI/bank, then confirm PAID below.
                </p>
                <a
                  href={buildUpiPaymentUrl({
                    upiId: payingWorker.workerUpiId,
                    payeeName: payingWorker.workerName,
                    amount: payingWorker.payableAmount,
                    note: `CareFlow wage ${payingWorker.periodLabel}`,
                  })}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] text-sm font-semibold hover:bg-teal-50 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  PAY {formatINR(payingWorker.payableAmount)} via UPI App
                </a>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-200">
                <p className="text-xs font-semibold text-slate-900">Step 2: Record completed payment</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="wp-method" className="block text-xs font-medium text-slate-700 mb-1">
                      Payment Method
                    </label>
                    <select
                      id="wp-method"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wp-date" className="block text-xs font-medium text-slate-700 mb-1">
                      Payment Date
                    </label>
                    <input
                      id="wp-date"
                      type="date"
                      required
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="wp-ref" className="block text-xs font-medium text-slate-700 mb-1">
                    UPI / Transaction Reference (optional)
                  </label>
                  <input
                    id="wp-ref"
                    type="text"
                    value={upiRef}
                    onChange={(e) => setUpiRef(e.target.value)}
                    placeholder="e.g., UTR / UPI Ref no."
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPayingWorker(null)}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="min-h-[46px] flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
                >
                  {savingPay ? 'Recording...' : 'Mark as Paid'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Patient Payment Modal */}
      {collectingBill && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="collect-patient-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <form onSubmit={handleConfirmPatientPayment} className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 max-h-[92dvh] overflow-y-auto shadow-xl">
            <div className="sm:hidden flex justify-center -mt-1 pb-1" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-slate-300" />
            </div>
            <h2 id="collect-patient-title" className="text-lg font-bold text-slate-900">
              Record Patient Payment
            </h2>
            <p className="text-xs text-slate-600">
              {collectingBill.patientName} · {collectingBill.periodLabel} · Balance due:{' '}
              <strong className="font-mono text-slate-900">{formatINR(collectingBill.outstandingAmount)}</strong>
            </p>
            {billError && (
              <div role="alert" className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {billError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label htmlFor="cp-amt" className="block text-xs font-medium text-slate-700 mb-1">
                  Amount Received (₹)
                </label>
                <input
                  id="cp-amt"
                  type="number"
                  min={1}
                  required
                  value={receiveAmount}
                  onChange={(e) => setReceiveAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="cp-mode" className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Mode
                </label>
                <select
                  id="cp-mode"
                  value={receiveMode}
                  onChange={(e) => setReceiveMode(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              {receiveMode === 'UPI' && activePaymentAccounts.length > 0 && (
                <div>
                  <label htmlFor="cp-upi-acc" className="block text-xs font-medium text-slate-700 mb-1">
                    Receiving Bureau UPI Account
                  </label>
                  <select
                    id="cp-upi-acc"
                    value={receiveAccountId || activePaymentAccounts[0]?.id || ''}
                    onChange={(e) => setReceiveAccountId(e.target.value)}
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
                <label htmlFor="cp-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <input
                  id="cp-notes"
                  type="text"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                  placeholder="Reference number or remark"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setCollectingBill(null)}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBill}
                className="min-h-[46px] flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
              >
                {savingBill ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
