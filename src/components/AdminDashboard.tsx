import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Eye,
  EyeOff,
  LogOut,
  Pencil,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { provisionStaffUsernameAccount, signOutUser } from '../lib/firebase';
import { exportBatchReportCardsPdf, exportSingleReportCardPdf } from '../services/reportCardPdf';
import {
  fetchAllAttendance,
  fetchAllReportCards,
  fetchAllStaff,
  fetchAllStudents,
  fetchStaffPrivateContact,
  populateSampleSchoolRecords,
  registerStaffMember,
  saveAdminReportCardRemark,
  updateStaffMember,
} from '../services/schoolService';
import {
  AdminAccount,
  AttendanceRecord,
  CURRENT_SESSION,
  PRE_PRIMARY_CLASSES,
  PRE_PRIMARY_SUBJECTS,
  PRIMARY_CLASSES,
  PRIMARY_SUBJECTS,
  ReportCard,
  SCHOOL_CLASSES,
  SCHOOL_CREST_IMAGE,
  SCHOOL_NAME,
  SCHOOL_TERMS,
  SchoolClass,
  SchoolTerm,
  StaffMember,
  Student,
  USERNAME_REGEX,
  extractDisplayUsername,
  getSectionForClass,
  normalizeUsername,
} from '../types/school';
import { ReportCardDocument } from './ReportCardDocument';

type AdminTab = 'overview' | 'staff' | 'remarks' | 'analytics';

