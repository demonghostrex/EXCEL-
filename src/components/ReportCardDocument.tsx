import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  AttendanceRecord,
  ReportCard,
  SCHOOL_CREST_IMAGE,
  SCHOOL_MOTTO,
  SCHOOL_NAME,
  getSectionForClass,
} from '../types/school';
import { exportSingleReportCardPdf } from '../services/reportCardPdf';

interface ReportCardDocumentProps {
  reportCard: ReportCard;
  attendanceRecords: AttendanceRecord[];
  classRank?: number;
  classSize?: number;
  showPrintButton?: boolean;
}

export const ReportCardDocument: React.FC<ReportCardDocumentProps> = ({
  reportCard,
  attendanceRecords,
  classRank,
  classSize,
  showPrintButton = true,
}) => {
  const [crestLoaded, setCrestLoaded] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const termAttendance = attendanceRecords.filter(
    (r) =>
      r.studentId === reportCard.studentId &&
      r.term === reportCard.term &&
      r.session === reportCard.session
  );
  const totalDays = termAttendance.length;
  const daysPresent = termAttendance.filter(
    (r) => r.status === 'Present' || r.status === 'Late'
  ).length;
  const daysAbsent = termAttendance.filter((r) => r.status === 'Absent').length;
  const attendancePct = totalDays > 0 ? Math.round((daysPresent / totalDays) * 100) : null;

  const handleExportPdf = async () => {
    setPdfError(null);
    setExportingPdf(true);
    try {
      await exportSingleReportCardPdf({
        reportCard,
        attendanceRecords,
        classRank,
        classSize,
      });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate PDF document.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      {showPrintButton && (
        <div className="space-y-2 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Official Term Report Sheet · {reportCard.session} · {reportCard.term}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                {exportingPdf ? 'Exporting PDF...' : 'Export PDF'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
            </div>
          </div>
          {pdfError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {pdfError}
            </p>
          )}
        </div>
      )}

      <article className="print-only-card bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-slate-900">
        {/* School Letterhead */}
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="flex items-center gap-4">
            {crestLoaded ? (
              <img
                src={SCHOOL_CREST_IMAGE}
                alt="Excel Children School crest"
                referrerPolicy="no-referrer"
                onError={() => setCrestLoaded(false)}
                className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-xl shrink-0">
                ECS
              </div>
            )}
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {SCHOOL_NAME}
              </h2>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                {SCHOOL_MOTTO}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {getSectionForClass(reportCard.className)} Section Terminal Academic Report Sheet
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-900">
              {reportCard.term} · {reportCard.session}
            </p>
            <p className="font-mono">ID: {reportCard.admissionNumber}</p>
            <p>
              Status:{' '}
              <span className="font-semibold text-slate-900">
                {reportCard.status === 'reviewed'
                  ? 'Verified by Head of School'
                  : reportCard.status === 'submitted'
                  ? 'Submitted for Review'
                  : 'Draft'}
              </span>
            </p>
          </div>
        </header>

        {/* Student Bio & Attendance Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-slate-200 text-sm">
          <div>
            <p className="text-xs text-slate-500 mb-0.5">Pupil Name</p>
            <p className="font-semibold text-slate-900">{reportCard.studentName}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-0.5">Class</p>
            <p className="font-semibold text-slate-900">{reportCard.className}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-0.5">Term Attendance</p>
            <p className="font-mono font-semibold text-slate-900 tabular-nums">
              {totalDays > 0
                ? `${daysPresent}/${totalDays} days (${attendancePct}%)`
                : 'No logs yet'}
            </p>
            {totalDays > 0 && (
              <p className="text-xs text-slate-500 tabular-nums">
                {daysAbsent} absent
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-0.5">Overall Summary</p>
            <p className="font-mono font-semibold text-slate-900 tabular-nums">
              {reportCard.averageScore}% · Grade {reportCard.overallGrade}
            </p>
            {classRank && classSize ? (
              <p className="text-xs text-slate-500 tabular-nums">
                Position: {classRank} of {classSize}
              </p>
            ) : null}
          </div>
        </section>

        {/* Academic Grades Table */}
        <section className="py-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Academic Performance Breakdown
          </h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">CA 1 (20)</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">CA 2 (20)</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Exam (60)</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Total (100)</th>
                  <th className="py-2.5 px-3 text-center">Grade</th>
                  <th className="py-2.5 px-3">Evaluation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reportCard.subjectScores.map((item) => (
                  <tr key={item.subject} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-medium text-slate-900">{item.subject}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {item.ca1}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {item.ca2}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {item.exam}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {item.total}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-900">
                      {item.grade}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{item.remark}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                  <td className="py-2.5 px-3">Aggregate Summary</td>
                  <td colSpan={3} className="py-2.5 px-3 text-right text-xs text-slate-500 font-normal">
                    Total Obtainable: {reportCard.subjectScores.length * 100}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {reportCard.totalScore}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono">
                    {reportCard.overallGrade}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    Avg: {reportCard.averageScore}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Conduct & Behavioural Assessment */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-t border-slate-200 text-sm">
          <div>
            <span className="text-xs text-slate-500">Punctuality · </span>
            <span className="font-semibold text-slate-900">{reportCard.conduct.punctuality}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500">Neatness · </span>
            <span className="font-semibold text-slate-900">{reportCard.conduct.neatness}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500">Class Participation · </span>
            <span className="font-semibold text-slate-900">{reportCard.conduct.participation}</span>
          </div>
        </section>

        {/* Official Remarks */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-slate-200">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs font-semibold text-slate-700 mb-1.5">
              Class Teacher&apos;s Remark
            </p>
            <p className="text-sm text-slate-800 leading-relaxed min-h-[44px]">
              {reportCard.teacherRemark || 'No class teacher remark recorded yet.'}
            </p>
            <p className="text-xs text-slate-500 mt-3 pt-2 border-t border-slate-200">
              Recorded by: {reportCard.teacherName}
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs font-semibold text-slate-700 mb-1.5">
              Head of School / Administrator Remark
            </p>
            <p className="text-sm text-slate-800 leading-relaxed min-h-[44px]">
              {reportCard.adminRemark || 'Pending Administrator review and endorsement.'}
            </p>
            <p className="text-xs text-slate-500 mt-3 pt-2 border-t border-slate-200">
              {reportCard.adminReviewerEmail
                ? `Endorsed by: ${reportCard.adminReviewerEmail}`
                : 'Awaiting Head of School signature'}
            </p>
          </div>
        </section>
      </article>
    </div>
  );
};
