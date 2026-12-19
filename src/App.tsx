import React, { Suspense, lazy, useState } from 'react';
import { Plus } from 'lucide-react';
import { CareFlowProvider, useCareFlow } from './context/CareFlowContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { PatientsView } from './components/PatientsView';
import { WorkersView } from './components/WorkersView';
import { AttendanceView } from './components/AttendanceView';
import { PaymentsView } from './components/PaymentsView';
import { LoadingState } from './components/LoadingState';
import { LoginScreen } from './components/LoginScreen';
import type { InvoiceModalTarget } from './components/InvoiceModal';
import type { NavTab } from './types/careflow';

// Lazy-load heavier secondary views & modals for faster mobile initial load
const PatientProfileView = lazy(() =>
  import('./components/PatientProfileView').then((m) => ({ default: m.PatientProfileView }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const AddPatientModal = lazy(() =>
  import('./components/AddPatientModal').then((m) => ({ default: m.AddPatientModal }))
);
const AbsenceReplacementModal = lazy(() =>
  import('./components/AbsenceReplacementModal').then((m) => ({
    default: m.AbsenceReplacementModal,
  }))
);
const InvoiceModal = lazy(() =>
  import('./components/InvoiceModal').then((m) => ({ default: m.InvoiceModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

function CareFlowShell() {
  const { data, authReady, user, isAuthorizedOwner } = useCareFlow();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [paymentsSubTab, setPaymentsSubTab] = useState<'workers' | 'patients'>('workers');
  const [paymentsPeriodKey, setPaymentsPeriodKey] = useState<string | undefined>(undefined);
  const [addPatientOpen, setAddPatientOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [absenceTarget, setAbsenceTarget] = useState<{
    patientId: string;
    assignmentId: string;
    workerId: string;
    date: string;
  } | null>(null);

  const [invoiceTarget, setInvoiceTarget] = useState<InvoiceModalTarget | null>(null);

  if (!authReady || !user || !isAuthorizedOwner) {
    return <LoginScreen />;
  }

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab !== 'patients') {
      setSelectedPatientId(null);
    }
  };

  const handleNavigate = (
    tab: NavTab,
    options?: { patientId?: string; paymentTab?: 'workers' | 'patients'; periodKey?: string }
  ) => {
    setActiveTab(tab);
    if (tab === 'patients' && options?.patientId) {
      setSelectedPatientId(options.patientId);
    } else if (tab !== 'patients') {
      setSelectedPatientId(null);
    }
    if (tab === 'payments') {
      if (options?.paymentTab) setPaymentsSubTab(options.paymentTab);
      if (options?.periodKey) setPaymentsPeriodKey(options.periodKey);
    }
  };

  const selectedPatient = selectedPatientId
    ? data.patients.find((p) => p.id === selectedPatientId)
    : null;

  const pageMeta: Record<NavTab, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Daily attendance, current period financials, and items needing attention',
    },
    patients: {
      title: selectedPatient ? selectedPatient.name : 'Patients',
      subtitle: selectedPatient
        ? 'Patient profile, shift attendance calendar, and billing'
        : 'Manage active, on-hold, and completed patient services',
    },
    workers: {
      title: 'Workers',
      subtitle: 'Nurses, caretakers, assignment history, and earnings',
    },
    attendance: {
      title: 'Attendance',
      subtitle: 'Workers are Present by default — only mark absences or add replacements',
    },
    payments: {
      title: 'Payments',
      subtitle: 'Bi-monthly payment periods (1st–15th and 16th–End of month)',
    },
    reports: {
      title: 'Reports',
      subtitle: 'Daily operations, patient billing, worker attendance, wages, replacements, and profit',
    },
  };

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenAddPatient={() => setAddPatientOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        pageTitle={pageMeta[activeTab].title}
        pageSubtitle={pageMeta[activeTab].subtitle}
        headerAction={
          activeTab === 'patients' && !selectedPatient ? (
            <button
              type="button"
              onClick={() => setAddPatientOpen(true)}
              className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Patient
            </button>
          ) : undefined
        }
      >
        {activeTab === 'dashboard' && (
          <DashboardView
            onNavigate={handleNavigate}
            onOpenAddPatient={() => setAddPatientOpen(true)}
          />
        )}

        {activeTab === 'patients' && !selectedPatientId && (
          <PatientsView
            onSelectPatient={(id) => setSelectedPatientId(id)}
            onOpenAddPatient={() => setAddPatientOpen(true)}
          />
        )}

        {activeTab === 'patients' && selectedPatientId && (
          <Suspense fallback={<LoadingState label="Opening patient profile..." />}>
            <PatientProfileView
              patientId={selectedPatientId}
              onBack={() => setSelectedPatientId(null)}
              onOpenInvoice={(patientId, periodKey, options) =>
                setInvoiceTarget({
                  patientId,
                  periodKey,
                  invoiceId: options?.invoiceId,
                  initialMode: options?.initialMode,
                })
              }
              onOpenAbsenceModal={(params) => setAbsenceTarget(params)}
            />
          </Suspense>
        )}

        {activeTab === 'workers' && <WorkersView />}

        {activeTab === 'attendance' && (
          <AttendanceView
            onOpenAbsenceModal={(params) => setAbsenceTarget(params)}
            onSelectPatient={(id) => {
              setSelectedPatientId(id);
              setActiveTab('patients');
            }}
          />
        )}

        {activeTab === 'payments' && (
          <PaymentsView
            initialSubTab={paymentsSubTab}
            initialPeriodKey={paymentsPeriodKey}
            onOpenInvoice={(patientId, periodKey, options) =>
              setInvoiceTarget({
                patientId,
                periodKey,
                invoiceId: options?.invoiceId,
                initialMode: options?.initialMode,
              })
            }
          />
        )}

        {activeTab === 'reports' && (
          <Suspense fallback={<LoadingState label="Loading bureau reports..." />}>
            <ReportsView
              onSelectPatient={(id) => {
                setSelectedPatientId(id);
                setActiveTab('patients');
              }}
            />
          </Suspense>
        )}
      </Layout>

      {addPatientOpen && (
        <Suspense fallback={null}>
          <AddPatientModal
            open={addPatientOpen}
            onClose={() => setAddPatientOpen(false)}
            onCreated={(newPatientId) => {
              setActiveTab('patients');
              setSelectedPatientId(newPatientId);
            }}
          />
        </Suspense>
      )}

      {absenceTarget && (
        <Suspense fallback={null}>
          <AbsenceReplacementModal
            target={absenceTarget}
            onClose={() => setAbsenceTarget(null)}
          />
        </Suspense>
      )}

      {invoiceTarget && (
        <Suspense fallback={null}>
          <InvoiceModal
            target={invoiceTarget}
            onClose={() => setInvoiceTarget(null)}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CareFlowProvider>
        <CareFlowShell />
      </CareFlowProvider>
    </ErrorBoundary>
  );
}
