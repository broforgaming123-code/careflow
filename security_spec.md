# CareFlow Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Multi-tenant Bureau Isolation (PII Protection)**: Every document across all 10 collections (`patients`, `workers`, `assignments`, `attendanceExceptions`, `replacements`, `workerPayments`, `patientPayments`, `invoices`, `notifications`, `settings`) contains an immutable `ownerId` matching `request.auth.uid`, and requires `request.auth.token.email_verified == true` for writes. No user can read, list, update, or delete another bureau owner's PII (names, phone numbers, addresses).
2. **Relational Consistency**:
   - An `Assignment` cannot be created unless both its `patientId` and `workerId` exist and belong to `request.auth.uid`.
   - An `AttendanceException` cannot be created unless its `patientId` and `assignmentId` exist and belong to `request.auth.uid`.
   - A `Replacement` cannot be created unless its `patientId` and `originalAssignmentId` exist and belong to `request.auth.uid`.
   - `WorkerPayment`, `PatientPayment`, and `Invoice` cannot be created unless their referenced `patientId` exists and belongs to `request.auth.uid`.
3. **Immutable Historical Integrity**:
   - `ownerId`, `createdAt`, `patientId`, `workerId`, `periodKey` are immutable after creation.
   - A `WorkerPayment` with `status == 'Paid'` is terminal and cannot be modified by regular updates to preserve historical payment amounts and wage rates.
   - `createdAt` on create and `updatedAt` on update must equal `request.time`.
4. **No Worker Address Storage**: `workers` schema strictly uses `hasOnly` excluding `address`.
5. **Bounded Arrays & String Lengths**: `rateHistory` and `wageHistory` are bounded to `<= 20` items; every string field enforces explicit `.size()` bounds; all document IDs enforce `isValidId()`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get` on User A's `/patients/pat_1` (PII leak).
2. **Unscoped List Scrape**: User B attempts `list` on `/patients` without `ownerId == request.auth.uid`.
3. **Identity Spoofing on Create**: User A attempts to create `/patients/pat_spoof` with `ownerId: "user_b"`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a patient.
5. **Shadow / Ghost Field Injection**: User A creates a worker with forbidden extra field `address: "123 Street"` or `isAdmin: true`.
6. **ID Poisoning**: User A attempts to create `/patients/../../../bad$id` or a 200-character ID.
7. **Orphaned Assignment**: User A creates an assignment pointing to a non-existent `patientId: "nonexistent_pat"`.
8. **Cross-Tenant Relational Hijack**: User A creates an assignment referencing User B's `patientId`.
9. **Client Timestamp Forgery**: User A creates a patient with a forged past `createdAt` instead of `request.time`.
10. **Terminal State Tampering**: User A attempts to modify `payableAmount` or `dailyWage` on a `WorkerPayment` whose `status` is already `'Paid'`.
11. **Value Poisoning on Update**: User A updates `dailyRate` to a string `"free"` or negative number `-500`.
12. **Unbounded Array / Denial of Wallet**: User A attempts to write a `rateHistory` array with 25 entries or a 2,000-char `notes` string.
