import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Pencil,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { signOutUser } from '../lib/firebase';
import { exportBatchReportCardsPdf, exportSingleReportCardPdf } from '../services/reportCardPdf';
import {
  buildReportCardId,
  createDefaultSubjectScores,
  fetchClassAttendance,
  fetchClassReportCards,
  fetchClassStudents,
  fetchStudentGuardian,
  registerStudent,
  saveClassAttendanceBatch,
  saveTeacherReportCard,
  updateStudentRecord,
} from '../services/schoolService';
import {
  AttendanceRecord,
  AttendanceStatus,
  CONDUCT_RATINGS,
  CURRENT_SESSION,
  ReportCard,
  SCHOOL_CREST_IMAGE,
  SCHOOL_NAME,
  SCHOOL_TERMS,
  SchoolTerm,
  StaffMember,
  Student,
  SubjectScore,
  TeacherProfile,
  computeGradeFromScore,
  getSectionForClass,
  getSubjectsForClass,
  slugifyId,
} from '../types/school';
import { ReportCardDocument } from './ReportCardDocument';

type TeacherTab = 'overview' | 'students' | 'attendance' | 'reportcards';

interface TeacherDashboardProps {
  profile: TeacherProfile;
  staff: StaffMember;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  profile,
  staff,
}) => {
  const assignedClass = staff.assignedClass;
  const [activeTab, setActiveTab] = useState<TeacherTab>('overview');
  const [selectedTerm, setSelectedTerm] = useState<SchoolTerm>('First Term');
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [reportCards, setReportCards] = useState<ReportCard[]>([]);
  const [crestLoaded, setCrestLoaded] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Student registration/edit state
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);
  const [studentForm, setStudentForm] = useState({
    admissionNumber: '',
    fullName: '',
    gender: 'Female' as 'Male' | 'Female',
    dateOfBirth: '2018-01-15',
    status: 'active' as 'active' | 'withdrawn',
    guardianName: '',
    guardianPhone: '',
    homeAddress: '',
  });

  // Attendance register state
  const [attendanceDate, setAttendanceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dailyDraft, setDailyDraft] = useState<
    Record<string, { status: AttendanceStatus; note: string }>
  >({});
  const [savingAttendance, setSavingAttendance] = useState(false);

  const sectionName = getSectionForClass(assignedClass);
  const sectionSubjects = useMemo(
    () => getSubjectsForClass(assignedClass),
    [assignedClass]
  );

  // Grades & Report card state
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [subjectScores, setSubjectScores] = useState<SubjectScore[]>(() =>
    createDefaultSubjectScores(assignedClass)
  );
  const [conduct, setConduct] = useState({
    punctuality: 'Excellent',
    neatness: 'Very Good',
    participation: 'Good',
  });
  const [teacherRemark, setTeacherRemark] = useState('');
  const [savingReportCard, setSavingReportCard] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [exportingClassPdf, setExportingClassPdf] = useState(false);
  const [exportingSinglePdfId, setExportingSinglePdfId] = useState<string | null>(null);

  const loadClassData = useCallback(async () => {
    setLoading(true);
    try {
      const [stuRes, attRes, rcRes] = await Promise.all([
        fetchClassStudents(assignedClass),
        fetchClassAttendance(assignedClass),
        fetchClassReportCards(assignedClass),
      ]);
      setStudents(stuRes);
      setAttendance(attRes);
      setReportCards(rcRes);
      if (stuRes.length > 0 && !selectedStudentId) {
        setSelectedStudentId(stuRes[0].studentId);
      }
    } finally {
      setLoading(false);
    }
  }, [assignedClass, selectedStudentId]);

  useEffect(() => {
    void loadClassData();
  }, [loadClassData]);

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );

  // Sync daily attendance draft when date or fetched attendance changes
  useEffect(() => {
    const nextDraft: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const s of activeStudents) {
      const existing = attendance.find(
        (a) => a.studentId === s.studentId && a.date === attendanceDate
      );
      nextDraft[s.studentId] = {
        status: existing ? existing.status : 'Present',
        note: existing ? existing.note : '',
      };
    }
    setDailyDraft(nextDraft);
  }, [activeStudents, attendance, attendanceDate]);

  // Sync report card editor when selectedStudentId or selectedTerm changes
  const selectedStudent = useMemo(
    () => students.find((s) => s.studentId === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const existingReportCard = useMemo(() => {
    if (!selectedStudent) return null;
    const rcId = buildReportCardId(
      selectedStudent.studentId,
      CURRENT_SESSION,
      selectedTerm
    );
    return reportCards.find((rc) => rc.reportCardId === rcId) || null;
  }, [selectedStudent, selectedTerm, reportCards]);

  useEffect(() => {
    if (existingReportCard) {
      const merged = sectionSubjects.map((subjectName) => {
        const match = existingReportCard.subjectScores.find(
          (s) => s.subject.toLowerCase() === subjectName.toLowerCase()
        );
        if (match) return match;
        return {
          subject: subjectName,
          ca1: 0,
          ca2: 0,
          exam: 0,
          total: 0,
          grade: 'F' as const,
          remark: 'Needs Support',
        };
      });
      setSubjectScores(merged);
      setConduct(existingReportCard.conduct);
      setTeacherRemark(existingReportCard.teacherRemark);
    } else {
      setSubjectScores(createDefaultSubjectScores(assignedClass));
      setConduct({
        punctuality: 'Excellent',
        neatness: 'Very Good',
        participation: 'Good',
      });
      setTeacherRemark('');
    }
  }, [existingReportCard, assignedClass, sectionSubjects]);

  // Computed class KPIs
  const classMetrics = useMemo(() => {
    const termAtt = attendance.filter((a) => a.term === selectedTerm);
    const presentCount = termAtt.filter(
      (a) => a.status === 'Present' || a.status === 'Late'
    ).length;
    const attendanceRate =
      termAtt.length > 0 ? Math.round((presentCount / termAtt.length) * 100) : 0;

    const termCards = reportCards.filter((rc) => rc.term === selectedTerm);
    const classMean =
      termCards.length > 0
        ? Number(
            (
              termCards.reduce((sum, rc) => sum + rc.averageScore, 0) / termCards.length
            ).toFixed(1)
          )
        : 0;

    return {
      enrolledCount: activeStudents.length,
      attendanceRate,
      classMean,
      reportCardsCount: termCards.length,
    };
  }, [activeStudents, attendance, reportCards, selectedTerm]);

  const termReportCards = useMemo(() => {
    return reportCards
      .filter((rc) => rc.term === selectedTerm)
      .sort((a, b) => b.averageScore - a.averageScore);
  }, [reportCards, selectedTerm]);

  // Computed class rank for selected student
  const classRankInfo = useMemo(() => {
    if (!selectedStudent) return { rank: undefined, size: undefined };
    const idx = termReportCards.findIndex(
      (rc) => rc.studentId === selectedStudent.studentId
    );
    if (idx === -1) return { rank: undefined, size: termReportCards.length || undefined };
    return { rank: idx + 1, size: termReportCards.length };
  }, [termReportCards, selectedStudent]);

  const handleExportSingleCard = async (
    card: ReportCard,
    overrideRank?: number,
    overrideSize?: number
  ) => {
    setBanner(null);
    setExportingSinglePdfId(card.studentId);
    try {
      const idx = termReportCards.findIndex((rc) => rc.studentId === card.studentId);
      const rank = overrideRank ?? (idx >= 0 ? idx + 1 : undefined);
      const size = overrideSize ?? (termReportCards.length || undefined);
      await exportSingleReportCardPdf({
        reportCard: card,
        attendanceRecords: attendance,
        classRank: rank,
        classSize: size,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate PDF document.',
      });
    } finally {
      setExportingSinglePdfId(null);
    }
  };

  const handleExportClassPdfs = async () => {
    if (termReportCards.length === 0) return;
    setBanner(null);
    setExportingClassPdf(true);
    try {
      const orderedByName = [...termReportCards].sort((a, b) =>
        a.studentName.localeCompare(b.studentName)
      );
      await exportBatchReportCardsPdf({
        entries: orderedByName.map((rc) => {
          const idx = termReportCards.findIndex(
            (sorted) => sorted.studentId === rc.studentId
          );
          return {
            reportCard: rc,
            attendanceRecords: attendance,
            classRank: idx >= 0 ? idx + 1 : undefined,
            classSize: termReportCards.length,
          };
        }),
        fileNameBase: `${assignedClass}_${selectedTerm}_Report_Cards`,
      });
      setBanner({
        type: 'success',
        text: `Exported ${orderedByName.length} ${assignedClass} report card${orderedByName.length === 1 ? '' : 's'} as a printable PDF packet.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export class PDF packet.',
      });
    } finally {
      setExportingClassPdf(false);
    }
  };

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const openNewStudentForm = () => {
    const classNum = assignedClass.replace(/\D/g, '') || '1';
    const seq = String(students.length + 1).padStart(3, '0');
    setEditingStudent(null);
    setStudentForm({
      admissionNumber: `ECS-2026-${classNum}${seq}`,
      fullName: '',
      gender: 'Female',
      dateOfBirth: '2018-01-15',
      status: 'active',
      guardianName: '',
      guardianPhone: '',
      homeAddress: '',
    });
    setShowStudentForm(true);
  };

  const openEditStudentForm = async (student: Student) => {
    setEditingStudent(student);
    setStudentForm({
      admissionNumber: student.admissionNumber,
      fullName: student.fullName,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth,
      status: student.status,
      guardianName: '',
      guardianPhone: '',
      homeAddress: '',
    });
    setShowStudentForm(true);
    try {
      const guardian = await fetchStudentGuardian(student.studentId);
      if (guardian) {
        setStudentForm((prev) => ({
          ...prev,
          guardianName: guardian.guardianName,
          guardianPhone: guardian.guardianPhone,
          homeAddress: guardian.homeAddress,
        }));
      }
    } catch {
      // Optional load
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingStudent(true);
    try {
      if (editingStudent) {
        await updateStudentRecord({
          studentId: editingStudent.studentId,
          admissionNumber: studentForm.admissionNumber,
          fullName: studentForm.fullName,
          gender: studentForm.gender,
          dateOfBirth: studentForm.dateOfBirth,
          status: studentForm.status,
          guardianName: studentForm.guardianName,
          guardianPhone: studentForm.guardianPhone,
          homeAddress: studentForm.homeAddress,
        });
        setBanner({
          type: 'success',
          text: `Updated pupil record for ${studentForm.fullName}.`,
        });
      } else {
        const studentId = slugifyId(
          `${studentForm.admissionNumber}_${Date.now().toString(36)}`
        );
        const created = await registerStudent({
          studentId,
          admissionNumber: studentForm.admissionNumber,
          fullName: studentForm.fullName,
          className: assignedClass,
          gender: studentForm.gender,
          dateOfBirth: studentForm.dateOfBirth,
          guardianName: studentForm.guardianName,
          guardianPhone: studentForm.guardianPhone,
          homeAddress: studentForm.homeAddress,
          registeredByUid: profile.uid,
        });
        setSelectedStudentId(created.studentId);
        setBanner({
          type: 'success',
          text: `Registered ${created.fullName} into ${assignedClass}.`,
        });
      }
      setShowStudentForm(false);
      await loadClassData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save student record.',
      });
    } finally {
      setSavingStudent(false);
    }
  };

  const handleMarkAllPresent = () => {
    const updated: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const s of activeStudents) {
      updated[s.studentId] = {
        status: 'Present',
        note: dailyDraft[s.studentId]?.note || '',
      };
    }
    setDailyDraft(updated);
  };

  const handleSaveAttendance = async () => {
    if (activeStudents.length === 0) return;
    setSavingAttendance(true);
    setBanner(null);
    try {
      const existingIds = new Set(
        attendance
          .filter((a) => a.date === attendanceDate)
          .map((a) => a.attendanceId)
      );
      await saveClassAttendanceBatch({
        className: assignedClass,
        term: selectedTerm,
        session: CURRENT_SESSION,
        date: attendanceDate,
        recordedByUid: profile.uid,
        existingIds,
        entries: activeStudents.map((s) => ({
          studentId: s.studentId,
          studentName: s.fullName,
          status: dailyDraft[s.studentId]?.status || 'Present',
          note: dailyDraft[s.studentId]?.note || '',
        })),
      });
      setBanner({
        type: 'success',
        text: `Saved attendance register for ${assignedClass} on ${attendanceDate}.`,
      });
      await loadClassData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save attendance.',
      });
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleScoreChange = (
    idx: number,
    field: 'ca1' | 'ca2' | 'exam',
    rawValue: string
  ) => {
    const num = Number(rawValue);
    const maxVal = field === 'exam' ? 60 : 20;
    const clamped = Number.isNaN(num) ? 0 : Math.max(0, Math.min(maxVal, num));

    setSubjectScores((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const nextRow = { ...row, [field]: clamped };
        const total = nextRow.ca1 + nextRow.ca2 + nextRow.exam;
        const { grade, remark } = computeGradeFromScore(total);
        return { ...nextRow, total, grade, remark };
      })
    );
  };

  const liveTotal = useMemo(
    () => subjectScores.reduce((acc, s) => acc + s.total, 0),
    [subjectScores]
  );
  const liveAverage = useMemo(
    () =>
      subjectScores.length > 0
        ? Number((liveTotal / subjectScores.length).toFixed(1))
        : 0,
    [liveTotal, subjectScores.length]
  );
  const liveGrade = useMemo(() => computeGradeFromScore(liveAverage), [liveAverage]);

  const handleSaveReportCard = async (targetStatus: 'draft' | 'submitted') => {
    if (!selectedStudent) return;
    setSavingReportCard(true);
    setBanner(null);
    try {
      await saveTeacherReportCard({
        student: selectedStudent,
        term: selectedTerm,
        session: CURRENT_SESSION,
        subjectScores,
        conduct,
        teacherRemark,
        teacherName: staff.fullName,
        teacherUid: profile.uid,
        status: targetStatus,
      });
      setBanner({
        type: 'success',
        text:
          targetStatus === 'submitted'
            ? `Report card for ${selectedStudent.fullName} saved and submitted for Head of School remark.`
            : `Draft grades saved for ${selectedStudent.fullName}.`,
      });
      await loadClassData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save report card.',
      });
    } finally {
      setSavingReportCard(false);
    }
  };

  const draftPreviewReportCard: ReportCard | null = useMemo(() => {
    if (!selectedStudent) return null;
    if (existingReportCard && !previewMode) return existingReportCard;
    return {
      reportCardId: buildReportCardId(
        selectedStudent.studentId,
        CURRENT_SESSION,
        selectedTerm
      ),
      studentId: selectedStudent.studentId,
      studentName: selectedStudent.fullName,
      admissionNumber: selectedStudent.admissionNumber,
      className: selectedStudent.className,
      term: selectedTerm,
      session: CURRENT_SESSION,
      subjectScores,
      totalScore: liveTotal,
      averageScore: liveAverage,
      overallGrade: liveGrade.grade,
      conduct,
      teacherRemark,
      teacherName: staff.fullName,
      teacherUid: profile.uid,
      adminRemark: existingReportCard?.adminRemark || '',
      adminReviewerEmail: existingReportCard?.adminReviewerEmail || '',
      status: existingReportCard?.status || 'draft',
    };
  }, [
    selectedStudent,
    existingReportCard,
    previewMode,
    selectedTerm,
    subjectScores,
    liveTotal,
    liveAverage,
    liveGrade.grade,
    conduct,
    teacherRemark,
    staff.fullName,
    profile.uid,
  ]);

  const navItems: Array<{ id: TeacherTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Class Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: 'Class Pupils', icon: <Users className="w-4 h-4" /> },
    { id: 'attendance', label: 'Attendance', icon: <CalendarCheck className="w-4 h-4" /> },
    { id: 'reportcards', label: 'Grades & Report Cards', icon: <FileSpreadsheet className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-[264px] bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between shrink-0 no-print">
        <div>
          <div className="p-6 border-b border-slate-200 flex items-center gap-3">
            {crestLoaded ? (
              <img
                src={SCHOOL_CREST_IMAGE}
                alt="Excel Children School crest"
                referrerPolicy="no-referrer"
                onError={() => setCrestLoaded(false)}
                className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
                ECS
              </div>
            )}
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-slate-900 truncate">
                {SCHOOL_NAME}
              </p>
              <p className="text-xs text-slate-500 truncate">{assignedClass} Portal</p>
            </div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 hidden lg:block">
          <div className="mb-3">
            <p className="text-xs font-semibold text-slate-900 truncate">{staff.fullName}</p>
            <p className="text-xs text-slate-500 truncate">
              {staff.role} · {assignedClass}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <p className="text-xs text-slate-500">
              {SCHOOL_NAME} · {sectionName} Section · {assignedClass} · Session {CURRENT_SESSION}
            </p>
            <h1 className="font-display text-lg font-bold text-slate-900">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="teacher-term-select" className="text-xs font-medium text-slate-600">
              Term
            </label>
            <select
              id="teacher-term-select"
              value={selectedTerm}
              onChange={(e) => setSelectedTerm(e.target.value as SchoolTerm)}
              className="px-3 py-1.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              {SCHOOL_TERMS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="p-6 lg:p-8 space-y-8 flex-1">
          {banner && (
            <div
              className={`p-4 rounded-lg border text-sm flex items-center justify-between gap-4 no-print ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="p-1 rounded hover:bg-black/5 shrink-0"
                aria-label="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Class KPI Strip */}
          <section className="grid grid-cols-2 xl:grid-cols-4 gap-4 no-print">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">
                {assignedClass} Pupils
              </p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : classMetrics.enrolledCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">Active class enrollment</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Term Attendance Rate</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : `${classMetrics.attendanceRate}%`}
              </p>
              <p className="text-xs text-slate-500 mt-1">{selectedTerm}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Class Mean Score</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : `${classMetrics.classMean}%`}
              </p>
              <p className="text-xs text-slate-500 mt-1">Across recorded subjects</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Report Cards Prepared</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : classMetrics.reportCardsCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">For {selectedTerm}</p>
            </div>
          </section>

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {assignedClass} Classroom Workspace
                  </h2>
                  <p className="text-sm text-slate-600">
                    Manage pupil registrations, daily roll call, terminal assessments, and official report cards.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('students');
                      openNewStudentForm();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4" />
                    Register Pupil
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('attendance')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <CalendarCheck className="w-4 h-4" />
                    Mark Attendance
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Pupils in {assignedClass}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('students')}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    Manage Roster
                  </button>
                </div>

                {activeStudents.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium text-slate-800 mb-1">
                      No pupils registered in {assignedClass} yet
                    </p>
                    <p className="text-xs text-slate-500 mb-4">
                      Register your first pupil to begin recording attendance and generating report cards.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('students');
                        openNewStudentForm();
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                    >
                      <UserPlus className="w-4 h-4" />
                      Register First Pupil
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Admission No.</th>
                          <th className="py-3 px-4">Pupil Name</th>
                          <th className="py-3 px-4">Gender</th>
                          <th className="py-3 px-4 text-right tabular-nums">Days Present</th>
                          <th className="py-3 px-4 text-right tabular-nums">Term Average</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeStudents.map((stu) => {
                          const stuAtt = attendance.filter(
                            (a) => a.studentId === stu.studentId && a.term === selectedTerm
                          );
                          const pres = stuAtt.filter(
                            (a) => a.status === 'Present' || a.status === 'Late'
                          ).length;
                          const rc = reportCards.find(
                            (r) => r.studentId === stu.studentId && r.term === selectedTerm
                          );
                          return (
                            <tr key={stu.studentId} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-mono text-xs text-slate-700">
                                {stu.admissionNumber}
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                {stu.fullName}
                              </td>
                              <td className="py-3 px-4 text-slate-600">{stu.gender}</td>
                              <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                                {stuAtt.length > 0 ? `${pres}/${stuAtt.length}` : '—'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                                {rc ? `${rc.averageScore}% (${rc.overallGrade})` : '—'}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-3">
                                  {rc && (
                                    <button
                                      type="button"
                                      disabled={exportingSinglePdfId === stu.studentId}
                                      onClick={() => void handleExportSingleCard(rc)}
                                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-blue-700 disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      {exportingSinglePdfId === stu.studentId
                                        ? 'Exporting...'
                                        : 'PDF'}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedStudentId(stu.studentId);
                                      setPreviewMode(true);
                                      setActiveTab('reportcards');
                                    }}
                                    className="text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
                                  >
                                    Open Report Card
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 2: REGISTER & MANAGE STUDENTS */}
          {activeTab === 'students' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {assignedClass} Pupil Registration & Roster
                  </h2>
                  <p className="text-sm text-slate-600">
                    Register pupils into {assignedClass} and maintain guardian contact details.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewStudentForm}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  Register New Pupil
                </button>
              </div>

              {showStudentForm && (
                <form
                  onSubmit={(e) => void handleSaveStudent(e)}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                >
                  <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {editingStudent
                        ? `Edit Pupil · ${editingStudent.fullName}`
                        : `Register Pupil in ${assignedClass}`}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowStudentForm(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Admission Number
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={32}
                        value={studentForm.admissionNumber}
                        onChange={(e) =>
                          setStudentForm({
                            ...studentForm,
                            admissionNumber: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder="ECS-2026-101"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pupil Full Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={studentForm.fullName}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, fullName: e.target.value })
                        }
                        placeholder="e.g. Chidinma Eze"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Assigned Class
                      </label>
                      <input
                        type="text"
                        disabled
                        value={assignedClass}
                        className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-300 rounded-lg text-slate-700"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Gender
                      </label>
                      <select
                        value={studentForm.gender}
                        onChange={(e) =>
                          setStudentForm({
                            ...studentForm,
                            gender: e.target.value as 'Male' | 'Female',
                          })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        required
                        value={studentForm.dateOfBirth}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, dateOfBirth: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    {editingStudent && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Enrollment Status
                        </label>
                        <select
                          value={studentForm.status}
                          onChange={(e) =>
                            setStudentForm({
                              ...studentForm,
                              status: e.target.value as 'active' | 'withdrawn',
                            })
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="active">Active</option>
                          <option value="withdrawn">Withdrawn</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Parent / Guardian Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={studentForm.guardianName}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, guardianName: e.target.value })
                        }
                        placeholder="e.g. Mr. Samuel Eze"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Guardian Phone
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={studentForm.guardianPhone}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, guardianPhone: e.target.value })
                        }
                        placeholder="+234 800 000 0000"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Home Address
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={studentForm.homeAddress}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, homeAddress: e.target.value })
                        }
                        placeholder="Residential address"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowStudentForm(false)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingStudent}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                    >
                      {savingStudent
                        ? 'Saving...'
                        : editingStudent
                        ? 'Save Pupil Changes'
                        : 'Register Pupil'}
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200">
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Search pupil by name or admission no..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No pupils found in {assignedClass}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Admission No.</th>
                          <th className="py-3 px-4">Full Name</th>
                          <th className="py-3 px-4">Gender</th>
                          <th className="py-3 px-4">Date of Birth</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredStudents.map((stu) => (
                          <tr key={stu.studentId} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono text-xs text-slate-700">
                              {stu.admissionNumber}
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {stu.fullName}
                            </td>
                            <td className="py-3 px-4 text-slate-600">{stu.gender}</td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600">
                              {stu.dateOfBirth}
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold">
                              {stu.status === 'active' ? (
                                <span className="text-emerald-700">Active</span>
                              ) : (
                                <span className="text-slate-500">Withdrawn</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => void openEditStudentForm(stu)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 3: DAILY ATTENDANCE REGISTER */}
          {activeTab === 'attendance' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {assignedClass} Daily Attendance Register
                  </h2>
                  <p className="text-sm text-slate-600">
                    Record attendance for {selectedTerm}. Attendance totals automatically appear on each pupil&apos;s report card.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="date"
                    value={attendanceDate}
                    onChange={(e) => setAttendanceDate(e.target.value)}
                    className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleMarkAllPresent}
                    className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    Mark All Present
                  </button>
                  <button
                    type="button"
                    disabled={savingAttendance || activeStudents.length === 0}
                    onClick={() => void handleSaveAttendance()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {savingAttendance ? 'Saving...' : 'Save Attendance'}
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {activeStudents.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    Register pupils in {assignedClass} first before taking attendance.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Pupil</th>
                          <th className="py-3 px-4">Daily Status ({attendanceDate})</th>
                          <th className="py-3 px-4">Optional Note</th>
                          <th className="py-3 px-4 text-right tabular-nums">
                            Term Total ({selectedTerm})
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeStudents.map((stu) => {
                          const entry = dailyDraft[stu.studentId] || {
                            status: 'Present',
                            note: '',
                          };
                          const termRecords = attendance.filter(
                            (a) =>
                              a.studentId === stu.studentId && a.term === selectedTerm
                          );
                          const presentDays = termRecords.filter(
                            (a) => a.status === 'Present' || a.status === 'Late'
                          ).length;

                          return (
                            <tr key={stu.studentId} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-slate-900">{stu.fullName}</p>
                                <p className="font-mono text-xs text-slate-500">
                                  {stu.admissionNumber}
                                </p>
                              </td>
                              <td className="py-3 px-4">
                                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                                  {(['Present', 'Late', 'Absent'] as const).map((st) => {
                                    const active = entry.status === st;
                                    const activeStyle =
                                      st === 'Present'
                                        ? 'bg-emerald-700 text-white'
                                        : st === 'Late'
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-red-700 text-white';
                                    return (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() =>
                                          setDailyDraft((prev) => ({
                                            ...prev,
                                            [stu.studentId]: { ...entry, status: st },
                                          }))
                                        }
                                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                                          active
                                            ? activeStyle
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                      >
                                        {st}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <input
                                  type="text"
                                  maxLength={200}
                                  value={entry.note}
                                  onChange={(e) =>
                                    setDailyDraft((prev) => ({
                                      ...prev,
                                      [stu.studentId]: { ...entry, note: e.target.value },
                                    }))
                                  }
                                  placeholder="Optional remark..."
                                  className="w-full max-w-xs px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white"
                                />
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                                {termRecords.length > 0
                                  ? `${presentDays}/${termRecords.length} days`
                                  : 'No logs'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 4: GRADES & REPORT CARD GENERATOR */}
          {activeTab === 'reportcards' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 no-print">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Grades & Official Report Card Generator
                  </h2>
                  <p className="text-sm text-slate-600">
                    Enter Continuous Assessment (CA 1, CA 2) and Exam scores for each pupil in {assignedClass} to generate printable report cards.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={exportingClassPdf || termReportCards.length === 0}
                    onClick={() => void handleExportClassPdfs()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingClassPdf
                      ? 'Exporting Class...'
                      : `Export Class PDFs (${termReportCards.length})`}
                  </button>

                  <div className="flex items-center gap-2 p-1 bg-slate-200/70 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPreviewMode(false)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        !previewMode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Grade Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode(true)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        previewMode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Report Card Preview
                    </button>
                  </div>
                </div>
              </div>

              {activeStudents.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  Register pupils in {assignedClass} first to record grades and generate report cards.
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  {/* Left Pupil Selector */}
                  <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
                    <div className="p-4 border-b border-slate-200">
                      <p className="text-xs font-semibold text-slate-700">
                        Select Pupil ({activeStudents.length})
                      </p>
                    </div>
                    <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
                      {activeStudents.map((stu) => {
                        const rc = reportCards.find(
                          (r) =>
                            r.studentId === stu.studentId && r.term === selectedTerm
                        );
                        const selected = stu.studentId === selectedStudentId;
                        return (
                          <button
                            key={stu.studentId}
                            type="button"
                            onClick={() => setSelectedStudentId(stu.studentId)}
                            className={`w-full text-left p-3.5 transition-colors flex items-center justify-between gap-2 ${
                              selected ? 'bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {stu.fullName}
                              </p>
                              <p className="font-mono text-xs text-slate-500 truncate">
                                {stu.admissionNumber}
                              </p>
                            </div>
                            <span className="font-mono text-xs font-semibold text-slate-700 shrink-0 tabular-nums">
                              {rc ? `${rc.averageScore}%` : 'New'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Editor OR Report Card Print View */}
                  <div className="xl:col-span-9">
                    {!previewMode && selectedStudent && (
                      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                          <div>
                            <h3 className="font-display text-base font-bold text-slate-900">
                              {selectedStudent.fullName} · {selectedTerm}
                            </h3>
                            <p className="text-xs text-slate-500 font-mono">
                              {selectedStudent.admissionNumber} · {assignedClass}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-slate-500">Live Aggregate</p>
                            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                              {liveTotal}/{subjectScores.length * 100} · {liveAverage}% (Grade{' '}
                              {liveGrade.grade})
                            </p>
                          </div>
                        </div>

                        {existingReportCard?.status === 'reviewed' && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                            This report card has been reviewed and endorsed by the Administrator (
                            <span className="font-semibold">
                              {existingReportCard.adminRemark}
                            </span>
                            ). Grades are locked. Switch to Report Card Preview to print.
                          </div>
                        )}

                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse text-sm">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                                <th className="py-2.5 px-3">Subject</th>
                                <th className="py-2.5 px-3 text-right">CA 1 (Max 20)</th>
                                <th className="py-2.5 px-3 text-right">CA 2 (Max 20)</th>
                                <th className="py-2.5 px-3 text-right">Exam (Max 60)</th>
                                <th className="py-2.5 px-3 text-right tabular-nums">Total</th>
                                <th className="py-2.5 px-3 text-center">Grade</th>
                                <th className="py-2.5 px-3">Remark</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {subjectScores.map((row, idx) => (
                                <tr key={row.subject}>
                                  <td className="py-2 px-3 font-medium text-slate-900">
                                    {row.subject}
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      max={20}
                                      disabled={existingReportCard?.status === 'reviewed'}
                                      value={row.ca1}
                                      onChange={(e) =>
                                        handleScoreChange(idx, 'ca1', e.target.value)
                                      }
                                      className="w-16 px-2 py-1 text-right font-mono text-sm border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
                                    />
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      max={20}
                                      disabled={existingReportCard?.status === 'reviewed'}
                                      value={row.ca2}
                                      onChange={(e) =>
                                        handleScoreChange(idx, 'ca2', e.target.value)
                                      }
                                      className="w-16 px-2 py-1 text-right font-mono text-sm border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
                                    />
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      max={60}
                                      disabled={existingReportCard?.status === 'reviewed'}
                                      value={row.exam}
                                      onChange={(e) =>
                                        handleScoreChange(idx, 'exam', e.target.value)
                                      }
                                      className="w-16 px-2 py-1 text-right font-mono text-sm border border-slate-300 rounded-md tabular-nums disabled:bg-slate-100"
                                    />
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                                    {row.total}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono font-semibold text-slate-900">
                                    {row.grade}
                                  </td>
                                  <td className="py-2 px-3 text-xs text-slate-600">
                                    {row.remark}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Conduct & Teacher Remark */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Punctuality
                            </label>
                            <select
                              disabled={existingReportCard?.status === 'reviewed'}
                              value={conduct.punctuality}
                              onChange={(e) =>
                                setConduct({ ...conduct, punctuality: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                            >
                              {CONDUCT_RATINGS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Neatness
                            </label>
                            <select
                              disabled={existingReportCard?.status === 'reviewed'}
                              value={conduct.neatness}
                              onChange={(e) =>
                                setConduct({ ...conduct, neatness: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                            >
                              {CONDUCT_RATINGS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Class Participation
                            </label>
                            <select
                              disabled={existingReportCard?.status === 'reviewed'}
                              value={conduct.participation}
                              onChange={(e) =>
                                setConduct({ ...conduct, participation: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                            >
                              {CONDUCT_RATINGS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Class Teacher&apos;s Remark
                          </label>
                          <textarea
                            rows={3}
                            maxLength={400}
                            disabled={existingReportCard?.status === 'reviewed'}
                            value={teacherRemark}
                            onChange={(e) => setTeacherRemark(e.target.value)}
                            placeholder="Write constructive feedback on academic progress and character..."
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setPreviewMode(true)}
                              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              <FileText className="w-4 h-4" />
                              Generate Report Card View
                            </button>
                            {draftPreviewReportCard && (
                              <button
                                type="button"
                                disabled={exportingSinglePdfId === selectedStudent.studentId}
                                onClick={() =>
                                  void handleExportSingleCard(
                                    draftPreviewReportCard,
                                    classRankInfo.rank,
                                    classRankInfo.size
                                  )
                                }
                                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                              >
                                <Download className="w-4 h-4" />
                                {exportingSinglePdfId === selectedStudent.studentId
                                  ? 'Exporting PDF...'
                                  : 'Export PDF'}
                              </button>
                            )}
                          </div>

                          {existingReportCard?.status !== 'reviewed' && (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                disabled={savingReportCard}
                                onClick={() => void handleSaveReportCard('draft')}
                                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-60"
                              >
                                Save Draft
                              </button>
                              <button
                                type="button"
                                disabled={savingReportCard}
                                onClick={() => void handleSaveReportCard('submitted')}
                                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                              >
                                {savingReportCard
                                  ? 'Saving...'
                                  : 'Submit & Generate Report Card'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {previewMode && draftPreviewReportCard && (
                      <ReportCardDocument
                        reportCard={draftPreviewReportCard}
                        attendanceRecords={attendance}
                        classRank={classRankInfo.rank}
                        classSize={classRankInfo.size}
                      />
                    )}
                  </div>
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
