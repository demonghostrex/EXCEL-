import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AttendanceRecord,
  ReportCard,
  SCHOOL_CREST_IMAGE,
  SCHOOL_MOTTO,
  SCHOOL_NAME,
  getSectionForClass,
} from '../types/school';

export interface ReportCardPdfEntry {
  reportCard: ReportCard;
  attendanceRecords: AttendanceRecord[];
  classRank?: number;
  classSize?: number;
}

let cachedCrestDataUrl: string | null | undefined;

async function loadSchoolCrestDataUrl(): Promise<string | null> {
  if (cachedCrestDataUrl !== undefined) {
    return cachedCrestDataUrl;
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    cachedCrestDataUrl = null;
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 256;
        canvas.height = img.naturalHeight || 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cachedCrestDataUrl = null;
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        cachedCrestDataUrl = canvas.toDataURL('image/png');
        resolve(cachedCrestDataUrl);
      } catch {
        cachedCrestDataUrl = null;
        resolve(null);
      }
    };
    img.onerror = () => {
      cachedCrestDataUrl = null;
      resolve(null);
    };
    img.src = SCHOOL_CREST_IMAGE;
  });
}

function sanitizeFilenameSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getStatusLabel(status: ReportCard['status']): string {
  if (status === 'reviewed') return 'Verified by Head of School';
  if (status === 'submitted') return 'Submitted for Review';
  return 'Draft';
}

function computeAttendanceSummary(
  reportCard: ReportCard,
  attendanceRecords: AttendanceRecord[]
) {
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
  const attendancePct =
    totalDays > 0 ? Math.round((daysPresent / totalDays) * 100) : null;
  return { totalDays, daysPresent, daysAbsent, attendancePct };
}

