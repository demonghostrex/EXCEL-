export const SCHOOL_NAME = 'Excel Children School';
export const SCHOOL_MOTTO = 'Knowledge, Character & Excellence';
export const ADMIN_EMAIL = 'venturesamuel650@gmail.com';
export const CURRENT_SESSION = '2026/2027';

export const CAMPUS_HERO_IMAGE = '/src/assets/images/school_campus_hero_1796921752974.jpg';
export const SCHOOL_CREST_IMAGE = '/src/assets/images/school_crest_emblem_1796921751974.jpg';

export const PRE_PRIMARY_CLASSES = [
  'Pre-Primary 1',
  'Pre-Primary 2',
  'Pre-Primary 3',
] as const;

export const PRIMARY_CLASSES = [
  'Primary 1',
  'Primary 2',
  'Primary 3',
  'Primary 4',
  'Primary 5',
  'Primary 6',
] as const;

export const SCHOOL_CLASSES = [...PRE_PRIMARY_CLASSES, ...PRIMARY_CLASSES] as const;

export type SchoolClass = (typeof SCHOOL_CLASSES)[number];
export type SchoolSection = 'Pre-Primary' | 'Primary';

export const SCHOOL_TERMS = ['First Term', 'Second Term', 'Third Term'] as const;
export type SchoolTerm = (typeof SCHOOL_TERMS)[number];

export const PRE_PRIMARY_SUBJECTS = [
  'Literacy',
  'Numeracy',
  'Social Habit',
  'Personal Development',
  'Creative Art',
  'Citizenship Studies',
] as const;

export const PRIMARY_SUBJECTS = [
  'English',
  'Mathematics',
  'Social Citizenship Studies',
  'Home Economics',
  'Agric Science',
  'Yoruba',
  'Basic Science',
  'Basic Technology',
  'PHE',
] as const;

export function getSectionForClass(className: SchoolClass): SchoolSection {
  return (PRE_PRIMARY_CLASSES as readonly string[]).includes(className)
    ? 'Pre-Primary'
    : 'Primary';
}

export function getSubjectsForClass(className: SchoolClass): readonly string[] {
  return getSectionForClass(className) === 'Pre-Primary'
    ? PRE_PRIMARY_SUBJECTS
    : PRIMARY_SUBJECTS;
}

export const CONDUCT_RATINGS = ['Excellent', 'Very Good', 'Good', 'Fair'] as const;
export type ConductRating = (typeof CONDUCT_RATINGS)[number];

export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const ADMISSION_REGEX = /^[A-Z0-9-]+$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;
export const AUTH_USERNAME_DOMAIN = 'users.excelchildrenschool.edu';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function usernameToAuthEmail(usernameOrEmail: string): string {
  const cleaned = normalizeUsername(usernameOrEmail);
  if (cleaned.includes('@')) {
    return cleaned;
  }
  return `${cleaned}@${AUTH_USERNAME_DOMAIN}`;
}

export function extractDisplayUsername(username?: string, email?: string): string {
  if (username && username.trim()) return username.trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  const suffix = `@${AUTH_USERNAME_DOMAIN}`;
  if (cleanEmail.endsWith(suffix)) {
    return cleanEmail.slice(0, -suffix.length);
  }
  return cleanEmail;
}

export const FIELD_LIMITS = {
  idMax: 64,
  usernameMin: 3,
  usernameMax: 32,
  fullNameMax: 100,
  roleTitleMax: 60,
  emailMax: 160,
  subjectSpecialtyMax: 80,
  phoneMax: 32,
  addressMax: 200,
  admissionMax: 32,
  noteMax: 200,
  remarkMax: 400,
} as const;

export interface AdminAccount {
  uid: string;
  username?: string;
  email: string;
  fullName: string;
  roleTitle: string;
  phone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMember {
  staffId: string;
  username?: string;
  fullName: string;
  email: string;
  role: 'Class Teacher' | 'Senior Teacher';
  assignedClass: SchoolClass;
  subjectSpecialty: string;
  status: 'active' | 'inactive';
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffPrivateContact {
  staffId: string;
  phone: string;
  address: string;
  updatedAt?: unknown;
}

export interface TeacherProfile {
  uid: string;
  staffId: string;
  username?: string;
  email: string;
  fullName: string;
  assignedClass: SchoolClass;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  className: SchoolClass;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  status: 'active' | 'withdrawn';
  registeredByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentPrivateGuardian {
  studentId: string;
  guardianName: string;
  guardianPhone: string;
  homeAddress: string;
  updatedAt?: unknown;
}

export type AttendanceStatus = 'Present' | 'Absent' | 'Late';

export interface AttendanceRecord {
  attendanceId: string;
  studentId: string;
  studentName: string;
  className: SchoolClass;
  term: SchoolTerm;
  session: string;
  date: string;
  status: AttendanceStatus;
  note: string;
  recordedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubjectScore {
  subject: string;
  ca1: number;
  ca2: number;
  exam: number;
  total: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  remark: string;
}

export interface ReportCard {
  reportCardId: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: SchoolClass;
  term: SchoolTerm;
  session: string;
  subjectScores: SubjectScore[];
  totalScore: number;
  averageScore: number;
  overallGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  conduct: {
    punctuality: string;
    neatness: string;
    participation: string;
  };
  teacherRemark: string;
  teacherName: string;
  teacherUid: string;
  adminRemark: string;
  adminReviewerEmail: string;
  status: 'draft' | 'submitted' | 'reviewed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function computeGradeFromScore(score: number): {
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  remark: string;
} {
  if (score >= 75) return { grade: 'A', remark: 'Distinction' };
  if (score >= 65) return { grade: 'B', remark: 'Very Good' };
  if (score >= 50) return { grade: 'C', remark: 'Credit' };
  if (score >= 40) return { grade: 'D', remark: 'Pass' };
  return { grade: 'F', remark: 'Needs Support' };
}

export function slugifyId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}
