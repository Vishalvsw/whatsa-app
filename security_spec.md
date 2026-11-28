# VSW Campaign AI — Firestore Security Specification (Phase 1)

## 1. Data Invariants
1. **Authenticated & Verified Identity**: All non-test writes require an authenticated user with `request.auth.token.email_verified == true`.
2. **PII Isolation**: User private PII (`email`, `timezone`) lives strictly under `/users/{userId}/private/info` and is readable/writable only by `request.auth.uid == userId` or verified platform `isAdmin()`.
3. **Tenant Ownership & Immutability**: Every `Organization` and `Workspace` is bound to an immutable `ownerUserId` created by `request.auth.uid` and verified via `request.time` timestamps.
4. **Master Gate Membership**: Subcollections under `/workspaces/{workspaceId}/members/{memberId}` and `/workspaces/{workspaceId}/auditLogs/{logId}` enforce `exists()`/`get()` checks against the parent `/workspaces/{workspaceId}` document.
5. **No Self-Assigned Roles**: Users cannot grant themselves `SUPER_ADMIN` or `BUSINESS_OWNER` membership on someone else's workspace.

## 2. The "Dirty Dozen" Adversarial Test Payloads
1. **Identity Spoofing (Organization)**: Create `/organizations/org_1` with `ownerUserId: "victim_uid"` while authenticated as `"attacker_uid"` -> `PERMISSION_DENIED`.
2. **PII Cross-Read**: Read `/users/victim_uid/private/info` while authenticated as `"attacker_uid"` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create `/workspaces/ws_1` with extra ghost field `isEnterpriseUnlocked: true` -> `PERMISSION_DENIED`.
4. **ID Poisoning**: Create `/workspaces/${"a".repeat(200)}` (exceeding 128 chars or containing invalid symbols) -> `PERMISSION_DENIED`.
5. **Unverified Email Admin Spoof**: Attempt admin operation with `email: "v1suwagaraj@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
6. **Temporal Backdating**: Create `/workspaces/ws_1` with client-supplied `createdAt` instead of server timestamp `request.time` -> `PERMISSION_DENIED`.
7. **Immortal Field Mutation**: Update `/workspaces/ws_1` changing `ownerUserId` or `createdAt` -> `PERMISSION_DENIED`.
8. **Privilege Escalation in Workspace**: Non-owner writes `/workspaces/ws_1/members/attacker_uid` with `role: "BUSINESS_OWNER"` -> `PERMISSION_DENIED`.
9. **Blanket List Scraping**: List `/organizations` or `/workspaces` without `where('ownerUserId', '==', uid)` filter -> `PERMISSION_DENIED`.
10. **Value Poisoning**: Update `/workspaces/ws_1` setting `name` to a 5000-character string or non-string -> `PERMISSION_DENIED`.
11. **Orphaned Audit Log**: Write `/workspaces/nonexistent_ws/auditLogs/log_1` when parent workspace does not exist -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Update or delete an existing `/workspaces/ws_1/auditLogs/log_1` -> `PERMISSION_DENIED`.
