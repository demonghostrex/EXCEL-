import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ADMIN_EMAIL,
  ADMISSION_REGEX,
  AdminAccount,
  AttendanceRecord,
  AttendanceStatus,
  CURRENT_SESSION,
  EMAIL_REGEX,
  FIELD_LIMITS,
  ReportCard,
  SCHOOL_CLASSES,
  SchoolClass,
  SchoolTerm,
  StaffMember,
  StaffPrivateContact,
  Student,
  StudentPrivateGuardian,
  SubjectScore,
  TeacherProfile,
  USERNAME_REGEX,
  VALID_ID_REGEX,
  computeGradeFromScore,
  extractDisplayUsername,
  getSubjectsForClass,
  normalizeUsername,
  slugifyId,
  usernameToAuthEmail,
} from '../types/school';

export type ResolvedPortalIdentity =
  | { kind: 'admin'; admin: AdminAccount }
  | { kind: 'admin_signup_needed'; uid: string; username: string; email: string; displayName: string }
  | { kind: 'teacher'; profile: TeacherProfile; staff: StaffMember }
  | { kind: 'inactive_teacher'; username: string; email: string; staff: StaffMember }
  | { kind: 'unregistered'; username: string; email: string; displayName: string };

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

const ADMIN_SLOT_IDS = ['sole_admin', 'admin_1', 'admin_2'] as const;

type AdminSlotInspection =
  | { status: 'empty' }
  | { status: 'occupied'; data: Partial<AdminAccount> }
  | { status: 'occupied_other' };

async function inspectAdminSlot(
  slotId: (typeof ADMIN_SLOT_IDS)[number]
): Promise<AdminSlotInspection> {
  try {
    const snap = await getDoc(doc(db, 'admins', slotId));
    if (!snap.exists()) {
      return { status: 'empty' };
    }
    return { status: 'occupied', data: snap.data() as Partial<AdminAccount> };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isPermDenied =
      msg.includes('permission-denied') ||
      msg.includes('Missing or insufficient permissions');
    if (isPermDenied) {
      return { status: 'occupied_other' };
    }
    handleFirestoreError(err, OperationType.GET, `admins/${slotId}`);
  }
}

