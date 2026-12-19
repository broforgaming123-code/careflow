import React from 'react';
import {
  BarChart3,
  CalendarCheck2,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  UserCheck,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineBanner } from './OfflineBanner';
import type { NavTab } from '../types/careflow';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAddPatient: () => void;
  onOpenSettings: () => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

const DESKTOP_NAV_ITEMS: {
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'patients', label: 'Patients', shortLabel: 'Patients', icon: Users },
  { id: 'workers', label: 'Workers', shortLabel: 'Workers', icon: UserCheck },
  { id: 'attendance', label: 'Attendance', shortLabel: 'Attendance', icon: CalendarCheck2 },
  { id: 'payments', label: 'Payments', shortLabel: 'Payments', icon: Wallet },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
];

// Clean 5-item mobile bottom bar; Reports & Settings live comfortably in the mobile top bar
const MOBILE_BOTTOM_NAV_ITEMS = DESKTOP_NAV_ITEMS.filter((item) => item.id !== 'reports');

export function Layout({
  activeTab,
  onSelectTab,
  onOpenAddPatient,
  onOpenSettings,
  pageTitle,
  pageSubtitle,
  headerAction,
  children,
}: LayoutProps) {
  const { data, user, isOnline, signOutUser } = useCareFlow();

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="px-6 pt-6 pb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 rounded-lg cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt=""
              className="w-8 h-8 rounded-lg shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              CareFlow
            </span>
          </button>
        </div>

        <div className="px-4 pb-5">
          <button
            type="button"
            onClick={onOpenAddPatient}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Add Patient
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-3 space-y-1 overflow-y-auto">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F0FDFA] text-[#0F766E] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#0F766E]' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <PWAInstallButton variant="sidebar" />
          <div className="px-2 flex items-center gap-2.5">
            {data.settings.bureauLogoUrl && (
              <img
                src={data.settings.bureauLogoUrl}
                alt=""
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white object-contain p-0.5 shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{data.settings.bureauName}</p>
              <p className="text-[11px] text-slate-500 truncate mt-0.5">{user?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              aria-label="Sign out"
              title="Sign out"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sticky Top Bar with safe-area top inset */}
      <header className="no-print lg:hidden sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="h-[54px] px-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <img
                src="/icon.svg"
                alt=""
                className="w-7 h-7 rounded-lg shrink-0"
              />
              <span className="font-display text-base font-bold tracking-tight text-slate-900">
                CareFlow
              </span>
            </button>

            {!isOnline && (
              <span
                role="status"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-semibold text-amber-900 whitespace-nowrap shrink-0"
              >
                <WifiOff className="w-3 h-3 shrink-0" />
                Offline
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('reports')}
              aria-label="Reports"
              aria-current={activeTab === 'reports' ? 'page' : undefined}
              className={`min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                activeTab === 'reports'
                  ? 'bg-[#F0FDFA] text-[#0F766E]'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={onOpenAddPatient}
              aria-label="Add Patient"
              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10">
        {/* Page Header */}
        <div className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-4 lg:py-5">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl lg:text-2xl font-bold tracking-tight text-slate-900 truncate">
                  {pageTitle}
                </h1>
                {!isOnline && (
                  <span
                    role="status"
                    className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-xs font-semibold text-amber-900 whitespace-nowrap shrink-0"
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    Offline
                  </span>
                )}
              </div>
              {pageSubtitle && (
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">{pageSubtitle}</p>
              )}
            </div>
            {headerAction && (
              <div className="flex items-center gap-3 shrink-0">{headerAction}</div>
            )}
          </div>
        </div>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="max-w-6xl mx-auto">
            <OfflineBanner />
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Fixed 5-Item Bottom Navigation with iOS Safe Area */}
      <nav
        aria-label="Mobile navigation"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="h-[62px] grid grid-cols-5 items-center px-1">
          {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors cursor-pointer ${
                  active ? 'text-[#0F766E] font-semibold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[#0F766E]"
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
