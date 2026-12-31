import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import {
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Clock,
  Layers,
  ArrowUpRight,
  ShoppingCart,
  ShoppingBag,
  Receipt,
  Globe,
  FileText,
  Landmark,
  Wallet,
  Building,
  Wrench,
  Database,
  RefreshCw,
  ChevronRight,
  Sparkles,
  ShieldAlert,
  CreditCard,
  FileDown,
  Store,
  Truck,
  TrendingDown,
  Droplets,
  Check,
  CheckCircle,
  Package,
  Plus
} from 'lucide-react';
import { exportStockAlertsPDF } from '../utils/stockAlertPdf';
import { ExportDropdown } from '../components/ExportDropdown';
import { useAuth } from '../context/AuthContext';

export const AdminDashboard: React.FC = () => {
  const { vendor, user } = useAuth();
  const displayBrand = vendor?.name || user?.vendorName || 'Demo Oil Traders';
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [pendingDeliveries, setPendingDeliveries] = useState<any[]>([]);
  const [deliveringId, setDeliveringId] = useState<string | null>(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const [res, delRes] = await Promise.allSettled([
        api.get('/reports/dashboard-stats'),
        api.get('/sales/pending-deliveries'),
      ]);
      if (res.status === 'fulfilled' && res.value.data?.success) {
        setStats(res.value.data.stats);
      }
      if (delRes.status === 'fulfilled' && delRes.value.data?.success) {
        setPendingDeliveries(delRes.value.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load dashboard statistics', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeliverNow = async (saleId: string) => {
    if (!window.confirm('Kya yeh baqaya saman customer ko deliver / handover kar diya gaya hai?')) return;
    try {
      setDeliveringId(saleId);
      await api.post(`/sales/${saleId}/update-delivery`, { markAllDelivered: true });
      setPendingDeliveries(prev => prev.filter(d => d.saleId !== saleId));
      alert('✓ Delivery status updated to Delivered! Reminder alert successfully cleared.');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update delivery');
    } finally {
      setDeliveringId(null);
    }
  };

  const { today, monthly, overall, alerts, topSellingProducts, recentSales } = stats || {
    today: {
      totalSales: 0,
      salesCount: 0,
      counterSales: 0,
      counterSalesCount: 0,
      counterSaleCash: 0,
      counterRecoveryCash: 0,
      counterCashReceived: 0,
      counterCredit: 0,
      vanSales: 0,
      vanSalesCount: 0,
      vanSaleCash: 0,
      vanRecoveryCash: 0,
      vanCashReceived: 0,
      vanCredit: 0,
      recoveryReceived: 0,
      supplierDisbursements: 0,
      netCashInHand: 0,
      cashReceived: 0,
      creditSales: 0,
      grossProfit: 0,
      netProfit: 0,
      totalExpenses: 0,
    },
    monthly: { sales: 0, purchases: 0, grossProfit: 0 },
    overall: {
      customerReceivables: 0,
      supplierPayables: 0,
      currentStockValue: 0,
      totalProducts: 0,
      totalCustomers: 0,
      pendingOrdersCount: 0,
      allTimeCounterSales: 0,
      allTimeCounterCash: 0,
      allTimeCounterCredit: 0,
      allTimeCounterCount: 0,
      allTimeVanSales: 0,
      allTimeVanCash: 0,
      allTimeVanCredit: 0,
      allTimeVanCount: 0,
    },
    alerts: { lowStockCount: 0, outOfStockCount: 0 },
    topSellingProducts: [],
    recentSales: []
  };

  // Build 7-day sales trend data from recentSales (clean SVG area/line chart)
  const trendDays = (() => {
    const days: { label: string; key: string; total: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-GB', { weekday: 'short' });
      days.push({ label, key, total: 0 });
    }
    for (const s of (recentSales || [])) {
      const k = String(s.createdAt || s.saleDate || '').slice(0, 10);
      const slot = days.find((x) => x.key === k);
      if (slot) slot.total += Number(s.netAmount || s.totalAmount || 0);
    }
    // Ensure today reflects KPI totalSales if recentSales list is partial
    if (days.length > 0 && Number(today?.totalSales || 0) > days[days.length - 1].total) {
      days[days.length - 1].total = Number(today.totalSales || 0);
    }
    return days;
  })();
  const maxTrend = Math.max(...trendDays.map((d) => d.total), 1000);
  const counterTotal = Number(today?.counterSales || 0);
  const vanTotal = Number(today?.vanSales || 0);
  const channelSum = Math.max(counterTotal + vanTotal, 1);
  const counterPct = Math.round((counterTotal / channelSum) * 100);
  const vanPct = Math.round((vanTotal / channelSum) * 100);

  return (
    <div className="ws-page-wrap" style={{ padding: 0 }}>
      {/* Clean Enterprise Business Overview Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
        marginBottom: '18px'
      }}>
        <div>
          <h1 className="ws-page-title">Business Overview</h1>
          <p className="ws-page-subtitle">
            {displayBrand} — Live sales, cash flow, credit balances, and inventory snapshot.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={fetchStats}
            className="ws-btn-secondary"
            title="Refresh live data"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <ExportDropdown
            title={`${displayBrand} — Business Overview`}
            subtitle={`Exported on ${new Date().toLocaleDateString('en-GB')}`}
            fileName={`${displayBrand.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_overview`}
            columns={[
              { header: 'Metric', key: 'metric' },
              { header: 'Amount (PKR)', key: 'value', align: 'right' },
              { header: 'Notes', key: 'notes' },
            ]}
            rows={[
              { metric: "Today's Total Sales", value: Number(today?.totalSales || 0).toLocaleString(), notes: `${today?.salesCount || 0} bills` },
              { metric: 'Cash Received', value: Number(today?.cashReceived || 0).toLocaleString(), notes: 'Counter + Van cash' },
              { metric: 'Credit Sales (Udhaar)', value: Number(today?.creditSales || 0).toLocaleString(), notes: 'Pending receivables' },
              { metric: 'Net Profit', value: Number(today?.netProfit || 0).toLocaleString(), notes: `Expenses: Rs. ${Number(today?.totalExpenses || 0).toLocaleString()}` },
              { metric: 'Counter Sales', value: counterTotal.toLocaleString(), notes: `${counterPct}% share` },
              { metric: 'Van Sales', value: vanTotal.toLocaleString(), notes: `${vanPct}% share` },
              { metric: 'Total Receivables', value: Number(overall?.customerReceivables || 0).toLocaleString(), notes: 'Customer khata' },
              { metric: 'Total Payables', value: Number(overall?.supplierPayables || 0).toLocaleString(), notes: 'Supplier khata' },
            ]}
          />
          <Link
            to="/salesman"
            className="btn btn-primary"
            style={{
              height: '36px',
              padding: '0 14px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              textDecoration: 'none'
            }}
          >
            <Plus size={15} /> New Sale
          </Link>
        </div>
      </div>

      {/* 4 Grouped Primary KPI Cards */}
      <div className="ws-kpi-grid">
        <div className="ws-kpi-card">
          <div className="ws-kpi-label">
            <span>Today's Sales</span>
            <span className="ws-kpi-accent-dot" style={{ backgroundColor: '#FF812B' }} />
          </div>
          <div className="ws-kpi-value">Rs. {Number(today?.totalSales || 0).toLocaleString()}</div>
          <div className="ws-kpi-meta">{today?.salesCount || 0} completed transactions</div>
        </div>

        <div className="ws-kpi-card">
          <div className="ws-kpi-label">
            <span>Cash Received</span>
            <span className="ws-kpi-accent-dot" style={{ backgroundColor: '#08795F' }} />
          </div>
          <div className="ws-kpi-value" style={{ color: '#08795F' }}>
            Rs. {Number(today?.cashReceived || 0).toLocaleString()}
          </div>
          <div className="ws-kpi-meta">Counter + Van cash collections</div>
        </div>

        <div className="ws-kpi-card">
          <div className="ws-kpi-label">
            <span>Credit Sales</span>
            <span className="ws-kpi-accent-dot" style={{ backgroundColor: '#BF3735' }} />
          </div>
          <div className="ws-kpi-value" style={{ color: '#BF3735' }}>
            Rs. {Number(today?.creditSales || 0).toLocaleString()}
          </div>
          <div className="ws-kpi-meta">Added to customer khata</div>
        </div>

        <div className="ws-kpi-card">
          <div className="ws-kpi-label">
            <span>Net Profit</span>
            <span className="ws-kpi-accent-dot" style={{ backgroundColor: '#102138' }} />
          </div>
          <div className="ws-kpi-value">Rs. {Number(today?.netProfit || 0).toLocaleString()}</div>
          <div className="ws-kpi-meta">
            Gross: Rs. {Number(today?.grossProfit || 0).toLocaleString()} · Exp: Rs. {Number(today?.totalExpenses || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* 2-Column Middle Row: 7-Day Sales Trend + Sales by Channel */}
      <div className="ws-mid-grid">
        <div className="ws-card" style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#162840' }}>Sales trend</h3>
              <div style={{ fontSize: '12px', color: '#63748A' }}>Last 7 days revenue (PKR)</div>
            </div>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#08795F', background: 'rgba(8,121,95,0.08)', padding: '3px 8px', borderRadius: '999px' }}>
              Monthly: Rs. {Number(monthly?.sales || 0).toLocaleString()}
            </span>
          </div>
          <svg viewBox="0 0 560 165" style={{ width: '100%', height: '165px', display: 'block' }} role="img" aria-label="7-day sales trend chart">
            <defs>
              <linearGradient id="wsSalesGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF812B" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#FF812B" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = 16 + t * 116;
              return <line key={t} x1="12" x2="548" y1={y} y2={y} stroke="#EEF2F6" strokeWidth="1" />;
            })}
            {(() => {
              const pts = trendDays.map((d, i) => {
                const x = 28 + (i * (504 / Math.max(trendDays.length - 1, 1)));
                const y = 132 - Math.round((d.total / maxTrend) * 110);
                return { x, y, ...d };
              });
              const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
              const area = `${line} L${pts[pts.length - 1].x},132 L${pts[0].x},132 Z`;
              return (
                <>
                  <path d={area} fill="url(#wsSalesGrad)" />
                  <path d={line} fill="none" stroke="#FF812B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  {pts.map((p) => (
                    <g key={p.key}>
                      <circle cx={p.x} cy={p.y} r="4" fill="#FFFFFF" stroke="#FF812B" strokeWidth="2" />
                      <text x={p.x} y="152" textAnchor="middle" fontSize="11" fill="#63748A">{p.label}</text>
                    </g>
                  ))}
                </>
              );
            })()}
          </svg>
        </div>

        <div className="ws-card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#162840' }}>Sales by channel</h3>
            <div style={{ fontSize: '12px', color: '#63748A' }}>Today's Counter vs Van distribution</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 600 }}>
              <span style={{ color: '#162840' }}>Counter Sales ({today?.counterSalesCount || 0})</span>
              <span className="ws-num">Rs. {counterTotal.toLocaleString()} · {counterPct}%</span>
            </div>
            <div className="ws-progress-track">
              <div className="ws-progress-fill" style={{ width: `${counterPct}%`, backgroundColor: '#102138' }} />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 600 }}>
              <span style={{ color: '#162840' }}>Van Sales ({today?.vanSalesCount || 0})</span>
              <span className="ws-num">Rs. {vanTotal.toLocaleString()} · {vanPct}%</span>
            </div>
            <div className="ws-progress-track">
              <div className="ws-progress-fill" style={{ width: `${vanPct}%`, backgroundColor: '#FF812B' }} />
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            marginTop: 'auto',
            paddingTop: '10px',
            borderTop: '1px solid #EEF2F6'
          }}>
            <Link
              to="/products?filter=low-stock"
              style={{
                textDecoration: 'none',
                background: '#F8FAFC',
                border: '1px solid #DFE5EC',
                borderRadius: '8px',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px'
              }}
            >
              <span style={{ fontSize: '11px', color: '#63748A', fontWeight: 600 }}>Low / Out Stock</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: '#BF3735' }} className="ws-num">
                {Number(alerts?.lowStockCount || 0) + Number(alerts?.outOfStockCount || 0)} items
              </span>
            </Link>
            <Link
              to="/deliveries"
              style={{
                textDecoration: 'none',
                background: '#F8FAFC',
                border: '1px solid #DFE5EC',
                borderRadius: '8px',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px'
              }}
            >
              <span style={{ fontSize: '11px', color: '#63748A', fontWeight: 600 }}>Pending Deliveries</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: '#102138' }} className="ws-num">
                {pendingDeliveries.length} orders
              </span>
            </Link>
          </div>
        </div>
      </div>

      {/* Detailed KPI Breakdown (existing modules preserved below) */}
      <div className="stat-grid">
        <div className="stat-card amber">
          <div className="stat-label">Today's Total Sales</div>
          <div className="stat-value">Rs. {Number(today?.totalSales || 0).toLocaleString()}</div>
          <div className="stat-sub">
            <TrendingUp size={14} color="#d97706" /> {today?.salesCount || 0} completed transactions
          </div>
        </div>

        <div className="stat-card emerald" style={{ borderLeft: '4px solid #059669' }}>
          <div className="stat-label">Counter Cash Received (کاؤنٹر نقد وصولی)</div>
          <div className="stat-value" style={{ color: '#059669' }}>
            Rs. {Number(today?.counterCashReceived || 0).toLocaleString()}
          </div>
          <div className="stat-sub" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px' }}>
            <span><Store size={14} color="#059669" /> {today?.counterSalesCount || 0} Bills</span>
            <span style={{ color: '#047857', fontWeight: 600 }}>
              Sale: Rs. {Number(today?.counterSaleCash || 0).toLocaleString()} | Khata: Rs. {Number(today?.counterRecoveryCash || 0).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="stat-card purple" style={{ borderLeft: '4px solid #7c3aed' }}>
          <div className="stat-label">Van Cash Received (وین سپلائی نقد وصولی)</div>
          <div className="stat-value" style={{ color: '#7c3aed' }}>
            Rs. {Number(today?.vanCashReceived || 0).toLocaleString()}
          </div>
          <div className="stat-sub" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px' }}>
            <span><Truck size={14} color="#7c3aed" /> {today?.vanSalesCount || 0} Orders</span>
            <span style={{ color: '#6d28d9', fontWeight: 600 }}>
              Sale: Rs. {Number(today?.vanSaleCash || 0).toLocaleString()} | Khata: Rs. {Number(today?.vanRecoveryCash || 0).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="stat-card emerald" style={{ borderLeft: '4px solid #10b981' }}>
          <div className="stat-label">Total Cash Received Today (کُل نقد وصولی)</div>
          <div className="stat-value">Rs. {Number(today?.cashReceived || 0).toLocaleString()}</div>
          <div className="stat-sub" style={{ fontSize: '0.72rem', color: '#475569' }}>
            کاؤنٹر: <b>Rs. {Number(today?.counterCashReceived || 0).toLocaleString()}</b> | وین: <b>Rs. {Number(today?.vanCashReceived || 0).toLocaleString()}</b>
            {Number((today as any)?.supplierDisbursements || 0) > 0 && (
              <span style={{ display: 'block', color: '#b91c1c', marginTop: '2px', fontWeight: 600 }}>
                ادائیگی سپلائرز: Rs. {Number((today as any)?.supplierDisbursements || 0).toLocaleString()} | خالص بچت: Rs. {Number((today as any)?.netCashInHand || 0).toLocaleString()}
              </span>
            )}
          </div>
        </div>

        <div className="stat-card crimson">
          <div className="stat-label">Today's Credit Sales (کُل ادھار)</div>
          <div className="stat-value">Rs. {Number(today?.creditSales || 0).toLocaleString()}</div>
          <div className="stat-sub" style={{ fontSize: '0.72rem', color: '#b91c1c' }}>
            Counter Udhar: Rs. {Number(today?.counterCredit || 0).toLocaleString()} | Van Udhar: Rs. {Number(today?.vanCredit || 0).toLocaleString()}
          </div>
        </div>

        <div className="stat-card blue">
          <div className="stat-label">Today's Gross Profit (کُل منافع)</div>
          <div className="stat-value" style={{ color: '#2563eb' }}>Rs. {Number(today?.grossProfit || 0).toLocaleString()}</div>
          <div className="stat-sub">
            <ArrowUpRight size={14} color="#2563eb" /> Sale Margin (Revenue - Cost)
          </div>
        </div>

        <div className="stat-card rose" style={{ borderLeft: '4px solid #f43f5e', backgroundColor: '#fff1f2' }}>
          <div className="stat-label" style={{ fontWeight: 800, color: '#9f1239' }}>Today's Daily Expenses (آج کے اخراجات)</div>
          <div className="stat-value" style={{ color: '#e11d48' }}>
            Rs. {Number(today?.totalExpenses || 0).toLocaleString()}
          </div>
          <div className="stat-sub" style={{ fontSize: '0.72rem', color: '#be123c', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span><TrendingDown size={14} color="#e11d48" /> Shop & Field daily kharche</span>
            <Link to="/expenses" style={{ color: '#e11d48', fontWeight: 800, textDecoration: 'underline' }}>
              Expenses Page →
            </Link>
          </div>
        </div>

        <div className="stat-card emerald" style={{ borderLeft: '4px solid #10b981', backgroundColor: '#f0fdf4' }}>
          <div className="stat-label" style={{ fontWeight: 800, color: '#065f46' }}>
            Today's Net Profit (خالص منافع - اخراجات منہا کر کے)
          </div>
          <div className="stat-value" style={{ color: Number(today?.netProfit || 0) >= 0 ? '#059669' : '#dc2626', fontSize: '1.45rem', fontWeight: 900 }}>
            Rs. {Number(today?.netProfit || 0).toLocaleString()}
          </div>
          <div className="stat-sub" style={{ fontSize: '0.75rem', color: '#047857', fontWeight: 700, backgroundColor: '#dcfce7', padding: '3px 6px', borderRadius: '4px', marginTop: '4px' }}>
            منافع (Rs. {Number(today?.grossProfit || 0).toLocaleString()}) - اخراجات (Rs. {Number(today?.totalExpenses || 0).toLocaleString()})
          </div>
        </div>
      </div>

      {/* BALANCE SHEET & ASSET VALUATION ROW */}
      <div className="stat-grid">
        <div className="stat-card purple">
          <div className="stat-label">Current Stock Valuation</div>
          <div className="stat-value">Rs. {Number(overall?.currentStockValue || 0).toLocaleString()}</div>
          <div className="stat-sub">
            <Layers size={14} color="#7c3aed" /> Across {overall?.totalProducts || 0} active catalog items
          </div>
        </div>

        <div className="stat-card crimson">
          <div className="stat-label">Total Customer Receivables</div>
          <div className="stat-value">Rs. {Number(overall?.customerReceivables || 0).toLocaleString()}</div>
          <div className="stat-sub">
            Owed by {overall?.totalCustomers || 0} registered shops/garages
          </div>
        </div>

        <div className="stat-card amber">
          <div className="stat-label">Total Supplier Payables</div>
          <div className="stat-value">Rs. {Number(overall?.supplierPayables || 0).toLocaleString()}</div>
          <div className="stat-sub">
            Pending disbursements to oil companies
          </div>
        </div>

        <div className="stat-card emerald">
          <div className="stat-label">Month-to-Date Net Profit</div>
          <div className="stat-value">Rs. {Number(monthly?.grossProfit || 0).toLocaleString()}</div>
          <div className="stat-sub">
            Total monthly sales: Rs. {Number(monthly?.sales || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* 💵 CASH FLOW BREAKDOWN (COUNTER SALES CASH VS VAN SUPPLY CASH) */}
      <div style={{
        backgroundColor: '#ffffff',
        border: '1.5px solid #cbd5e1',
        borderRadius: '16px',
        padding: '18px 22px',
        marginBottom: '24px',
        boxShadow: '0 4px 14px rgba(0,0,0,0.03)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Wallet size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Cash Inflow Breakdown — Counter Cash vs Van Cash (کاؤنٹر و وین نقد تقابلی جائزہ)
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                Separate tracking of shop drawer collections, field salesmen cash, and ledger recoveries.
              </p>
            </div>
          </div>
          <Link to="/cashier" className="btn btn-sm btn-outline" style={{ fontWeight: 700 }}>
            Open Cashier Desk →
          </Link>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
          {/* Box 1: Counter Cash Inflow */}
          <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: '12px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#166534', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Store size={15} /> Counter Sales Cash (دکان نقد)
              </span>
              <span style={{ fontSize: '0.72rem', backgroundColor: '#dcfce7', color: '#15803d', padding: '2px 6px', borderRadius: '4px', fontWeight: 800 }}>
                Today Inflow
              </span>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#15803d' }}>
              Rs. {Number(today?.counterCashReceived || 0).toLocaleString()}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#166534', marginTop: '6px', display: 'flex', justifyContent: 'space-between' }}>
              <span>Total Sales: Rs. {Number(today?.counterSales || 0).toLocaleString()}</span>
              <span>All-Time: Rs. {Number(overall?.allTimeCounterCash || 0).toLocaleString()}</span>
            </div>
          </div>

          {/* Box 2: Van Sales Inflow */}
          <div style={{ backgroundColor: '#faf5ff', border: '1.5px solid #e9d5ff', borderRadius: '12px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#6b21a8', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Truck size={15} /> Van Supply Cash (وین نقد وصولی)
              </span>
              <span style={{ fontSize: '0.72rem', backgroundColor: '#f3e8ff', color: '#7e22ce', padding: '2px 6px', borderRadius: '4px', fontWeight: 800 }}>
                Today Inflow
              </span>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#7e22ce' }}>
              Rs. {Number(today?.vanCashReceived || 0).toLocaleString()}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#6b21a8', marginTop: '6px', display: 'flex', justifyContent: 'space-between' }}>
              <span>Total Sales: Rs. {Number(today?.vanSales || 0).toLocaleString()}</span>
              <span>All-Time: Rs. {Number(overall?.allTimeVanCash || 0).toLocaleString()}</span>
            </div>
          </div>

          {/* Box 3: Khata Recovery */}
          <div style={{ backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '12px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e40af', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Landmark size={15} /> Khata Recoveries (کھاتہ وصولی)
              </span>
              <span style={{ fontSize: '0.72rem', backgroundColor: '#dbeafe', color: '#1d4ed8', padding: '2px 6px', borderRadius: '4px', fontWeight: 800 }}>
                Today Inflow
              </span>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#1d4ed8' }}>
              Rs. {Number(today?.recoveryReceived || 0).toLocaleString()}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#1e40af', marginTop: '6px' }}>
              Collected from market ledger payments
            </div>
          </div>

          {/* Box 4: Total Cash Collected Today */}
          <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <DollarSign size={15} /> Total Cash In Hand (کُل نقد)
              </span>
              <span style={{ fontSize: '0.72rem', backgroundColor: '#e2e8f0', color: '#334155', padding: '2px 6px', borderRadius: '4px', fontWeight: 800 }}>
                Today Total
              </span>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#0f172a' }}>
              Rs. {Number(today?.cashReceived || 0).toLocaleString()}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '6px' }}>
              Counter + Van + Khata recovery combined
            </div>
          </div>
        </div>
      </div>

      {/* POS DASHBOARD NAVIGATION SECTIONS (Matching Mobile & Vyapar App Architecture) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '20px', marginBottom: '24px' }}>
        
        {/* Section 1: My Business */}
        <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 14px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              My Business
            </span>
            <span style={{ fontSize: '0.72rem', backgroundColor: '#e2e8f0', color: '#475569', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
              Core Operations
            </span>
          </div>

          <div style={{ padding: '6px 0' }}>
            <Link to="/sales" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShoppingCart size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Sale Invoice / POS Counter</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Bill new walk-in or shop customer, instant receipts</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/purchases" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#e0e7ff', color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShoppingBag size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Purchase Bills (Inward Stock)</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Record refinery shipments, supplier invoices & rates</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/expenses" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#fee2e2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Receipt size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Daily Expenses & Vouchers</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Shop tea, rent, electricity, freight & diesel expense</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/web-orders" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#e0f2fe', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Globe size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>My Online Store (Website Orders)</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Pending website orders & customer cart queue</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/reports" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#f3e8ff', color: '#9333ea', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FileText size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Financial & Inventory Reports</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Day book, customer profitability & stock ledger</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>
          </div>
        </div>

        {/* Section 2: Cash & Bank */}
        <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 14px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Cash & Bank
            </span>
            <span style={{ fontSize: '0.72rem', backgroundColor: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
              Live Balances
            </span>
          </div>

          <div style={{ padding: '6px 0' }}>
            <Link to="/ledgers" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Landmark size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Bank Accounts & Transfer</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>MCB, HBL, Allied Bank & online transaction receipts</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/cashier" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#fef3c7', color: '#b45309', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Wallet size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Cash-In-Hand & Counter Drawer</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Rs. {Number(today?.cashReceived || 0).toLocaleString()} collected today</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/ledgers" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#f1f5f9', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CreditCard size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Cheques & Clearance Register</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Track post-dated & pending clearing cheques</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/customers" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#fee2e2', color: '#b91c1c', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <DollarSign size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Loan Accounts & Customer Udhar</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Active market receivables: Rs. {Number(overall?.customerReceivables || 0).toLocaleString()}</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>
          </div>
        </div>

        {/* Section 3: Important Utilities & Vault */}
        <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 14px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Important Utilities
            </span>
            <span style={{ fontSize: '0.72rem', backgroundColor: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
              System Tools
            </span>
          </div>

          <div style={{ padding: '6px 0' }}>
            <Link to="/utilities" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#e0f2fe', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <RefreshCw size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Sync & Share (Offline/Online)</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Sync salesmen orders, laptops and counter bills</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/settings" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#f1f5f9', color: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Building size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Manage Companies & Terminals</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Depot address, thermal printer & SMS gateways</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/utilities" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none', borderBottom: '1px solid #f8fafc' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Database size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>Backup / Restore (Auto Cloud)</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>One-click SQL snapshot, restore and phone export</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>

            <Link to="/confidential-brand" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', textDecoration: 'none' }} className="menu-item-hover">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: '#fee2e2', color: '#991b1b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShieldAlert size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#991b1b' }}>Confidential Brand Vault</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Secret blends, private formulas & raw materials</div>
                </div>
              </div>
              <ChevronRight size={16} color="#94a3b8" />
            </Link>
          </div>
        </div>

      </div>

      {/* ONLINE WEB ORDERS BANNER */}
      <div style={{
        backgroundColor: '#eff6ff',
        border: '1px solid #bfdbfe',
        borderRadius: '12px',
        padding: '16px 20px',
        marginBottom: '20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            backgroundColor: '#dbeafe',
            color: '#2563eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
          }}>
            <ShoppingCart size={18} color="#2563eb" />
          </div>
          <div>
            <div style={{ fontWeight: 800, color: '#1e40af', fontSize: '0.95rem' }}>
              Website Online Order Queue
            </div>
            <div style={{ fontSize: '0.82rem', color: '#3b82f6' }}>
              Public website visitors submit orders here. Review orders, verify customer phone, and click Confirm to deduct stock and generate invoices.
            </div>
          </div>
        </div>
        <a href="/web-orders" className="btn btn-primary btn-sm" style={{ backgroundColor: '#2563eb', border: 'none' }}>
          Open Orders Queue →
        </a>
      </div>

      {/* 📦 PENDING DELIVERY & AMANAT REMINDER SECTION (گاہکوں کا پینڈنگ سامان) */}
      {pendingDeliveries.length > 0 && (
        <div style={{
          backgroundColor: '#eff6ff',
          border: '1.5px solid #93c5fd',
          borderRadius: '12px',
          padding: '18px 20px',
          marginBottom: '24px',
          boxShadow: '0 2px 10px rgba(37, 99, 235, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                backgroundColor: '#dbeafe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#1d4ed8'
              }}>
                <Clock size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, color: '#1e3a8a', fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>Customer Pending Deliveries Reminder (گاہکوں کا پینڈنگ سامان / امانت الرٹ)</span>
                  <span style={{ backgroundColor: '#2563eb', color: '#fff', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '12px' }}>
                    {pendingDeliveries.length} Bills Pending
                  </span>
                </div>
                <div style={{ fontSize: '0.82rem', color: '#1e40af' }}>
                  In invoices ka saman godown me pada hai aur customer ko deliver hona baqi hai. Saman dene par "Deliver Now" daba kar reminder khatam karein.
                </div>
              </div>
            </div>
            <Link to="/sales" className="btn btn-sm btn-outline" style={{ borderColor: '#93c5fd', color: '#1d4ed8', fontWeight: 700 }}>
              Sales Register Me Dekhein →
            </Link>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: '12px', maxHeight: '320px', overflowY: 'auto', paddingRight: '4px' }}>
            {pendingDeliveries.map((pd) => (
              <div
                key={pd.saleId}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.04)'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.9rem' }}>
                        {pd.customer?.shopName || 'Customer'}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        Ph: {pd.customer?.phone || 'No Phone'} {pd.customer?.area ? `• ${pd.customer.area}` : ''}
                      </div>
                    </div>
                    <span style={{
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      color: '#d97706',
                      backgroundColor: '#fef3c7',
                      padding: '2px 6px',
                      borderRadius: '4px'
                    }}>
                      #{pd.invoiceNumber}
                    </span>
                  </div>

                  {/* Summary Status Badges */}
                  <div style={{ display: 'flex', gap: '6px', marginBottom: '8px', flexWrap: 'wrap' }}>
                    {pd.deliveredItems && pd.deliveredItems.length > 0 && (
                      <span style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        backgroundColor: '#dcfce7',
                        color: '#15803d',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        border: '1px solid #86efac'
                      }}>
                        ✓ {pd.deliveredItems.length} آئٹمز ڈیلیور
                      </span>
                    )}
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      backgroundColor: '#fef3c7',
                      color: '#b45309',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      border: '1px solid #fde68a'
                    }}>
                      ⏳ {pd.pendingItems?.length || 0} آئٹمز امانت باقی
                    </span>
                  </div>

                  {/* 1. DELIVERED ITEMS SECTION */}
                  <div style={{
                    backgroundColor: '#f0fdf4',
                    borderRadius: '6px',
                    padding: '7px 9px',
                    marginBottom: '6px',
                    border: '1px solid #bbf7d0',
                    fontSize: '0.76rem'
                  }}>
                    <div style={{ fontWeight: 800, color: '#166534', marginBottom: '3px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle size={12} color="#16a34a" />
                      ڈیلیور شدہ سامان (Handed Over):
                    </div>
                    {pd.deliveredItems && pd.deliveredItems.length > 0 ? (
                      pd.deliveredItems.map((di: any, diIdx: number) => (
                        <div key={diIdx} style={{ display: 'flex', justifyContent: 'space-between', color: '#14532d', padding: '2px 0', borderBottom: '1px dotted #bbf7d0' }}>
                          <span style={{ fontWeight: 600 }}>• {di.productName}</span>
                          <span style={{ fontWeight: 800, color: '#15803d', fontSize: '0.75rem' }}>
                            {di.deliveredQuantity} {di.unitType === 'PRIMARY' ? 'Ctn' : (di.unitSymbol || 'Pc')} ڈیلیور
                          </span>
                        </div>
                      ))
                    ) : (
                      <div style={{ color: '#65a30d', fontStyle: 'italic', fontSize: '0.70rem' }}>
                        ابھی تک کوئی مال کسٹمر کو نہیں دیا گیا (تمام مال امانت ہے)
                      </div>
                    )}
                  </div>

                  {/* 2. PENDING AMANAT ITEMS SECTION */}
                  <div style={{
                    backgroundColor: '#fffbeb',
                    borderRadius: '6px',
                    padding: '7px 9px',
                    marginBottom: '8px',
                    border: '1px solid #fde68a',
                    fontSize: '0.76rem'
                  }}>
                    <div style={{ fontWeight: 800, color: '#92400e', marginBottom: '3px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={12} color="#d97706" />
                      گودام میں امانت باقی سامان (Pending in Godown):
                    </div>
                    {pd.pendingItems && pd.pendingItems.length > 0 ? (
                      pd.pendingItems.map((pi: any, piIdx: number) => {
                        const pendQ = pi.pendingQuantity !== undefined ? pi.pendingQuantity : pi.quantity;
                        return (
                          <div key={piIdx} style={{ display: 'flex', justifyContent: 'space-between', color: '#78350f', padding: '2px 0', borderBottom: '1px dotted #fed7aa' }}>
                            <span style={{ fontWeight: 600 }}>• {pi.productName}</span>
                            <span style={{ fontWeight: 800, color: '#b45309', fontSize: '0.75rem' }}>
                              {pendQ} {pi.unitType === 'PRIMARY' ? 'Ctn' : (pi.unitSymbol || 'Pc')} امانت
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ color: '#16a34a', fontWeight: 700, fontSize: '0.70rem' }}>
                        ✓ تمام سامان ڈیلیور ہو چکا ہے
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', paddingTop: '6px', borderTop: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    {new Date(pd.saleDate).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeliverNow(pd.saleId)}
                    disabled={deliveringId === pd.saleId}
                    style={{
                      backgroundColor: '#16a34a',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '4px 10px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Check size={13} /> {deliveringId === pd.saleId ? 'Updating...' : 'Deliver Now (سامان دے دیا)'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CRITICAL STOCK ALERTS */}
      {(alerts?.lowStockCount > 0 || alerts?.outOfStockCount > 0) && (
        <div style={{
          backgroundColor: '#fffbeb',
          border: '1.5px solid #fde68a',
          borderRadius: '12px',
          padding: '18px 20px',
          marginBottom: '24px',
          boxShadow: '0 2px 10px rgba(217, 119, 6, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                backgroundColor: '#fee2e2',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <AlertTriangle size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 800, color: '#991b1b', fontSize: '1.02rem' }}>
                  Critical Minimum Stock & Reorder Alerts (کم اسٹاک کی الرٹ لسٹ)
                </div>
                <div style={{ fontSize: '0.82rem', color: '#b45309' }}>
                  <b>{alerts?.outOfStockCount || 0}</b> items completely out of stock; <b>{alerts?.lowStockCount || 0}</b> items below minimum safety threshold.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => exportStockAlertsPDF([
                  ...(alerts?.outOfStockProducts || []),
                  ...(alerts?.lowStockProducts || [])
                ], 'ADMIN CRITICAL REORDER ALERTS')}
                className="btn btn-secondary btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                title="Download / Print PDF of Minimum Stock Items"
              >
                <FileDown size={14} /> Download PDF
              </button>
              <Link to="/purchases" className="btn btn-primary btn-sm" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', fontWeight: 700 }}>
                + Record Purchase Inward
              </Link>
              <Link to="/products" className="btn btn-outline btn-sm" style={{ fontWeight: 700 }}>
                Manage Stock in Products →
              </Link>
            </div>
          </div>

          {/* Quick list of low stock items */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '8px', maxHeight: '280px', overflowY: 'auto', paddingRight: '4px' }}>
            {(alerts?.outOfStockProducts || []).map((p: any) => {
              const conv = Number(p.conversionFactor) || 1;
              const hasPkg = (!!p.primaryUnit || !!p.primaryUnitId) && conv > 1;
              const pSym = p.primaryUnit?.symbol || 'Ctn';
              const sSym = p.unit?.symbol || 'Pcs';
              const min = Number(p.minimumStockLevel || 0);
              const minCtn = Math.floor(min / conv);
              const minLoose = min % conv;
              const minDisplay = hasPkg
                ? (minCtn > 0 ? `${minCtn} ${pSym}${minLoose > 0 ? ` + ${minLoose} ${sSym}` : ''} (${min} ${sSym})` : `${min} ${sSym}`)
                : `${min} ${sSym}`;

              return (
                <div key={p.id} style={{
                  backgroundColor: '#fee2e2',
                  color: '#991b1b',
                  border: '1.5px solid #fca5a5',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{p.name}</div>
                    <div style={{ fontSize: '0.72rem', color: '#b91c1c' }}>
                      SKU: {p.sku} | Min Alert: {minDisplay}
                    </div>
                  </div>
                  <span style={{ backgroundColor: '#dc2626', color: '#fff', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 900 }}>
                    0 OUT OF STOCK
                  </span>
                </div>
              );
            })}
            {(alerts?.lowStockProducts || []).map((p: any) => {
              const conv = Number(p.conversionFactor) || 1;
              const hasPkg = (!!p.primaryUnit || !!p.primaryUnitId) && conv > 1;
              const pSym = p.primaryUnit?.symbol || 'Ctn';
              const sSym = p.unit?.symbol || 'Pcs';
              const stock = Number(p.currentStock || 0);
              const min = Number(p.minimumStockLevel || 0);
              const stockCtn = Math.floor(stock / conv);
              const stockLoose = stock % conv;
              const minCtn = Math.floor(min / conv);
              const minLoose = min % conv;

              const stockDisplay = hasPkg
                ? `${stockCtn} ${pSym}${stockLoose > 0 ? ` + ${stockLoose} ${sSym}` : ''}`
                : `${stock} ${sSym}`;
              const minDisplay = hasPkg
                ? (minCtn > 0 ? `${minCtn} ${pSym}${minLoose > 0 ? ` + ${minLoose} ${sSym}` : ''} (${min} ${sSym})` : `${min} ${sSym}`)
                : `${min} ${sSym}`;

              return (
                <div key={p.id} style={{
                  backgroundColor: '#fff1f2',
                  color: '#991b1b',
                  border: '1px solid #fecaca',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>{p.name}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      SKU: {p.sku} | Min Alert: <b>{minDisplay}</b>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ backgroundColor: '#fee2e2', color: '#dc2626', border: '1px solid #f87171', padding: '3px 8px', borderRadius: '4px', fontSize: '0.76rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <AlertTriangle size={12} color="#dc2626" /> {stockDisplay} left
                    </span>
                    {hasPkg && (
                      <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '2px' }}>
                        Total: {stock} {sSym}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LOWER DATA GRIDS: TOP SELLING & RECENT SALES */}
      <div className="dashboard-split-grid">
        {/* Top Selling Products */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingUp size={18} color="#d97706" /> Top Selling Engine Oils
            </h3>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>By volume sold</span>
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product Name</th>
                  <th>SKU</th>
                  <th style={{ textAlign: 'right' }}>Qty Sold</th>
                  <th style={{ textAlign: 'right' }}>Profit</th>
                </tr>
              </thead>
              <tbody>
                {topSellingProducts && topSellingProducts.length > 0 ? (
                  topSellingProducts.map((p: any) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td className="font-mono" style={{ fontSize: '0.8rem' }}>{p.sku}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{p.quantitySold}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 700 }}>
                        Rs. {Number(p.profit).toLocaleString()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                      No sales recorded yet. Start billing via POS!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Recent Sales */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Clock size={18} color="#2563eb" /> Live Sale Transactions
            </h3>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Latest 8 invoices</span>
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Customer / Shop</th>
                  <th style={{ textAlign: 'right' }}>Net Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentSales && recentSales.length > 0 ? (
                  recentSales.map((s: any) => (
                    <tr key={s.id}>
                      <td className="font-mono" style={{ fontWeight: 700, color: '#d97706' }}>
                        {s.invoiceNumber}
                      </td>
                      <td>{s.customer?.shopName}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                        Rs. {Number(s.netAmount).toLocaleString()}
                      </td>
                      <td>
                        <span className={`badge ${s.status === 'COMPLETED' ? 'badge-success' : 'badge-warning'}`}>
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                      No recent sales found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