export async function resolveUserIdentity(user: User): Promise<ResolvedPortalIdentity> {
  const email = (user.email || '').trim().toLowerCase();
  const displayUsername = extractDisplayUsername(undefined, email);
  if (!email) {
    return {
      kind: 'unregistered',
      username: 'unknown',
      email: 'unknown',
      displayName: user.displayName || 'Staff Member',
    };
  }

  // 1. Check if user occupies one of the up to TWO school administrator seats
  const [soleRes, admin1Res, admin2Res] = await Promise.all([
    inspectAdminSlot('sole_admin'),
    inspectAdminSlot('admin_1'),
    inspectAdminSlot('admin_2'),
  ]);

  const occupiedSlots = [soleRes, admin1Res, admin2Res];
  for (const slot of occupiedSlots) {
    if (slot.status === 'occupied') {
      const data = slot.data;
      const slotEmail = (data.email || '').trim().toLowerCase();
      if (data.uid === user.uid || (slotEmail && slotEmail === email)) {
        return {
          kind: 'admin',
          admin: {
            uid: data.uid || user.uid,
            username: data.username || displayUsername,
            email: data.email || email,
            fullName: data.fullName || user.displayName || 'School Administrator',
            roleTitle: data.roleTitle || 'Head of School / Administrator',
            phone: data.phone || '',
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          },
        };
      }
    }
  }

  const seat1Occupied = soleRes.status !== 'empty' || admin1Res.status !== 'empty';
  const seat2Occupied = admin2Res.status !== 'empty';
  if (email === ADMIN_EMAIL.toLowerCase()) {
    if (!seat1Occupied || !seat2Occupied) {
      return {
        kind: 'admin_signup_needed',
        uid: user.uid,
        username: displayUsername,
        email,
        displayName: user.displayName || '',
      };
    }
    return {
      kind: 'admin',
      admin: {
        uid: user.uid,
        username: displayUsername,
        email,
        fullName: user.displayName || 'School Administrator',
        roleTitle: 'Head of School / Administrator',
        phone: '',
        createdAt: null,
        updatedAt: null,
      },
    };
  }

  // 2. Otherwise check if an Administrator has registered this user in /staff
  const staffCol = collection(db, 'staff');
  try {
    const staffQuery = query(staffCol, where('email', '==', email), limit(5));
    const staffSnap = await getDocs(staffQuery);
    if (staffSnap.empty) {
      return {
        kind: 'unregistered',
        username: displayUsername,
        email,
        displayName: user.displayName || 'Staff Member',
      };
    }

    const staffDoc = staffSnap.docs[0].data() as StaffMember;
    const resolvedUsername = staffDoc.username || displayUsername;
    if (staffDoc.status !== 'active') {
      return {
        kind: 'inactive_teacher',
        username: resolvedUsername,
        email,
        staff: staffDoc,
      };
    }

    const profileRef = doc(db, 'teacher_profiles', user.uid);
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      const createdProfile: TeacherProfile = {
        uid: user.uid,
        staffId: staffDoc.staffId,
        username: resolvedUsername,
        email,
        fullName: staffDoc.fullName,
        assignedClass: staffDoc.assignedClass,
        status: staffDoc.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(profileRef, createdProfile);
      return { kind: 'teacher', profile: createdProfile, staff: staffDoc };
    }

    const existingProfile = profileSnap.data() as TeacherProfile;
    if (
      existingProfile.staffId !== staffDoc.staffId ||
      existingProfile.assignedClass !== staffDoc.assignedClass ||
      existingProfile.fullName !== staffDoc.fullName ||
      existingProfile.status !== staffDoc.status ||
      existingProfile.username !== resolvedUsername
    ) {
      await updateDoc(profileRef, {
        staffId: staffDoc.staffId,
        username: resolvedUsername,
        fullName: staffDoc.fullName,
        assignedClass: staffDoc.assignedClass,
        status: staffDoc.status,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      kind: 'teacher',
      profile: {
        ...existingProfile,
        staffId: staffDoc.staffId,
        username: resolvedUsername,
        fullName: staffDoc.fullName,
        assignedClass: staffDoc.assignedClass,
        status: staffDoc.status,
      },
      staff: staffDoc,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `staff/email:${email}`);
  }
}

export async function registerAdminAccount(input: {
  uid: string;
  username: string;
  email: string;
  fullName: string;
  roleTitle: string;
  phone: string;
}): Promise<AdminAccount> {
  const cleanUsername = normalizeUsername(input.username);
  const cleanEmail = clampStr(input.email.toLowerCase(), FIELD_LIMITS.emailMax);
  const cleanName = clampStr(input.fullName, FIELD_LIMITS.fullNameMax);
  const cleanRole = clampStr(input.roleTitle, FIELD_LIMITS.roleTitleMax);
  const cleanPhone = clampStr(input.phone, FIELD_LIMITS.phoneMax);

  if (!USERNAME_REGEX.test(cleanUsername)) {
    throw new Error(
      'Administrator username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
    );
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new Error('Invalid authentication credential generated for username.');
  }
  if (cleanName.length < 2) {
    throw new Error('Administrator full name must be at least 2 characters.');
  }
  if (cleanRole.length < 2) {
    throw new Error('Official role title is required.');
  }

  const [soleRes, admin1Res, admin2Res] = await Promise.all([
    inspectAdminSlot('sole_admin'),
    inspectAdminSlot('admin_1'),
    inspectAdminSlot('admin_2'),
  ]);

  for (const slot of [soleRes, admin1Res, admin2Res]) {
    if (slot.status === 'occupied' && slot.data.uid === input.uid) {
      throw new Error('This account is already registered as a School Administrator.');
    }
  }

  const seat1Occupied = soleRes.status !== 'empty' || admin1Res.status !== 'empty';
  const seat2Occupied = admin2Res.status !== 'empty';

  if (seat1Occupied && seat2Occupied) {
    throw new Error(
      'Both Administrator accounts (maximum of two) have already been registered.'
    );
  }

  const targetSlot = !seat1Occupied ? 'admin_1' : 'admin_2';
  const adminRef = doc(db, 'admins', targetSlot);

  try {
    const newAdmin: AdminAccount = {
      uid: input.uid,
      username: cleanUsername,
      email: cleanEmail,
      fullName: cleanName,
      roleTitle: cleanRole,
      phone: cleanPhone,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(adminRef, newAdmin);
    return newAdmin;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('already been registered') ||
      msg.includes('permission-denied') ||
      msg.includes('Missing or insufficient permissions')
    ) {
      throw new Error(
        'Both Administrator accounts (maximum of two) have already been registered.'
      );
    }
    handleFirestoreError(err, OperationType.CREATE, `admins/${targetSlot}`);
  }
}

export async function updateAdminProfile(input: {
  uid: string;
  fullName: string;
  roleTitle: string;
  phone: string;
}): Promise<void> {
  const cleanName = clampStr(input.fullName, FIELD_LIMITS.fullNameMax);
  const cleanRole = clampStr(input.roleTitle, FIELD_LIMITS.roleTitleMax);
  const cleanPhone = clampStr(input.phone, FIELD_LIMITS.phoneMax);

  let targetSlot: (typeof ADMIN_SLOT_IDS)[number] = 'admin_1';
  for (const slotId of ADMIN_SLOT_IDS) {
    const res = await inspectAdminSlot(slotId);
    if (res.status === 'occupied' && res.data.uid === input.uid) {
      targetSlot = slotId;
      break;
    }
  }

  try {
    await updateDoc(doc(db, 'admins', targetSlot), {
      fullName: cleanName,
      roleTitle: cleanRole,
      phone: cleanPhone,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `admins/${targetSlot}`);
  }
}

// --- ADMIN: STAFF MANAGEMENT ---

export async function fetchAllStaff(): Promise<StaffMember[]> {
  try {
    const q = query(collection(db, 'staff'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StaffMember)
      .sort((a, b) => a.assignedClass.localeCompare(b.assignedClass));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff');
  }
}

export async function fetchStaffPrivateContact(
  staffId: string
): Promise<StaffPrivateContact | null> {
  try {
    const ref = doc(db, 'staff', staffId, 'private', 'contact');
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() as StaffPrivateContact) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `staff/${staffId}/private/contact`);
  }
}

export async function registerStaffMember(input: {
  staffId: string;
  username: string;
  fullName: string;
  email?: string;
  role: 'Class Teacher' | 'Senior Teacher';
  assignedClass: SchoolClass;
  subjectSpecialty: string;
  phone: string;
  address: string;
  createdByUid: string;
}): Promise<StaffMember> {
  const cleanStaffId = slugifyId(input.staffId.trim());
  const cleanUsername = normalizeUsername(input.username);
  const cleanEmail = clampStr(
    (input.email || usernameToAuthEmail(cleanUsername)).toLowerCase(),
    FIELD_LIMITS.emailMax
  );
  const cleanName = clampStr(input.fullName, FIELD_LIMITS.fullNameMax);
  const cleanSpecialty = clampStr(input.subjectSpecialty, FIELD_LIMITS.subjectSpecialtyMax);
  const cleanPhone = clampStr(input.phone, FIELD_LIMITS.phoneMax);
  const cleanAddress = clampStr(input.address, FIELD_LIMITS.addressMax);

  if (!VALID_ID_REGEX.test(cleanStaffId) || cleanStaffId.length > FIELD_LIMITS.idMax) {
    throw new Error('Staff ID must contain only letters, numbers, hyphens, or underscores.');
  }
  if (!USERNAME_REGEX.test(cleanUsername)) {
    throw new Error(
      'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
    );
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new Error('Please enter a valid staff login username.');
  }
  if (cleanName.length < 2) {
    throw new Error('Staff full name must be at least 2 characters.');
  }

  try {
    const staffRef = doc(db, 'staff', cleanStaffId);
    const existing = await getDoc(staffRef);
    if (existing.exists()) {
      throw new Error(`Staff ID "${cleanStaffId}" is already registered.`);
    }

    const batch = writeBatch(db);
    const staffDoc: StaffMember = {
      staffId: cleanStaffId,
      username: cleanUsername,
      fullName: cleanName,
      email: cleanEmail,
      role: input.role,
      assignedClass: input.assignedClass,
      subjectSpecialty: cleanSpecialty || 'General Section Curriculum',
      status: 'active',
      createdByUid: input.createdByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(staffRef, staffDoc);
    batch.set(doc(db, 'staff', cleanStaffId, 'private', 'contact'), {
      staffId: cleanStaffId,
      phone: cleanPhone,
      address: cleanAddress,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return staffDoc;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already registered') ||
        err.message.includes('valid') ||
        err.message.includes('Username'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `staff/${cleanStaffId}`);
  }
}

export async function updateStaffMember(input: {
  staffId: string;
  username?: string;
  fullName: string;
  email: string;
  role: 'Class Teacher' | 'Senior Teacher';
  assignedClass: SchoolClass;
  subjectSpecialty: string;
  status: 'active' | 'inactive';
  phone?: string;
  address?: string;
}): Promise<void> {
  const cleanEmail = clampStr(input.email.toLowerCase(), FIELD_LIMITS.emailMax);
  const cleanName = clampStr(input.fullName, FIELD_LIMITS.fullNameMax);
  const cleanSpecialty = clampStr(input.subjectSpecialty, FIELD_LIMITS.subjectSpecialtyMax);
  const cleanUsername = normalizeUsername(
    input.username || extractDisplayUsername(undefined, cleanEmail)
  );

  if (!EMAIL_REGEX.test(cleanEmail)) {
    throw new Error('Please enter a valid staff account identifier.');
  }

  try {
    const batch = writeBatch(db);
    const staffRef = doc(db, 'staff', input.staffId);
    batch.update(staffRef, {
      username: cleanUsername,
      fullName: cleanName,
      email: cleanEmail,
      role: input.role,
      assignedClass: input.assignedClass,
      subjectSpecialty: cleanSpecialty || 'General Section Curriculum',
      status: input.status,
      updatedAt: serverTimestamp(),
    });

    if (typeof input.phone === 'string' || typeof input.address === 'string') {
      batch.set(doc(db, 'staff', input.staffId, 'private', 'contact'), {
        staffId: input.staffId,
        phone: clampStr(input.phone || '', FIELD_LIMITS.phoneMax),
        address: clampStr(input.address || '', FIELD_LIMITS.addressMax),
        updatedAt: serverTimestamp(),
      });
    }

    const tpQuery = query(
      collection(db, 'teacher_profiles'),
      where('staffId', '==', input.staffId),
      limit(5)
    );
    const tpSnap = await getDocs(tpQuery);
    for (const tpDoc of tpSnap.docs) {
      batch.update(tpDoc.ref, {
        staffId: input.staffId,
        username: cleanUsername,
        fullName: cleanName,
        assignedClass: input.assignedClass,
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff/${input.staffId}`);
  }
}

// --- STUDENTS ---

export async function fetchAllStudents(): Promise<Student[]> {
  try {
    const q = query(collection(db, 'students'), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Student)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'students');
  }
}

export async function fetchClassStudents(className: SchoolClass): Promise<Student[]> {
  try {
    const q = query(
      collection(db, 'students'),
      where('className', '==', className),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Student)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `students?className=${className}`);
  }
}

export async function fetchStudentGuardian(
  studentId: string
): Promise<StudentPrivateGuardian | null> {
  try {
    const ref = doc(db, 'students', studentId, 'private', 'guardian');
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() as StudentPrivateGuardian) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `students/${studentId}/private/guardian`);
  }
}

export async function registerStudent(input: {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  className: SchoolClass;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  guardianName: string;
  guardianPhone: string;
  homeAddress: string;
  registeredByUid: string;
}): Promise<Student> {
  const cleanId = slugifyId(input.studentId.trim());
  const cleanAdmission = clampStr(input.admissionNumber.toUpperCase(), FIELD_LIMITS.admissionMax);
  const cleanName = clampStr(input.fullName, FIELD_LIMITS.fullNameMax);
  const cleanGuardianName = clampStr(input.guardianName, FIELD_LIMITS.fullNameMax);
  const cleanGuardianPhone = clampStr(input.guardianPhone, FIELD_LIMITS.phoneMax);
  const cleanAddress = clampStr(input.homeAddress, FIELD_LIMITS.addressMax);

  if (!VALID_ID_REGEX.test(cleanId) || cleanId.length > FIELD_LIMITS.idMax) {
    throw new Error('Student ID is invalid.');
  }
  if (!ADMISSION_REGEX.test(cleanAdmission) || cleanAdmission.length < 3) {
    throw new Error(
      'Admission number must use uppercase letters, numbers, or hyphens (e.g. ECS-2026-001).'
    );
  }
  if (cleanName.length < 2) {
    throw new Error('Student full name must be at least 2 characters.');
  }
  if (!cleanGuardianName) {
    throw new Error('Parent or guardian name is required.');
  }

  try {
    const batch = writeBatch(db);
    const studentRef = doc(db, 'students', cleanId);
    const studentDoc: Student = {
      studentId: cleanId,
      admissionNumber: cleanAdmission,
      fullName: cleanName,
      className: input.className,
      gender: input.gender,
      dateOfBirth: input.dateOfBirth,
      status: 'active',
      registeredByUid: input.registeredByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(studentRef, studentDoc);
    batch.set(doc(db, 'students', cleanId, 'private', 'guardian'), {
      studentId: cleanId,
      guardianName: cleanGuardianName,
      guardianPhone: cleanGuardianPhone,
      homeAddress: cleanAddress,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return studentDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `students/${cleanId}`);
  }
}

export async function updateStudentRecord(input: {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  status: 'active' | 'withdrawn';
  guardianName?: string;
  guardianPhone?: string;
  homeAddress?: string;
}): Promise<void> {
  const cleanAdmission = clampStr(input.admissionNumber.toUpperCase(), FIELD_LIMITS.admissionMax);
  const cleanName = clampStr(input.fullName, FIELD_LIMITS.fullNameMax);

  if (!ADMISSION_REGEX.test(cleanAdmission) || cleanAdmission.length < 3) {
    throw new Error('Admission number must use uppercase letters, numbers, or hyphens.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'students', input.studentId), {
      admissionNumber: cleanAdmission,
      fullName: cleanName,
      gender: input.gender,
      dateOfBirth: input.dateOfBirth,
      status: input.status,
      updatedAt: serverTimestamp(),
    });

    if (typeof input.guardianName === 'string') {
      batch.set(doc(db, 'students', input.studentId, 'private', 'guardian'), {
        studentId: input.studentId,
        guardianName: clampStr(input.guardianName, FIELD_LIMITS.fullNameMax),
        guardianPhone: clampStr(input.guardianPhone || '', FIELD_LIMITS.phoneMax),
        homeAddress: clampStr(input.homeAddress || '', FIELD_LIMITS.addressMax),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${input.studentId}`);
  }
}

// --- ATTENDANCE ---

export async function fetchClassAttendance(
  className: SchoolClass,
  term?: SchoolTerm
): Promise<AttendanceRecord[]> {
  try {
    const constraints = term
      ? [where('className', '==', className), where('term', '==', term), limit(500)]
      : [where('className', '==', className), limit(500)];
    const q = query(collection(db, 'attendance'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `attendance?className=${className}`);
  }
}

export async function fetchAllAttendance(): Promise<AttendanceRecord[]> {
  try {
    const q = query(collection(db, 'attendance'), limit(800));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attendance');
  }
}

export async function saveClassAttendanceBatch(input: {
  className: SchoolClass;
  term: SchoolTerm;
  session: string;
  date: string;
  recordedByUid: string;
  existingIds: Set<string>;
  entries: Array<{
    studentId: string;
    studentName: string;
    status: AttendanceStatus;
    note: string;
  }>;
}): Promise<void> {
  if (!input.entries.length) return;

  try {
    const batch = writeBatch(db);
    for (const entry of input.entries) {
      const attendanceId = slugifyId(`${input.className}_${input.date}_${entry.studentId}`);
      const ref = doc(db, 'attendance', attendanceId);
      const cleanNote = clampStr(entry.note || '', FIELD_LIMITS.noteMax);
      const cleanName = clampStr(entry.studentName, FIELD_LIMITS.fullNameMax);

      if (input.existingIds.has(attendanceId)) {
        batch.update(ref, {
          studentName: cleanName,
          status: entry.status,
          note: cleanNote,
          recordedByUid: input.recordedByUid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          attendanceId,
          studentId: entry.studentId,
          studentName: cleanName,
          className: input.className,
          term: input.term,
          session: input.session,
          date: input.date,
          status: entry.status,
          note: cleanNote,
          recordedByUid: input.recordedByUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `attendance/${input.className}/${input.date}`);
  }
}

// --- REPORT CARDS & GRADES ---

export function buildReportCardId(
  studentId: string,
  session: string,
  term: SchoolTerm
): string {
  return slugifyId(`${studentId}_${session}_${term}`);
}

export async function fetchClassReportCards(
  className: SchoolClass,
  term?: SchoolTerm
): Promise<ReportCard[]> {
  try {
    const constraints = term
      ? [where('className', '==', className), where('term', '==', term), limit(200)]
      : [where('className', '==', className), limit(300)];
    const q = query(collection(db, 'report_cards'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReportCard);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `report_cards?className=${className}`);
  }
}

export async function fetchAllReportCards(): Promise<ReportCard[]> {
  try {
    const q = query(collection(db, 'report_cards'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReportCard);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'report_cards');
  }
}

export async function saveTeacherReportCard(input: {
  student: Student;
  term: SchoolTerm;
  session: string;
  subjectScores: SubjectScore[];
  conduct: {
    punctuality: string;
    neatness: string;
    participation: string;
  };
  teacherRemark: string;
  teacherName: string;
  teacherUid: string;
  status: 'draft' | 'submitted';
}): Promise<ReportCard> {
  const reportCardId = buildReportCardId(input.student.studentId, input.session, input.term);
  const normalizedScores: SubjectScore[] = input.subjectScores.slice(0, 12).map((item) => {
    const ca1 = Math.max(0, Math.min(20, Math.round(Number(item.ca1) || 0)));
    const ca2 = Math.max(0, Math.min(20, Math.round(Number(item.ca2) || 0)));
    const exam = Math.max(0, Math.min(60, Math.round(Number(item.exam) || 0)));
    const total = ca1 + ca2 + exam;
    const { grade, remark } = computeGradeFromScore(total);
    return {
      subject: clampStr(item.subject, 60),
      ca1,
      ca2,
      exam,
      total,
      grade,
      remark,
    };
  });

  const totalScore = normalizedScores.reduce((acc, s) => acc + s.total, 0);
  const averageScore =
    normalizedScores.length > 0
      ? Number((totalScore / normalizedScores.length).toFixed(1))
      : 0;
  const { grade: overallGrade } = computeGradeFromScore(averageScore);

  const ref = doc(db, 'report_cards', reportCardId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as ReportCard;
      if (existingData.status === 'reviewed') {
        throw new Error(
          'This report card has been reviewed by the Administrator and is now locked.'
        );
      }

      await updateDoc(ref, {
        studentName: clampStr(input.student.fullName, FIELD_LIMITS.fullNameMax),
        admissionNumber: input.student.admissionNumber,
        subjectScores: normalizedScores,
        totalScore,
        averageScore,
        overallGrade,
        conduct: {
          punctuality: clampStr(input.conduct.punctuality || 'Good', 32),
          neatness: clampStr(input.conduct.neatness || 'Good', 32),
          participation: clampStr(input.conduct.participation || 'Good', 32),
        },
        teacherRemark: clampStr(input.teacherRemark || '', FIELD_LIMITS.remarkMax),
        teacherName: clampStr(input.teacherName, FIELD_LIMITS.fullNameMax),
        teacherUid: input.teacherUid,
        status: input.status,
        updatedAt: serverTimestamp(),
      });

      return {
        ...existingData,
        subjectScores: normalizedScores,
        totalScore,
        averageScore,
        overallGrade,
        conduct: input.conduct,
        teacherRemark: clampStr(input.teacherRemark || '', FIELD_LIMITS.remarkMax),
        teacherName: clampStr(input.teacherName, FIELD_LIMITS.fullNameMax),
        teacherUid: input.teacherUid,
        status: input.status,
      };
    }

    const newCard: ReportCard = {
      reportCardId,
      studentId: input.student.studentId,
      studentName: clampStr(input.student.fullName, FIELD_LIMITS.fullNameMax),
      admissionNumber: input.student.admissionNumber,
      className: input.student.className,
      term: input.term,
      session: input.session,
      subjectScores: normalizedScores,
      totalScore,
      averageScore,
      overallGrade,
      conduct: {
        punctuality: clampStr(input.conduct.punctuality || 'Good', 32),
        neatness: clampStr(input.conduct.neatness || 'Good', 32),
        participation: clampStr(input.conduct.participation || 'Good', 32),
      },
      teacherRemark: clampStr(input.teacherRemark || '', FIELD_LIMITS.remarkMax),
      teacherName: clampStr(input.teacherName, FIELD_LIMITS.fullNameMax),
      teacherUid: input.teacherUid,
      adminRemark: '',
      adminReviewerEmail: '',
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newCard);
    return newCard;
  } catch (err) {
    if (err instanceof Error && err.message.includes('locked')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `report_cards/${reportCardId}`);
  }
}

export async function saveAdminReportCardRemark(input: {
  reportCardId: string;
  adminRemark: string;
  adminReviewerEmail: string;
  status: 'reviewed' | 'submitted';
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'report_cards', input.reportCardId), {
      adminRemark: clampStr(input.adminRemark, FIELD_LIMITS.remarkMax),
      adminReviewerEmail: clampStr(input.adminReviewerEmail.toLowerCase(), FIELD_LIMITS.emailMax),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `report_cards/${input.reportCardId}`);
  }
}

// --- EXPLICIT ADMIN SAMPLE SEEDING (<= 10 PUPILS, COVERS PRE-PRIMARY & PRIMARY) ---

export async function populateSampleSchoolRecords(adminUid: string): Promise<number> {
  const sampleStudents: Array<{
    studentId: string;
    admissionNumber: string;
    fullName: string;
    className: SchoolClass;
    gender: 'Male' | 'Female';
    dateOfBirth: string;
    guardianName: string;
    guardianPhone: string;
    scores: number[];
  }> = [
    {
      studentId: 'ECS_STU_PP1_01',
      admissionNumber: 'ECS-2026-011',
      fullName: 'Kemi Adeola',
      className: 'Pre-Primary 1',
      gender: 'Female',
      dateOfBirth: '2022-05-12',
      guardianName: 'Mrs. Folake Adeola',
      guardianPhone: '+234 803 114 2201',
      scores: [86, 84, 90, 88, 92, 85],
    },
    {
      studentId: 'ECS_STU_PP2_01',
      admissionNumber: 'ECS-2026-021',
      fullName: 'Damilola Ogunleye',
      className: 'Pre-Primary 2',
      gender: 'Male',
      dateOfBirth: '2021-08-19',
      guardianName: 'Mr. Kayode Ogunleye',
      guardianPhone: '+234 805 449 3310',
      scores: [80, 85, 82, 84, 88, 79],
    },
    {
      studentId: 'ECS_STU_PP3_01',
      admissionNumber: 'ECS-2026-031',
      fullName: 'Halima Yusuf',
      className: 'Pre-Primary 3',
      gender: 'Female',
      dateOfBirth: '2020-10-04',
      guardianName: 'Mallam Bello Yusuf',
      guardianPhone: '+234 809 211 9084',
      scores: [91, 89, 87, 92, 94, 88],
    },
    {
      studentId: 'ECS_STU_P1_01',
      admissionNumber: 'ECS-2026-101',
      fullName: 'Adaeze Chukwu',
      className: 'Primary 1',
      gender: 'Female',
      dateOfBirth: '2019-03-14',
      guardianName: 'Mrs. Ngozi Chukwu',
      guardianPhone: '+234 803 412 8891',
      scores: [88, 92, 85, 80, 90, 86, 84, 89, 91],
    },
    {
      studentId: 'ECS_STU_P3_01',
      admissionNumber: 'ECS-2026-301',
      fullName: 'Zainab Ibrahim',
      className: 'Primary 3',
      gender: 'Female',
      dateOfBirth: '2017-11-05',
      guardianName: 'Alhaji Musa Ibrahim',
      guardianPhone: '+234 809 300 4412',
      scores: [91, 89, 86, 84, 88, 82, 93, 90, 87],
    },
    {
      studentId: 'ECS_STU_P6_01',
      admissionNumber: 'ECS-2026-601',
      fullName: 'Daniel Danjuma',
      className: 'Primary 6',
      gender: 'Male',
      dateOfBirth: '2015-04-27',
      guardianName: 'Mr. Samuel Danjuma',
      guardianPhone: '+234 816 402 7731',
      scores: [78, 84, 75, 72, 79, 70, 85, 82, 88],
    },
  ];

  try {
    const batch = writeBatch(db);
    const today = new Date().toISOString().slice(0, 10);

    for (const s of sampleStudents) {
      const stuRef = doc(db, 'students', s.studentId);
      batch.set(stuRef, {
        studentId: s.studentId,
        admissionNumber: s.admissionNumber,
        fullName: s.fullName,
        className: s.className,
        gender: s.gender,
        dateOfBirth: s.dateOfBirth,
        status: 'active',
        registeredByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'students', s.studentId, 'private', 'guardian'), {
        studentId: s.studentId,
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        homeAddress: 'Excel Residential Estate, School District',
        updatedAt: serverTimestamp(),
      });

      const attId = slugifyId(`${s.className}_${today}_${s.studentId}`);
      batch.set(doc(db, 'attendance', attId), {
        attendanceId: attId,
        studentId: s.studentId,
        studentName: s.fullName,
        className: s.className,
        term: 'First Term',
        session: CURRENT_SESSION,
        date: today,
        status: 'Present',
        note: '',
        recordedByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const classSubjects = getSubjectsForClass(s.className);
      const subjectScores: SubjectScore[] = classSubjects.map((subj, idx) => {
        const total = s.scores[idx] ?? 78;
        const ca1 = Math.min(20, Math.round(total * 0.2));
        const ca2 = Math.min(20, Math.round(total * 0.2));
        const exam = Math.max(0, total - ca1 - ca2);
        const { grade, remark } = computeGradeFromScore(total);
        return { subject: subj, ca1, ca2, exam, total, grade, remark };
      });
      const totalScore = subjectScores.reduce((acc, item) => acc + item.total, 0);
      const averageScore = Number((totalScore / subjectScores.length).toFixed(1));
      const { grade: overallGrade } = computeGradeFromScore(averageScore);
      const rcId = buildReportCardId(s.studentId, CURRENT_SESSION, 'First Term');

      batch.set(doc(db, 'report_cards', rcId), {
        reportCardId: rcId,
        studentId: s.studentId,
        studentName: s.fullName,
        admissionNumber: s.admissionNumber,
        className: s.className,
        term: 'First Term',
        session: CURRENT_SESSION,
        subjectScores,
        totalScore,
        averageScore,
        overallGrade,
        conduct: {
          punctuality: 'Excellent',
          neatness: 'Very Good',
          participation: 'Excellent',
        },
        teacherRemark: 'Consistent effort across section subjects and positive classroom conduct.',
        teacherName: `${s.className} Class Teacher`,
        teacherUid: adminUid,
        adminRemark: '',
        adminReviewerEmail: '',
        status: 'submitted',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return sampleStudents.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students/sample_seed');
  }
}

export function createDefaultSubjectScores(className: SchoolClass): SubjectScore[] {
  const subjects = getSubjectsForClass(className);
  return subjects.map((subject) => ({
    subject,
    ca1: 0,
    ca2: 0,
    exam: 0,
    total: 0,
    grade: 'F',
    remark: 'Needs Support',
  }));
}

export function isValidSchoolClass(val: string): val is SchoolClass {
  return (SCHOOL_CLASSES as readonly string[]).includes(val);
}
