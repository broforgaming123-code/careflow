import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Cloud,
  CreditCard,
  Database,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import { OFFICIAL_BUREAU_LOGO_PATH } from '../lib/bureauDefaults';
import {
  buildCareFlowBackupJson,
  buildCareFlowFullCsv,
  downloadTextFile,
} from '../lib/backup';
import { generateId } from '../lib/calculations';
import {
  validateBureauSettingsInput,
  validatePaymentAccountInput,
} from '../lib/validation';
import { PWAInstallSection } from './PWAInstallButton';
import type { PaymentAccount } from '../types/careflow';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'profile' | 'accounts' | 'backup' | 'install';
}

export function SettingsModal({
  open,
  onClose,
  initialTab = 'profile',
}: SettingsModalProps) {
  const {
    data,
    user,
    todayISO,
    signOutUser,
    loadSampleDataToCloud,
    updateBureauSettings,
    updatePaymentAccounts,
  } = useCareFlow();

  const [activeTab, setActiveTab] = useState<'profile' | 'accounts' | 'backup' | 'install'>(initialTab);

  // Bureau Profile state
  const [bureauName, setBureauName] = useState(data.settings.bureauName);
  const [ownerName, setOwnerName] = useState(data.settings.ownerName);
  const [bureauEmail, setBureauEmail] = useState(data.settings.bureauEmail);
  const [bureauPhone, setBureauPhone] = useState(data.settings.bureauPhone);
  const [bureauAddress, setBureauAddress] = useState(data.settings.bureauAddress);
  const [bureauLogoUrl, setBureauLogoUrl] = useState(data.settings.bureauLogoUrl);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [profileError, setProfileError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Payment Accounts state
  const [accounts, setAccounts] = useState<PaymentAccount[]>(data.settings.paymentAccounts);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [accDisplayName, setAccDisplayName] = useState('');
  const [accUpiId, setAccUpiId] = useState('');
  const [accBankName, setAccBankName] = useState('');
  const [accActive, setAccActive] = useState(true);
  const [accDefault, setAccDefault] = useState(false);
  const [savingAccounts, setSavingAccounts] = useState(false);
  const [accountsNotice, setAccountsNotice] = useState('');
  const [accountsError, setAccountsError] = useState('');

  // Backup state
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');
  const [loadingSample, setLoadingSample] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setBureauName(data.settings.bureauName);
      setOwnerName(data.settings.ownerName);
      setBureauEmail(data.settings.bureauEmail);
      setBureauPhone(data.settings.bureauPhone);
      setBureauAddress(data.settings.bureauAddress);
      setBureauLogoUrl(data.settings.bureauLogoUrl || OFFICIAL_BUREAU_LOGO_PATH);
      setAccounts(data.settings.paymentAccounts || []);
      setSavingProfile(false);
      setProfileNotice('');
      setProfileError('');
      setEditingAccountId(null);
      setShowAddForm(false);
      setSavingAccounts(false);
      setAccountsNotice('');
      setAccountsError('');
      setBackupNotice('');
      setBackupError('');
      setLoadingSample(false);
    }
  }, [open, initialTab, data.settings]);

  if (!open) return null;

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('Please select a PNG, JPG, or SVG image file for the bureau logo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;

      // Resize raster images cleanly so they fit well within Firestore limits
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 260;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setBureauLogoUrl(result);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/png');
        if (compressed.length > 240_000) {
          setBureauLogoUrl(canvas.toDataURL('image/jpeg', 0.85));
        } else {
          setBureauLogoUrl(compressed);
        }
        setProfileError('');
      };
      img.onerror = () => {
        setProfileError('Unable to read the selected logo image. Please try another file.');
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const valErr = validateBureauSettingsInput({
      bureauName,
      ownerName: ownerName || 'Sarika Bhise',
      bureauEmail,
      bureauPhone,
      bureauAddress,
      bureauLogoUrl,
    });
    if (valErr) {
      setProfileError(valErr);
      return;
    }

    setProfileError('');
    setProfileNotice('');
    setSavingProfile(true);
    try {
      await updateBureauSettings({
        bureauName,
        ownerName: ownerName || 'Sarika Bhise',
        bureauEmail,
        bureauPhone,
        bureauAddress,
        bureauLogoUrl: bureauLogoUrl || OFFICIAL_BUREAU_LOGO_PATH,
      });
      setProfileNotice('Bureau profile saved. New invoices will use these details; past finalized invoices remain preserved.');
    } catch (err) {
      setProfileError(
        err instanceof Error
          ? err.message
          : 'Unable to save bureau profile. Please check your internet connection and try again.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const persistAccounts = async (nextAccounts: PaymentAccount[], successMsg: string) => {
    setAccountsError('');
    setAccountsNotice('');
    setSavingAccounts(true);
    try {
      await updatePaymentAccounts(nextAccounts);
      setAccounts(nextAccounts);
      setAccountsNotice(successMsg);
    } catch (err) {
      setAccountsError(
        err instanceof Error ? err.message : 'Unable to save payment account settings.'
      );
    } finally {
      setSavingAccounts(false);
    }
  };

  const openAddAccountForm = () => {
    setEditingAccountId(null);
    setAccDisplayName(data.settings.bureauName);
    setAccUpiId('');
    setAccBankName('');
    setAccActive(true);
    setAccDefault(accounts.every((a) => !a.active));
    setAccountsError('');
    setShowAddForm(true);
  };

  const openEditAccountForm = (acc: PaymentAccount) => {
    setShowAddForm(false);
    setEditingAccountId(acc.id);
    setAccDisplayName(acc.displayName);
    setAccUpiId(acc.upiId);
    setAccBankName(acc.bankName);
    setAccActive(acc.active);
    setAccDefault(acc.isDefault);
    setAccountsError('');
  };

  const handleSaveAccountForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const valErr = validatePaymentAccountInput({
      displayName: accDisplayName,
      upiId: accUpiId,
      bankName: accBankName,
    });
    if (valErr) {
      setAccountsError(valErr);
      return;
    }

    const normalizedUpi = accUpiId.trim().toLowerCase();
    const duplicate = accounts.find(
      (a) => a.upiId.trim().toLowerCase() === normalizedUpi && a.id !== editingAccountId
    );
    if (duplicate) {
      setAccountsError('This UPI ID is already listed in Payment Accounts.');
      return;
    }

    let nextAccounts: PaymentAccount[];
    if (editingAccountId) {
      nextAccounts = accounts.map((a) =>
        a.id === editingAccountId
          ? {
              ...a,
              displayName: accDisplayName.trim(),
              upiId: accUpiId.trim(),
              bankName: accBankName.trim(),
              active: accActive,
              isDefault: accActive ? accDefault : false,
            }
          : accActive && accDefault
            ? { ...a, isDefault: false }
            : a
      );
    } else {
      const newAcc: PaymentAccount = {
        id: generateId('upi'),
        displayName: accDisplayName.trim(),
        upiId: accUpiId.trim(),
        bankName: accBankName.trim(),
        active: accActive,
        isDefault: accActive ? accDefault : false,
      };
      nextAccounts = [
        ...accounts.map((a) => (accActive && accDefault ? { ...a, isDefault: false } : a)),
        newAcc,
      ];
    }

    await persistAccounts(
      nextAccounts,
      editingAccountId ? 'UPI payment account updated.' : 'New receiving UPI account added.'
    );
    setEditingAccountId(null);
    setShowAddForm(false);
  };

  const handleToggleAccountActive = async (accId: string) => {
    const nextAccounts = accounts.map((a) =>
      a.id === accId
        ? { ...a, active: !a.active, isDefault: !a.active ? a.isDefault : false }
        : a
    );
    await persistAccounts(nextAccounts, 'Account status updated.');
  };

  const handleSetDefaultAccount = async (accId: string) => {
    const nextAccounts = accounts.map((a) => ({
      ...a,
      active: a.id === accId ? true : a.active,
      isDefault: a.id === accId,
    }));
    await persistAccounts(nextAccounts, 'Default receiving UPI account updated.');
  };

  const handleDownloadJsonBackup = () => {
    const json = buildCareFlowBackupJson(data, user?.email ?? null);
    downloadTextFile(
      `CareFlow_Backup_${todayISO}.json`,
      json,
      'application/json;charset=utf-8'
    );
    setBackupNotice(`Downloaded full JSON backup (CareFlow_Backup_${todayISO}.json).`);
  };

  const handleDownloadCsvExport = () => {
    const csv = buildCareFlowFullCsv(data, todayISO);
    downloadTextFile(
      `CareFlow_Full_Export_${todayISO}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    setBackupNotice(`Downloaded complete CSV export (CareFlow_Full_Export_${todayISO}.csv).`);
  };

  const handleLoadSample = async () => {
    setBackupError('');
    setLoadingSample(true);
    try {
      await loadSampleDataToCloud();
      onClose();
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Unable to load sample data.');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full sm:my-auto overflow-hidden flex flex-col max-h-[94dvh] sm:max-h-[92vh]">
        {/* Mobile grab bar */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="settings-modal-title" className="text-lg font-bold text-slate-900">
              Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bureau profile, receiving UPI accounts, cloud backup, and app install
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Sub-Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="px-4 sm:px-6 pt-2.5 border-b border-slate-200 flex items-center gap-1 overflow-x-auto shrink-0 bg-slate-50/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'profile'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Bureau Profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'accounts'}
            onClick={() => setActiveTab('accounts')}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'accounts'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            Payment Accounts
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'backup'}
            onClick={() => setActiveTab('backup')}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'backup'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Cloud &amp; Backup
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'install'}
            onClick={() => setActiveTab('install')}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'install'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Install CareFlow
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 overflow-y-auto">
          {/* Tab 1: Bureau Profile */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {profileError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{profileError}</span>
                </div>
              )}

              {profileNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{profileNotice}</span>
                </div>
              )}

              {/* Bureau Logo Preview & Upload */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-slate-200 bg-white flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                  {bureauLogoUrl ? (
                    <img
                      src={bureauLogoUrl}
                      alt={`${bureauName} logo`}
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Bureau Logo</p>
                    <p className="text-xs text-slate-500">
                      Displayed on official invoices and printable PDF bills.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Logo
                    </button>
                    {bureauLogoUrl !== OFFICIAL_BUREAU_LOGO_PATH && (
                      <button
                        type="button"
                        onClick={() => setBureauLogoUrl(OFFICIAL_BUREAU_LOGO_PATH)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Use Swarali Logo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="set-bname" className="block text-xs font-medium text-slate-700 mb-1">
                  Business / Bureau Name
                </label>
                <input
                  id="set-bname"
                  type="text"
                  required
                  value={bureauName}
                  onChange={(e) => setBureauName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="set-bemail" className="block text-xs font-medium text-slate-700 mb-1">
                    Official Email
                  </label>
                  <input
                    id="set-bemail"
                    type="email"
                    required
                    value={bureauEmail}
                    onChange={(e) => setBureauEmail(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-bphone" className="block text-xs font-medium text-slate-700 mb-1">
                    Official Phone
                  </label>
                  <input
                    id="set-bphone"
                    type="tel"
                    required
                    value={bureauPhone}
                    onChange={(e) => setBureauPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="set-baddr" className="block text-xs font-medium text-slate-700 mb-1">
                  Official Address
                </label>
                <textarea
                  id="set-baddr"
                  rows={2}
                  required
                  value={bureauAddress}
                  onChange={(e) => setBureauAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label htmlFor="set-oname" className="block text-xs font-medium text-slate-700 mb-1">
                  Owner / Admin Name
                </label>
                <input
                  id="set-oname"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Updating Bureau Profile applies to new invoices only. Previously finalized invoices permanently preserve the details used when they were generated.
              </p>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Bureau Profile'}
                </button>
              </div>
            </form>
          )}

          {/* Tab 2: Payment Accounts (Patient -> Bureau Receiving UPI Accounts) */}
          {activeTab === 'accounts' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3.5 text-xs text-purple-950 leading-relaxed">
                <strong className="font-semibold">Patient Receiving Accounts (Patient → Bureau):</strong>{' '}
                Configure the bureau UPI IDs shown on unpaid patient invoices and QR codes. Worker wage payments remain completely separate under <strong>Payments → Worker Payments</strong>.
              </div>

              {accountsError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{accountsError}</span>
                </div>
              )}

              {accountsNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{accountsNotice}</span>
                </div>
              )}

              {/* Account Cards */}
              <div className="space-y-2.5">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      acc.active
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50/80 opacity-75'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {acc.displayName}
                        </p>
                        {acc.isDefault && acc.active && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                            <Star className="w-3 h-3 fill-emerald-600 text-emerald-600" />
                            Default
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            acc.active
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {acc.active ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-xs font-mono font-medium text-purple-900 break-all">
                        {acc.upiId}
                      </p>
                      {acc.bankName && (
                        <p className="text-xs text-slate-500">{acc.bankName}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {(!acc.isDefault || !acc.active) && (
                        <button
                          type="button"
                          disabled={savingAccounts}
                          onClick={() => void handleSetDefaultAccount(acc.id)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingAccounts}
                        onClick={() => void handleToggleAccountActive(acc.id)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        {acc.active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        disabled={savingAccounts}
                        onClick={() => openEditAccountForm(acc)}
                        aria-label={`Edit ${acc.displayName}`}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add / Edit Account Form */}
              {(showAddForm || editingAccountId) ? (
                <form
                  onSubmit={handleSaveAccountForm}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                >
                  <p className="text-sm font-semibold text-slate-900">
                    {editingAccountId ? 'Edit Receiving UPI Account' : 'Add Receiving UPI Account'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="acc-name" className="block text-xs font-medium text-slate-700 mb-1">
                        Display Name
                      </label>
                      <input
                        id="acc-name"
                        type="text"
                        required
                        value={accDisplayName}
                        onChange={(e) => setAccDisplayName(e.target.value)}
                        placeholder="e.g., Swarali Nursing Services (ICICI)"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="acc-bank" className="block text-xs font-medium text-slate-700 mb-1">
                        Bank / Provider (optional)
                      </label>
                      <input
                        id="acc-bank"
                        type="text"
                        value={accBankName}
                        onChange={(e) => setAccBankName(e.target.value)}
                        placeholder="e.g., ICICI Bank / HDFC Bank"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="acc-upi" className="block text-xs font-medium text-slate-700 mb-1">
                      UPI ID
                    </label>
                    <input
                      id="acc-upi"
                      type="text"
                      required
                      value={accUpiId}
                      onChange={(e) => setAccUpiId(e.target.value)}
                      placeholder="name@okicici"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={accActive}
                        onChange={(e) => setAccActive(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Active (available on invoices)
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={accDefault}
                        disabled={!accActive}
                        onChange={(e) => setAccDefault(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Set as default receiving account
                    </label>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddForm(false);
                        setEditingAccountId(null);
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingAccounts}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
                    >
                      {savingAccounts ? 'Saving...' : editingAccountId ? 'Update Account' : 'Add Account'}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={openAddAccountForm}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Receiving UPI Account
                </button>
              )}
            </div>
          )}

          {/* Tab 3: Cloud & Backup */}
          {activeTab === 'backup' && (
            <div className="space-y-5">
              {backupError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{backupError}</span>
                </div>
              )}

              {/* Owner Account & Cloud Status */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Cloud className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Connected to Private Firebase Cloud
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 truncate">
                      Owner account: {user?.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>

              {/* Backup & Export Section */}
              <section className="rounded-xl border border-slate-200 bg-[#F0FDFA]/50 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Database className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Backup & Export Data
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Download a complete copy of all patients, workers, attendance, replacements, payments, and invoices. Exporting never deletes or modifies your records and can be uploaded directly to Google Drive.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadJsonBackup}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Full Backup (JSON)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsvExport}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />
                    All Tables (CSV)
                  </button>
                </div>

                {backupNotice && (
                  <p className="text-xs text-emerald-800 flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{backupNotice}</span>
                  </p>
                )}
              </section>

              <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {data.patients.length} patients · {data.workers.length} workers · {data.invoices.length} invoices stored
                </span>
                {data.patients.length === 0 && (
                  <button
                    type="button"
                    disabled={loadingSample}
                    onClick={() => void handleLoadSample()}
                    className="min-h-[36px] text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
                  >
                    {loadingSample ? 'Loading sample...' : 'Load optional sample data'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Install CareFlow */}
          {activeTab === 'install' && (
            <div className="space-y-4">
              <PWAInstallSection />

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <p className="font-semibold text-slate-900">Privacy &amp; Data Sync</p>
                <p>
                  Installing CareFlow only adds a fast standalone launcher icon to your device. All patient records, attendance, wages, billing, and invoices remain protected behind your owner Google login in Firebase Firestore.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