function renderReportCardPage(
  doc: jsPDF,
  entry: ReportCardPdfEntry,
  crestDataUrl: string | null
): void {
  const { reportCard, attendanceRecords, classRank, classSize } = entry;
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm A4
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm A4
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182mm

  const { totalDays, daysPresent, daysAbsent, attendancePct } =
    computeAttendanceSummary(reportCard, attendanceRecords);
  const sectionLabel = `${getSectionForClass(reportCard.className)} Section Terminal Academic Report Sheet`;

  // 1. Official School Letterhead
  const headerTop = 14;
  if (crestDataUrl) {
    try {
      doc.addImage(crestDataUrl, 'PNG', marginX, headerTop, 16, 16);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(marginX, headerTop, 16, 16, 1.5, 1.5, 'S');
    } catch {
      drawFallbackCrest(doc, marginX, headerTop);
    }
  } else {
    drawFallbackCrest(doc, marginX, headerTop);
  }

  const titleX = marginX + 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(SCHOOL_NAME, titleX, headerTop + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(SCHOOL_MOTTO, titleX, headerTop + 10.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(29, 78, 216);
  doc.text(sectionLabel, titleX, headerTop + 15.5);

  // Right-aligned Term / ID / Status metadata
  const rightX = pageWidth - marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`${reportCard.term} · ${reportCard.session}`, rightX, headerTop + 5, {
    align: 'right',
  });

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`ID: ${reportCard.admissionNumber}`, rightX, headerTop + 10.2, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Status: ${getStatusLabel(reportCard.status)}`, rightX, headerTop + 15.2, {
    align: 'right',
  });

  // Divider below letterhead
  const dividerY = headerTop + 20;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(marginX, dividerY, pageWidth - marginX, dividerY);

  // 2. Student Bio & Attendance Summary Strip
  const bioTop = dividerY + 4;
  const bioHeight = 18;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, bioTop, contentWidth, bioHeight, 1.5, 1.5, 'FD');

  const colWidth = contentWidth / 4;
  const bioCols = [
    {
      label: 'Pupil Name',
      value: reportCard.studentName,
      sub: '',
      mono: false,
    },
    {
      label: 'Class',
      value: reportCard.className,
      sub: `${getSectionForClass(reportCard.className)} Section`,
      mono: false,
    },
    {
      label: 'Term Attendance',
      value:
        totalDays > 0
          ? `${daysPresent}/${totalDays} days (${attendancePct}%)`
          : 'No logs yet',
      sub: totalDays > 0 ? `${daysAbsent} absent` : '',
      mono: true,
    },
    {
      label: 'Overall Summary',
      value: `${reportCard.averageScore}% · Grade ${reportCard.overallGrade}`,
      sub:
        classRank && classSize ? `Position: ${classRank} of ${classSize}` : '',
      mono: true,
    },
  ];

  bioCols.forEach((col, i) => {
    const cx = marginX + i * colWidth + 3;
    if (i > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(
        marginX + i * colWidth,
        bioTop + 2.5,
        marginX + i * colWidth,
        bioTop + bioHeight - 2.5
      );
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(col.label, cx, bioTop + 5);

    doc.setFont(col.mono ? 'courier' : 'helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const wrappedVal = doc.splitTextToSize(col.value, colWidth - 5);
    doc.text(wrappedVal[0] || '', cx, bioTop + 10.5);

    if (col.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(col.sub, cx, bioTop + 15.2);
    }
  });

  // 3. Academic Performance Breakdown Table
  const tableTitleY = bioTop + bioHeight + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Academic Performance Breakdown', marginX, tableTitleY);

  const tableRows = reportCard.subjectScores.map((item) => [
    item.subject,
    String(item.ca1),
    String(item.ca2),
    String(item.exam),
    String(item.total),
    item.grade,
    item.remark,
  ]);

  autoTable(doc, {
    startY: tableTitleY + 2.5,
    margin: { left: marginX, right: marginX },
    tableWidth: contentWidth,
    theme: 'grid',
    head: [
      [
        'Subject',
        'CA 1 (20)',
        'CA 2 (20)',
        'Exam (60)',
        'Total (100)',
        'Grade',
        'Evaluation',
      ],
    ],
    body: tableRows,
    foot: [
      [
        'Aggregate Summary',
        {
          content: `Obtainable: ${reportCard.subjectScores.length * 100}`,
          colSpan: 3,
          styles: { halign: 'right', fontStyle: 'normal', textColor: [71, 85, 105] },
        },
        String(reportCard.totalScore),
        reportCard.overallGrade,
        `Avg: ${reportCard.averageScore}%`,
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.4,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 8,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [250, 252, 255],
    },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold' },
      1: { cellWidth: 19, halign: 'right', font: 'courier' },
      2: { cellWidth: 19, halign: 'right', font: 'courier' },
      3: { cellWidth: 20, halign: 'right', font: 'courier' },
      4: { cellWidth: 22, halign: 'right', font: 'courier', fontStyle: 'bold' },
      5: { cellWidth: 16, halign: 'center', font: 'courier', fontStyle: 'bold' },
      6: { cellWidth: 36, halign: 'left', textColor: [51, 65, 85] },
    },
  });

  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  const afterTableY = (docWithTable.lastAutoTable?.finalY ?? 150) + 6;

  // 4. Conduct & Behavioural Assessment Strip
  const conductHeight = 13;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, afterTableY, contentWidth, conductHeight, 1.5, 1.5, 'FD');

  const conductItems = [
    { label: 'Punctuality', value: reportCard.conduct.punctuality },
    { label: 'Neatness', value: reportCard.conduct.neatness },
    { label: 'Class Participation', value: reportCard.conduct.participation },
  ];
  const conductColW = contentWidth / 3;
  conductItems.forEach((item, idx) => {
    const x = marginX + idx * conductColW + 3.5;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(
        marginX + idx * conductColW,
        afterTableY + 2,
        marginX + idx * conductColW,
        afterTableY + conductHeight - 2
      );
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, x, afterTableY + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(item.value, x, afterTableY + 10);
  });

  // 5. Official Remarks & Endorsements
  const remarksTop = afterTableY + conductHeight + 6;
  const boxGap = 6;
  const boxWidth = (contentWidth - boxGap) / 2;

  const teacherText =
    reportCard.teacherRemark || 'No class teacher remark recorded yet.';
  const adminText =
    reportCard.adminRemark || 'Pending Administrator review and endorsement.';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const teacherLines = doc.splitTextToSize(teacherText, boxWidth - 8);
  const adminLines = doc.splitTextToSize(adminText, boxWidth - 8);
  const maxLines = Math.max(teacherLines.length, adminLines.length, 3);
  const boxHeight = Math.max(32, 18 + maxLines * 4.2);

  // Guard against overflowing page height if remarks are unusually long
  const safeBoxHeight = Math.min(boxHeight, pageHeight - remarksTop - 20);

  drawRemarkBox(doc, {
    x: marginX,
    y: remarksTop,
    w: boxWidth,
    h: safeBoxHeight,
    heading: "Class Teacher's Remark",
    lines: teacherLines,
    footer: `Recorded by: ${reportCard.teacherName}`,
  });

  drawRemarkBox(doc, {
    x: marginX + boxWidth + boxGap,
    y: remarksTop,
    w: boxWidth,
    h: safeBoxHeight,
    heading: 'Head of School / Administrator Remark',
    lines: adminLines,
    footer: reportCard.adminReviewerEmail
      ? `Endorsed by: ${reportCard.adminReviewerEmail}`
      : 'Awaiting Head of School signature',
  });

  // 6. Official Footer
  const footerY = pageHeight - 11;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX, footerY - 4, pageWidth - marginX, footerY - 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const generatedStamp = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  doc.text(
    `${SCHOOL_NAME} · Official Academic Record · Exported ${generatedStamp}`,
    marginX,
    footerY
  );
  doc.text(`${reportCard.admissionNumber}`, pageWidth - marginX, footerY, {
    align: 'right',
  });
}

function drawFallbackCrest(doc: jsPDF, x: number, y: number): void {
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(x, y, 16, 16, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('ECS', x + 8, y + 9.5, { align: 'center' });
}

function drawRemarkBox(
  doc: jsPDF,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    heading: string;
    lines: string[];
    footer: string;
  }
): void {
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(opts.x, opts.y, opts.w, opts.h, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(opts.heading, opts.x + 4, opts.y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  const maxBodyLines = Math.max(1, Math.floor((opts.h - 17) / 4.2));
  doc.text(opts.lines.slice(0, maxBodyLines), opts.x + 4, opts.y + 11.5);

  const footerRuleY = opts.y + opts.h - 8;
  doc.setDrawColor(226, 232, 240);
  doc.line(opts.x + 4, footerRuleY, opts.x + opts.w - 4, footerRuleY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const truncatedFooter = doc.splitTextToSize(opts.footer, opts.w - 8)[0] || '';
  doc.text(truncatedFooter, opts.x + 4, opts.y + opts.h - 3.2);
}

export function buildSingleReportCardFilename(reportCard: ReportCard): string {
  const parts = [
    'Excel_Children_School',
    sanitizeFilenameSegment(reportCard.className),
    sanitizeFilenameSegment(reportCard.studentName),
    sanitizeFilenameSegment(reportCard.term),
  ].filter(Boolean);
  return `${parts.join('_')}_Report_Card.pdf`;
}

export async function exportSingleReportCardPdf(
  entry: ReportCardPdfEntry
): Promise<void> {
  const crestDataUrl = await loadSchoolCrestDataUrl();
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  renderReportCardPage(doc, entry, crestDataUrl);
  doc.save(buildSingleReportCardFilename(entry.reportCard));
}

export async function exportBatchReportCardsPdf(opts: {
  entries: ReportCardPdfEntry[];
  fileNameBase: string;
}): Promise<void> {
  if (opts.entries.length === 0) return;
  const crestDataUrl = await loadSchoolCrestDataUrl();
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  opts.entries.forEach((entry, index) => {
    if (index > 0) {
      doc.addPage('a4', 'portrait');
    }
    renderReportCardPage(doc, entry, crestDataUrl);
  });

  const cleanBase = sanitizeFilenameSegment(opts.fileNameBase) || 'Report_Cards';
  doc.save(`Excel_Children_School_${cleanBase}.pdf`);
}
