import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  logFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  addDaysISO,
  generateId,
  getTodayISO,
  parsePeriodKey,
} from '../lib/calculations';
import {
  createDefaultBureauSettings,
  hydrateBureauSettings,
} from '../lib/bureauDefaults';
import {
  buildImmutableInvoiceSnapshot,
  getNextUniqueInvoiceNumber,
  mapInvoiceStatusToPatientPaymentStatus,
} from '../lib/invoicing';
import { createSampleBureauData } from '../lib/seedData';
import {
  formatFriendlyError,
  isAuthorizedOwnerEmail,
  isValidISODate,
  makeSafeDocId,
  validateBureauSettingsInput,
  validatePatientInput,
  validatePaymentAccountInput,
  validatePositiveAmount,
  validateReplacementInput,
  validateWorkerInput,
} from '../lib/validation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  Assignment,
  AttendanceException,
  BillingMethod,
  BureauSettings,
  CareFlowData,
  ComputedPatientBilling,
  ComputedWorkerPayable,
  DutyType,
  InvoiceRecord,
  Patient,
  PatientPaymentRecord,
  PatientPaymentStatus,
  PatientStatus,
  PaymentAccount,
  Replacement,
  ShiftType,
  Worker,
  WorkerPaymentRecord,
} from '../types/careflow';

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in (val as Timestamp)) {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function createEmptyBureauData(ownerId: string, ownerName?: string): CareFlowData {
  return {
    patients: [],
    workers: [],
    assignments: [],
    attendanceExceptions: [],
    replacements: [],
    workerPayments: [],
    patientPayments: [],
    invoices: [],
    notifications: [],
    settings: createDefaultBureauSettings(ownerId, ownerName),
  };
}

export interface AddPatientInput {
  dutyType: DutyType;
  name: string;
  phone: string;
  address: string;
  serviceStartDate: string;
  billingMethod: BillingMethod;
  dailyRate: number;
  notes?: string;
  workers: {
    existingWorkerId?: string;
    name: string;
    phone: string;
    designation: string;
    upiId?: string;
    shift: ShiftType;
    dailyWage: number;
    billingRate?: number;
  }[];
}

export interface AddReplacementInput {
  patientId: string;
  originalAssignmentId: string;
  originalWorkerId: string;
  shift: ShiftType;
  startDate: string;
  days: number;
  dailyWage: number;
  existingWorkerId?: string;
  replacementWorkerName: string;
  replacementWorkerPhone: string;
  replacementWorkerDesignation: string;
  reason?: string;
}

export interface HandoverWorkerInput {
  oldAssignmentId: string;
  endDate: string;
  newStartDate: string;
  existingWorkerId?: string;
  name: string;
  phone: string;
  designation: string;
  upiId?: string;
  dailyWage: number;
}

interface CareFlowContextValue {
  data: CareFlowData;
  user: User | null;
  authReady: boolean;
  isAuthorizedOwner: boolean;
  loadingCloud: boolean;
  isCloudSynced: boolean;
  isOnline: boolean;
  cloudError: string | null;
  actionError: string | null;
  clearActionError: () => void;
  retryCloudConnection: () => void;
  todayISO: string;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  loadSampleDataToCloud: () => Promise<void>;
  addPatientWithWorkers: (input: AddPatientInput) => Promise<string>;
  updatePatientDetails: (
    patientId: string,
    patch: {
      name: string;
      phone: string;
      address: string;
      billingMethod: BillingMethod;
      notes?: string;
    }
  ) => Promise<void>;
  updatePatientStatus: (
    patientId: string,
    status: PatientStatus,
    serviceEndDate?: string
  ) => Promise<void>;
  schedulePatientRateChange: (
    patientId: string,
    effectiveFrom: string,
    newDailyRate: number,
    shiftBillingRates?: Partial<Record<ShiftType, number>>
  ) => Promise<void>;
  scheduleWorkerWageChange: (
    assignmentId: string,
    effectiveFrom: string,
    newDailyWage: number
  ) => Promise<void>;
  handoverWorkerAssignment: (input: HandoverWorkerInput) => Promise<void>;
  updateWorkerProfile: (
    workerId: string,
    patch: { name: string; phone: string; designation: string; upiId?: string }
  ) => Promise<void>;
  markWorkerAbsent: (params: {
    patientId: string;
    assignmentId: string;
    workerId: string;
    date: string;
    reason?: string;
  }) => Promise<void>;
  markWorkerPresent: (assignmentId: string, date: string) => Promise<void>;
  addReplacementForAbsence: (input: AddReplacementInput) => Promise<void>;
  markWorkerPaymentPaid: (
    payable: ComputedWorkerPayable,
    details: { paymentMethod: string; upiRef?: string; paidDate?: string }
  ) => Promise<void>;
  recordPatientPayment: (
    billing: ComputedPatientBilling,
    details: {
      amountReceived: number;
      paymentMode: string;
      paidDate?: string;
      receivingUpiId?: string;
      receivingAccountName?: string;
      invoiceNumber?: string;
      notes?: string;
    }
  ) => Promise<void>;
  confirmInvoicePayment: (
    invoice: InvoiceRecord,
    details: {
      amountReceived: number;
      paymentMode: string;
      paidDate?: string;
      receivingUpiId?: string;
      receivingAccountName?: string;
      notes?: string;
    }
  ) => Promise<void>;
  createInvoiceSnapshot: (billing: ComputedPatientBilling) => Promise<InvoiceRecord>;
  updateBureauSettings: (patch: {
    bureauName: string;
    bureauPhone: string;
    bureauAddress: string;
    bureauEmail: string;
    bureauLogoUrl: string;
    bureauUpiId?: string;
    ownerName: string;
    paymentAccounts?: PaymentAccount[];
  }) => Promise<void>;
  updatePaymentAccounts: (accounts: PaymentAccount[]) => Promise<void>;
}

const CareFlowContext = createContext<CareFlowContextValue | null>(null);

export function CareFlowProvider({ children }: { children: React.ReactNode }) {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [cloudData, setCloudData] = useState<CareFlowData | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);
  const inFlightOpsRef = useRef<Set<string>>(new Set());
  const todayISO = useMemo(() => getTodayISO(), []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setCloudData(null);
        setLoadingCloud(false);
        setCloudError(null);
        setActionError(null);
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;
  const isAuthorizedOwner = Boolean(
    user && user.emailVerified && isAuthorizedOwnerEmail(user.email)
  );

  // Subscribe to Firestore collections ONLY when authenticated as the authorized bureau owner
  useEffect(() => {
    if (!authReady || !uid || !isAuthorizedOwner) {
      setCloudData(null);
      setLoadingCloud(false);
      return;
    }

    setLoadingCloud(true);
    setCloudError(null);
    setCloudData(createEmptyBureauData(uid, user?.displayName || 'Bureau Owner'));

    const unsubscribers: (() => void)[] = [];
    const settledKeys = new Set<string>();
    const totalCollections = 10;

    const markSettled = (colKey: string) => {
      settledKeys.add(colKey);
      if (settledKeys.size >= totalCollections) {
        setLoadingCloud(false);
      }
    };

    const bindCollection = <T extends { id: string }>(
      colName: string,
      key: keyof Omit<CareFlowData, 'settings'>,
      transform: (id: string, raw: Record<string, unknown>) => T,
      maxDocs = 500
    ) => {
      const q = query(collection(db, colName), where('ownerId', '==', uid), limit(maxDocs));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) =>
            transform(d.id, d.data() as Record<string, unknown>)
          );
          setCloudData((prev) => (prev ? { ...prev, [key]: items } : prev));
          setCloudError(null);
          markSettled(colName);
        },
        (error) => {
          logFirestoreError(error, OperationType.LIST, colName);
          setCloudError(
            formatFriendlyError(
              error,
              'Unable to load bureau records from cloud storage. Please check your internet connection and retry.'
            )
          );
          markSettled(colName);
        }
      );
      unsubscribers.push(unsub);
    };

    bindCollection<Patient>('patients', 'patients', (id, d) => ({
      ...(d as unknown as Patient),
      id,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    }));
    bindCollection<Worker>('workers', 'workers', (id, d) => ({
      ...(d as unknown as Worker),
      id,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    }));
    bindCollection<Assignment>('assignments', 'assignments', (id, d) => ({
      ...(d as unknown as Assignment),
      id,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    }));
    bindCollection<AttendanceException>('attendanceExceptions', 'attendanceExceptions', (id, d) => ({
      ...(d as unknown as AttendanceException),
      id,
      createdAt: toIsoString(d.createdAt),
    }));
    bindCollection<Replacement>('replacements', 'replacements', (id, d) => ({
      ...(d as unknown as Replacement),
      id,
      createdAt: toIsoString(d.createdAt),
    }));
    bindCollection<WorkerPaymentRecord>('workerPayments', 'workerPayments', (id, d) => ({
      ...(d as unknown as WorkerPaymentRecord),
      id,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    }));
    bindCollection<PatientPaymentRecord>('patientPayments', 'patientPayments', (id, d) => ({
      ...(d as unknown as PatientPaymentRecord),
      id,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    }));
    bindCollection<InvoiceRecord>('invoices', 'invoices', (id, d) => ({
      ...(d as unknown as InvoiceRecord),
      id,
      createdAt: toIsoString(d.createdAt),
      updatedAt: d.updatedAt ? toIsoString(d.updatedAt) : undefined,
      finalizedAt: d.finalizedAt ? toIsoString(d.finalizedAt) : undefined,
    }));
    bindCollection('notifications', 'notifications', (id, d) => ({
      ...(d as unknown as CareFlowData['notifications'][number]),
      id,
      createdAt: toIsoString(d.createdAt),
    }));

    const settingsQ = query(collection(db, 'settings'), where('ownerId', '==', uid), limit(1));
    const unsubSettings = onSnapshot(
      settingsQ,
      (snap) => {
        if (!snap.empty) {
          const d = snap.docs[0].data() as Record<string, unknown>;
          const hydrated = hydrateBureauSettings(
            { ...d, updatedAt: toIsoString(d.updatedAt) },
            uid,
            user?.displayName || undefined
          );
          setCloudData((prev) => (prev ? { ...prev, settings: hydrated } : prev));
        }
        markSettled('settings');
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, 'settings');
        setCloudError(
          formatFriendlyError(
            error,
            'Unable to load bureau settings. Please check your connection and retry.'
          )
        );
        markSettled('settings');
      }
    );
    unsubscribers.push(unsubSettings);

    return () => {
      unsubscribers.forEach((u) => u());
    };
  }, [authReady, uid, isAuthorizedOwner, user?.displayName, reconnectTick]);

  const isCloudSynced = Boolean(user && isAuthorizedOwner && cloudData);
  const emptyFallback = useMemo(
    () => createEmptyBureauData(uid || '', user?.displayName || 'Bureau Owner'),
    [uid, user?.displayName]
  );
  const data = isCloudSynced && cloudData ? cloudData : emptyFallback;

  const clearActionError = useCallback(() => setActionError(null), []);
  const retryCloudConnection = useCallback(() => {
    setCloudError(null);
    setReconnectTick((t) => t + 1);
  }, []);

  /**
   * Central safety gate for every Firestore mutation:
   * 1. Requires online connectivity (no silent offline drops or phantom saves)
   * 2. Requires authenticated & authorized owner
   * 3. Prevents duplicate concurrent submissions via in-flight operation lock
   * 4. Logs structured Firestore diagnostics and surfaces a clear user-facing error
   */
  const executeMutation = useCallback(
    async <T,>(
      opKey: string,
      opType: OperationType,
      path: string,
      fn: (ownerUid: string) => Promise<T>
    ): Promise<T> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const msg =
          'You are currently offline. Please reconnect to the internet and try again.';
        setActionError(msg);
        throw new Error(msg);
      }
      if (!uid || !isAuthorizedOwner) {
        const msg =
          'Please sign in with the authorized CareFlow owner account to save changes.';
        setActionError(msg);
        throw new Error(msg);
      }
      if (inFlightOpsRef.current.has(opKey)) {
        throw new Error('This save is already in progress. Please wait a moment.');
      }

      inFlightOpsRef.current.add(opKey);
      setActionError(null);
      try {
        return await fn(uid);
      } catch (error) {
        logFirestoreError(error, opType, path);
        const friendly = formatFriendlyError(
          error,
          'Unable to save changes. Please check your internet connection and try again.'
        );
        setActionError(friendly);
        throw new Error(friendly);
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [uid, isAuthorizedOwner]
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      throw new Error(
        formatFriendlyError(error, 'Unable to complete Google sign-in. Please try again.')
      );
    }
  }, []);

  const signOutUser = useCallback(async () => {
    try {
      await signOut(auth);
      setCloudData(null);
      setCloudError(null);
      setActionError(null);
    } catch (error) {
      throw new Error(formatFriendlyError(error, 'Unable to sign out. Please try again.'));
    }
  }, []);

  // Optional sample data loader — strictly manual and only allowed when database is empty
  const loadSampleDataToCloud = useCallback(async () => {
    await executeMutation('seed_sample', OperationType.WRITE, 'batch_seed', async (ownerUid) => {
      const existingPatients = await getDocs(
        query(collection(db, 'patients'), where('ownerId', '==', ownerUid), limit(1))
      );
      if (!existingPatients.empty) {
        throw new Error('Your bureau already has live patient records. Sample data was not loaded.');
      }

      const sample = createSampleBureauData(ownerUid);
      const batch = writeBatch(db);
      for (const p of sample.patients) {
        const { id, ...rest } = p;
        const payload: Record<string, unknown> = {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!payload.serviceEndDate) delete payload.serviceEndDate;
        if (!payload.notes) delete payload.notes;
        batch.set(doc(db, 'patients', id), payload);
      }
      for (const w of sample.workers) {
        const { id, ...rest } = w;
        const payload: Record<string, unknown> = {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!payload.upiId) delete payload.upiId;
        batch.set(doc(db, 'workers', id), payload);
      }
      for (const a of sample.assignments) {
        const { id, ...rest } = a;
        const payload: Record<string, unknown> = {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!payload.endDate) delete payload.endDate;
        if (payload.billingRate === undefined) delete payload.billingRate;
        if (!payload.billingRateHistory) delete payload.billingRateHistory;
        batch.set(doc(db, 'assignments', id), payload);
      }
      for (const ex of sample.attendanceExceptions) {
        const { id, ...rest } = ex;
        const payload: Record<string, unknown> = { ...rest, createdAt: serverTimestamp() };
        if (!payload.reason) delete payload.reason;
        if (!payload.replacementId) delete payload.replacementId;
        batch.set(doc(db, 'attendanceExceptions', id), payload);
      }
      for (const r of sample.replacements) {
        const { id, ...rest } = r;
        batch.set(doc(db, 'replacements', id), { ...rest, createdAt: serverTimestamp() });
      }
      for (const wp of sample.workerPayments) {
        const { id, ...rest } = wp;
        const payload: Record<string, unknown> = {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!payload.assignmentId) delete payload.assignmentId;
        if (!payload.replacementId) delete payload.replacementId;
        batch.set(doc(db, 'workerPayments', id), payload);
      }
      for (const pp of sample.patientPayments) {
        const { id, ...rest } = pp;
        const payload: Record<string, unknown> = {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!payload.notes) delete payload.notes;
        batch.set(doc(db, 'patientPayments', id), payload);
      }
      for (const inv of sample.invoices) {
        const { id, ...rest } = inv;
        batch.set(doc(db, 'invoices', id), { ...rest, createdAt: serverTimestamp() });
      }
      batch.set(doc(db, 'settings', ownerUid), {
        ...sample.settings,
        ownerId: ownerUid,
        seeded: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    });
  }, [executeMutation]);

  const addPatientWithWorkers = useCallback(
    async (input: AddPatientInput): Promise<string> => {
      const dayWorker = input.workers.find((w) => w.shift === 'Day');
      const nightWorker = input.workers.find((w) => w.shift === 'Night');
      const patientErr = validatePatientInput({
        name: input.name,
        phone: input.phone,
        address: input.address,
        dutyType: input.dutyType,
        serviceStartDate: input.serviceStartDate,
        dailyRate: input.dailyRate,
        dayShiftRate: dayWorker?.billingRate,
        nightShiftRate: nightWorker?.billingRate,
      });
      if (patientErr) throw new Error(patientErr);

      if (!input.workers.length) {
        throw new Error('At least one assigned worker is required.');
      }
      for (const wInput of input.workers) {
        const wErr = validateWorkerInput(
          {
            name: wInput.name,
            phone: wInput.phone,
            designation: wInput.designation,
            dailyWage: wInput.dailyWage,
            upiId: wInput.upiId,
          },
          `${wInput.shift} worker`,
          true
        );
        if (wErr) throw new Error(wErr);
      }

      const opKey = `add_patient_${input.name.trim().toLowerCase()}_${input.phone.trim()}`;
      return executeMutation(opKey, OperationType.CREATE, 'patients', async (ownerUid) => {
        const nowIso = new Date().toISOString();
        const patientId = generateId('pat');
        const roundedRate = Math.round(input.dailyRate);

        const newPatient: Patient = {
          id: patientId,
          ownerId: ownerUid,
          name: input.name.trim().slice(0, 120),
          phone: input.phone.trim().slice(0, 24),
          address: input.address.trim().slice(0, 300),
          dutyType: input.dutyType,
          serviceStartDate: input.serviceStartDate,
          billingMethod: input.billingMethod,
          dailyRate: roundedRate,
          rateHistory: [{ effectiveFrom: input.serviceStartDate, rate: roundedRate }],
          status: 'Active',
          notes: input.notes?.trim().slice(0, 500) || undefined,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const newWorkers: Worker[] = [];
        const updatedExistingWorkerIds: string[] = [];
        const newAssignments: Assignment[] = [];

        for (const wInput of input.workers) {
          let workerId = wInput.existingWorkerId;
          if (!workerId) {
            workerId = generateId('wrk');
            newWorkers.push({
              id: workerId,
              ownerId: ownerUid,
              name: wInput.name.trim().slice(0, 120),
              phone: wInput.phone.trim().slice(0, 24),
              designation: wInput.designation.trim().slice(0, 80),
              upiId: wInput.upiId?.trim().slice(0, 100) || undefined,
              status: 'Active',
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          } else {
            updatedExistingWorkerIds.push(workerId);
          }

          const asgId = generateId('asg');
          const wage = Math.round(wInput.dailyWage);
          const shiftBillingRate =
            typeof wInput.billingRate === 'number' &&
            Number.isFinite(wInput.billingRate) &&
            wInput.billingRate >= 0
              ? Math.round(wInput.billingRate)
              : undefined;

          newAssignments.push({
            id: asgId,
            ownerId: ownerUid,
            patientId,
            workerId,
            shift: wInput.shift,
            startDate: input.serviceStartDate,
            dailyWage: wage,
            wageHistory: [{ effectiveFrom: input.serviceStartDate, rate: wage }],
            ...(shiftBillingRate !== undefined
              ? {
                  billingRate: shiftBillingRate,
                  billingRateHistory: [
                    { effectiveFrom: input.serviceStartDate, rate: shiftBillingRate },
                  ],
                }
              : {}),
            status: 'Active',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }

        const batch = writeBatch(db);
        const { id: pId, ...pRest } = newPatient;
        const pPayload: Record<string, unknown> = {
          ...pRest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!pPayload.notes) delete pPayload.notes;
        batch.set(doc(db, 'patients', pId), pPayload);

        for (const w of newWorkers) {
          const { id: wId, ...wRest } = w;
          const wPayload: Record<string, unknown> = {
            ...wRest,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (!wPayload.upiId) delete wPayload.upiId;
          batch.set(doc(db, 'workers', wId), wPayload);
        }

        for (const existingWId of updatedExistingWorkerIds) {
          batch.update(doc(db, 'workers', existingWId), {
            status: 'Active',
            updatedAt: serverTimestamp(),
          });
        }

        for (const a of newAssignments) {
          const { id: aId, ...aRest } = a;
          const aPayload: Record<string, unknown> = {
            ...aRest,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (aPayload.billingRate === undefined) delete aPayload.billingRate;
          if (!aPayload.billingRateHistory) delete aPayload.billingRateHistory;
          batch.set(doc(db, 'assignments', aId), aPayload);
        }

        await batch.commit();
        return patientId;
      });
    },
    [executeMutation]
  );

  const updatePatientDetails = useCallback(
    async (
      patientId: string,
      patch: {
        name: string;
        phone: string;
        address: string;
        billingMethod: BillingMethod;
        notes?: string;
      }
    ) => {
      const existingPatient = data.patients.find((p) => p.id === patientId);
      if (!existingPatient) throw new Error('Patient record not found.');

      const valErr = validatePatientInput({
        name: patch.name,
        phone: patch.phone,
        address: patch.address,
        dutyType: existingPatient.dutyType,
        serviceStartDate: existingPatient.serviceStartDate,
        dailyRate: existingPatient.dailyRate,
        dayShiftRate: existingPatient.dailyRate,
        nightShiftRate: existingPatient.dailyRate,
      });
      if (valErr) throw new Error(valErr);

      await executeMutation(
        `upd_patient_${patientId}`,
        OperationType.UPDATE,
        `patients/${patientId}`,
        async () => {
          await updateDoc(doc(db, 'patients', patientId), {
            name: patch.name.trim().slice(0, 120),
            phone: patch.phone.trim().slice(0, 24),
            address: patch.address.trim().slice(0, 300),
            billingMethod: patch.billingMethod,
            notes: (patch.notes || '').trim().slice(0, 500),
            updatedAt: serverTimestamp(),
          });
        }
      );
    },
    [data.patients, executeMutation]
  );

  const updatePatientStatus = useCallback(
    async (patientId: string, status: PatientStatus, serviceEndDate?: string) => {
      const effectiveEnd = status === 'Completed' ? serviceEndDate || todayISO : '';
      if (effectiveEnd && !isValidISODate(effectiveEnd)) {
        throw new Error('Please choose a valid service end date.');
      }
      const activeAsgs = data.assignments.filter(
        (a) => a.patientId === patientId && a.status === 'Active'
      );

      await executeMutation(
        `status_patient_${patientId}`,
        OperationType.UPDATE,
        `patients/${patientId}`,
        async () => {
          const batch = writeBatch(db);
          batch.update(doc(db, 'patients', patientId), {
            status,
            serviceEndDate: effectiveEnd,
            updatedAt: serverTimestamp(),
          });
          if (status === 'Completed') {
            for (const asg of activeAsgs) {
              batch.update(doc(db, 'assignments', asg.id), {
                status: 'Ended',
                endDate: effectiveEnd,
                updatedAt: serverTimestamp(),
              });
            }
          }
          await batch.commit();
        }
      );
    },
    [data.assignments, todayISO, executeMutation]
  );

  const schedulePatientRateChange = useCallback(
    async (
      patientId: string,
      effectiveFrom: string,
      newDailyRate: number,
      shiftBillingRates?: Partial<Record<ShiftType, number>>
    ) => {
      const patient = data.patients.find((p) => p.id === patientId);
      if (!patient) throw new Error('Patient record not found.');
      if (!isValidISODate(effectiveFrom)) {
        throw new Error('Please choose a valid effective date.');
      }
      const rateErr = validatePositiveAmount(newDailyRate, 'Patient daily rate');
      if (rateErr) throw new Error(rateErr);

      if (shiftBillingRates) {
        for (const [shift, val] of Object.entries(shiftBillingRates)) {
          if (val !== undefined) {
            const shiftErr = validatePositiveAmount(val, `${shift} shift rate`);
            if (shiftErr) throw new Error(shiftErr);
          }
        }
      }

      const rate = Math.round(newDailyRate);
      const nextHistory = [
        ...patient.rateHistory.filter((h) => h.effectiveFrom !== effectiveFrom),
        { effectiveFrom, rate },
      ]
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
        .slice(-20);

      const activeShiftUpdates: {
        id: string;
        billingRate: number;
        billingRateHistory: { effectiveFrom: string; rate: number }[];
      }[] = [];

      if (shiftBillingRates) {
        const activePatientAsgs = data.assignments.filter(
          (a) => a.patientId === patientId && a.status === 'Active'
        );
        for (const asg of activePatientAsgs) {
          const shiftNewRate = shiftBillingRates[asg.shift];
          if (typeof shiftNewRate === 'number' && shiftNewRate > 0) {
            const roundedShift = Math.round(shiftNewRate);
            const existingShiftHist =
              asg.billingRateHistory && asg.billingRateHistory.length > 0
                ? asg.billingRateHistory
                : [
                    {
                      effectiveFrom: asg.startDate,
                      rate:
                        asg.billingRate ??
                        (patient.dutyType === '24h_two'
                          ? asg.shift === 'Night'
                            ? patient.dailyRate - Math.floor(patient.dailyRate / 2)
                            : Math.floor(patient.dailyRate / 2)
                          : patient.dailyRate),
                    },
                  ];
            const nextShiftHist = [
              ...existingShiftHist.filter((h) => h.effectiveFrom !== effectiveFrom),
              { effectiveFrom, rate: roundedShift },
            ]
              .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
              .slice(-20);
            activeShiftUpdates.push({
              id: asg.id,
              billingRate: roundedShift,
              billingRateHistory: nextShiftHist,
            });
          }
        }
      }

      await executeMutation(
        `rate_patient_${patientId}`,
        OperationType.UPDATE,
        `patients/${patientId}`,
        async () => {
          const batch = writeBatch(db);
          batch.update(doc(db, 'patients', patientId), {
            dailyRate: rate,
            rateHistory: nextHistory,
            updatedAt: serverTimestamp(),
          });
          for (const upd of activeShiftUpdates) {
            batch.update(doc(db, 'assignments', upd.id), {
              billingRate: upd.billingRate,
              billingRateHistory: upd.billingRateHistory,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
      );
    },
    [data.patients, data.assignments, executeMutation]
  );

  const scheduleWorkerWageChange = useCallback(
    async (assignmentId: string, effectiveFrom: string, newDailyWage: number) => {
      const assignment = data.assignments.find((a) => a.id === assignmentId);
      if (!assignment) throw new Error('Assignment record not found.');
      if (!isValidISODate(effectiveFrom)) {
        throw new Error('Please choose a valid effective date.');
      }
      const wageErr = validatePositiveAmount(newDailyWage, 'Worker daily wage');
      if (wageErr) throw new Error(wageErr);

      const rate = Math.round(newDailyWage);
      const nextHistory = [
        ...assignment.wageHistory.filter((h) => h.effectiveFrom !== effectiveFrom),
        { effectiveFrom, rate },
      ]
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
        .slice(-20);

      await executeMutation(
        `wage_asg_${assignmentId}`,
        OperationType.UPDATE,
        `assignments/${assignmentId}`,
        async () => {
          await updateDoc(doc(db, 'assignments', assignmentId), {
            dailyWage: rate,
            wageHistory: nextHistory,
            updatedAt: serverTimestamp(),
          });
        }
      );
    },
    [data.assignments, executeMutation]
  );

  const handoverWorkerAssignment = useCallback(
    async (input: HandoverWorkerInput) => {
      const oldAsg = data.assignments.find((a) => a.id === input.oldAssignmentId);
      if (!oldAsg) throw new Error('Original assignment not found.');
      if (!isValidISODate(input.endDate) || !isValidISODate(input.newStartDate)) {
        throw new Error('Please choose valid handover dates.');
      }
      const workerErr = validateWorkerInput(
        {
          name: input.name,
          phone: input.phone,
          designation: input.designation,
          dailyWage: input.dailyWage,
          upiId: input.upiId,
        },
        'New worker',
        true
      );
      if (workerErr) throw new Error(workerErr);

      await executeMutation(
        `handover_${input.oldAssignmentId}`,
        OperationType.WRITE,
        'assignments',
        async (ownerUid) => {
          const nowIso = new Date().toISOString();
          let newWorkerId = input.existingWorkerId;
          let createdWorker: Worker | null = null;
          if (!newWorkerId) {
            newWorkerId = generateId('wrk');
            createdWorker = {
              id: newWorkerId,
              ownerId: ownerUid,
              name: input.name.trim().slice(0, 120),
              phone: input.phone.trim().slice(0, 24),
              designation: input.designation.trim().slice(0, 80),
              upiId: input.upiId?.trim().slice(0, 100) || undefined,
              status: 'Active',
              createdAt: nowIso,
              updatedAt: nowIso,
            };
          }

          const wage = Math.round(input.dailyWage);
          const newAsg: Assignment = {
            id: generateId('asg'),
            ownerId: ownerUid,
            patientId: oldAsg.patientId,
            workerId: newWorkerId,
            shift: oldAsg.shift,
            startDate: input.newStartDate,
            dailyWage: wage,
            wageHistory: [{ effectiveFrom: input.newStartDate, rate: wage }],
            ...(typeof oldAsg.billingRate === 'number'
              ? {
                  billingRate: oldAsg.billingRate,
                  billingRateHistory: [
                    { effectiveFrom: input.newStartDate, rate: oldAsg.billingRate },
                  ],
                }
              : {}),
            status: 'Active',
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          const batch = writeBatch(db);
          batch.update(doc(db, 'assignments', oldAsg.id), {
            status: 'Ended',
            endDate: input.endDate,
            updatedAt: serverTimestamp(),
          });
          if (createdWorker) {
            const { id: wId, ...wRest } = createdWorker;
            const wPayload: Record<string, unknown> = {
              ...wRest,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (!wPayload.upiId) delete wPayload.upiId;
            batch.set(doc(db, 'workers', wId), wPayload);
          } else {
            batch.update(doc(db, 'workers', newWorkerId), {
              status: 'Active',
              updatedAt: serverTimestamp(),
            });
          }
          const { id: aId, ...aRest } = newAsg;
          batch.set(doc(db, 'assignments', aId), {
            ...aRest,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        }
      );
    },
    [data.assignments, executeMutation]
  );

  const updateWorkerProfile = useCallback(
    async (
      workerId: string,
      patch: { name: string; phone: string; designation: string; upiId?: string }
    ) => {
      const wErr = validateWorkerInput(patch, 'Worker', false);
      if (wErr) throw new Error(wErr);

      await executeMutation(
        `upd_worker_${workerId}`,
        OperationType.UPDATE,
        `workers/${workerId}`,
        async () => {
          await updateDoc(doc(db, 'workers', workerId), {
            name: patch.name.trim().slice(0, 120),
            phone: patch.phone.trim().slice(0, 24),
            designation: patch.designation.trim().slice(0, 80),
            upiId: (patch.upiId || '').trim().slice(0, 100),
            updatedAt: serverTimestamp(),
          });
        }
      );
    },
    [executeMutation]
  );

  const markWorkerAbsent = useCallback(
    async (params: {
      patientId: string;
      assignmentId: string;
      workerId: string;
      date: string;
      reason?: string;
    }) => {
      if (!isValidISODate(params.date)) {
        throw new Error('Please choose a valid attendance date.');
      }
      const existing = data.attendanceExceptions.find(
        (e) => e.assignmentId === params.assignmentId && e.date === params.date
      );
      if (existing) return;

      const exId = makeSafeDocId('ex', [params.assignmentId, params.date]);
      await executeMutation(
        `absent_${exId}`,
        OperationType.CREATE,
        `attendanceExceptions/${exId}`,
        async (ownerUid) => {
          const payload: Record<string, unknown> = {
            ownerId: ownerUid,
            patientId: params.patientId,
            assignmentId: params.assignmentId,
            workerId: params.workerId,
            date: params.date,
            status: 'Absent',
            createdAt: serverTimestamp(),
          };
          const trimmedReason = params.reason?.trim().slice(0, 200);
          if (trimmedReason) payload.reason = trimmedReason;
          await setDoc(doc(db, 'attendanceExceptions', exId), payload);
        }
      );
    },
    [data.attendanceExceptions, executeMutation]
  );

  const markWorkerPresent = useCallback(
    async (assignmentId: string, date: string) => {
      const existing = data.attendanceExceptions.find(
        (e) => e.assignmentId === assignmentId && e.date === date
      );
      if (!existing) return;

      // Protect historical replacement records from becoming orphaned or double-billed
      const linkedReplacement = data.replacements.find(
        (r) =>
          r.id === existing.replacementId ||
          (r.originalAssignmentId === assignmentId &&
            date >= r.startDate &&
            date <= r.endDate)
      );
      if (linkedReplacement) {
        const msg =
          'A replacement worker is already recorded for this date. Historical replacement records are preserved to keep billing and wages accurate.';
        setActionError(msg);
        throw new Error(msg);
      }

      await executeMutation(
        `present_${existing.id}`,
        OperationType.DELETE,
        `attendanceExceptions/${existing.id}`,
        async () => {
          await deleteDoc(doc(db, 'attendanceExceptions', existing.id));
        }
      );
    },
    [data.attendanceExceptions, data.replacements, executeMutation]
  );

  const addReplacementForAbsence = useCallback(
    async (input: AddReplacementInput) => {
      const repErr = validateReplacementInput({
        replacementWorkerName: input.replacementWorkerName,
        replacementWorkerPhone: input.replacementWorkerPhone,
        replacementWorkerDesignation: input.replacementWorkerDesignation,
        shift: input.shift,
        startDate: input.startDate,
        days: Math.round(input.days),
        dailyWage: input.dailyWage,
      });
      if (repErr) throw new Error(repErr);

      const days = Math.round(input.days);
      const endDate = addDaysISO(input.startDate, days - 1);

      // Prevent overlapping duplicate replacement on the same shift & dates
      const overlap = data.replacements.find(
        (r) =>
          r.originalAssignmentId === input.originalAssignmentId &&
          r.startDate <= endDate &&
          r.endDate >= input.startDate
      );
      if (overlap) {
        throw new Error(
          `A replacement (${overlap.replacementWorkerName}) is already scheduled during these dates.`
        );
      }

      const opKey = `rep_${input.originalAssignmentId}_${input.startDate}`;
      await executeMutation(opKey, OperationType.WRITE, 'replacements', async (ownerUid) => {
        const nowIso = new Date().toISOString();
        const repId = generateId('rep');

        let repWorkerId = input.existingWorkerId;
        let createdWorker: Worker | null = null;
        if (!repWorkerId) {
          repWorkerId = generateId('wrk');
          createdWorker = {
            id: repWorkerId,
            ownerId: ownerUid,
            name: input.replacementWorkerName.trim().slice(0, 120),
            phone: input.replacementWorkerPhone.trim().slice(0, 24),
            designation: input.replacementWorkerDesignation.trim().slice(0, 80),
            status: 'Available',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        }

        const newRep: Replacement = {
          id: repId,
          ownerId: ownerUid,
          patientId: input.patientId,
          originalAssignmentId: input.originalAssignmentId,
          originalWorkerId: input.originalWorkerId,
          replacementWorkerId: repWorkerId,
          replacementWorkerName: input.replacementWorkerName.trim().slice(0, 120),
          replacementWorkerPhone: input.replacementWorkerPhone.trim().slice(0, 24),
          replacementWorkerDesignation: input.replacementWorkerDesignation.trim().slice(0, 80),
          shift: input.shift,
          startDate: input.startDate,
          endDate,
          days,
          dailyWage: Math.round(input.dailyWage),
          createdAt: nowIso,
        };

        const coveredDates: string[] = [];
        for (let i = 0; i < days; i++) {
          coveredDates.push(addDaysISO(input.startDate, i));
        }

        const exceptionsToCreate: AttendanceException[] = [];
        const exceptionsToUpdate: AttendanceException[] = [];

        for (const d of coveredDates) {
          const found = data.attendanceExceptions.find(
            (e) => e.assignmentId === input.originalAssignmentId && e.date === d
          );
          if (found) {
            exceptionsToUpdate.push({
              ...found,
              replacementId: repId,
              reason: input.reason?.trim().slice(0, 200) || found.reason,
            });
          } else {
            exceptionsToCreate.push({
              id: makeSafeDocId('ex', [input.originalAssignmentId, d]),
              ownerId: ownerUid,
              patientId: input.patientId,
              assignmentId: input.originalAssignmentId,
              workerId: input.originalWorkerId,
              date: d,
              status: 'Absent',
              reason: input.reason?.trim().slice(0, 200) || undefined,
              replacementId: repId,
              createdAt: nowIso,
            });
          }
        }

        const batch = writeBatch(db);
        if (createdWorker) {
          const { id: wId, ...wRest } = createdWorker;
          batch.set(doc(db, 'workers', wId), {
            ...wRest,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const { id: rId, ...rRest } = newRep;
        batch.set(doc(db, 'replacements', rId), {
          ...rRest,
          createdAt: serverTimestamp(),
        });
        for (const ex of exceptionsToCreate) {
          const { id: eId, ...eRest } = ex;
          const payload: Record<string, unknown> = { ...eRest, createdAt: serverTimestamp() };
          if (!payload.reason) delete payload.reason;
          batch.set(doc(db, 'attendanceExceptions', eId), payload);
        }
        for (const ex of exceptionsToUpdate) {
          const patch: Record<string, unknown> = { replacementId: repId };
          if (ex.reason) patch.reason = ex.reason;
          batch.update(doc(db, 'attendanceExceptions', ex.id), patch);
        }
        await batch.commit();
      });
    },
    [data.attendanceExceptions, data.replacements, executeMutation]
  );

  const markWorkerPaymentPaid = useCallback(
    async (
      payable: ComputedWorkerPayable,
      details: { paymentMethod: string; upiRef?: string; paidDate?: string }
    ) => {
      if (payable.status === 'Paid') {
        throw new Error('This worker payment has already been recorded as Paid.');
      }
      const paidDate = details.paidDate || todayISO;
      if (!isValidISODate(paidDate)) {
        throw new Error('Please choose a valid payment date.');
      }
      const amtErr = validatePositiveAmount(payable.payableAmount, 'Worker payment amount', 10_000_000);
      if (amtErr) throw new Error(amtErr);

      // Deterministic document ID guarantees zero duplicate payment records
      const paymentId = payable.savedRecordId || makeSafeDocId('wp', [payable.key]);

      await executeMutation(
        `pay_worker_${paymentId}`,
        OperationType.WRITE,
        `workerPayments/${paymentId}`,
        async (ownerUid) => {
          if (payable.savedRecordId) {
            await updateDoc(doc(db, 'workerPayments', payable.savedRecordId), {
              status: 'Paid',
              paidDate,
              paymentMethod: details.paymentMethod.slice(0, 40),
              upiRef: details.upiRef?.trim().slice(0, 100) || '',
              presentDays: payable.presentDays,
              absentDays: payable.absentDays,
              grossAmount: payable.grossAmount,
              deductionAmount: payable.deductionAmount,
              payableAmount: payable.payableAmount,
              updatedAt: serverTimestamp(),
            });
          } else {
            const payload: Record<string, unknown> = {
              ownerId: ownerUid,
              workerId: payable.workerId,
              workerName: payable.workerName.slice(0, 120),
              patientId: payable.patientId,
              patientName: payable.patientName.slice(0, 120),
              isReplacement: payable.isReplacement,
              shift: payable.shift,
              periodKey: payable.periodKey,
              periodLabel: payable.periodLabel.slice(0, 60),
              dailyWage: payable.dailyWage,
              presentDays: payable.presentDays,
              absentDays: payable.absentDays,
              grossAmount: payable.grossAmount,
              deductionAmount: payable.deductionAmount,
              payableAmount: payable.payableAmount,
              status: 'Paid',
              paidDate,
              paymentMethod: details.paymentMethod.slice(0, 40),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (payable.assignmentId) payload.assignmentId = payable.assignmentId;
            if (payable.replacementId) payload.replacementId = payable.replacementId;
            const trimmedRef = details.upiRef?.trim().slice(0, 100);
            if (trimmedRef) payload.upiRef = trimmedRef;
            await setDoc(doc(db, 'workerPayments', paymentId), payload);
          }
        }
      );
    },
    [todayISO, executeMutation]
  );

  const recordPatientPayment = useCallback(
    async (
      billing: ComputedPatientBilling,
      details: {
        amountReceived: number;
        paymentMode: string;
        paidDate?: string;
        receivingUpiId?: string;
        receivingAccountName?: string;
        invoiceNumber?: string;
        notes?: string;
      }
    ) => {
      const amtErr = validatePositiveAmount(details.amountReceived, 'Amount received', 10_000_000);
      if (amtErr) throw new Error(amtErr);
      const paidDate = details.paidDate || todayISO;
      if (!isValidISODate(paidDate)) {
        throw new Error('Please choose a valid payment date.');
      }

      const existingInvoice = data.invoices.find(
        (i) => i.patientId === billing.patientId && i.periodKey === billing.periodKey
      );
      const effectiveTotal = existingInvoice ? existingInvoice.totalAmount : billing.totalBill;
      const period = parsePeriodKey(billing.periodKey);
      const newPaidAmount = Math.max(0, Math.round(billing.paidAmount + details.amountReceived));
      const { paymentStatus, invoiceStatus } = mapInvoiceStatusToPatientPaymentStatus(
        newPaidAmount,
        effectiveTotal,
        period.endDate,
        todayISO
      );

      // Deterministic ID guarantees one authoritative payment record per patient per period
      const paymentId =
        billing.savedRecordId || makeSafeDocId('pp', [billing.patientId, billing.periodKey]);
      const invoiceNumber = (details.invoiceNumber || existingInvoice?.invoiceNumber || '').trim().slice(0, 40);
      const receivingUpiId = (details.receivingUpiId || '').trim().slice(0, 100);
      const receivingAccountName = (details.receivingAccountName || '').trim().slice(0, 100);

      await executeMutation(
        `pay_patient_${paymentId}`,
        OperationType.WRITE,
        `patientPayments/${paymentId}`,
        async (ownerUid) => {
          const batch = writeBatch(db);
          if (billing.savedRecordId) {
            const updatePayload: Record<string, unknown> = {
              paidAmount: newPaidAmount,
              status: paymentStatus,
              paidDate,
              paymentMode: details.paymentMode.slice(0, 40),
              notes: details.notes?.trim().slice(0, 300) || '',
              billedDays: existingInvoice ? existingInvoice.totalDays : billing.billedDays,
              totalAmount: effectiveTotal,
              updatedAt: serverTimestamp(),
            };
            if (invoiceNumber) updatePayload.invoiceNumber = invoiceNumber;
            if (receivingUpiId) updatePayload.receivingUpiId = receivingUpiId;
            if (receivingAccountName) updatePayload.receivingAccountName = receivingAccountName;
            batch.update(doc(db, 'patientPayments', billing.savedRecordId), updatePayload);
          } else {
            const payload: Record<string, unknown> = {
              ownerId: ownerUid,
              patientId: billing.patientId,
              patientName: billing.patientName.slice(0, 120),
              periodKey: billing.periodKey,
              periodLabel: billing.periodLabel.slice(0, 60),
              billedDays: existingInvoice ? existingInvoice.totalDays : billing.billedDays,
              dailyRate: existingInvoice ? existingInvoice.dailyRate : billing.dailyRate,
              totalAmount: effectiveTotal,
              paidAmount: newPaidAmount,
              status: paymentStatus,
              paidDate,
              paymentMode: details.paymentMode.slice(0, 40),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            const trimmedNotes = details.notes?.trim().slice(0, 300);
            if (trimmedNotes) payload.notes = trimmedNotes;
            if (invoiceNumber) payload.invoiceNumber = invoiceNumber;
            if (receivingUpiId) payload.receivingUpiId = receivingUpiId;
            if (receivingAccountName) payload.receivingAccountName = receivingAccountName;
            batch.set(doc(db, 'patientPayments', paymentId), payload);
          }

          // Synchronize payment settlement onto finalized invoice without altering frozen billing snapshot
          if (existingInvoice && existingInvoice.status !== 'Paid') {
            const invUpdate: Record<string, unknown> = {
              paidAmount: newPaidAmount,
              status: paymentStatus,
              invoiceStatus,
              paidDate,
              paymentMode: details.paymentMode.slice(0, 40),
              updatedAt: serverTimestamp(),
            };
            if (receivingUpiId) invUpdate.receivingUpiId = receivingUpiId;
            if (receivingAccountName) invUpdate.receivingAccountName = receivingAccountName;
            batch.update(doc(db, 'invoices', existingInvoice.id), invUpdate);
          }

          await batch.commit();
        }
      );
    },
    [data.invoices, todayISO, executeMutation]
  );

  const confirmInvoicePayment = useCallback(
    async (
      invoice: InvoiceRecord,
      details: {
        amountReceived: number;
        paymentMode: string;
        paidDate?: string;
        receivingUpiId?: string;
        receivingAccountName?: string;
        notes?: string;
      }
    ) => {
      if (invoice.status === 'Paid' || invoice.invoiceStatus === 'Paid') {
        throw new Error('This invoice is already marked as Paid.');
      }
      const amtErr = validatePositiveAmount(details.amountReceived, 'Amount received', 10_000_000);
      if (amtErr) throw new Error(amtErr);
      const paidDate = details.paidDate || todayISO;
      if (!isValidISODate(paidDate)) {
        throw new Error('Please choose a valid payment date.');
      }

      const period = parsePeriodKey(invoice.periodKey);
      const newPaidAmount = Math.max(0, Math.round((invoice.paidAmount || 0) + details.amountReceived));
      const { paymentStatus, invoiceStatus } = mapInvoiceStatusToPatientPaymentStatus(
        newPaidAmount,
        invoice.totalAmount,
        period.endDate,
        todayISO
      );

      const existingPayment = data.patientPayments.find(
        (pp) => pp.patientId === invoice.patientId && pp.periodKey === invoice.periodKey
      );
      const paymentId =
        existingPayment?.id || makeSafeDocId('pp', [invoice.patientId, invoice.periodKey]);
      const patientName =
        invoice.billedTo?.name ||
        data.patients.find((p) => p.id === invoice.patientId)?.name ||
        'Patient';
      const receivingUpiId = (details.receivingUpiId || '').trim().slice(0, 100);
      const receivingAccountName = (details.receivingAccountName || '').trim().slice(0, 100);

      await executeMutation(
        `confirm_inv_pay_${invoice.id}`,
        OperationType.WRITE,
        `invoices/${invoice.id}`,
        async (ownerUid) => {
          const batch = writeBatch(db);
          const invUpdate: Record<string, unknown> = {
            paidAmount: newPaidAmount,
            status: paymentStatus,
            invoiceStatus,
            paidDate,
            paymentMode: details.paymentMode.slice(0, 40),
            updatedAt: serverTimestamp(),
          };
          if (receivingUpiId) invUpdate.receivingUpiId = receivingUpiId;
          if (receivingAccountName) invUpdate.receivingAccountName = receivingAccountName;
          batch.update(doc(db, 'invoices', invoice.id), invUpdate);

          if (existingPayment) {
            const ppUpdate: Record<string, unknown> = {
              paidAmount: newPaidAmount,
              status: paymentStatus,
              paidDate,
              paymentMode: details.paymentMode.slice(0, 40),
              notes: details.notes?.trim().slice(0, 300) || '',
              billedDays: invoice.totalDays,
              totalAmount: invoice.totalAmount,
              invoiceNumber: invoice.invoiceNumber,
              updatedAt: serverTimestamp(),
            };
            if (receivingUpiId) ppUpdate.receivingUpiId = receivingUpiId;
            if (receivingAccountName) ppUpdate.receivingAccountName = receivingAccountName;
            batch.update(doc(db, 'patientPayments', existingPayment.id), ppUpdate);
          } else {
            const ppPayload: Record<string, unknown> = {
              ownerId: ownerUid,
              patientId: invoice.patientId,
              patientName: patientName.slice(0, 120),
              periodKey: invoice.periodKey,
              periodLabel: invoice.periodLabel.slice(0, 60),
              billedDays: invoice.totalDays,
              dailyRate: invoice.dailyRate,
              totalAmount: invoice.totalAmount,
              paidAmount: newPaidAmount,
              status: paymentStatus,
              paidDate,
              paymentMode: details.paymentMode.slice(0, 40),
              invoiceNumber: invoice.invoiceNumber,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            const trimmedNotes = details.notes?.trim().slice(0, 300);
            if (trimmedNotes) ppPayload.notes = trimmedNotes;
            if (receivingUpiId) ppPayload.receivingUpiId = receivingUpiId;
            if (receivingAccountName) ppPayload.receivingAccountName = receivingAccountName;
            batch.set(doc(db, 'patientPayments', paymentId), ppPayload);
          }

          await batch.commit();
        }
      );
    },
    [data.patientPayments, data.patients, todayISO, executeMutation]
  );

  const createInvoiceSnapshot = useCallback(
    async (billing: ComputedPatientBilling): Promise<InvoiceRecord> => {
      // Never reuse or regenerate if a finalized invoice already exists for this patient & period
      const existing = data.invoices.find(
        (i) => i.patientId === billing.patientId && i.periodKey === billing.periodKey
      );
      if (existing) return existing;

      const patient = data.patients.find((p) => p.id === billing.patientId);
      if (!patient) {
        throw new Error('Patient record not found for invoice generation.');
      }

      const period = parsePeriodKey(billing.periodKey);
      const invId = makeSafeDocId('inv', [billing.patientId, billing.periodKey]);
      const invoiceNumber = getNextUniqueInvoiceNumber(
        data.invoices,
        data.settings.nextInvoiceNumber
      );

      return executeMutation(
        `invoice_${invId}`,
        OperationType.CREATE,
        `invoices/${invId}`,
        async (ownerUid) => {
          const nowIso = new Date().toISOString();
          const record = buildImmutableInvoiceSnapshot({
            id: invId,
            ownerId: ownerUid,
            invoiceNumber,
            patient,
            period,
            billing,
            settings: data.settings,
            billDate: todayISO,
            nowIso,
          });

          const { id, ...rest } = record;
          const firestorePayload: Record<string, unknown> = {
            ...rest,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (!firestorePayload.paidDate) delete firestorePayload.paidDate;
          if (!firestorePayload.paymentMode) delete firestorePayload.paymentMode;
          if (!firestorePayload.receivingUpiId) delete firestorePayload.receivingUpiId;
          if (!firestorePayload.receivingAccountName) delete firestorePayload.receivingAccountName;
          // Clean undefined optional fields inside lineItems for Firestore
          if (Array.isArray(firestorePayload.lineItems)) {
            firestorePayload.lineItems = (firestorePayload.lineItems as Record<string, unknown>[]).map(
              (item) => {
                const clean: Record<string, unknown> = {
                  description: item.description,
                  totalDays: item.totalDays,
                  perDayRate: item.perDayRate,
                  total: item.total,
                };
                if (item.shift) clean.shift = item.shift;
                if (item.note) clean.note = item.note;
                return clean;
              }
            );
          }

          const nextSeq = Number(invoiceNumber) + 1;
          const batch = writeBatch(db);
          batch.set(doc(db, 'invoices', id), firestorePayload);
          batch.set(
            doc(db, 'settings', ownerUid),
            {
              ownerId: ownerUid,
              bureauName: data.settings.bureauName,
              bureauPhone: data.settings.bureauPhone,
              bureauAddress: data.settings.bureauAddress,
              bureauEmail: data.settings.bureauEmail,
              bureauLogoUrl: data.settings.bureauLogoUrl,
              bureauUpiId: data.settings.bureauUpiId,
              paymentAccounts: data.settings.paymentAccounts,
              nextInvoiceNumber: Number.isFinite(nextSeq) ? nextSeq : (data.settings.nextInvoiceNumber || 1252) + 1,
              ownerName: data.settings.ownerName,
              seeded: data.settings.seeded ?? false,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          await batch.commit();
          return record;
        }
      );
    },
    [data.invoices, data.patients, data.settings, todayISO, executeMutation]
  );

  const updateBureauSettings = useCallback(
    async (patch: {
      bureauName: string;
      bureauPhone: string;
      bureauAddress: string;
      bureauEmail: string;
      bureauLogoUrl: string;
      bureauUpiId?: string;
      ownerName: string;
      paymentAccounts?: PaymentAccount[];
    }) => {
      const settingsErr = validateBureauSettingsInput(patch);
      if (settingsErr) throw new Error(settingsErr);

      const accounts = patch.paymentAccounts || data.settings.paymentAccounts;
      const defaultAcc =
        accounts.find((a) => a.active && a.isDefault) ||
        accounts.find((a) => a.active) ||
        accounts[0];
      const syncedUpi = (patch.bureauUpiId ?? defaultAcc?.upiId ?? data.settings.bureauUpiId)
        .trim()
        .slice(0, 100);

      await executeMutation(
        'update_settings',
        OperationType.WRITE,
        `settings/${uid}`,
        async (ownerUid) => {
          await setDoc(
            doc(db, 'settings', ownerUid),
            {
              ownerId: ownerUid,
              bureauName: patch.bureauName.trim().slice(0, 120),
              bureauPhone: patch.bureauPhone.trim().slice(0, 24),
              bureauAddress: patch.bureauAddress.trim().slice(0, 300),
              bureauEmail: patch.bureauEmail.trim().slice(0, 120),
              bureauLogoUrl: patch.bureauLogoUrl.trim(),
              bureauUpiId: syncedUpi,
              paymentAccounts: accounts,
              nextInvoiceNumber: data.settings.nextInvoiceNumber ?? 1252,
              ownerName: patch.ownerName.trim().slice(0, 100),
              seeded: data.settings.seeded ?? false,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      );
    },
    [uid, data.settings, executeMutation]
  );

  const updatePaymentAccounts = useCallback(
    async (accounts: PaymentAccount[]) => {
      if (accounts.length === 0) {
        throw new Error('At least one receiving UPI account must be configured.');
      }
      if (accounts.length > 10) {
        throw new Error('Up to 10 receiving UPI accounts are supported.');
      }
      for (const acc of accounts) {
        const err = validatePaymentAccountInput(acc);
        if (err) throw new Error(err);
      }

      // Normalize so exactly one active account is default if any active account exists
      const hasActiveDefault = accounts.some((a) => a.active && a.isDefault);
      const firstActiveId = accounts.find((a) => a.active)?.id;
      const normalized: PaymentAccount[] = accounts.map((a) => ({
        id: a.id.trim().slice(0, 64),
        displayName: a.displayName.trim().slice(0, 100),
        upiId: a.upiId.trim().slice(0, 100),
        bankName: a.bankName.trim().slice(0, 80),
        active: Boolean(a.active),
        isDefault: hasActiveDefault ? Boolean(a.active && a.isDefault) : a.id === firstActiveId,
      }));

      const defaultAcc =
        normalized.find((a) => a.active && a.isDefault) ||
        normalized.find((a) => a.active) ||
        normalized[0];

      await executeMutation(
        'update_payment_accounts',
        OperationType.WRITE,
        `settings/${uid}`,
        async (ownerUid) => {
          await setDoc(
            doc(db, 'settings', ownerUid),
            {
              ownerId: ownerUid,
              bureauName: data.settings.bureauName,
              bureauPhone: data.settings.bureauPhone,
              bureauAddress: data.settings.bureauAddress,
              bureauEmail: data.settings.bureauEmail,
              bureauLogoUrl: data.settings.bureauLogoUrl,
              bureauUpiId: defaultAcc?.upiId || '',
              paymentAccounts: normalized,
              nextInvoiceNumber: data.settings.nextInvoiceNumber ?? 1252,
              ownerName: data.settings.ownerName,
              seeded: data.settings.seeded ?? false,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      );
    },
    [uid, data.settings, executeMutation]
  );

  const value = useMemo<CareFlowContextValue>(
    () => ({
      data,
      user,
      authReady,
      isAuthorizedOwner,
      loadingCloud,
      isCloudSynced,
      isOnline,
      cloudError,
      actionError,
      clearActionError,
      retryCloudConnection,
      todayISO,
      signInWithGoogle,
      signOutUser,
      loadSampleDataToCloud,
      addPatientWithWorkers,
      updatePatientDetails,
      updatePatientStatus,
      schedulePatientRateChange,
      scheduleWorkerWageChange,
      handoverWorkerAssignment,
      updateWorkerProfile,
      markWorkerAbsent,
      markWorkerPresent,
      addReplacementForAbsence,
      markWorkerPaymentPaid,
      recordPatientPayment,
      confirmInvoicePayment,
      createInvoiceSnapshot,
      updateBureauSettings,
      updatePaymentAccounts,
    }),
    [
      data,
      user,
      authReady,
      isAuthorizedOwner,
      loadingCloud,
      isCloudSynced,
      isOnline,
      cloudError,
      actionError,
      clearActionError,
      retryCloudConnection,
      todayISO,
      signInWithGoogle,
      signOutUser,
      loadSampleDataToCloud,
      addPatientWithWorkers,
      updatePatientDetails,
      updatePatientStatus,
      schedulePatientRateChange,
      scheduleWorkerWageChange,
      handoverWorkerAssignment,
      updateWorkerProfile,
      markWorkerAbsent,
      markWorkerPresent,
      addReplacementForAbsence,
      markWorkerPaymentPaid,
      recordPatientPayment,
      confirmInvoicePayment,
      createInvoiceSnapshot,
      updateBureauSettings,
      updatePaymentAccounts,
    ]
  );

  return <CareFlowContext.Provider value={value}>{children}</CareFlowContext.Provider>;
}

export function useCareFlow(): CareFlowContextValue {
  const ctx = useContext(CareFlowContext);
  if (!ctx) {
    throw new Error('useCareFlow must be used inside CareFlowProvider');
  }
  return ctx;
}
