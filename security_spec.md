# Security Specification — Excel Children School Portal

## 1. Data Invariants
1. **Single Admin Invariant**: Only the sole bootstrapped school administrator (`venturesamuel650@gmail.com` with `email_verified == true`) can occupy `/admins/sole_admin` or hold admin privileges. No user can self-assign admin status.
2. **Staff Registration Invariant**: Only the Admin can create, update, or deactivate `/staff/{staffId}` records. A teacher can only claim `/teacher_profiles/{uid}` if an `active` `/staff/{staffId}` record exists whose `email` matches `request.auth.token.email.lower()` and whose `assignedClass` matches the profile.
3. **Class-Scoped Student Invariant**: A teacher can only create, read, list, or update `/students/{studentId}` and `/students/{studentId}/private/{docId}` when `className` matches the teacher's active `assignedClass` in `/staff/{staffId}` (verified synchronously via `get()`).
4. **Master Gate Attendance Invariant**: Attendance records in `/attendance/{attendanceId}` cannot be written without an existing parent student document in `/students/{studentId}` whose `className` matches `incoming().className` and the teacher's active `assignedClass`.
5. **Tiered Report Card Invariant**: Teachers can author grades and `teacherRemark` for students in their assigned class, but cannot alter `adminRemark`, `adminReviewerEmail`, or set `status == 'reviewed'`. Only the Admin can write `adminRemark` and mark a report card `'reviewed'`.
6. **PII Isolation Invariant**: Guardian phone/address (`/students/{studentId}/private/guardian`) and staff phone/address (`/staff/{staffId}/private/contact`) are isolated in private subcollections restricted to the Admin or the authorized owner/assigned class teacher.
7. **Temporal & Key Integrity**: Every document enforces strict `keys().hasAll(...) && keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, immutable `createdAt`, and server-enforced `request.time` timestamps.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified Admin Email Spoof**: `{ uid: "attacker", email: "venturesamuel650@gmail.com", ... }` with `email_verified: false` -> `PERMISSION_DENIED`.
2. **Unauthorized Admin Creation**: Unrelated signed-in user creates `/admins/second_admin` -> `PERMISSION_DENIED`.
3. **Self-Registered Teacher**: Unregistered user creates `/teacher_profiles/{uid}` pointing to non-existent `staffId` -> `PERMISSION_DENIED`.
4. **Stolen Staff Profile Claim**: User A tries to create `/teacher_profiles/{uidA}` referencing Teacher B's `staffId` -> `PERMISSION_DENIED`.
5. **Cross-Class Student Injection**: Teacher assigned to `Primary 2` attempts to register a student in `Primary 5` -> `PERMISSION_DENIED`.
6. **Cross-Class List Scraping**: Teacher assigned to `Primary 2` runs `list` on `/students` without `where('className', '==', 'Primary 2')` -> `PERMISSION_DENIED`.
7. **Orphaned Attendance Record**: Teacher writes `/attendance/fake_att` referencing non-existent `studentId` -> `PERMISSION_DENIED`.
8. **Shadow Field Injection on Report Card**: Teacher sends `report_cards` update containing extra field `isVerified: true` -> `PERMISSION_DENIED`.
9. **Teacher Forging Admin Remark**: Teacher updates `report_cards/{id}` with `adminRemark: "Promoted"` -> `PERMISSION_DENIED`.
10. **Terminal Lock Bypass**: Teacher attempts to modify grades on a report card after `status == 'reviewed'` -> `PERMISSION_DENIED`.
11. **Resource Exhaustion / ID Poisoning**: Attacker writes `/students/<1000-char-invalid-id>` or `fullName` > 100 chars -> `PERMISSION_DENIED`.
12. **Client Timestamp Tampering**: Client submits `createdAt` or `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
