/**
 * Dirty Dozen Security Rule Verification Cases for Excel Children School Portal
 * Designed for verification against Firebase Firestore Rules.
 */

export interface DirtyDozenCase {
  id: string;
  title: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list';
  actor: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    title: 'Unverified Admin Email Spoof',
    collection: 'admins/sole_admin',
    operation: 'create',
    actor: { uid: 'spoof_uid', email: 'venturesamuel650@gmail.com', emailVerified: false },
    payload: {
      uid: 'spoof_uid',
      email: 'venturesamuel650@gmail.com',
      fullName: 'Spoof Admin',
      roleTitle: 'Head Teacher',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    title: 'Unauthorized Second Admin Creation',
    collection: 'admins/second_admin',
    operation: 'create',
    actor: { uid: 'teacher_1', email: 'teacher@excelchildrenschool.edu', emailVerified: true },
    payload: {
      uid: 'teacher_1',
      email: 'teacher@excelchildrenschool.edu',
      fullName: 'Rogue Teacher',
      roleTitle: 'Admin',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    title: 'Unregistered User Claiming Teacher Profile',
    collection: 'teacher_profiles/rogue_uid',
    operation: 'create',
    actor: { uid: 'rogue_uid', email: 'stranger@gmail.com', emailVerified: true },
    payload: {
      uid: 'rogue_uid',
      staffId: 'ECS_TCH_999',
      email: 'stranger@gmail.com',
      fullName: 'Stranger',
      assignedClass: 'Primary 1',
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    title: 'Stolen Staff Record Claim',
    collection: 'teacher_profiles/attacker_uid',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@gmail.com', emailVerified: true },
    payload: {
      uid: 'attacker_uid',
      staffId: 'ECS_TCH_001',
      email: 'attacker@gmail.com',
      fullName: 'Attacker',
      assignedClass: 'Primary 2',
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    title: 'Cross-Class Student Registration',
    collection: 'students/ECS_STU_999',
    operation: 'create',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      studentId: 'ECS_STU_999',
      admissionNumber: 'ECS-2026-999',
      fullName: 'Wrong Class Pupil',
      className: 'Primary 5',
      gender: 'Female',
      dateOfBirth: '2016-05-10',
      status: 'active',
      registeredByUid: 'primary2_teacher_uid',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    title: 'Cross-Class List Scraping',
    collection: 'students',
    operation: 'list',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: { className: 'Primary 4' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Orphaned Attendance Record',
    collection: 'attendance/Primary_2_2026_12_10_NON_EXISTENT',
    operation: 'create',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      attendanceId: 'Primary_2_2026_12_10_NON_EXISTENT',
      studentId: 'NON_EXISTENT',
      studentName: 'Ghost Pupil',
      className: 'Primary 2',
      term: 'First Term',
      session: '2026/2027',
      date: '2026-12-10',
      status: 'Present',
      note: '',
      recordedByUid: 'primary2_teacher_uid',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'Shadow Ghost Field Injection on Report Card',
    collection: 'report_cards/ECS_STU_001_2026_2027_First_Term',
    operation: 'update',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      teacherRemark: 'Good work',
      isVerified: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Teacher Forging Admin Remark',
    collection: 'report_cards/ECS_STU_001_2026_2027_First_Term',
    operation: 'update',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      adminRemark: 'Promoted with honors',
      status: 'reviewed',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    title: 'Terminal State Bypass on Reviewed Report Card',
    collection: 'report_cards/ECS_STU_001_2026_2027_First_Term',
    operation: 'update',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      averageScore: 99,
      overallGrade: 'A',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Resource Exhaustion / Invalid ID Poisoning',
    collection: `students/${'x'.repeat(300)}`,
    operation: 'create',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      studentId: 'x'.repeat(300),
      fullName: 'A'.repeat(250),
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    title: 'Client Timestamp Tampering',
    collection: 'students/ECS_STU_002',
    operation: 'create',
    actor: { uid: 'primary2_teacher_uid', email: 'p2@school.com', emailVerified: true },
    payload: {
      studentId: 'ECS_STU_002',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];

export function validateDirtyDozenExpectations(): boolean {
  return DIRTY_DOZEN_CASES.length === 12 && DIRTY_DOZEN_CASES.every((c) => c.expectedResult === 'PERMISSION_DENIED');
}
