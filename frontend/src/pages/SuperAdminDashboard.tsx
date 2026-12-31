import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  Shield, Plus, RefreshCw, Power, Database, Users, Package,
  ShoppingCart, DollarSign, LogOut, CheckCircle, AlertCircle, X,
  KeyRound, Eye, EyeOff, Copy, Activity
} from 'lucide-react';

interface ActivityLogItem {
  id: string;
  vendorId: string | null;
  vendorName: string;
  username: string;
  userRole: string;
  action: string;
  method: string;
  path: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
}

interface VendorCredentials {
  adminUsername: string;
  adminPassword: string;
  cashierUsername: string;
  cashierPassword: string;
}

interface VendorItem {
  id: string;
  slug: string;
  name: string;
  urduName: string;
  phone: string;
  address: string;
  email: string;
  invoicePrefix: string;
  purchasePrefix: string;
  dbType: string;
  dbTarget: string;
  isActive: boolean;
  stats?: {
    products: number;
    customers: number;
    sales: number;
    expenses: number;
  };
  credentials?: VendorCredentials;
  dbError?: string;
}

export const SuperAdminDashboard: React.FC = () => {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [activityVendorFilter, setActivityVendorFilter] = useState('');
  const [activityLoading, setActivityLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showSelfCreds, setShowSelfCreds] = useState(false);
  const [selfForm, setSelfForm] = useState({
    currentPassword: '',
    newUsername: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [editingVendor, setEditingVendor] = useState<VendorItem | null>(null);
  const [inspectVendor, setInspectVendor] = useState<VendorItem | null>(null);
  const [inspectTab, setInspectTab] = useState<'products' | 'customers' | 'suppliers' | 'sales' | 'purchases' | 'expenses' | 'users'>('products');
  const [inspectData, setInspectData] = useState<any>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [credForm, setCredForm] = useState({
    adminUsername: '',
    adminPassword: '',
    cashierUsername: '',
    cashierPassword: '',
  });

  const [form, setForm] = useState({
    name: '',
    slug: '',
    urduName: '',
    phone: '',
    address: '',
    adminUsername: '',
    adminPassword: '',
    cashierUsername: '',
    cashierPassword: '',
  });

  const loadVendors = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/platform/vendors');
      setVendors(res.data?.vendors || []);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to load vendors');
    } finally {
      setLoading(false);
    }
  };

  const loadActivity = async (vendorFilter?: string) => {
    setActivityLoading(true);
    try {
      const f = vendorFilter !== undefined ? vendorFilter : activityVendorFilter;
      const qs = f ? `?vendorId=${encodeURIComponent(f)}&limit=80` : '?limit=80';
      const res = await api.get(`/platform/activity${qs}`);
      setActivityLogs(res.data?.logs || []);
    } catch {
      // non-fatal
    } finally {
      setActivityLoading(false);
    }
  };

  useEffect(() => {
    loadVendors();
    loadActivity('');
    const timer = setInterval(() => {
      loadActivity();
    }, 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusyId('create');
    try {
      const res = await api.post('/platform/vendors', form);
      setMessage(res.data?.message || 'Vendor created successfully!');
      setShowCreate(false);
      setSlugTouched(false);
      setForm({
        name: '',
        slug: '',
        urduName: '',
        phone: '',
        address: '',
        adminUsername: '',
        adminPassword: '',
        cashierUsername: '',
        cashierPassword: '',
      });
      await loadVendors();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create vendor');
    } finally {
      setBusyId(null);
    }
  };

  const openVendorOverview = async (v: VendorItem) => {
    setInspectVendor(v);
    setInspectTab('products');
    setInspectData(null);
    setInspectLoading(true);
    setError('');
    try {
      const res = await api.get(`/platform/vendors/${v.id}/overview`);
      setInspectData(res.data?.data || null);
    } catch (err: any) {
      setError(err.response?.data?.message || `Failed to load data for ${v.name}`);
      setInspectVendor(null);
    } finally {
      setInspectLoading(false);
    }
  };

  const openEditCreds = (v: VendorItem) => {
    setEditingVendor(v);
    setCredForm({
      adminUsername: v.credentials?.adminUsername || `${v.slug}_admin`,
      adminPassword: v.credentials?.adminPassword || '',
      cashierUsername: v.credentials?.cashierUsername || `${v.slug}_cashier`,
      cashierPassword: v.credentials?.cashierPassword || '',
    });
    setError('');
    setMessage('');
  };

  const handleSaveCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVendor) return;
    setError('');
    setMessage('');
    setBusyId(`creds-${editingVendor.id}`);
    try {
      const payload: Record<string, string> = {};
      if (credForm.adminUsername.trim()) payload.adminUsername = credForm.adminUsername.trim();
      if (credForm.adminPassword.trim()) payload.adminPassword = credForm.adminPassword.trim();
      if (credForm.cashierUsername.trim()) payload.cashierUsername = credForm.cashierUsername.trim();
      if (credForm.cashierPassword.trim()) payload.cashierPassword = credForm.cashierPassword.trim();

      const res = await api.patch(`/platform/vendors/${editingVendor.id}/credentials`, payload);
      setMessage(res.data?.message || `Logins updated for ${editingVendor.name}.`);
      setEditingVendor(null);
      await loadVendors();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update credentials');
    } finally {
      setBusyId(null);
    }
  };

  const copyVendorCreds = (v: VendorItem) => {
    const c = v.credentials;
    if (!c) return;
    const text =
      `${v.name} — Demo Login\n` +
      `Link: ${window.location.origin}/login\n` +
      `Admin: ${c.adminUsername} / ${c.adminPassword || '(set new password)'}\n` +
      `Cashier: ${c.cashierUsername} / ${c.cashierPassword || '(set new password)'}`;
    navigator.clipboard?.writeText(text);
    setMessage(`Copied login details for '${v.name}'!`);
  };

  const handleToggleActive = async (v: VendorItem) => {
    setError('');
    setMessage('');
    setBusyId(v.id);
    try {
      await api.patch(`/platform/vendors/${v.id}`, { isActive: !v.isActive });
      setMessage(`Vendor '${v.name}' is now ${!v.isActive ? 'ENABLED' : 'DISABLED'}.`);
      await loadVendors();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update vendor status');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetDemo = async (v: VendorItem) => {
    if (!window.confirm(`Reset ALL demo data for "${v.name}"?\n\nThis wipes and re-seeds ONLY "${v.name}"'s isolated database. Other vendors are NOT affected.`)) {
      return;
    }
    setError('');
    setMessage('');
    setBusyId(v.id);
    try {
      const res = await api.post(`/platform/vendors/${v.id}/reset-demo`);
      setMessage(res.data?.message || `Demo data reset for ${v.name}.`);
      await loadVendors();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to reset vendor demo data');
    } finally {
      setBusyId(null);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const openSelfCreds = () => {
    setSelfForm({
      currentPassword: '',
      newUsername: user?.username || '',
      newPassword: '',
      confirmPassword: '',
    });
    setError('');
    setMessage('');
    setShowSelfCreds(true);
  };

  const handleSaveSelfCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (selfForm.newPassword && selfForm.newPassword !== selfForm.confirmPassword) {
      setError('New password and confirm password do not match.');
      return;
    }
    setBusyId('self-creds');
    try {
      const payload: Record<string, string> = {
        currentPassword: selfForm.currentPassword,
      };
      if (selfForm.newUsername.trim() && selfForm.newUsername.trim().toLowerCase() !== (user?.username || '').toLowerCase()) {
        payload.newUsername = selfForm.newUsername.trim();
      }
      if (selfForm.newPassword.trim()) {
        payload.newPassword = selfForm.newPassword.trim();
      }
      const res = await api.patch('/platform/me/credentials', payload);
      if (res.data?.token && res.data?.user) {
        login(res.data.token, res.data.user, null);
      }
      setMessage(res.data?.message || 'Super-Admin login updated successfully!');
      setShowSelfCreds(false);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update Super-Admin login');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#f1f5f9', paddingBottom: '48px' }}>
      {/* Top Bar */}
      <header style={{
        backgroundColor: '#0f172a',
        color: '#ffffff',
        padding: '16px 24px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Shield size={22} color="#0f172a" />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              Nexura Super-Admin
              <span style={{
                backgroundColor: '#f59e0b',
                color: '#0f172a',
                fontSize: '0.65rem',
                fontWeight: 900,
                padding: '2px 8px',
                borderRadius: '999px'
              }}>DEMO PLATFORM</span>
            </div>
            <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
              Multi-Vendor Isolation Control • Signed in as {user?.username}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            className="btn btn-primary"
            onClick={() => setShowCreate(true)}
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Plus size={16} /> Add Vendor
          </button>
          <button
            className="btn"
            onClick={openSelfCreds}
            style={{ backgroundColor: '#1e293b', color: '#fbbf24', border: '1px solid #475569', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <KeyRound size={15} /> My Login
          </button>
          <button
            className="btn"
            onClick={loadVendors}
            style={{ backgroundColor: '#1e293b', color: '#f8fafc', border: '1px solid #334155', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            className="btn"
            onClick={handleLogout}
            style={{ backgroundColor: '#dc2626', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px' }}>
        {error && (
          <div style={{
            backgroundColor: '#fee2e2', border: '1px solid #fecaca', color: '#991b1b',
            padding: '12px 16px', borderRadius: '10px', marginBottom: '16px',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}>
            <AlertCircle size={18} /> <span>{error}</span>
          </div>
        )}
        {message && (
          <div style={{
            backgroundColor: '#dcfce7', border: '1px solid #bbf7d0', color: '#166534',
            padding: '12px 16px', borderRadius: '10px', marginBottom: '16px',
            display: 'flex', alignItems: 'center', gap: '8px'
          }}>
            <CheckCircle size={18} /> <span>{message}</span>
          </div>
        )}

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '18px'
        }}>
          {loading ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '48px', color: '#64748b' }}>
              Loading isolated vendor workspaces...
            </div>
          ) : vendors.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '48px', color: '#64748b' }}>
              No vendors configured yet. Click "Add Vendor" to provision one.
            </div>
          ) : vendors.map((v) => (
            <div key={v.id} style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              padding: '20px',
              boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)',
              border: v.isActive ? '1px solid #e2e8f0' : '2px solid #fca5a5',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>{v.name}</h2>
                  {v.urduName && <div style={{ fontSize: '0.85rem', color: '#d97706', fontWeight: 700 }}>{v.urduName}</div>}
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                    Slug: <code>{v.slug}</code> • Prefix: <code>{v.invoicePrefix}</code>
                  </div>
                </div>
                <span style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: '999px',
                  backgroundColor: v.isActive ? '#dcfce7' : '#fee2e2',
                  color: v.isActive ? '#166534' : '#991b1b'
                }}>
                  {v.isActive ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>

              <div style={{
                backgroundColor: '#f8fafc',
                borderRadius: '8px',
                padding: '10px 12px',
                fontSize: '0.78rem',
                color: '#334155',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                border: '1px solid #e2e8f0'
              }}>
                <Database size={15} color="#0284c7" />
                <span style={{ wordBreak: 'break-all' }}>
                  <strong>{v.dbType}:</strong> {v.dbTarget}
                </span>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '8px',
                textAlign: 'center'
              }}>
                <div style={{ backgroundColor: '#f8fafc', borderRadius: '8px', padding: '8px 4px' }}>
                  <Package size={14} color="#6366f1" style={{ margin: '0 auto 2px' }} />
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{v.stats?.products ?? 0}</div>
                  <div style={{ fontSize: '0.65rem', color: '#64748b' }}>Items</div>
                </div>
                <div style={{ backgroundColor: '#f8fafc', borderRadius: '8px', padding: '8px 4px' }}>
                  <Users size={14} color="#0ea5e9" style={{ margin: '0 auto 2px' }} />
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{v.stats?.customers ?? 0}</div>
                  <div style={{ fontSize: '0.65rem', color: '#64748b' }}>Cust.</div>
                </div>
                <div style={{ backgroundColor: '#f8fafc', borderRadius: '8px', padding: '8px 4px' }}>
                  <ShoppingCart size={14} color="#10b981" style={{ margin: '0 auto 2px' }} />
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{v.stats?.sales ?? 0}</div>
                  <div style={{ fontSize: '0.65rem', color: '#64748b' }}>Sales</div>
                </div>
                <div style={{ backgroundColor: '#f8fafc', borderRadius: '8px', padding: '8px 4px' }}>
                  <DollarSign size={14} color="#ef4444" style={{ margin: '0 auto 2px' }} />
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{v.stats?.expenses ?? 0}</div>
                  <div style={{ fontSize: '0.65rem', color: '#64748b' }}>Exp.</div>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                <div><strong>Phone:</strong> {v.phone || '—'}</div>
                <div><strong>Address:</strong> {v.address || '—'}</div>
              </div>

              {/* Demo Credentials Viewer */}
              <div style={{
                backgroundColor: '#f1f5f9',
                borderRadius: '10px',
                padding: '10px 12px',
                border: '1px solid #e2e8f0',
                fontSize: '0.78rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <KeyRound size={13} color="#0284c7" /> Demo Logins
                  </span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setRevealedIds((prev) => ({ ...prev, [v.id]: !prev[v.id] }))}
                      title={revealedIds[v.id] ? 'Hide passwords' : 'Show passwords'}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#334155', padding: '2px' }}
                    >
                      {revealedIds[v.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyVendorCreds(v)}
                      title="Copy login details"
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#0284c7', padding: '2px' }}
                    >
                      <Copy size={14} />
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#334155' }}>
                  <span><strong>Admin:</strong> <code>{v.credentials?.adminUsername || '—'}</code></span>
                  <code style={{ color: v.credentials?.adminPassword ? '#0f172a' : '#94a3b8' }}>
                    {v.credentials?.adminPassword
                      ? (revealedIds[v.id] ? v.credentials.adminPassword : '••••••••')
                      : '(not saved)'}
                  </code>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#334155' }}>
                  <span><strong>Cashier:</strong> <code>{v.credentials?.cashierUsername || '—'}</code></span>
                  <code style={{ color: v.credentials?.cashierPassword ? '#0f172a' : '#94a3b8' }}>
                    {v.credentials?.cashierPassword
                      ? (revealedIds[v.id] ? v.credentials.cashierPassword : '••••••••')
                      : '(not saved)'}
                  </code>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', flexWrap: 'wrap' }}>
                <button
                  className="btn"
                  disabled={busyId === v.id}
                  onClick={() => openVendorOverview(v)}
                  style={{
                    width: '100%',
                    backgroundColor: '#102138',
                    color: '#ffffff',
                    border: '1px solid #102138',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    fontSize: '0.8rem', padding: '8px 10px'
                  }}
                >
                  <Eye size={14} /> View All Data (Items, Sales, Khata, Staff)
                </button>
                <button
                  className="btn"
                  disabled={busyId === v.id}
                  onClick={() => openEditCreds(v)}
                  style={{
                    flex: 1,
                    backgroundColor: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    fontSize: '0.8rem', padding: '8px 10px'
                  }}
                >
                  <KeyRound size={14} /> Edit Logins
                </button>
                <button
                  className="btn"
                  disabled={busyId === v.id}
                  onClick={() => handleToggleActive(v)}
                  style={{
                    flex: 1,
                    backgroundColor: v.isActive ? '#fef2f2' : '#f0fdf4',
                    color: v.isActive ? '#b91c1c' : '#15803d',
                    border: `1px solid ${v.isActive ? '#fecaca' : '#bbf7d0'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    fontSize: '0.8rem', padding: '8px 10px'
                  }}
                >
                  <Power size={14} /> {v.isActive ? 'Disable' : 'Enable'}
                </button>
                <button
                  className="btn"
                  disabled={busyId === v.id}
                  onClick={() => handleResetDemo(v)}
                  style={{
                    flex: 1,
                    backgroundColor: '#fffbeb',
                    color: '#b45309',
                    border: '1px solid #fde68a',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    fontSize: '0.8rem', padding: '8px 10px'
                  }}
                >
                  <RefreshCw size={14} /> Reset Demo
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Live Vendor Activity Feed */}
        <section style={{
          marginTop: '28px',
          backgroundColor: '#ffffff',
          borderRadius: '14px',
          padding: '20px',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)',
          border: '1px solid #e2e8f0'
        }}>
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '14px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={18} color="#0284c7" />
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Live Vendor Activity
              </h2>
              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>(auto-refreshes every 30s)</span>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="form-control"
                value={activityVendorFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setActivityVendorFilter(val);
                  loadActivity(val);
                }}
                style={{ width: 'auto', minWidth: '160px', padding: '6px 10px', fontSize: '0.82rem' }}
              >
                <option value="">All Vendors</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn"
                onClick={() => loadActivity()}
                disabled={activityLoading}
                style={{
                  backgroundColor: '#f1f5f9',
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
                  display: 'flex', alignItems: 'center', gap: '6px',
                  fontSize: '0.8rem', padding: '6px 12px'
                }}
              >
                <RefreshCw size={13} /> {activityLoading ? 'Loading...' : 'Refresh'}
              </button>
            </div>
          </div>

          {activityLogs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '0.85rem' }}>
              No activity recorded yet. Logins and vendor actions (sales, products, expenses, etc.) will appear here live.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', textAlign: 'left', color: '#475569', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>Time</th>
                    <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>Shop / Vendor</th>
                    <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>User</th>
                    <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>Action</th>
                    <th style={{ padding: '8px 10px' }}>Details</th>
                    <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {activityLogs.map((log) => {
                    const isLogin = log.action === 'LOGIN';
                    const isDelete = log.action.startsWith('DELETE');
                    const badgeBg = isLogin ? '#dcfce7' : isDelete ? '#fee2e2' : '#dbeafe';
                    const badgeColor = isLogin ? '#166534' : isDelete ? '#991b1b' : '#1e40af';
                    return (
                      <tr key={log.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#64748b' }}>
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td style={{ padding: '8px 10px', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                          {log.vendorName || '—'}
                        </td>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          <code>{log.username || '—'}</code>{' '}
                          {log.userRole && <span style={{ color: '#64748b', fontSize: '0.72rem' }}>({log.userRole})</span>}
                        </td>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            backgroundColor: badgeBg,
                            color: badgeColor,
                            fontWeight: 800,
                            fontSize: '0.68rem',
                            padding: '2px 8px',
                            borderRadius: '999px'
                          }}>
                            {log.action}
                          </span>
                        </td>
                        <td style={{ padding: '8px 10px', color: '#334155' }}>
                          {log.summary || log.path}
                        </td>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#94a3b8', fontSize: '0.75rem' }}>
                          {log.ipAddress || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Create Vendor Modal */}
      {showCreate && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000
        }}>
          <div style={{
            backgroundColor: '#ffffff', borderRadius: '16px', width: '100%', maxWidth: '480px',
            maxHeight: '90vh', overflowY: 'auto', padding: '24px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontWeight: 800 }}>Create Isolated Demo Vendor</h3>
              <button onClick={() => setShowCreate(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Business Name *</label>
                <input
                  className="form-control"
                  required
                  value={form.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      name: nextName,
                      slug: slugTouched
                        ? prev.slug
                        : nextName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28),
                    }));
                  }}
                  placeholder="e.g. City Oil Traders"
                />
              </div>
              <div>
                <label className="form-label">Unique Shop ID (Slug — not city name) *</label>
                <input
                  className="form-control"
                  required
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') });
                  }}
                  placeholder="e.g. butt_autos"
                />
              </div>
              <div>
                <label className="form-label">Urdu Name (optional)</label>
                <input className="form-control" value={form.urduName} onChange={(e) => setForm({ ...form, urduName: e.target.value })} placeholder="سٹی آئل ٹریڈرز" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Phone</label>
                  <input className="form-control" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0300-0000000" />
                </div>
                <div>
                  <label className="form-label">Address</label>
                  <input className="form-control" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="City Market" />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Vendor Admin Username</label>
                  <input className="form-control" value={form.adminUsername} onChange={(e) => setForm({ ...form, adminUsername: e.target.value })} placeholder="auto: <slug>_admin" />
                </div>
                <div>
                  <label className="form-label">Vendor Admin Password *</label>
                  <input type="text" required minLength={6} className="form-control" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} placeholder="min 6 chars" />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Vendor Cashier Username</label>
                  <input className="form-control" value={form.cashierUsername} onChange={(e) => setForm({ ...form, cashierUsername: e.target.value })} placeholder="auto: <slug>_cashier" />
                </div>
                <div>
                  <label className="form-label">Vendor Cashier Password *</label>
                  <input type="text" required minLength={6} className="form-control" value={form.cashierPassword} onChange={(e) => setForm({ ...form, cashierPassword: e.target.value })} placeholder="min 6 chars" />
                </div>
              </div>
              <button className="btn btn-primary" type="submit" disabled={busyId === 'create'} style={{ marginTop: '8px', width: '100%', justifyContent: 'center' }}>
                {busyId === 'create' ? 'Provisioning isolated DB...' : 'Create Vendor & Seed Demo Data'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Vendor Credentials Modal */}
      {editingVendor && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000
        }}>
          <div style={{
            backgroundColor: '#ffffff', borderRadius: '16px', width: '100%', maxWidth: '460px',
            maxHeight: '90vh', overflowY: 'auto', padding: '24px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontWeight: 800 }}>Edit Logins — {editingVendor.name}</h3>
              <button onClick={() => setEditingVendor(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: '#64748b' }}>
              View current credentials or enter a new username/password below (min 6 chars for password). Leave password blank to keep existing password.
            </p>
            <form onSubmit={handleSaveCreds} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Admin Username</label>
                  <input
                    className="form-control"
                    required
                    minLength={2}
                    value={credForm.adminUsername}
                    onChange={(e) => setCredForm({ ...credForm, adminUsername: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Admin Password</label>
                  <input
                    type="text"
                    className="form-control"
                    minLength={6}
                    value={credForm.adminPassword}
                    onChange={(e) => setCredForm({ ...credForm, adminPassword: e.target.value })}
                    placeholder="leave blank to keep"
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Cashier Username</label>
                  <input
                    className="form-control"
                    required
                    minLength={2}
                    value={credForm.cashierUsername}
                    onChange={(e) => setCredForm({ ...credForm, cashierUsername: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Cashier Password</label>
                  <input
                    type="text"
                    className="form-control"
                    minLength={6}
                    value={credForm.cashierPassword}
                    onChange={(e) => setCredForm({ ...credForm, cashierPassword: e.target.value })}
                    placeholder="leave blank to keep"
                  />
                </div>
              </div>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={busyId === `creds-${editingVendor.id}`}
                style={{ marginTop: '8px', width: '100%', justifyContent: 'center' }}
              >
                {busyId === `creds-${editingVendor.id}` ? 'Updating logins...' : 'Save Updated Logins'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Super-Admin Own Login Settings Modal */}
      {showSelfCreds && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000
        }}>
          <div style={{
            backgroundColor: '#ffffff', borderRadius: '16px', width: '100%', maxWidth: '430px',
            maxHeight: '90vh', overflowY: 'auto', padding: '24px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontWeight: 800 }}>Change Super-Admin Login</h3>
              <button onClick={() => setShowSelfCreds(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: '#64748b' }}>
              Update your own Super-Admin username and/or password. Enter your current password to confirm.
            </p>
            <form onSubmit={handleSaveSelfCreds} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Current Password *</label>
                <input
                  type="password"
                  className="form-control"
                  required
                  value={selfForm.currentPassword}
                  onChange={(e) => setSelfForm({ ...selfForm, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                />
              </div>
              <div>
                <label className="form-label">New Username</label>
                <input
                  className="form-control"
                  minLength={2}
                  value={selfForm.newUsername}
                  onChange={(e) => setSelfForm({ ...selfForm, newUsername: e.target.value })}
                  placeholder="e.g. admin"
                />
              </div>
              <div>
                <label className="form-label">New Password (leave blank to keep current)</label>
                <input
                  type="password"
                  className="form-control"
                  minLength={6}
                  value={selfForm.newPassword}
                  onChange={(e) => setSelfForm({ ...selfForm, newPassword: e.target.value })}
                  placeholder="min 6 chars"
                />
              </div>
              <div>
                <label className="form-label">Confirm New Password</label>
                <input
                  type="password"
                  className="form-control"
                  minLength={6}
                  value={selfForm.confirmPassword}
                  onChange={(e) => setSelfForm({ ...selfForm, confirmPassword: e.target.value })}
                  placeholder="re-enter new password"
                />
              </div>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={busyId === 'self-creds'}
                style={{ marginTop: '8px', width: '100%', justifyContent: 'center' }}
              >
                {busyId === 'self-creds' ? 'Updating...' : 'Save Super-Admin Login'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Super-Admin Vendor Full Data Inspector Modal */}
      {inspectVendor && (
        <div
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(16, 33, 56, 0.65)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1100
          }}
          onClick={() => setInspectVendor(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff', borderRadius: '13px', width: '100%', maxWidth: '960px',
              maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
              border: '1px solid #DFE5EC', boxShadow: '0 24px 60px rgba(16, 33, 56, 0.25)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              padding: '14px 20px', backgroundColor: '#102138', color: '#ffffff',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                  {inspectVendor.name} — Full Store Inspector
                </h3>
                <div style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
                  Schema: <code>{inspectVendor.dbTarget}</code> · Read-only Super-Admin view
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectVendor(null)}
                style={{ border: 'none', background: 'transparent', color: '#ffffff', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{
              display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '10px 16px',
              backgroundColor: '#F4F6F9', borderBottom: '1px solid #DFE5EC'
            }}>
              {([
                ['products', 'Products'],
                ['customers', 'Customers'],
                ['suppliers', 'Suppliers'],
                ['sales', 'Sales'],
                ['purchases', 'Purchases'],
                ['expenses', 'Expenses'],
                ['users', 'Users'],
              ] as const).map(([key, label]) => {
                const count = inspectData?.[key]?.length ?? 0;
                const active = inspectTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setInspectTab(key)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${active ? '#FF812B' : '#DFE5EC'}`,
                      backgroundColor: active ? '#FF812B' : '#ffffff',
                      color: active ? '#ffffff' : '#162840',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {label} ({count})
                  </button>
                );
              })}
            </div>

            <div style={{ padding: '16px', overflow: 'auto', flex: 1 }}>
              {inspectLoading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#63748A' }}>Loading store data...</div>
              ) : !inspectData || (inspectData[inspectTab] || []).length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#63748A' }}>No records in {inspectTab}.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    {inspectTab === 'products' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Name</th><th style={{ padding: '8px', textAlign: 'left' }}>SKU</th><th style={{ padding: '8px', textAlign: 'left' }}>Brand</th><th style={{ padding: '8px', textAlign: 'right' }}>Stock</th><th style={{ padding: '8px', textAlign: 'right' }}>Purchase</th><th style={{ padding: '8px', textAlign: 'right' }}>Sale</th></tr></thead>
                        <tbody>
                          {inspectData.products.map((p: any) => (
                            <tr key={p.id}><td style={{ padding: '8px', fontWeight: 600 }}>{p.name}</td><td style={{ padding: '8px' }}><code>{p.sku}</code></td><td style={{ padding: '8px' }}>{p.brand}</td><td style={{ padding: '8px', textAlign: 'right' }}>{Number(p.currentStock)}</td><td style={{ padding: '8px', textAlign: 'right' }}>Rs. {Number(p.purchasePrice).toLocaleString()}</td><td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>Rs. {Number(p.salePrice).toLocaleString()}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                    {inspectTab === 'customers' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Shop Name</th><th style={{ padding: '8px', textAlign: 'left' }}>Owner</th><th style={{ padding: '8px', textAlign: 'left' }}>Phone</th><th style={{ padding: '8px', textAlign: 'left' }}>Area</th><th style={{ padding: '8px', textAlign: 'right' }}>Balance</th></tr></thead>
                        <tbody>
                          {inspectData.customers.map((c: any) => (
                            <tr key={c.id}><td style={{ padding: '8px', fontWeight: 600 }}>{c.shopName}</td><td style={{ padding: '8px' }}>{c.ownerName}</td><td style={{ padding: '8px' }}>{c.phone}</td><td style={{ padding: '8px' }}>{c.area}</td><td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, color: Number(c.currentBalance) > 0 ? '#BF3735' : '#08795F' }}>Rs. {Number(c.currentBalance || 0).toLocaleString()}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                    {inspectTab === 'suppliers' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Company</th><th style={{ padding: '8px', textAlign: 'left' }}>Contact</th><th style={{ padding: '8px', textAlign: 'left' }}>Phone</th><th style={{ padding: '8px', textAlign: 'right' }}>Balance</th></tr></thead>
                        <tbody>
                          {inspectData.suppliers.map((s: any) => (
                            <tr key={s.id}><td style={{ padding: '8px', fontWeight: 600 }}>{s.companyName}</td><td style={{ padding: '8px' }}>{s.contactPerson}</td><td style={{ padding: '8px' }}>{s.phone}</td><td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>Rs. {Number(s.currentBalance || 0).toLocaleString()}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                    {inspectTab === 'sales' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Invoice</th><th style={{ padding: '8px', textAlign: 'left' }}>Customer</th><th style={{ padding: '8px', textAlign: 'left' }}>Date</th><th style={{ padding: '8px', textAlign: 'right' }}>Total</th><th style={{ padding: '8px', textAlign: 'right' }}>Paid</th><th style={{ padding: '8px', textAlign: 'right' }}>Due</th></tr></thead>
                        <tbody>
                          {inspectData.sales.map((s: any) => (
                            <tr key={s.id}><td style={{ padding: '8px' }}><code>{s.invoiceNumber}</code></td><td style={{ padding: '8px' }}>{s.customer?.shopName || s.customer?.ownerName || 'Walk-in'}</td><td style={{ padding: '8px' }}>{new Date(s.createdAt).toLocaleDateString()}</td><td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>Rs. {Number(s.netAmount || s.totalAmount || 0).toLocaleString()}</td><td style={{ padding: '8px', textAlign: 'right', color: '#08795F' }}>Rs. {Number(s.paidAmount || 0).toLocaleString()}</td><td style={{ padding: '8px', textAlign: 'right', color: Number(s.dueAmount || 0) > 0 ? '#BF3735' : '#63748A' }}>Rs. {Number(s.dueAmount || 0).toLocaleString()}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                    {inspectTab === 'purchases' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Invoice</th><th style={{ padding: '8px', textAlign: 'left' }}>Supplier</th><th style={{ padding: '8px', textAlign: 'left' }}>Date</th><th style={{ padding: '8px', textAlign: 'right' }}>Total</th><th style={{ padding: '8px', textAlign: 'right' }}>Paid</th><th style={{ padding: '8px', textAlign: 'right' }}>Due</th></tr></thead>
                        <tbody>
                          {inspectData.purchases.map((p: any) => (
                            <tr key={p.id}><td style={{ padding: '8px' }}><code>{p.invoiceNumber}</code></td><td style={{ padding: '8px' }}>{p.supplier?.companyName || '—'}</td><td style={{ padding: '8px' }}>{new Date(p.createdAt).toLocaleDateString()}</td><td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>Rs. {Number(p.totalAmount || 0).toLocaleString()}</td><td style={{ padding: '8px', textAlign: 'right', color: '#08795F' }}>Rs. {Number(p.paidAmount || 0).toLocaleString()}</td><td style={{ padding: '8px', textAlign: 'right', color: Number(p.dueAmount || 0) > 0 ? '#BF3735' : '#63748A' }}>Rs. {Number(p.dueAmount || 0).toLocaleString()}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                    {inspectTab === 'expenses' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Category</th><th style={{ padding: '8px', textAlign: 'left' }}>Description</th><th style={{ padding: '8px', textAlign: 'left' }}>Method</th><th style={{ padding: '8px', textAlign: 'left' }}>Date</th><th style={{ padding: '8px', textAlign: 'right' }}>Amount</th></tr></thead>
                        <tbody>
                          {inspectData.expenses.map((e: any) => (
                            <tr key={e.id}><td style={{ padding: '8px', fontWeight: 600 }}>{e.category}</td><td style={{ padding: '8px' }}>{e.description}</td><td style={{ padding: '8px' }}>{e.paymentMethod}</td><td style={{ padding: '8px' }}>{new Date(e.createdAt).toLocaleDateString()}</td><td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, color: '#BF3735' }}>Rs. {Number(e.amount || 0).toLocaleString()}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                    {inspectTab === 'users' && (
                      <>
                        <thead><tr><th style={{ padding: '8px', textAlign: 'left' }}>Username</th><th style={{ padding: '8px', textAlign: 'left' }}>Full Name</th><th style={{ padding: '8px', textAlign: 'left' }}>Phone</th><th style={{ padding: '8px', textAlign: 'left' }}>Role</th><th style={{ padding: '8px', textAlign: 'left' }}>Status</th></tr></thead>
                        <tbody>
                          {inspectData.users.map((u: any) => (
                            <tr key={u.id}><td style={{ padding: '8px' }}><code>{u.username}</code></td><td style={{ padding: '8px', fontWeight: 600 }}>{u.fullName}</td><td style={{ padding: '8px' }}>{u.phone || '—'}</td><td style={{ padding: '8px' }}>{u.role}</td><td style={{ padding: '8px', color: u.isActive ? '#08795F' : '#BF3735', fontWeight: 700 }}>{u.isActive ? 'ACTIVE' : 'DISABLED'}</td></tr>
                          ))}
                        </tbody>
                      </>
                    )}
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
