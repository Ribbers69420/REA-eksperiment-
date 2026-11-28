# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants

1. **Root Default Deny**: Any unmatched path in Firestore is denied for both reads and writes.
2. **Verified Owner Isolation**: Every user document (`/users/{userId}`) and sub-collection document (`/users/{userId}/configs/{configId}`, `/users/{userId}/runbooks/{runbookId}`) can only be read or modified by an authenticated user whose `request.auth.uid == userId` AND whose `request.auth.token.email_verified == true`.
3. **Master Gate Relational Sync**: Creating, reading, or mutating a document in `/users/{userId}/configs/{configId}` or `/users/{userId}/runbooks/{runbookId}` requires the parent `/users/{userId}` document to exist (`exists(...)`) and belong to `request.auth.uid`.
4. **Immutable Ownership & Creation Time**: `uid` / `ownerId` and `createdAt` cannot be modified after creation. All `createdAt` (on create) and `updatedAt` (on create/update) fields must equal `request.time`.
5. **Terminal State Locking**: Once a `SystemConfig` reaches `status == 'archived'` or a `DiagnosticRunbook` reaches `status == 'resolved'`, no further updates are permitted.
6. **Strict Schema & Size Bounds**: Every string field has explicit min/max length bounds, every array has bounded length and element type checks, every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and unknown ("ghost") keys are strictly rejected via `hasOnly()`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Class | Target Path | Adversarial Payload / Context | Expected Result |
|---|--------------|-------------|-------------------------------|-----------------|
| 1 | Unauthenticated Read | `/users/alice` | `auth: null` | `PERMISSION_DENIED` |
| 2 | Unverified Email Write | `/users/alice` | `auth: { uid: 'alice', email_verified: false }` | `PERMISSION_DENIED` |
| 3 | Cross-Tenant Read (PII) | `/users/bob` | `auth: { uid: 'alice', email_verified: true }` | `PERMISSION_DENIED` |
| 4 | Identity Spoofing | `/users/alice/configs/cfg-1` | `ownerId: 'bob'` while signed in as `alice` | `PERMISSION_DENIED` |
| 5 | Ghost / Shadow Field | `/users/alice/configs/cfg-1` | Valid fields + `isAdmin: true` | `PERMISSION_DENIED` |
| 6 | ID Poisoning | `/users/alice/configs/bad id!@#` | Invalid path ID characters | `PERMISSION_DENIED` |
| 7 | Oversized String DoW | `/users/alice/configs/cfg-1` | `title` of 500 characters (> 140 max) | `PERMISSION_DENIED` |
| 8 | Array Overflow | `/users/alice/configs/cfg-1` | `clients` array with 50 elements (> 42 max) | `PERMISSION_DENIED` |
| 9 | Client Timestamp Forgery | `/users/alice/configs/cfg-1` | `createdAt: Timestamp(2020-01-01)` != `request.time` | `PERMISSION_DENIED` |
| 10 | Immutable Field Mutation | `/users/alice/configs/cfg-1` | Update changing `ownerId` or `createdAt` | `PERMISSION_DENIED` |
| 11 | Terminal State Violation | `/users/alice/runbooks/rb-1` | Update a runbook whose existing `status == 'resolved'` | `PERMISSION_DENIED` |
| 12 | Orphaned Subcollection Write | `/users/alice/configs/cfg-1` | Create config when parent `/users/alice` does not exist | `PERMISSION_DENIED` |
