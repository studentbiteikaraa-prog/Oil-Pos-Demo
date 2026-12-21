import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { 
  DollarSign, Plus, Trash2, Calendar, Tag, Filter,
  TrendingDown, FileText, CheckCircle, AlertCircle, RefreshCw, Receipt,
  Search, Download, X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { exportExpensesPDF } from '../utils/pdfExportUtils';

interface Expense {
  id: string;
  category: string;
  amount: number;
  description?: string;
  paymentMethod: string;
  date?: string;
  expenseDate?: string;
  createdAt?: string;
  createdBy?: { fullName: string };
}

interface ExpenseSummary {
  totalExpense: number;
  count: number;
  byCategory: { category: string; _sum: { amount: number }; _count: number }[];
}

const CATEGORIES = [
  'RENT',
  'ELECTRICITY_UTILITIES',
  'TEA_REFRESHMENT',
  'FUEL_CONVEYANCE',
  'SALARIES_WAGES',
  'MAINTENANCE_REPAIR',
  'STATIONERY_OFFICE',
  'DELIVERY_FREIGHT',
  'GENERATOR_MAINTENANCE',
  'PACKAGING_LABELS',
  'COMMUNICATION_INTERNET',
  'MARKETING_PROMOTION',
  'BANK_CHARGES',
  'ENTERTAINMENT_FOOD',
  'OTHER'
];

const CATEGORY_LABELS: Record<string, string> = {
  RENT: 'Shop & Godown Rent (دکان و گودام کرایہ)',
  ELECTRICITY_UTILITIES: 'Electricity & Utilities (بجلی و واپڈا بل)',
  TEA_REFRESHMENT: 'Tea & Staff Refreshment (چائے و ریفریشمنٹ)',
  FUEL_CONVEYANCE: 'Fuel & Delivery Conveyance (پٹرول و گاڑی خرچ)',
  SALARIES_WAGES: 'Salaries & Helper Wages (تنخواہیں و دیہاڑی)',
  MAINTENANCE_REPAIR: 'Maintenance & Repairs (مرمت و مینٹیننس)',
  STATIONERY_OFFICE: 'Printing & Stationery (پرنٹنگ و کھاتہ رجسٹر)',
  DELIVERY_FREIGHT: 'Delivery Van Freight & Cargo (بلٹی و فریٹ)',
  GENERATOR_MAINTENANCE: 'Generator Fuel & Mobil Oil (جنریٹر فیول و آئل)',
  PACKAGING_LABELS: 'Packaging Bags & Tape (پیکنگ میٹریل)',
  COMMUNICATION_INTERNET: 'Mobile Load & Internet (انٹرنیٹ و فون خرچ)',
  MARKETING_PROMOTION: 'Marketing & Dealer Schemes (اشتہار و پروموشن)',
  BANK_CHARGES: 'Bank Charges & Taxes (بینک چارجز و ٹیکس)',
  ENTERTAINMENT_FOOD: 'Guest Meals & Hospitality (مہمان نوازی و کھانا)',
  OTHER: 'General / Other Misc Expense (متفرق اخراجات)'
};

export const ExpensesPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const hasCustomPerms = Boolean(user?.permissions && Array.isArray(user.permissions) && user.permissions.length > 0);
  const canEditExpense = isAdmin || (hasCustomPerms ? Boolean(user?.permissions?.includes('action:edit_expense')) : (user?.role === 'OPERATOR' || user?.role === 'CASHIER'));
  const canDeleteExpense = isAdmin || (hasCustomPerms ? Boolean(user?.permissions?.includes('action:delete_expense')) : false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [operationError, setOperationError] = useState('');
  const [operationSuccess, setOperationSuccess] = useState('');

  // Form
  const [form, setForm] = useState({
    category: 'TEA_REFRESHMENT',
    amount: '',
    description: '',
    paymentMethod: 'CASH',
    date: (() => {
      const d = new Date();
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      return d.toISOString().slice(0, 16);
    })()
  });

  useEffect(() => {
    fetchExpenses();
  }, [selectedCategory]);

  const fetchExpenses = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (selectedCategory) params.category = selectedCategory;

      const [listRes, sumRes] = await Promise.all([
        api.get('/expenses', { params }),
        api.get('/expenses/summary')
      ]);

      const expenseList = Array.isArray(listRes.data) 
        ? listRes.data 
        : (listRes.data?.data || listRes.data?.expenses || []);
      
      setExpenses(expenseList);
      setSummary(sumRes.data);
    } catch (err) {
      console.error('Failed to load expenses', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) {
      setOperationError('Expense amount 0 se barhi raqam honi chahiye.');
      return;
    }

    try {
      await api.post('/expenses', {
        category: form.category,
        amount: Number(form.amount),
        description: form.description || '',
        paymentMethod: form.paymentMethod || 'CASH',
        expenseDate: form.date ? new Date(form.date).toISOString() : new Date().toISOString(),
        date: form.date ? new Date(form.date).toISOString() : new Date().toISOString(),
      });

      setShowAddModal(false);
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      setForm({
        category: 'TEA_REFRESHMENT',
        amount: '',
        description: '',
        paymentMethod: 'CASH',
        date: now.toISOString().slice(0, 16)
      });
      setOperationSuccess('Expense voucher kamiyabi se darj ho gaya!');
      setOperationError('');
      fetchExpenses();
    } catch (err: any) {
      setOperationError(err.response?.data?.message || err.response?.data?.error || 'Failed to record expense');
    }
  };

  const filteredExpenses = expenses.filter(exp => {
    const rawDate = exp.expenseDate || exp.date || exp.createdAt || '';
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchDesc = exp.description?.toLowerCase().includes(q);
      const matchCat = (CATEGORY_LABELS[exp.category] || exp.category).toLowerCase().includes(q);
      const matchPay = exp.paymentMethod?.toLowerCase().includes(q);
      const matchUser = exp.createdBy?.fullName?.toLowerCase().includes(q);
      const matchAmt = exp.amount?.toString().includes(q);
      if (!matchDesc && !matchCat && !matchPay && !matchUser && !matchAmt) return false;
    }
    if (startDate && rawDate) {
      const d = new Date(rawDate).toISOString().slice(0, 10);
      if (d < startDate) return false;
    }
    if (endDate && rawDate) {
      const d = new Date(rawDate).toISOString().slice(0, 10);
      if (d > endDate) return false;
    }
    return true;
  });

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this expense voucher?')) return;
    try {
      await api.delete(`/expenses/${id}`);
      setOperationSuccess('Expense voucher permanently delete ho gaya.');
      setOperationError('');
      fetchExpenses();
    } catch (err: any) {
      setOperationError(err.response?.data?.error || 'Failed to delete expense');
    }
  };

  return (
    <div style={{ minWidth: 0, maxWidth: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ minWidth: 0, flex: '1 1 240px' }}>
          <h1 style={{ margin: 0, fontSize: 'clamp(1.2rem, 3vw, 1.5rem)', fontWeight: 800, color: '#0f172a' }}>
            Daily Business Expenses & Cash Outflow
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '0.875rem' }}>
            Record shop overheads, generator fuel, tea, wages, and utilities to maintain an accurate cashbook.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={fetchExpenses}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={16} /> Refresh
          </button>
          {canEditExpense && (
            <button
              onClick={() => setShowAddModal(true)}
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={16} /> Add Expense Voucher
            </button>
          )}
        </div>
      </div>

      {/* Operation Feedback Alerts */}
      {operationError && (
        <div style={{
          backgroundColor: '#fee2e2',
          border: '2px solid #ef4444',
          borderRadius: '10px',
          padding: '14px 18px',
          marginBottom: '20px',
          color: '#991b1b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 800 }}>
            <AlertCircle size={22} color="#dc2626" />
            <span>⚠️ Operation Nakaam Raha: {operationError}</span>
          </div>
          <button onClick={() => setOperationError('')} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#991b1b' }}>×</button>
        </div>
      )}

      {operationSuccess && (
        <div style={{
          backgroundColor: '#dcfce7',
          border: '1.5px solid #86efac',
          borderRadius: '10px',
          padding: '14px 18px',
          marginBottom: '20px',
          color: '#15803d',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700 }}>
            <CheckCircle size={20} color="#16a34a" />
            <span>✓ {operationSuccess}</span>
          </div>
          <button onClick={() => setOperationSuccess('')} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#15803d' }}>×</button>
        </div>
      )}

      {/* Summary Cards */}
      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '14px', marginBottom: '20px' }}>
          <div className="card" style={{ padding: '18px', borderLeft: '4px solid #ef4444', minWidth: 0 }}>
            <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
              Total Expenses Recorded
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#ef4444', marginTop: '6px', overflowWrap: 'anywhere' }}>
              Rs. {Number(summary.totalExpense).toLocaleString()}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '4px' }}>
              {summary.count} Vouchers Entered
            </div>
          </div>

          {summary.byCategory.slice(0, 3).map(cat => (
            <div key={cat.category} className="card" style={{ padding: '18px', borderLeft: '4px solid #d97706', minWidth: 0 }}>
              <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', lineHeight: 1.4, overflowWrap: 'break-word' }}>
                {CATEGORY_LABELS[cat.category] || cat.category}
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '6px', overflowWrap: 'anywhere' }}>
                Rs. {Number(cat._sum.amount || 0).toLocaleString()}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
                {cat._count} entries
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search, Date Range & PDF Export Controls */}
      <div className="card" style={{ padding: '14px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 260px', minWidth: 0, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 0, width: '100%' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search by description, memo, category, payee, amount..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="form-control"
              style={{ width: '100%', minWidth: 0, paddingLeft: '36px', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 140px', minWidth: 0 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', flexShrink: 0 }}>From:</span>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="form-control"
              style={{ padding: '7px 10px', minWidth: 0, width: '100%' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 140px', minWidth: 0 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', flexShrink: 0 }}>To:</span>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="form-control"
              style={{ padding: '7px 10px', minWidth: 0, width: '100%' }}
            />
          </div>

          {(search || startDate || endDate) && (
            <button
              onClick={() => { setSearch(''); setStartDate(''); setEndDate(''); }}
              className="btn btn-sm"
              style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
            >
              Reset
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => exportExpensesPDF(filteredExpenses, selectedCategory ? (CATEGORY_LABELS[selectedCategory] || selectedCategory) : 'All Business Expenses')}
            className="btn btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: '#fee2e2',
              color: '#991b1b',
              border: '1px solid #fca5a5',
              fontWeight: 700,
              fontSize: '0.85rem',
              padding: '8px 14px'
            }}
            title="Download full expenses register with totals in PDF"
          >
            <Download size={15} /> Download Expenses PDF ({filteredExpenses.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ padding: '14px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748b', fontSize: '0.85rem', fontWeight: 600, width: '100%' }}>
          <Filter size={16} /> Filter by Category:
        </div>

        <button
          onClick={() => setSelectedCategory('')}
          className={`badge ${selectedCategory === '' ? 'badge-primary' : 'badge-neutral'}`}
          style={{ cursor: 'pointer', padding: '7px 14px', borderRadius: '20px', border: 'none', minHeight: '34px', whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}
        >
          All Categories
        </button>

        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`badge ${selectedCategory === cat ? 'badge-primary' : 'badge-neutral'}`}
            style={{ cursor: 'pointer', padding: '7px 14px', borderRadius: '20px', border: 'none', minHeight: '34px', whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Expenses Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', maxWidth: '100%' }}>
        <div className="table-container" style={{ marginBottom: 0, width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table className="data-table" style={{ width: '100%', minWidth: '720px', margin: 0 }}>
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Category</th>
                <th>Description / Memo</th>
                <th>Payment Mode</th>
                <th>Recorded By</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th style={{ textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                    Loading expense vouchers...
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                    No expenses recorded matching the selected filter.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(exp => {
                  const rawDate = exp.expenseDate || exp.date || exp.createdAt || new Date();
                  const d = new Date(rawDate);
                  return (
                    <tr key={exp.id}>
                      <td style={{ fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>
                        <div>{d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                        <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                          {d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-info" style={{ whiteSpace: 'normal', lineHeight: 1.35, display: 'inline-block' }}>
                          {CATEGORY_LABELS[exp.category] || exp.category}
                        </span>
                      </td>
                      <td style={{ color: '#1e293b', fontWeight: 500, minWidth: '160px', maxWidth: '280px', overflowWrap: 'anywhere' }}>
                        {exp.description || '—'}
                      </td>
                      <td>
                        <span className="badge badge-neutral" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                          {exp.paymentMethod}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.85rem', color: '#64748b' }}>
                        {exp.createdBy?.fullName || 'System Admin'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#ef4444', fontSize: '1rem', whiteSpace: 'nowrap' }}>
                        Rs. {Number(exp.amount).toLocaleString()}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {canDeleteExpense ? (
                          <button
                            onClick={() => handleDelete(exp.id)}
                            style={{
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              color: '#ef4444',
                              cursor: 'pointer',
                              minWidth: '38px',
                              minHeight: '38px',
                              borderRadius: '8px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                            title="Delete Expense"
                          >
                            <Trash2 size={16} />
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Expense Modal - Scrollable & Mobile Keyboard Safe */}
      {showAddModal && (
        <div
          className="pos-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '12px',
            overflowY: 'auto'
          }}
        >
          <div
            className="pos-modal-dialog"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '520px',
              maxHeight: 'calc(100dvh - 24px)',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              border: '1px solid #e2e8f0',
              animation: 'fadeIn 0.2s ease-out',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {/* Voucher Header Banner */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              color: '#ffffff',
              padding: '16px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              borderBottom: '2px solid #d97706',
              position: 'sticky',
              top: 0,
              zIndex: 2
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  backgroundColor: '#d97706',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(217, 119, 6, 0.35)'
                }}>
                  <Receipt size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#f8fafc' }}>
                    Payment & Expense Voucher
                  </h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.75rem', color: '#94a3b8' }}>
                    Demo Oil Traders &bull; Petty Cash Record
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#ffffff',
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreate} style={{ padding: '20px' }}>
              {/* Category Selection */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Expense Head / Category (مد خرچ) *
                </label>
                <select
                  value={form.category}
                  onChange={e => setForm({ ...form, category: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.9rem',
                    backgroundColor: '#f8fafc',
                    fontWeight: 600,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  required
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Amount with Big Display */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Voucher Amount (رقم خرچ) *
                </label>
                <div style={{ position: 'relative' }}>
                  <span style={{
                    position: 'absolute',
                    left: '14px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontWeight: 800,
                    color: '#64748b',
                    fontSize: '0.95rem'
                  }}>
                    Rs.
                  </span>
                  <input
                    type="number"
                    step="any"
                    required
                    min="0.01"
                    value={form.amount}
                    onChange={e => setForm({ ...form, amount: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '12px 14px 12px 48px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '1.2rem',
                      fontWeight: 800,
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                    placeholder="0"
                    autoFocus
                  />
                </div>
              </div>

              {/* Payment Mode and Date Row */}
              <div className="modal-grid-2col" style={{ marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    Disbursement Mode (طریقہ ادائیگی)
                  </label>
                  <select
                    value={form.paymentMethod}
                    onChange={e => setForm({ ...form, paymentMethod: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.88rem',
                      backgroundColor: '#ffffff',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  >
                    <option value="CASH">💵 Counter Cash Drawer</option>
                    <option value="BANK">🏛️ Bank Account Transfer</option>
                    <option value="EASYPAISA">📱 JazzCash / Easypaisa</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    Voucher Date & Time (تاریخ و وقت)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={form.date}
                    onChange={e => setForm({ ...form, date: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.88rem',
                      backgroundColor: '#ffffff',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Remarks / Narrative */}
              <div style={{ marginBottom: '22px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Description / Paid To / Remarks (تفصیل و وصول کنندہ)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.88rem',
                    backgroundColor: '#ffffff',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  placeholder="e.g. Paid to Tariq helper for unloading oil drums, 10L petrol for van..."
                />
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '14px', borderTop: '1px solid #f1f5f9', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn btn-outline"
                  style={{ minHeight: '42px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{
                    minHeight: '42px',
                    boxShadow: '0 2px 8px rgba(217, 119, 6, 0.35)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  ✓ Record & Save Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
