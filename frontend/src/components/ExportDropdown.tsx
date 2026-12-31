import React, { useState, useRef, useEffect } from 'react';
import { Download, ChevronDown, FileText, FileSpreadsheet, FileType2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface ExportColumn {
  header: string;
  key: string;
  align?: 'left' | 'right' | 'center';
}

export interface ExportDropdownProps {
  title: string;
  fileName: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, any>[];
  totalsRow?: Record<string, any>;
  label?: string;
  onCustomPdf?: () => void;
  disabled?: boolean;
}

const escapeHtml = (val: any) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const ExportDropdown: React.FC<ExportDropdownProps> = ({
  title,
  fileName,
  subtitle,
  columns,
  rows,
  totalsRow,
  label = 'Download',
  onCustomPdf,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const exportPDF = () => {
    setOpen(false);
    if (onCustomPdf) {
      onCustomPdf();
      return;
    }
    const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
    doc.setFontSize(14);
    doc.setTextColor(16, 33, 56);
    doc.text(title, 14, 16);
    if (subtitle) {
      doc.setFontSize(9);
      doc.setTextColor(99, 116, 138);
      doc.text(subtitle, 14, 22);
    }

    const head = [columns.map((c) => c.header)];
    const body = rows.map((r) => columns.map((c) => String(r[c.key] ?? '')));
    if (totalsRow) {
      body.push(columns.map((c) => String(totalsRow[c.key] ?? '')));
    }

    autoTable(doc, {
      head,
      body,
      startY: subtitle ? 27 : 22,
      styles: { fontSize: 8.5, cellPadding: 3, textColor: [22, 40, 64] },
      headStyles: { fillColor: [16, 33, 56], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data) => {
        if (totalsRow && data.section === 'body' && data.row.index === body.length - 1) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [241, 245, 249];
        }
        const col = columns[data.column.index];
        if (col?.align && data.section !== 'head') {
          data.cell.styles.halign = col.align;
        }
      },
    });
    doc.save(`${fileName}.pdf`);
  };

  const exportExcel = () => {
    setOpen(false);
    const sheetRows: any[][] = [
      [title],
      ...(subtitle ? [[subtitle]] : []),
      [],
      columns.map((c) => c.header),
      ...rows.map((r) => columns.map((c) => r[c.key] ?? '')),
    ];
    if (totalsRow) {
      sheetRows.push(columns.map((c) => totalsRow[c.key] ?? ''));
    }

    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    const headerRowIndex = subtitle ? 3 : 2;
    ws['!cols'] = columns.map((c) => ({ wch: Math.max(c.header.length + 4, 14) }));
    ws['!freeze'] = { xSplit: 0, ySplit: headerRowIndex + 1 };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `${fileName}.xlsx`);
  };

  const exportWord = () => {
    setOpen(false);
    const ths = columns
      .map(
        (c) =>
          `<th style="background:#102138;color:#fff;padding:7px 9px;border:1px solid #DFE5EC;text-align:${c.align || 'left'};font-size:11px;">${escapeHtml(c.header)}</th>`
      )
      .join('');
    const bodyTrs = rows
      .map(
        (r, i) =>
          `<tr style="background:${i % 2 ? '#F8FAFC' : '#FFFFFF'};">${columns
            .map(
              (c) =>
                `<td style="padding:6px 9px;border:1px solid #DFE5EC;text-align:${c.align || 'left'};font-size:11px;">${escapeHtml(r[c.key])}</td>`
            )
            .join('')}</tr>`
      )
      .join('');
    const totalTr = totalsRow
      ? `<tr style="background:#EEF2F6;font-weight:bold;">${columns
          .map(
            (c) =>
              `<td style="padding:7px 9px;border:1px solid #C9D3DF;text-align:${c.align || 'left'};font-size:11px;">${escapeHtml(totalsRow[c.key])}</td>`
          )
          .join('')}</tr>`
      : '';

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
        <head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
        <body style="font-family:Calibri,Arial,sans-serif;color:#162840;">
          <h2 style="margin:0 0 4px;color:#102138;">${escapeHtml(title)}</h2>
          ${subtitle ? `<p style="margin:0 0 12px;color:#63748A;font-size:11px;">${escapeHtml(subtitle)}</p>` : ''}
          <table style="border-collapse:collapse;width:100%;">
            <thead><tr>${ths}</tr></thead>
            <tbody>${bodyTrs}${totalTr}</tbody>
          </table>
        </body>
      </html>
    `;
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-word;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ws-export-wrap" ref={wrapRef}>
      <button
        type="button"
        className="ws-btn-secondary"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Download size={14} />
        <span>{label}</span>
        <ChevronDown size={14} />
      </button>

      {open && (
        <div className="ws-export-menu" role="menu">
          <button type="button" className="ws-export-item" onClick={exportPDF} role="menuitem">
            <FileText size={15} color="#BF3735" />
            <span>PDF (.pdf)</span>
          </button>
          <button type="button" className="ws-export-item" onClick={exportExcel} role="menuitem">
            <FileSpreadsheet size={15} color="#08795F" />
            <span>Excel (.xlsx)</span>
          </button>
          <button type="button" className="ws-export-item" onClick={exportWord} role="menuitem">
            <FileType2 size={15} color="#1D4ED8" />
            <span>Word (.doc)</span>
          </button>
        </div>
      )}
    </div>
  );
};
