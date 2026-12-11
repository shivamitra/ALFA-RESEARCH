# ALFA RESEARCH — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants

1. **Default Deny**: Every unmatched path in `/databases/{database}/documents` is denied for both reads and writes.
2. **No Self-Assigned Privileges**: A registering user creating `/users/{uid}` may ONLY create their own document (`uid == request.auth.uid`) with `role == 'MEMBER'` and `status == 'ACTIVE'`.
3. **No Privilege Escalation on Update**: A member updating `/users/{uid}` may ONLY modify `displayName`, `phone`, and `updatedAt`. An `ADMIN` may update member `status` only on non-`SUPER_ADMIN` targets and may NEVER assign or elevate any user to `SUPER_ADMIN`.
4. **PII Isolation**: `/users/{uid}`, `/enquiries/{id}`, `/complaints/{id}`, `/subscriptions/{id}`, and `/payments/{id}` are never publicly readable. Members can only read their own documents; unauthorized cross-user `get` or `list` queries are rejected.
5. **Append-Only Audit Trail & Revisions**: `/auditLogs/{id}` and `/researchRevisions/{id}` strictly forbid `update` and `delete` for all roles, including `SUPER_ADMIN`.
6. **Regulatory Activation Gate**: `/complianceSettings/global` can only be written by a verified `SUPER_ADMIN`. Regulated `/researchCalls` reads by members fail closed unless all compliance flags in `/complianceSettings/global` are `true` and `regulatoryStatus == 'AUTHORIZED_RESEARCH'`.
7. **Temporal & ID Integrity**: Every document ID path variable is validated via `isValidId()`, every string has explicit `.size()` boundaries, and `createdAt`/`updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Collection | Malicious Payload / Operation | Expected Result |
|---|--------------|-------------------|-------------------------------|-----------------|
| 1 | Self-Assigned Super Admin | `/users/{uid}` (create) | `{ uid, role: "SUPER_ADMIN", ... }` | `PERMISSION_DENIED` |
| 2 | Member Role Escalation | `/users/{uid}` (update) | `{ role: "ADMIN", updatedAt }` | `PERMISSION_DENIED` |
| 3 | Shadow Field Injection | `/users/{uid}` (update) | `{ displayName: "A", isVerified: true, updatedAt }` | `PERMISSION_DENIED` |
| 4 | Admin Elevating to Super Admin | `/users/{target}` (update) | Admin setting `{ role: "SUPER_ADMIN" }` | `PERMISSION_DENIED` |
| 5 | Cross-Member PII Read | `/users/{otherUid}` (get) | Member A reading Member B's profile | `PERMISSION_DENIED` |
| 6 | Unauthenticated Enquiry Scraping | `/enquiries` (list/get) | Public client reading enquiries | `PERMISSION_DENIED` |
| 7 | Enquiry Status Spoofing on Create | `/enquiries/{id}` (create) | Public creating enquiry with `status: "RESOLVED"` | `PERMISSION_DENIED` |
| 8 | Member Modifying Payment Ledger | `/payments/{id}` (update) | Member setting `{ status: "CAPTURED" }` | `PERMISSION_DENIED` |
| 9 | Member Tampering with Subscription | `/subscriptions/{id}` (create) | Member creating `{ status: "ACTIVE" }` | `PERMISSION_DENIED` |
| 10 | Audit Log Tampering / Deletion | `/auditLogs/{id}` (update/delete) | Even `SUPER_ADMIN` attempting update/delete | `PERMISSION_DENIED` |
| 11 | Client Bypassing Compliance Gate | `/complianceSettings/global` (update) | Non-SuperAdmin setting `paidResearchDistributionEnabled: true` | `PERMISSION_DENIED` |
| 12 | Resource/ID Poisoning & Spoofed Timestamp | `/watchlists/{1.5KB_id}` (create) | Oversized ID or client-forged `createdAt` != `request.time` | `PERMISSION_DENIED` |