interface AdminDashboardProps {
  admin: AdminAccount;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ admin }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [reportCards, setReportCards] = useState<ReportCard[]>([]);
  const [selectedTerm, setSelectedTerm] = useState<SchoolTerm>('First Term');
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [crestLoaded, setCrestLoaded] = useState(true);

  // Class drill-down modal state
  const [inspectedClass, setInspectedClass] = useState<SchoolClass | null>(null);

  // Staff Registration / Edit state
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffForm, setStaffForm] = useState({
    staffId: '',
    fullName: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'Class Teacher' as 'Class Teacher' | 'Senior Teacher',
    assignedClass: 'Primary 1' as SchoolClass,
    subjectSpecialty: 'General Primary Curriculum',
    phone: '',
    address: '',
    status: 'active' as 'active' | 'inactive',
  });
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);

  // Report Card Remark state
  const [remarkClassFilter, setRemarkClassFilter] = useState<string>('all');
  const [remarkStatusFilter, setRemarkStatusFilter] = useState<'all' | 'pending' | 'reviewed'>('all');
  const [remarkSearch, setRemarkSearch] = useState('');
  const [selectedReportCard, setSelectedReportCard] = useState<ReportCard | null>(null);
  const [adminRemarkDraft, setAdminRemarkDraft] = useState('');
  const [savingRemark, setSavingRemark] = useState(false);
  const [seedingData, setSeedingData] = useState(false);
  const [exportingBatchPdf, setExportingBatchPdf] = useState(false);
  const [exportingRowId, setExportingRowId] = useState<string | null>(null);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [staffRes, studentsRes, attendanceRes, reportCardsRes] = await Promise.all([
        fetchAllStaff(),
        fetchAllStudents(),
        fetchAllAttendance(),
        fetchAllReportCards(),
      ]);
      setStaffList(staffRes);
      setStudents(studentsRes);
      setAttendance(attendanceRes);
      setReportCards(reportCardsRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  // Derived Class Enrollment & Metrics
  const classSummaries = useMemo(() => {
    return SCHOOL_CLASSES.map((className) => {
      const classStudents = students.filter(
        (s) => s.className === className && s.status === 'active'
      );
      const maleCount = classStudents.filter((s) => s.gender === 'Male').length;
      const femaleCount = classStudents.filter((s) => s.gender === 'Female').length;
      const teacher = staffList.find(
        (t) => t.assignedClass === className && t.status === 'active'
      );
      const classAtt = attendance.filter(
        (a) => a.className === className && a.term === selectedTerm
      );
      const presentCount = classAtt.filter(
        (a) => a.status === 'Present' || a.status === 'Late'
      ).length;
      const attendanceRate =
        classAtt.length > 0 ? Math.round((presentCount / classAtt.length) * 100) : null;

      const classCards = reportCards.filter(
        (rc) => rc.className === className && rc.term === selectedTerm
      );
      const meanScore =
        classCards.length > 0
          ? Number(
              (
                classCards.reduce((sum, rc) => sum + rc.averageScore, 0) /
                classCards.length
              ).toFixed(1)
            )
          : null;

      return {
        className,
        totalStudents: classStudents.length,
        maleCount,
        femaleCount,
        teacherName: teacher ? teacher.fullName : 'Unassigned',
        attendanceRate,
        meanScore,
        reportCardsCount: classCards.length,
        students: classStudents,
      };
    });
  }, [students, staffList, attendance, reportCards, selectedTerm]);

  const schoolMetrics = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === 'active');
    const activeStaff = staffList.filter((s) => s.status === 'active');
    const termAtt = attendance.filter((a) => a.term === selectedTerm);
    const presentAtt = termAtt.filter(
      (a) => a.status === 'Present' || a.status === 'Late'
    ).length;
    const attendanceRate =
      termAtt.length > 0 ? Math.round((presentAtt / termAtt.length) * 100) : 0;

    const termCards = reportCards.filter((rc) => rc.term === selectedTerm);
    const schoolAverage =
      termCards.length > 0
        ? Number(
            (
              termCards.reduce((sum, rc) => sum + rc.averageScore, 0) / termCards.length
            ).toFixed(1)
          )
        : 0;
    const pendingRemarksCount = termCards.filter((rc) => !rc.adminRemark.trim()).length;

    return {
      totalStudents: activeStudents.length,
      totalActiveStaff: activeStaff.length,
      attendanceRate,
      attendanceTotalLogs: termAtt.length,
      schoolAverage,
      totalReportCards: termCards.length,
      pendingRemarksCount,
    };
  }, [students, staffList, attendance, reportCards, selectedTerm]);

  const prePrimarySubjectAnalytics = useMemo(() => {
    const termCards = reportCards.filter(
      (rc) => rc.term === selectedTerm && getSectionForClass(rc.className) === 'Pre-Primary'
    );
    return PRE_PRIMARY_SUBJECTS.map((subject) => {
      const scores: number[] = [];
      for (const rc of termCards) {
        const match = rc.subjectScores.find((s) => s.subject === subject);
        if (match) scores.push(match.total);
      }
      const avg =
        scores.length > 0
          ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1))
          : 0;
      const passCount = scores.filter((sc) => sc >= 50).length;
      const passRate = scores.length > 0 ? Math.round((passCount / scores.length) * 100) : 0;
      return { subject, avg, entries: scores.length, passRate };
    });
  }, [reportCards, selectedTerm]);

  const primarySubjectAnalytics = useMemo(() => {
    const termCards = reportCards.filter(
      (rc) => rc.term === selectedTerm && getSectionForClass(rc.className) === 'Primary'
    );
    return PRIMARY_SUBJECTS.map((subject) => {
      const scores: number[] = [];
      for (const rc of termCards) {
        const match = rc.subjectScores.find((s) => s.subject === subject);
        if (match) scores.push(match.total);
      }
      const avg =
        scores.length > 0
          ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1))
          : 0;
      const passCount = scores.filter((sc) => sc >= 50).length;
      const passRate = scores.length > 0 ? Math.round((passCount / scores.length) * 100) : 0;
      return { subject, avg, entries: scores.length, passRate };
    });
  }, [reportCards, selectedTerm]);

  const gradeDistribution = useMemo(() => {
    const termCards = reportCards.filter((rc) => rc.term === selectedTerm);
    const counts: Record<'A' | 'B' | 'C' | 'D' | 'F', number> = {
      A: 0,
      B: 0,
      C: 0,
      D: 0,
      F: 0,
    };
    for (const rc of termCards) {
      counts[rc.overallGrade] = (counts[rc.overallGrade] || 0) + 1;
    }
    return counts;
  }, [reportCards, selectedTerm]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        extractDisplayUsername(s.username, s.email).toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.assignedClass.toLowerCase().includes(q) ||
        s.staffId.toLowerCase().includes(q)
    );
  }, [staffList, staffSearch]);

  const filteredReportCards = useMemo(() => {
    const q = remarkSearch.trim().toLowerCase();
    return reportCards
      .filter((rc) => rc.term === selectedTerm)
      .filter((rc) =>
        remarkClassFilter === 'all' ? true : rc.className === remarkClassFilter
      )
      .filter((rc) => {
        if (remarkStatusFilter === 'pending') return rc.status !== 'reviewed';
        if (remarkStatusFilter === 'reviewed') return rc.status === 'reviewed';
        return true;
      })
      .filter((rc) =>
        !q
          ? true
          : rc.studentName.toLowerCase().includes(q) ||
            rc.admissionNumber.toLowerCase().includes(q) ||
            rc.className.toLowerCase().includes(q)
      )
      .sort((a, b) => a.className.localeCompare(b.className));
  }, [reportCards, selectedTerm, remarkClassFilter, remarkStatusFilter, remarkSearch]);

  const reportCardRankMap = useMemo(() => {
    const map = new Map<string, { rank: number; size: number }>();
    const grouped = new Map<string, ReportCard[]>();
    for (const rc of reportCards) {
      if (rc.term !== selectedTerm) continue;
      const list = grouped.get(rc.className) || [];
      list.push(rc);
      grouped.set(rc.className, list);
    }
    grouped.forEach((cards) => {
      const sorted = [...cards].sort((a, b) => b.averageScore - a.averageScore);
      sorted.forEach((rc, idx) => {
        map.set(rc.reportCardId, { rank: idx + 1, size: sorted.length });
      });
    });
    return map;
  }, [reportCards, selectedTerm]);

  const handleQuickExportPdf = async (rc: ReportCard) => {
    setBannerMessage(null);
    setExportingRowId(rc.reportCardId);
    try {
      const rankInfo = reportCardRankMap.get(rc.reportCardId);
      await exportSingleReportCardPdf({
        reportCard: rc,
        attendanceRecords: attendance,
        classRank: rankInfo?.rank,
        classSize: rankInfo?.size,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export report card PDF.',
      });
    } finally {
      setExportingRowId(null);
    }
  };

  const handleExportFilteredPdfs = async () => {
    if (filteredReportCards.length === 0) return;
    setBannerMessage(null);
    setExportingBatchPdf(true);
    try {
      const scopeLabel =
        remarkClassFilter === 'all' ? 'All_Classes' : remarkClassFilter;
      await exportBatchReportCardsPdf({
        entries: filteredReportCards.map((rc) => {
          const rankInfo = reportCardRankMap.get(rc.reportCardId);
          return {
            reportCard: rc,
            attendanceRecords: attendance,
            classRank: rankInfo?.rank,
            classSize: rankInfo?.size,
          };
        }),
        fileNameBase: `${scopeLabel}_${selectedTerm}_Report_Cards`,
      });
      setBannerMessage({
        type: 'success',
        text: `Exported ${filteredReportCards.length} report card${filteredReportCards.length === 1 ? '' : 's'} as a printable PDF packet.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export PDF packet.',
      });
    } finally {
      setExportingBatchPdf(false);
    }
  };

  const openNewStaffForm = () => {
    const nextNumber = String(staffList.length + 1).padStart(3, '0');
    setEditingStaff(null);
    setShowStaffPassword(false);
    setStaffForm({
      staffId: `ECS-TCH-${nextNumber}`,
      fullName: '',
      username: '',
      email: '',
      password: '',
      confirmPassword: '',
      role: 'Class Teacher',
      assignedClass: 'Primary 1',
      subjectSpecialty: 'General Primary Curriculum',
      phone: '',
      address: '',
      status: 'active',
    });
    setShowStaffForm(true);
  };

  const openEditStaffForm = async (member: StaffMember) => {
    setEditingStaff(member);
    setShowStaffPassword(false);
    setStaffForm({
      staffId: member.staffId,
      fullName: member.fullName,
      username: extractDisplayUsername(member.username, member.email),
      email: member.email,
      password: '',
      confirmPassword: '',
      role: member.role,
      assignedClass: member.assignedClass,
      subjectSpecialty: member.subjectSpecialty,
      phone: '',
      address: '',
      status: member.status,
    });
    setShowStaffForm(true);
    try {
      const contact = await fetchStaffPrivateContact(member.staffId);
      if (contact) {
        setStaffForm((prev) => ({
          ...prev,
          phone: contact.phone,
          address: contact.address,
        }));
      }
    } catch {
      // Optional contact details
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerMessage(null);

    const cleanUsername = normalizeUsername(staffForm.username);
    if (!editingStaff) {
      if (!USERNAME_REGEX.test(cleanUsername)) {
        setBannerMessage({
          type: 'error',
          text: 'Teacher username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.',
        });
        return;
      }
      if (staffForm.password.length < 6) {
        setBannerMessage({
          type: 'error',
          text: 'Teacher sign-in password must be at least 6 characters long.',
        });
        return;
      }
      if (staffForm.password !== staffForm.confirmPassword) {
        setBannerMessage({
          type: 'error',
          text: 'Staff password and confirmation password do not match.',
        });
        return;
      }
    }

    setSavingStaff(true);
    try {
      if (editingStaff) {
        await updateStaffMember({
          staffId: editingStaff.staffId,
          username: cleanUsername || extractDisplayUsername(editingStaff.username, editingStaff.email),
          fullName: staffForm.fullName,
          email: editingStaff.email,
          role: staffForm.role,
          assignedClass: staffForm.assignedClass,
          subjectSpecialty: staffForm.subjectSpecialty,
          status: staffForm.status,
          phone: staffForm.phone,
          address: staffForm.address,
        });
        setBannerMessage({
          type: 'success',
          text: `Updated staff profile for ${staffForm.fullName}.`,
        });
      } else {
        const authResult = await provisionStaffUsernameAccount({
          username: cleanUsername,
          password: staffForm.password,
          fullName: staffForm.fullName,
        });

        await registerStaffMember({
          staffId: staffForm.staffId,
          username: cleanUsername,
          fullName: staffForm.fullName,
          email: authResult.authEmail,
          role: staffForm.role,
          assignedClass: staffForm.assignedClass,
          subjectSpecialty: staffForm.subjectSpecialty,
          phone: staffForm.phone,
          address: staffForm.address,
          createdByUid: admin.uid,
        });
        setBannerMessage({
          type: 'success',
          text:
            authResult.status === 'already_exists'
              ? `${staffForm.fullName} registered for ${staffForm.assignedClass}. Username @${cleanUsername} already exists in authentication, so they can sign in with their existing password.`
              : `${staffForm.fullName} registered for ${staffForm.assignedClass}. They can now sign in with username @${cleanUsername} and their assigned password.`,
        });
      }
      setShowStaffForm(false);
      await loadAllData();
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save staff record.',
      });
    } finally {
      setSavingStaff(false);
    }
  };

  const handleSelectReportCard = (rc: ReportCard) => {
    setSelectedReportCard(rc);
    setAdminRemarkDraft(rc.adminRemark || '');
  };

  const handleSaveRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReportCard) return;
    setSavingRemark(true);
    setBannerMessage(null);
    try {
      await saveAdminReportCardRemark({
        reportCardId: selectedReportCard.reportCardId,
        adminRemark: adminRemarkDraft,
        adminReviewerEmail: admin.email,
        status: 'reviewed',
      });
      setBannerMessage({
        type: 'success',
        text: `Head of School remark saved for ${selectedReportCard.studentName}.`,
      });
      await loadAllData();
      setSelectedReportCard((prev) =>
        prev
          ? {
              ...prev,
              adminRemark: adminRemarkDraft.trim(),
              adminReviewerEmail: admin.email,
              status: 'reviewed',
            }
          : null
      );
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save report card remark.',
      });
    } finally {
      setSavingRemark(false);
    }
  };

  const handleSeedSampleData = async () => {
    setSeedingData(true);
    setBannerMessage(null);
    try {
      const count = await populateSampleSchoolRecords(admin.uid);
      setBannerMessage({
        type: 'success',
        text: `Added ${count} sample pupils with attendance and First Term report cards across Pre-Primary 1–3 and Primary 1–6.`,
      });
      await loadAllData();
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to populate sample school data.',
      });
    } finally {
      setSeedingData(false);
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Class Enrollment', icon: <Users className="w-4 h-4" /> },
    { id: 'staff', label: 'Staff Registry', icon: <UserPlus className="w-4 h-4" /> },
    { id: 'remarks', label: 'Report Remarks', icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'analytics', label: 'School Analysis', icon: <BarChart3 className="w-4 h-4" /> },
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
              <p className="text-xs text-slate-500 truncate">Sole Admin Console</p>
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
            <p className="text-xs font-semibold text-slate-900 truncate">
              {admin.fullName}
            </p>
            <p className="text-xs text-slate-500 font-mono truncate">
              @{extractDisplayUsername(admin.username, admin.email)}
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
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <p className="text-xs text-slate-500">
              {SCHOOL_NAME} · Session {CURRENT_SESSION} · Administrator
            </p>
            <h1 className="font-display text-lg font-bold text-slate-900">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="admin-term-select" className="text-xs font-medium text-slate-600">
              Term
            </label>
            <select
              id="admin-term-select"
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
          {bannerMessage && (
            <div
              className={`p-4 rounded-lg border text-sm flex items-center justify-between gap-4 no-print ${
                bannerMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{bannerMessage.text}</span>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="p-1 rounded hover:bg-black/5 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Top KPI Strip */}
          <section className="grid grid-cols-2 xl:grid-cols-4 gap-4 no-print">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Total Enrolled Pupils</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : schoolMetrics.totalStudents}
              </p>
              <p className="text-xs text-slate-500 mt-1">Pre-Primary 1–3 &amp; Primary 1–6</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Registered Teaching Staff</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : schoolMetrics.totalActiveStaff}
              </p>
              <p className="text-xs text-slate-500 mt-1">Active class & senior teachers</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">School Attendance Rate</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : `${schoolMetrics.attendanceRate}%`}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {schoolMetrics.attendanceTotalLogs} logs in {selectedTerm}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Overall Academic Mean</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {loading ? '—' : `${schoolMetrics.schoolAverage}%`}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {schoolMetrics.pendingRemarksCount} report cards awaiting remark
              </p>
            </div>
          </section>

          {/* TAB 1: OVERVIEW & CLASS ENROLLMENT */}
          {activeTab === 'overview' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Enrollment & Academic Summary by Class
                  </h2>
                  <p className="text-sm text-slate-600">
                    Inspect pupil counts, assigned teachers, attendance rates, and term averages for every class.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {!loading && students.length === 0 && (
                    <button
                      type="button"
                      disabled={seedingData}
                      onClick={() => void handleSeedSampleData()}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Database className="w-4 h-4" />
                      {seedingData ? 'Populating...' : 'Populate Sample Classes'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('staff');
                      openNewStaffForm();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Register Staff
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Class</th>
                        <th className="py-3 px-4">Section</th>
                        <th className="py-3 px-4">Assigned Class Teacher</th>
                        <th className="py-3 px-4 text-right tabular-nums">Pupils Enrolled</th>
                        <th className="py-3 px-4 text-right tabular-nums">Boys / Girls</th>
                        <th className="py-3 px-4 text-right tabular-nums">Attendance</th>
                        <th className="py-3 px-4 text-right tabular-nums">Term Mean</th>
                        <th className="py-3 px-4 text-right">Roster</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {classSummaries.map((row) => (
                        <tr key={row.className} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 font-semibold text-slate-900">
                            {row.className}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium text-slate-500">
                            {getSectionForClass(row.className)}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">{row.teacherName}</td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {row.totalStudents}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-600 tabular-nums">
                            {row.maleCount} / {row.femaleCount}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-700 tabular-nums">
                            {row.attendanceRate !== null ? `${row.attendanceRate}%` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-900 tabular-nums">
                            {row.meanScore !== null ? `${row.meanScore}%` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setInspectedClass(row.className)}
                              className="text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
                            >
                              View Pupils ({row.totalStudents})
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Inspected Class Roster Drawer/Panel */}
              {inspectedClass && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {inspectedClass} Class Roster
                      </h3>
                      <p className="text-xs text-slate-500">
                        {
                          classSummaries.find((c) => c.className === inspectedClass)
                            ?.totalStudents
                        }{' '}
                        active pupils enrolled
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedClass(null)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      Close Roster
                    </button>
                  </div>

                  {classSummaries.find((c) => c.className === inspectedClass)?.students
                    .length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">
                      No pupils have been registered in {inspectedClass} yet. The assigned Class Teacher can register pupils from their dashboard.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-3">Admission No.</th>
                            <th className="py-2.5 px-3">Full Name</th>
                            <th className="py-2.5 px-3">Gender</th>
                            <th className="py-2.5 px-3">Date of Birth</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {classSummaries
                            .find((c) => c.className === inspectedClass)
                            ?.students.map((stu) => (
                              <tr key={stu.studentId}>
                                <td className="py-2.5 px-3 font-mono text-xs text-slate-700">
                                  {stu.admissionNumber}
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-900">
                                  {stu.fullName}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">{stu.gender}</td>
                                <td className="py-2.5 px-3 font-mono text-xs text-slate-600">
                                  {stu.dateOfBirth}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: STAFF REGISTRATION & DIRECTORY */}
          {activeTab === 'staff' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    School Staff Directory
                  </h2>
                  <p className="text-sm text-slate-600">
                    Only the School Administrator can register teaching staff and assign them to primary classes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewStaffForm}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  Register New Staff
                </button>
              </div>

              {showStaffForm && (
                <form
                  onSubmit={(e) => void handleSaveStaff(e)}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                >
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {editingStaff
                        ? `Edit Staff Record · ${editingStaff.staffId}`
                        : 'Register New Teaching Staff'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowStaffForm(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Staff ID
                      </label>
                      <input
                        type="text"
                        required
                        disabled={Boolean(editingStaff)}
                        value={staffForm.staffId}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, staffId: e.target.value })
                        }
                        placeholder="ECS-TCH-001"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={staffForm.fullName}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, fullName: e.target.value })
                        }
                        placeholder="e.g. Mrs. Grace Okafor"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Sign-In Username
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={32}
                        disabled={Boolean(editingStaff)}
                        value={staffForm.username}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, username: e.target.value })
                        }
                        placeholder="e.g. grace.okafor"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Staff Role
                      </label>
                      <select
                        value={staffForm.role}
                        onChange={(e) =>
                          setStaffForm({
                            ...staffForm,
                            role: e.target.value as 'Class Teacher' | 'Senior Teacher',
                          })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="Class Teacher">Class Teacher</option>
                        <option value="Senior Teacher">Senior Teacher</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Assigned Class
                      </label>
                      <select
                        value={staffForm.assignedClass}
                        onChange={(e) =>
                          setStaffForm({
                            ...staffForm,
                            assignedClass: e.target.value as SchoolClass,
                          })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <optgroup label="Pre-Primary Section">
                          {PRE_PRIMARY_CLASSES.map((cls) => (
                            <option key={cls} value={cls}>
                              {cls}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Primary Section">
                          {PRIMARY_CLASSES.map((cls) => (
                            <option key={cls} value={cls}>
                              {cls}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Subject Focus
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={staffForm.subjectSpecialty}
                        onChange={(e) =>
                          setStaffForm({
                            ...staffForm,
                            subjectSpecialty: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number (Private)
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={staffForm.phone}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, phone: e.target.value })
                        }
                        placeholder="+234 800 000 0000"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Residential Address (Private)
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={staffForm.address}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, address: e.target.value })
                        }
                        placeholder="Staff residential address"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    {!editingStaff && (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Sign-In Password
                          </label>
                          <div className="relative">
                            <input
                              type={showStaffPassword ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              value={staffForm.password}
                              onChange={(e) =>
                                setStaffForm({ ...staffForm, password: e.target.value })
                              }
                              placeholder="Min 6 characters"
                              className="w-full pl-3 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => setShowStaffPassword((prev) => !prev)}
                              aria-label={
                                showStaffPassword ? 'Hide password' : 'Show password'
                              }
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                            >
                              {showStaffPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Confirm Password
                          </label>
                          <input
                            type={showStaffPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={staffForm.confirmPassword}
                            onChange={(e) =>
                              setStaffForm({
                                ...staffForm,
                                confirmPassword: e.target.value,
                              })
                            }
                            placeholder="Re-enter password"
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </>
                    )}

                    {editingStaff && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Account Status
                        </label>
                        <select
                          value={staffForm.status}
                          onChange={(e) =>
                            setStaffForm({
                              ...staffForm,
                              status: e.target.value as 'active' | 'inactive',
                            })
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Suspended</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowStaffForm(false)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingStaff}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                    >
                      {savingStaff
                        ? 'Saving...'
                        : editingStaff
                        ? 'Save Changes'
                        : 'Register Staff Member'}
                    </button>
                  </div>
                </form>
              )}

              {/* Search + Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Search staff by name, username, or class..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Registered teachers sign in with their listed username and password.
                  </p>
                </div>

                {filteredStaff.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium text-slate-800 mb-1">
                      No teaching staff registered yet
                    </p>
                    <p className="text-xs text-slate-500 mb-4">
                      Register teachers with their username, login password, and assigned class so they can sign in to manage pupils.
                    </p>
                    <button
                      type="button"
                      onClick={openNewStaffForm}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                    >
                      <UserPlus className="w-4 h-4" />
                      Register First Teacher
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Staff ID</th>
                          <th className="py-3 px-4">Name</th>
                          <th className="py-3 px-4">Username</th>
                          <th className="py-3 px-4">Role & Specialty</th>
                          <th className="py-3 px-4">Assigned Class</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredStaff.map((member) => (
                          <tr key={member.staffId} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono text-xs text-slate-700">
                              {member.staffId}
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {member.fullName}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600">
                              @{extractDisplayUsername(member.username, member.email)}
                            </td>
                            <td className="py-3 px-4 text-slate-700">
                              {member.role} ·{' '}
                              <span className="text-slate-500">{member.subjectSpecialty}</span>
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900">
                              {member.assignedClass}
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold">
                              {member.status === 'active' ? (
                                <span className="text-emerald-700">Active</span>
                              ) : (
                                <span className="text-red-700">Suspended</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => void openEditStaffForm(member)}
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

          {/* TAB 3: ADD REMARK TO STUDENT REPORT CARDS */}
          {activeTab === 'remarks' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 no-print">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Student Report Card Review &amp; Remarks
                  </h2>
                  <p className="text-sm text-slate-600">
                    Select any pupil&apos;s term report card to inspect subject grades, add the Head of School remark, or export printable PDFs.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exportingBatchPdf || filteredReportCards.length === 0}
                  onClick={() => void handleExportFilteredPdfs()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  {exportingBatchPdf
                    ? 'Exporting PDFs...'
                    : `Export Filtered PDFs (${filteredReportCards.length})`}
                </button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Report Card Selector List */}
                <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
                  <div className="p-4 border-b border-slate-200 space-y-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={remarkSearch}
                        onChange={(e) => setRemarkSearch(e.target.value)}
                        placeholder="Search pupil name or ID..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={remarkClassFilter}
                        onChange={(e) => setRemarkClassFilter(e.target.value)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="all">All Classes</option>
                        <optgroup label="Pre-Primary Section">
                          {PRE_PRIMARY_CLASSES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Primary Section">
                          {PRIMARY_CLASSES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </optgroup>
                      </select>

                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        {(['all', 'pending', 'reviewed'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setRemarkStatusFilter(status)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              remarkStatusFilter === status
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {status === 'all'
                              ? 'All'
                              : status === 'pending'
                              ? 'Needs Remark'
                              : 'Reviewed'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {filteredReportCards.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No report cards found for {selectedTerm} matching your filter.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
                      {filteredReportCards.map((rc) => {
                        const isSelected =
                          selectedReportCard?.reportCardId === rc.reportCardId;
                        const isExportingThis = exportingRowId === rc.reportCardId;
                        return (
                          <div
                            key={rc.reportCardId}
                            className={`flex items-center gap-2 pr-3 transition-colors ${
                              isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectReportCard(rc)}
                              className="flex-1 min-w-0 text-left p-4 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-slate-900 truncate">
                                  {rc.studentName}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {rc.className} · {rc.admissionNumber}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                                  {rc.averageScore}% ({rc.overallGrade})
                                </p>
                                <p
                                  className={`text-xs font-medium ${
                                    rc.status === 'reviewed'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {rc.status === 'reviewed'
                                    ? 'Reviewed'
                                    : 'Needs Remark'}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              disabled={isExportingThis}
                              onClick={() => void handleQuickExportPdf(rc)}
                              title={`Export PDF for ${rc.studentName}`}
                              aria-label={`Export PDF for ${rc.studentName}`}
                              className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-100/70 rounded-lg disabled:opacity-50 transition-colors shrink-0"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Selected Report Card + Admin Remark Form */}
                <div className="xl:col-span-7 space-y-6">
                  {!selectedReportCard ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-12 text-center no-print">
                      <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                      <p className="font-display text-sm font-semibold text-slate-900 mb-1">
                        Select a Student Report Card
                      </p>
                      <p className="text-xs text-slate-500">
                        Choose a pupil on the left to inspect subject grades and enter your official Head of School remark.
                      </p>
                    </div>
                  ) : (
                    <>
                      <form
                        onSubmit={(e) => void handleSaveRemark(e)}
                        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 no-print"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <h3 className="font-display text-sm font-bold text-slate-900">
                            Head of School / Administrator Remark for{' '}
                            {selectedReportCard.studentName}
                          </h3>
                          {selectedReportCard.status === 'reviewed' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-4 h-4" />
                              Reviewed
                            </span>
                          )}
                        </div>
                        <textarea
                          rows={3}
                          required
                          maxLength={400}
                          value={adminRemarkDraft}
                          onChange={(e) => setAdminRemarkDraft(e.target.value)}
                          placeholder="Write your official commendation, guidance, or promotion remark for this pupil's report card..."
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs text-slate-500 tabular-nums">
                            {adminRemarkDraft.length}/400 characters
                          </span>
                          <button
                            type="submit"
                            disabled={savingRemark}
                            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                          >
                            {savingRemark ? 'Saving Remark...' : 'Save & Endorse Report Card'}
                          </button>
                        </div>
                      </form>

                      <ReportCardDocument
                        reportCard={selectedReportCard}
                        attendanceRecords={attendance}
                        classRank={
                          reportCardRankMap.get(selectedReportCard.reportCardId)?.rank
                        }
                        classSize={
                          reportCardRankMap.get(selectedReportCard.reportCardId)?.size
                        }
                      />
                    </>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: OVERALL SCHOOL ANALYSIS */}
          {activeTab === 'analytics' && (
            <section className="space-y-6">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Overall School Academic & Attendance Analysis
                </h2>
                <p className="text-sm text-slate-600">
                  Live aggregated performance metrics across all primary classes for {selectedTerm} ({CURRENT_SESSION}).
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Class Comparison Chart */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Enrollment & Mean Score by Class
                    </h3>
                    <span className="text-xs text-slate-500">0–100% Scale</span>
                  </div>
                  <div className="space-y-4">
                    {classSummaries.map((c) => {
                      const score = c.meanScore ?? 0;
                      return (
                        <div key={c.className} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900">
                              {c.className}{' '}
                              <span className="font-normal text-slate-500">
                                · {c.totalStudents} pupils
                              </span>
                            </span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {c.meanScore !== null ? `${c.meanScore}%` : 'No grades'}
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                            <div
                              className="h-full bg-blue-700 transition-all duration-300"
                              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Grade Distribution & Attendance Health */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                      School-Wide Grade Distribution ({selectedTerm})
                    </h3>
                    <div className="grid grid-cols-5 gap-3">
                      {(['A', 'B', 'C', 'D', 'F'] as const).map((g) => (
                        <div
                          key={g}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-center"
                        >
                          <p className="font-mono text-xs text-slate-500">Grade {g}</p>
                          <p className="font-display text-xl font-bold text-slate-900 tabular-nums mt-1">
                            {gradeDistribution[g]}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-5 border-t border-slate-200">
                    <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                      Attendance Breakdown ({selectedTerm})
                    </h3>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-xs text-emerald-700 font-semibold">Present</p>
                        <p className="font-display text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                          {
                            attendance.filter(
                              (a) => a.term === selectedTerm && a.status === 'Present'
                            ).length
                          }
                        </p>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-xs text-amber-700 font-semibold">Late</p>
                        <p className="font-display text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                          {
                            attendance.filter(
                              (a) => a.term === selectedTerm && a.status === 'Late'
                            ).length
                          }
                        </p>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-xs text-red-700 font-semibold">Absent</p>
                        <p className="font-display text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                          {
                            attendance.filter(
                              (a) => a.term === selectedTerm && a.status === 'Absent'
                            ).length
                          }
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Subject-by-Subject Analysis Tables (Pre-Primary & Primary Sections) */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Pre-Primary Section Subject Analysis (1–3)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Subject</th>
                          <th className="py-3 px-4 text-right tabular-nums">Entries</th>
                          <th className="py-3 px-4 text-right tabular-nums">Mean</th>
                          <th className="py-3 px-4 text-right tabular-nums">Pass (&ge; 50%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {prePrimarySubjectAnalytics.map((row) => (
                          <tr key={row.subject} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-medium text-slate-900">
                              {row.subject}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums">
                              {row.entries}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                              {row.entries > 0 ? `${row.avg}%` : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                              {row.entries > 0 ? `${row.passRate}%` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Primary Section Subject Analysis (1–6)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Subject</th>
                          <th className="py-3 px-4 text-right tabular-nums">Entries</th>
                          <th className="py-3 px-4 text-right tabular-nums">Mean</th>
                          <th className="py-3 px-4 text-right tabular-nums">Pass (&ge; 50%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {primarySubjectAnalytics.map((row) => (
                          <tr key={row.subject} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-medium text-slate-900">
                              {row.subject}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums">
                              {row.entries}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                              {row.entries > 0 ? `${row.avg}%` : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                              {row.entries > 0 ? `${row.passRate}%` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
