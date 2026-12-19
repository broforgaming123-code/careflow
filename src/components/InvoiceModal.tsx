import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Printer,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import {
  computePatientBillingsForPeriod,
  formatINR,
  parsePeriodKey,
} from '../lib/calculations';
import {
  amountToIndianWords,
  buildBilledBySnapshot,
  buildBilledToSnapshot,
  buildInvoiceLineItems,
  buildPatientUpiIntentUrl,
  formatInvoiceDateDDMMYYYY,
  getActivePaymentAccounts,
  getNextUniqueInvoiceNumber,
  resolveDutyWindow,
  resolveInvoiceDisplayStatus,
} from '../lib/invoicing';
import { buildSwaraliInvoiceHtml } from '../lib/invoiceHtml';
import { OFFICIAL_BUREAU_DEFAULTS } from '../lib/bureauDefaults';
import { validatePositiveAmount } from '../lib/validation';
import type { InvoiceRecord, InvoiceStatus } from '../types/careflow';

export interface InvoiceModalTarget {
  patientId: string;
  periodKey: string;
  invoiceId?: string;
  initialMode?: 'invoice' | 'pay';
}

interface InvoiceModalProps {
  target: InvoiceModalTarget | null;
  onClose: () => void;
}

async function fetchImageAsDataUrl(url: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (url.startsWith('data:image/')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Failed to encode image'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export function InvoiceModal({ target, onClose }: InvoiceModalProps) {
  const { data, todayISO, createInvoiceSnapshot, confirmInvoicePayment } = useCareFlow();

  const [activeMode, setActiveMode] = useState<'invoice' | 'pay'>('invoice');
  const [finalizing, setFinalizing] = useState(false);
  const [justFinalized, setJustFinalized] = useState<InvoiceRecord | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedUpiId, setCopiedUpiId] = useState('');

  // Receiving UPI account & QR state (Patient -> Bureau ONLY)
  const activeAccounts = useMemo(
    () => getActivePaymentAccounts(data.settings),
    [data.settings]
  );
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [qrError, setQrError] = useState('');

  // Explicit payment confirmation state (clicking Pay NEVER auto-marks paid)
  const [confirmAmount, setConfirmAmount] = useState('');
  const [confirmDate, setConfirmDate] = useState(todayISO);
  const [confirmMode, setConfirmMode] = useState('UPI');
  const [confirmNotes, setConfirmNotes] = useState('');
  const [savingConfirmation, setSavingConfirmation] = useState(false);

  // Locate finalized invoice snapshot first (strict immutability guarantee)
  const storedInvoice = useMemo(() => {
    if (!target) return null;
    if (target.invoiceId) {
      const byId = data.invoices.find((inv) => inv.id === target.invoiceId);
      if (byId) return byId;
    }
    return (
      data.invoices.find(
        (inv) => inv.patientId === target.patientId && inv.periodKey === target.periodKey
      ) || null
    );
  }, [target, data.invoices]);

  const finalizedInvoice =
    storedInvoice ||
    (justFinalized &&
    target &&
    justFinalized.patientId === target.patientId &&
    justFinalized.periodKey === target.periodKey
      ? justFinalized
      : null);

  const period = useMemo(() => {
    const key = finalizedInvoice?.periodKey || target?.periodKey;
    return key ? parsePeriodKey(key) : null;
  }, [finalizedInvoice?.periodKey, target?.periodKey]);

  const patient = useMemo(() => {
    const pid = finalizedInvoice?.patientId || target?.patientId;
    return pid ? data.patients.find((p) => p.id === pid) || null : null;
  }, [finalizedInvoice?.patientId, target?.patientId, data.patients]);

  const liveBilling = useMemo(() => {
    if (!target || !period) return null;
    return (
      computePatientBillingsForPeriod(data, period, todayISO).find(
        (b) => b.patientId === target.patientId
      ) || null
    );
  }, [data, target, period, todayISO]);

  // Reset modal local state whenever target changes
  useEffect(() => {
    if (!target) return;
    setActiveMode(target.initialMode || 'invoice');
    setJustFinalized(null);
    setActionMsg('');
    setActionError('');
    setConfirmDate(todayISO);
    setConfirmMode('UPI');
    setConfirmNotes('');
  }, [target, todayISO]);

  // Keep selected receiving UPI account valid
  useEffect(() => {
    if (activeAccounts.length === 0) {
      setSelectedAccountId('');
      return;
    }
    if (!activeAccounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(activeAccounts[0].id);
    }
  }, [activeAccounts, selectedAccountId]);

  const selectedAccount = useMemo(
    () => activeAccounts.find((a) => a.id === selectedAccountId) || activeAccounts[0] || null,
    [activeAccounts, selectedAccountId]
  );

  // Build authoritative display model:
  // - If finalizedInvoice exists, render 100% from frozen snapshot fields (NEVER recalculate from live rates!)
  // - Otherwise render a live Draft preview with upcoming unique invoice number
  const viewModel = useMemo(() => {
    if (!target || !period) return null;

    if (finalizedInvoice) {
      const billedBy = finalizedInvoice.billedBy || buildBilledBySnapshot(data.settings);
      const billedTo =
        finalizedInvoice.billedTo ||
        (patient
          ? buildBilledToSnapshot(patient)
          : { name: 'Patient', address: '', phone: '' });
      const dutyWindow =
        finalizedInvoice.dutyStart && finalizedInvoice.dutyEnd
          ? { dutyStart: finalizedInvoice.dutyStart, dutyEnd: finalizedInvoice.dutyEnd }
          : patient
            ? resolveDutyWindow(patient, period)
            : { dutyStart: period.startDate, dutyEnd: period.endDate };
      const lineItems =
        finalizedInvoice.lineItems && finalizedInvoice.lineItems.length > 0
          ? finalizedInvoice.lineItems
          : [
              {
                description: 'Nursing Service',
                totalDays: finalizedInvoice.totalDays,
                perDayRate: finalizedInvoice.dailyRate,
                total: finalizedInvoice.totalAmount,
              },
            ];
      const totalAmount = finalizedInvoice.totalAmount;
      const paidAmount = finalizedInvoice.paidAmount || 0;
      const balanceDue = Math.max(0, totalAmount - paidAmount);
      const displayStatus = resolveInvoiceDisplayStatus(finalizedInvoice);

      return {
        isFinalized: true,
        invoiceRecord: finalizedInvoice,
        invoiceNumber: finalizedInvoice.invoiceNumber,
        billDate: finalizedInvoice.issuedDate,
        dutyStart: dutyWindow.dutyStart,
        dutyEnd: dutyWindow.dutyEnd,
        billedBy,
        billedTo,
        lineItems,
        totalAmount,
        paidAmount,
        balanceDue,
        amountInWords: finalizedInvoice.amountInWords || amountToIndianWords(totalAmount),
        displayStatus,
        paidDate: finalizedInvoice.paidDate,
        paymentMode: finalizedInvoice.paymentMode,
        receivingUpiId: finalizedInvoice.receivingUpiId,
        receivingAccountName: finalizedInvoice.receivingAccountName,
      };
    }

    if (!patient || !liveBilling) return null;
    const dutyWindow = resolveDutyWindow(patient, period);
    const lineItems = buildInvoiceLineItems(patient, liveBilling);
    const totalAmount = Math.round(lineItems.reduce((sum, item) => sum + item.total, 0));
    const paidAmount = liveBilling.paidAmount || 0;
    const balanceDue = Math.max(0, totalAmount - paidAmount);
    const nextNumber = getNextUniqueInvoiceNumber(
      data.invoices,
      data.settings.nextInvoiceNumber
    );

    return {
      isFinalized: false,
      invoiceRecord: null,
      invoiceNumber: nextNumber,
      billDate: todayISO,
      dutyStart: dutyWindow.dutyStart,
      dutyEnd: dutyWindow.dutyEnd,
      billedBy: buildBilledBySnapshot(data.settings),
      billedTo: buildBilledToSnapshot(patient),
      lineItems,
      totalAmount,
      paidAmount,
      balanceDue,
      amountInWords: amountToIndianWords(totalAmount),
      displayStatus: 'Draft' as InvoiceStatus,
      paidDate: liveBilling.paidDate,
      paymentMode: liveBilling.paymentMode,
      receivingUpiId: undefined,
      receivingAccountName: undefined,
    };
  }, [target, period, finalizedInvoice, data.settings, data.invoices, patient, liveBilling, todayISO]);

  // Sync default payment confirmation amount to exact balance due
  useEffect(() => {
    if (viewModel) {
      setConfirmAmount(viewModel.balanceDue > 0 ? String(viewModel.balanceDue) : '');
    }
  }, [viewModel?.balanceDue, viewModel?.invoiceNumber]);

  const upiIntentUrl = useMemo(() => {
    if (!viewModel || !selectedAccount || viewModel.balanceDue <= 0) return '';
    return buildPatientUpiIntentUrl({
      upiId: selectedAccount.upiId,
      payeeName: viewModel.billedBy.name || OFFICIAL_BUREAU_DEFAULTS.bureauName,
      amount: viewModel.balanceDue,
      invoiceNumber: viewModel.invoiceNumber,
      patientName: viewModel.billedTo.name,
    });
  }, [viewModel, selectedAccount]);

  // Dynamically generate real scannable UPI QR code for selected account + exact amount
  useEffect(() => {
    let cancelled = false;
    if (!upiIntentUrl) {
      setQrCodeDataUrl('');
      setQrError('');
      return;
    }
    QRCode.toDataURL(upiIntentUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) {
          setQrCodeDataUrl(url);
          setQrError('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrCodeDataUrl('');
          setQrError('Unable to generate UPI QR code right now.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [upiIntentUrl]);

  if (!target || !viewModel || !period) return null;

  const ensureFinalized = async (): Promise<InvoiceRecord | null> => {
    if (viewModel.invoiceRecord) return viewModel.invoiceRecord;
    if (!liveBilling) {
      setActionError('Unable to finalize invoice without active billing data.');
      return null;
    }
    setFinalizing(true);
    setActionError('');
    try {
      const created = await createInvoiceSnapshot(liveBilling);
      setJustFinalized(created);
      setActionMsg(`Invoice #${created.invoiceNumber} finalized and locked in history.`);
      return created;
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to finalize invoice right now.'
      );
      return null;
    } finally {
      setFinalizing(false);
    }
  };

  const handleOpenPayTab = async () => {
    if (!viewModel.isFinalized) {
      const snap = await ensureFinalized();
      if (!snap) return;
    }
    setActiveMode('pay');
  };

  const handlePrintPdf = async () => {
    if (!viewModel.isFinalized) {
      const snap = await ensureFinalized();
      if (!snap) return;
    }
    setActiveMode('invoice');
    setTimeout(() => window.print(), 100);
  };

  const handleDownloadInvoice = async () => {
    let activeInv = viewModel.invoiceRecord;
    if (!activeInv) {
      activeInv = await ensureFinalized();
      if (!activeInv) return;
    }

    const logoDataUrl = await fetchImageAsDataUrl(
      viewModel.billedBy.logoUrl || OFFICIAL_BUREAU_DEFAULTS.bureauLogoUrl
    );

    const html = buildSwaraliInvoiceHtml({
      invoiceNumber: activeInv.invoiceNumber,
      billDate: activeInv.issuedDate,
      dutyStart: viewModel.dutyStart,
      dutyEnd: viewModel.dutyEnd,
      billedBy: viewModel.billedBy,
      billedTo: viewModel.billedTo,
      lineItems: viewModel.lineItems,
      totalAmount: viewModel.totalAmount,
      paidAmount: viewModel.paidAmount,
      amountInWords: viewModel.amountInWords,
      invoiceStatus: resolveInvoiceDisplayStatus(activeInv),
      paidDate: activeInv.paidDate,
      paymentMode: activeInv.paymentMode,
      receivingUpiId: activeInv.receivingUpiId,
      receivingAccountName: activeInv.receivingAccountName,
      qrCodeDataUrl: viewModel.balanceDue > 0 ? qrCodeDataUrl : undefined,
      qrUpiId: selectedAccount?.upiId,
      qrBankName: selectedAccount?.bankName,
      logoDataUrl,
    });

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = viewModel.billedTo.name.replace(/[^a-zA-Z0-9]+/g, '_');
    a.download = `Invoice_${activeInv.invoiceNumber}_${safeName}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyShareText = async () => {
    const shareLines = [
      `${viewModel.billedBy.name} — Invoice #${viewModel.invoiceNumber}`,
      `Patient: ${viewModel.billedTo.name}`,
      `Bill Date: ${formatInvoiceDateDDMMYYYY(viewModel.billDate)}`,
      `Duty Period: ${formatInvoiceDateDDMMYYYY(viewModel.dutyStart)} to ${formatInvoiceDateDDMMYYYY(viewModel.dutyEnd)}`,
      ...viewModel.lineItems.map(
        (item) =>
          `${item.description}: ${item.totalDays} days × ${formatINR(item.perDayRate)} = ${formatINR(item.total)}`
      ),
      `Total (INR): ${formatINR(viewModel.totalAmount)}`,
      `In Words: ${viewModel.amountInWords}`,
      `Status: ${viewModel.displayStatus}${
        viewModel.balanceDue > 0 ? ` | Amount Due: ${formatINR(viewModel.balanceDue)}` : ''
      }`,
      selectedAccount && viewModel.balanceDue > 0
        ? `Pay via UPI: ${selectedAccount.upiId} (${selectedAccount.bankName})`
        : '',
      viewModel.billedBy.phone ? `Contact: ${viewModel.billedBy.phone}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(shareLines);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyUpi = async (upiId: string) => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpiId(upiId);
      setTimeout(() => setCopiedUpiId(''), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleConfirmPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingConfirmation) return;
    const amt = Number(confirmAmount);
    const amtErr = validatePositiveAmount(amt, 'Amount received', 10_000_000);
    if (amtErr) {
      setActionError(amtErr);
      return;
    }

    const activeInv = await ensureFinalized();
    if (!activeInv) return;

    setActionError('');
    setSavingConfirmation(true);
    try {
      await confirmInvoicePayment(activeInv, {
        amountReceived: amt,
        paymentMode: confirmMode,
        paidDate: confirmDate,
        receivingUpiId: confirmMode === 'UPI' ? selectedAccount?.upiId : undefined,
        receivingAccountName: confirmMode === 'UPI' ? selectedAccount?.displayName : undefined,
        notes: confirmNotes,
      });
      setActionMsg(
        `Payment of ${formatINR(amt)} recorded for Invoice #${activeInv.invoiceNumber}.`
      );
      setActiveMode('invoice');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to confirm payment right now.'
      );
    } finally {
      setSavingConfirmation(false);
    }
  };

  const statusBadgeClass =
    viewModel.displayStatus === 'Paid'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : viewModel.displayStatus === 'Partially Paid'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : viewModel.displayStatus === 'Draft'
          ? 'bg-slate-100 text-slate-700 border-slate-200'
          : 'bg-purple-50 text-purple-800 border-purple-200';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
      className="print-modal-backdrop fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div className="print-invoice-surface bg-white border border-slate-200 rounded-2xl max-w-4xl w-full my-auto overflow-hidden shadow-xl">
        {/* Top Action Toolbar (hidden during A4 PDF print) */}
        <div className="no-print px-4 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="invoice-modal-title" className="text-sm font-bold text-slate-900">
              Invoice #{viewModel.invoiceNumber}
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${statusBadgeClass}`}
            >
              {viewModel.isFinalized && <Lock className="w-3 h-3" />}
              {viewModel.displayStatus}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!viewModel.isFinalized && (
              <button
                type="button"
                disabled={finalizing}
                onClick={() => void ensureFinalized()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {finalizing ? 'Finalizing...' : `Finalize (#${viewModel.invoiceNumber})`}
              </button>
            )}

            {viewModel.balanceDue > 0 && (
              <button
                type="button"
                disabled={finalizing}
                onClick={() =>
                  activeMode === 'pay' ? setActiveMode('invoice') : void handleOpenPayTab()
                }
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  activeMode === 'pay'
                    ? 'bg-slate-900 text-white'
                    : 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                }`}
              >
                {activeMode === 'pay' ? (
                  <>
                    <FileText className="w-3.5 h-3.5" />
                    View Invoice
                  </>
                ) : (
                  <>
                    <QrCode className="w-3.5 h-3.5" />
                    Pay Invoice ({formatINR(viewModel.balanceDue)})
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyShareText()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {copiedShare ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedShare ? 'Copied' : 'Share Text'}
            </button>

            <button
              type="button"
              disabled={finalizing}
              onClick={() => void handleDownloadInvoice()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>

            <button
              type="button"
              disabled={finalizing}
              onClick={() => void handlePrintPdf()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / A4 PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status / Feedback Alerts */}
        {(actionError || actionMsg) && (
          <div className="no-print px-4 sm:px-6 pt-3 space-y-2">
            {actionError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {actionError}
              </div>
            )}
            {actionMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {actionMsg}
              </div>
            )}
          </div>
        )}

        {/* VIEW 1: Pay Invoice (Patient -> Bureau UPI QR & Explicit Owner Confirmation) */}
        {activeMode === 'pay' && viewModel.balanceDue > 0 && (
          <div className="no-print p-5 sm:p-7 space-y-6 bg-slate-50/50">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6D28D9]">
                  Incoming Patient Payment
                </p>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {viewModel.billedTo.name} · Invoice #{viewModel.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Duty {formatInvoiceDateDDMMYYYY(viewModel.dutyStart)} –{' '}
                  {formatInvoiceDateDDMMYYYY(viewModel.dutyEnd)} · Total{' '}
                  {formatINR(viewModel.totalAmount)} · Paid {formatINR(viewModel.paidAmount)}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-500">Amount Due</p>
                <p className="text-2xl font-bold font-mono text-[#6D28D9] tabular-nums">
                  {formatINR(viewModel.balanceDue)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Receiving UPI Accounts + Real Scannable QR */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Step 1: Choose Receiving UPI Account &amp; Share / Open UPI
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select which {viewModel.billedBy.name} bank UPI account should receive this
                    patient&apos;s payment. Clicking Pay opens UPI without automatically marking
                    the invoice Paid.
                  </p>
                </div>

                {activeAccounts.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    No active receiving UPI accounts are configured. Open Settings → Payment
                    Accounts to enable a UPI ID.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeAccounts.map((acc) => {
                      const isSelected = selectedAccount?.id === acc.id;
                      const accIntent = buildPatientUpiIntentUrl({
                        upiId: acc.upiId,
                        payeeName: viewModel.billedBy.name,
                        amount: viewModel.balanceDue,
                        invoiceNumber: viewModel.invoiceNumber,
                        patientName: viewModel.billedTo.name,
                      });
                      return (
                        <div
                          key={acc.id}
                          className={`rounded-xl border p-3.5 transition-colors ${
                            isSelected
                              ? 'border-[#6D28D9] bg-[#F3EEFB]/60'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                              <input
                                type="radio"
                                name="receiving-upi-account"
                                checked={isSelected}
                                onChange={() => setSelectedAccountId(acc.id)}
                                className="mt-1 accent-[#6D28D9]"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900">
                                  {acc.displayName}
                                  {acc.isDefault ? (
                                    <span className="ml-2 text-[11px] font-semibold text-[#6D28D9]">
                                      Default
                                    </span>
                                  ) : null}
                                </p>
                                <p className="text-xs font-mono text-slate-700 break-all mt-0.5">
                                  {acc.upiId}
                                </p>
                                <p className="text-[11px] text-slate-500">{acc.bankName}</p>
                              </div>
                            </label>

                            <div className="flex items-center gap-2.5 shrink-0 pt-2 sm:pt-0">
                              <button
                                type="button"
                                onClick={() => void handleCopyUpi(acc.upiId)}
                                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                {copiedUpiId === acc.upiId ? 'Copied' : 'Copy'}
                              </button>
                              <a
                                href={accIntent}
                                onClick={() => setSelectedAccountId(acc.id)}
                                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6D28D9] text-white text-xs font-semibold hover:bg-[#5B21B6] whitespace-nowrap"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Pay / Open UPI
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Real Dynamically Encoded Scannable UPI QR Code */}
                {selectedAccount && (
                  <div className="rounded-xl border border-purple-200 bg-[#FAF7FF] p-4 flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-40 h-40 shrink-0 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-2">
                      {qrCodeDataUrl ? (
                        <img
                          src={qrCodeDataUrl}
                          alt={`UPI QR code for ${selectedAccount.upiId}`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-500 text-center">
                          {qrError || 'Generating QR...'}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 text-xs text-slate-700 text-center sm:text-left">
                      <p className="text-sm font-bold text-[#6B21A8]">
                        Scan with Google Pay, PhonePe, Paytm, or BHIM
                      </p>
                      <p>
                        Account: <strong className="text-slate-900">{selectedAccount.displayName}</strong>{' '}
                        ({selectedAccount.bankName})
                      </p>
                      <p>
                        UPI ID:{' '}
                        <strong className="font-mono text-slate-900">{selectedAccount.upiId}</strong>
                      </p>
                      <p>
                        Amount:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatINR(viewModel.balanceDue)}
                        </strong>{' '}
                        · Ref: <strong className="font-mono">INV{viewModel.invoiceNumber}</strong>
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Explicit Owner Confirmation Form */}
              <form
                onSubmit={handleConfirmPaymentSubmit}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3.5">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Step 2: Confirm Payment Received
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Verify the bank / UPI credit, then confirm below to update Invoice #
                      {viewModel.invoiceNumber}.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="inv-confirm-amount"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Amount Received (₹)
                    </label>
                    <input
                      id="inv-confirm-amount"
                      type="number"
                      min={1}
                      required
                      value={confirmAmount}
                      onChange={(e) => setConfirmAmount(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="inv-confirm-mode"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Payment Method
                      </label>
                      <select
                        id="inv-confirm-mode"
                        value={confirmMode}
                        onChange={(e) => setConfirmMode(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                      >
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cash">Cash</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="inv-confirm-date"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Payment Date
                      </label>
                      <input
                        id="inv-confirm-date"
                        type="date"
                        required
                        value={confirmDate}
                        onChange={(e) => setConfirmDate(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </div>

                  {confirmMode === 'UPI' && selectedAccount && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-slate-700">
                      <span className="text-slate-500">Receiving UPI Account:</span>{' '}
                      <strong className="font-mono text-slate-900">{selectedAccount.upiId}</strong>{' '}
                      ({selectedAccount.bankName})
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="inv-confirm-notes"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Transaction Ref / Notes (optional)
                    </label>
                    <input
                      id="inv-confirm-notes"
                      type="text"
                      value={confirmNotes}
                      onChange={(e) => setConfirmNotes(e.target.value)}
                      placeholder="UTR / UPI ref or receipt note"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <button
                    type="submit"
                    disabled={savingConfirmation}
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {savingConfirmation ? 'Saving Payment...' : 'Confirm Payment Received'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMode('invoice')}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                  >
                    Back to Invoice Preview
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* VIEW 2: Printable A4 Swarali Nursing Services Invoice Sheet */}
        {activeMode === 'invoice' && (
          <div className="bg-white p-6 sm:p-10 space-y-6">
            {/* Draft / Immutability Notice (hidden on print) */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
              {viewModel.isFinalized ? (
                <span>
                  Permanent invoice record #{viewModel.invoiceNumber} — rates, service days,
                  patient info, and bureau info are frozen in history.
                </span>
              ) : (
                <span>
                  Draft preview based on attendance-verified service days. Finalize to assign
                  permanent Invoice #{viewModel.invoiceNumber}.
                </span>
              )}
              {viewModel.displayStatus === 'Paid' && viewModel.paidDate && (
                <span className="font-semibold text-emerald-700">
                  Paid on {formatInvoiceDateDDMMYYYY(viewModel.paidDate)}
                  {viewModel.receivingUpiId ? ` · ${viewModel.receivingUpiId}` : ''}
                </span>
              )}
            </div>

            {/* Official Swarali Header: Purple Uppercase Name + Metadata Left, Logo Top-Right */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
              <div>
                <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-wide text-[#6B21A8] uppercase leading-tight">
                  {viewModel.billedBy.name}
                </h1>
                <table className="mt-4 text-sm border-collapse">
                  <tbody>
                    <tr>
                      <td className="pr-8 py-0.5 font-bold text-slate-900 whitespace-nowrap">
                        Bill Date
                      </td>
                      <td className="py-0.5 font-semibold text-slate-900 tabular-nums">
                        {formatInvoiceDateDDMMYYYY(viewModel.billDate)}
                      </td>
                    </tr>
                    <tr>
                      <td className="pr-8 py-0.5 font-bold text-slate-900 whitespace-nowrap">
                        Duty Start
                      </td>
                      <td className="py-0.5 font-semibold text-slate-900 tabular-nums">
                        {formatInvoiceDateDDMMYYYY(viewModel.dutyStart)}
                      </td>
                    </tr>
                    <tr>
                      <td className="pr-8 py-0.5 font-bold text-slate-900 whitespace-nowrap">
                        Duty End
                      </td>
                      <td className="py-0.5 font-semibold text-slate-900 tabular-nums">
                        {formatInvoiceDateDDMMYYYY(viewModel.dutyEnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="pr-8 py-0.5 font-bold text-slate-900 whitespace-nowrap">
                        Bill Number
                      </td>
                      <td className="py-0.5 font-semibold text-slate-900 tabular-nums">
                        {viewModel.invoiceNumber}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {viewModel.billedBy.logoUrl && (
                <div className="shrink-0 sm:text-right">
                  <img
                    src={viewModel.billedBy.logoUrl}
                    alt={`${viewModel.billedBy.name} logo`}
                    className="h-24 sm:h-28 w-auto object-contain"
                  />
                </div>
              )}
            </div>

            {/* Lavender Billed By & Billed To Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg bg-[#F3EEFB] px-5 py-4 text-sm text-slate-800 space-y-1">
                <p className="text-base font-semibold text-[#6B21A8] mb-1.5">Billed By</p>
                <p className="font-bold text-slate-900">{viewModel.billedBy.name}</p>
                <p className="text-[13px] leading-relaxed whitespace-pre-line">
                  {viewModel.billedBy.address}
                </p>
                {viewModel.billedBy.email && (
                  <p className="text-[13px] pt-1">
                    <strong className="text-slate-900">Email:</strong> {viewModel.billedBy.email}
                  </p>
                )}
                {viewModel.billedBy.phone && (
                  <p className="text-[13px]">
                    <strong className="text-slate-900">Phone:</strong> {viewModel.billedBy.phone}
                  </p>
                )}
              </div>

              <div className="rounded-lg bg-[#F3EEFB] px-5 py-4 text-sm text-slate-800 space-y-1">
                <p className="text-base font-semibold text-[#6B21A8] mb-1.5">Billed To</p>
                <p className="font-bold text-slate-900">{viewModel.billedTo.name}</p>
                <p className="text-[13px] leading-relaxed whitespace-pre-line">
                  {viewModel.billedTo.address}
                </p>
                {viewModel.billedTo.phone && (
                  <p className="text-[13px] pt-1">
                    <strong className="text-slate-900">Phone:</strong> {viewModel.billedTo.phone}
                  </p>
                )}
              </div>
            </div>

            {/* Purple Header Service Table */}
            <div className="rounded-lg overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-[#6D28D9] text-white">
                    <th className="py-3 px-4 text-left font-semibold">Service Provided</th>
                    <th className="py-3 px-4 text-center font-semibold">Total Days</th>
                    <th className="py-3 px-4 text-right font-semibold">Per Day</th>
                    <th className="py-3 px-4 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DEFA] bg-[#F3EEFB]">
                  {viewModel.lineItems.map((item, idx) => (
                    <tr key={`${item.description}-${idx}`}>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{item.description}</p>
                        {item.note && (
                          <p className="text-xs text-slate-600 mt-0.5">{item.note}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center font-semibold text-slate-900 tabular-nums">
                        {item.totalDays}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        {formatINR(item.perDayRate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                        {formatINR(item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* TOTAL (IN WORDS) & Total (INR) */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 pt-1">
              <div className="flex-1 text-sm font-bold text-slate-900 leading-relaxed pt-2">
                TOTAL (IN WORDS) : {viewModel.amountInWords}
              </div>

              <div className="w-full sm:w-72 border-t-[1.5px] border-b-[1.5px] border-slate-900 py-2.5 px-1 flex items-center justify-between gap-4">
                <span className="text-lg font-extrabold text-slate-900">Total (INR)</span>
                <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                  {formatINR(viewModel.totalAmount)}
                </span>
              </div>
            </div>

            {/* Paid / Partial Settlement Bar */}
            {viewModel.paidAmount > 0 && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Payment Status:</strong> {viewModel.displayStatus} ·{' '}
                  <strong>Paid:</strong> {formatINR(viewModel.paidAmount)}
                  {viewModel.balanceDue > 0 && (
                    <>
                      {' '}
                      · <strong>Balance Due:</strong> {formatINR(viewModel.balanceDue)}
                    </>
                  )}
                </span>
                {viewModel.paidDate && (
                  <span>
                    Received {formatInvoiceDateDDMMYYYY(viewModel.paidDate)}
                    {viewModel.paymentMode ? ` via ${viewModel.paymentMode}` : ''}
                    {viewModel.receivingUpiId ? ` (${viewModel.receivingUpiId})` : ''}
                  </span>
                )}
              </div>
            )}

            {/* Embedded Scannable UPI QR Block for Unpaid / Partially Paid Bills */}
            {viewModel.balanceDue > 0 && selectedAccount && qrCodeDataUrl && (
              <div className="rounded-xl border border-purple-200 bg-[#FAF7FF] p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={qrCodeDataUrl}
                    alt={`Scan to pay ${selectedAccount.upiId}`}
                    className="w-24 h-24 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                  />
                  <div className="text-xs text-slate-700 space-y-0.5 text-center sm:text-left">
                    <p className="font-bold text-[#6B21A8] text-sm">
                      Scan &amp; Pay via any UPI App
                    </p>
                    <p>
                      UPI ID:{' '}
                      <strong className="font-mono text-slate-900">{selectedAccount.upiId}</strong>{' '}
                      ({selectedAccount.bankName})
                    </p>
                    <p>
                      Amount Due:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatINR(viewModel.balanceDue)}
                      </strong>{' '}
                      · Invoice #{viewModel.invoiceNumber}
                    </p>
                  </div>
                </div>
                {activeAccounts.length > 1 && (
                  <div className="no-print flex flex-col gap-1.5 items-stretch sm:items-end">
                    <label htmlFor="invoice-inline-upi" className="text-[11px] text-slate-500">
                      Switch QR account
                    </label>
                    <select
                      id="invoice-inline-upi"
                      value={selectedAccount.id}
                      onChange={(e) => setSelectedAccountId(e.target.value)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-purple-200 bg-white text-xs text-slate-800"
                    >
                      {activeAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.bankName} ({a.upiId})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Footer / Authorized Signatory */}
            <div className="pt-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-xs text-slate-500">
              <p>Thank you for trusting {viewModel.billedBy.name}.</p>
              <div className="sm:text-right">
                <div className="w-44 border-t border-slate-400 sm:ml-auto mb-1.5" />
                <p className="font-semibold text-slate-700">Authorized Signatory</p>
                <p>{viewModel.billedBy.name}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
