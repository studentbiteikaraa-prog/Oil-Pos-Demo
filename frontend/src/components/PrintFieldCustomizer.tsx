import React, { useState } from 'react';
import { SlidersHorizontal, CheckSquare, Square, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import { FIELD_DEFS_BY_TYPE, PrintDocType, PrintFieldMap } from '../utils/printFieldConfig';

interface PrintFieldCustomizerProps {
  docType: PrintDocType;
  fields: PrintFieldMap;
  onToggle: (key: string) => void;
  onSetAll: (value: boolean) => void;
  onReset: () => void;
  defaultExpanded?: boolean;
  title?: string;
}

export const PrintFieldCustomizer: React.FC<PrintFieldCustomizerProps> = ({
  docType,
  fields,
  onToggle,
  onSetAll,
  onReset,
  defaultExpanded = false,
  title,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const defs = FIELD_DEFS_BY_TYPE[docType];
  const enabledCount = defs.filter((d) => fields[d.key] !== false).length;

  // Group definitions by category preserving order
  const categories: string[] = [];
  const grouped: Record<string, typeof defs> = {};
  for (const d of defs) {
    if (!grouped[d.category]) {
      categories.push(d.category);
      grouped[d.category] = [];
    }
    grouped[d.category].push(d);
  }

  return (
    <div
      className="no-print"
      style={{
        backgroundColor: '#f8fafc',
        border: '1.5px solid #cbd5e1',
        borderRadius: '10px',
        marginBottom: '12px',
        overflow: 'hidden',
      }}
    >
      {/* Toggle Bar */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          backgroundColor: expanded ? '#eff6ff' : '#f8fafc',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <SlidersHorizontal size={15} color="#2563eb" />
          <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
            {title || 'Customize Print Fields (رسید پر 1-1 چیز منتخب کریں)'}
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              backgroundColor: '#dbeafe',
              color: '#1d4ed8',
              padding: '2px 7px',
              borderRadius: '999px',
            }}
          >
            {enabledCount} / {defs.length} ON
          </span>
        </div>
        {expanded ? <ChevronUp size={16} color="#475569" /> : <ChevronDown size={16} color="#475569" />}
      </button>

      {/* Expanded Grid */}
      {expanded && (
        <div style={{ padding: '12px', borderTop: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '10px',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>
              جو چیز پرنٹ میں دکھانی ہو ٹک (✓) کریں، جو چھپانی ہو ان چیک کریں:
            </span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => onSetAll(true)}
                className="btn btn-outline btn-xs"
                style={{ fontSize: '0.72rem', padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700, color: '#059669', borderColor: '#86efac' }}
              >
                <CheckSquare size={12} /> Show All (سب دکھائیں)
              </button>
              <button
                type="button"
                onClick={() => onSetAll(false)}
                className="btn btn-outline btn-xs"
                style={{ fontSize: '0.72rem', padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700, color: '#dc2626', borderColor: '#fca5a5' }}
              >
                <Square size={12} /> Hide All (سب چھپائیں)
              </button>
              <button
                type="button"
                onClick={onReset}
                className="btn btn-outline btn-xs"
                style={{ fontSize: '0.72rem', padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700, color: '#475569' }}
              >
                <RotateCcw size={12} /> Reset
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '280px', overflowY: 'auto', paddingRight: '4px' }}>
            {categories.map((cat) => (
              <div key={cat} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '8px 10px', backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                  {cat}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '6px' }}>
                  {grouped[cat].map((def) => {
                    const checked = fields[def.key] !== false;
                    return (
                      <label
                        key={def.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '7px',
                          cursor: 'pointer',
                          padding: '4px 6px',
                          borderRadius: '6px',
                          backgroundColor: checked ? '#ffffff' : '#f1f5f9',
                          border: checked ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                          fontSize: '0.75rem',
                          fontWeight: checked ? 700 : 500,
                          color: checked ? '#0f172a' : '#94a3b8',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggle(def.key)}
                          style={{ width: '14px', height: '14px', cursor: 'pointer', accentColor: '#2563eb' }}
                        />
                        <span style={{ lineHeight: 1.2 }}>{def.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
