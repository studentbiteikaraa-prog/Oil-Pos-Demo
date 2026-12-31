import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  ShoppingBag,
  Users,
  Building2,
  BookOpen,
  Truck,
  TrendingUp,
  Settings,
  LogOut,
  Droplet,
  Smartphone,
  Shield,
  FileText,
  Receipt,
  ShieldAlert,
  Globe,
  Inbox,
  Key,
  Wrench,
  Menu,
  X,
  Volume2,
  VolumeX,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  Search
} from 'lucide-react';
import { initGlobalAudioListeners, isSoundEnabled, toggleSound } from '../utils/soundEffects';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, vendor, logout } = useAuth();
  const brandName = vendor?.name || user?.vendorName || 'Oil Traders POS';
  const brandUrdu = vendor?.urduName || '';
  const brandAddress = vendor?.address || 'Demo Store';
  const brandInitials = brandName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'OT';
  const navigate = useNavigate();
  const location = useLocation();

  const [soundActive, setSoundActive] = useState<boolean>(isSoundEnabled());
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHits, setSearchHits] = useState<{ products: any[]; customers: any[] }>({ products: [], customers: [] });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  useEffect(() => {
    const q = globalQuery.trim();
    if (q.length < 2) {
      setSearchHits({ products: [], customers: [] });
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const [pRes, cRes] = await Promise.allSettled([
          api.get(`/products?search=${encodeURIComponent(q)}&limit=5`),
          api.get(`/partners/customers?search=${encodeURIComponent(q)}&limit=5`),
        ]);
        setSearchHits({
          products: pRes.status === 'fulfilled' ? (pRes.value.data?.products || []).slice(0, 5) : [],
          customers: cRes.status === 'fulfilled' ? (cRes.value.data?.customers || []).slice(0, 5) : [],
        });
      } catch {
        // ignore search errors
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [globalQuery]);

  const QUICK_MODULES = [
    { label: 'Dashboard', path: '/admin' },
    { label: 'Sales & POS', path: '/salesman' },
    { label: 'Sales List', path: '/sales' },
    { label: 'Products & Inventory', path: '/products' },
    { label: 'Purchases', path: '/purchases' },
    { label: 'Customers & Suppliers', path: '/partners' },
    { label: 'Ledgers (Khata)', path: '/ledgers' },
    { label: 'Expenses', path: '/expenses' },
    { label: 'Delivery Management', path: '/deliveries' },
    { label: 'Reports & P&L', path: '/reports' },
    { label: 'Settings', path: '/settings' },
  ].filter((m) => !globalQuery.trim() || m.label.toLowerCase().includes(globalQuery.trim().toLowerCase()));

  useEffect(() => {
    initGlobalAudioListeners();
  }, []);

  const handleToggleSound = () => {
    const next = toggleSound();
    setSoundActive(next);
  };

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('rot_sidebar_collapsed') === 'true';
  });
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('rot_sidebar_collapsed', String(next));
      if (!next) setSidebarHovered(false);
      return next;
    });
  };

  const handleSidebarMouseEnter = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (sidebarCollapsed) {
      setSidebarHovered(true);
    }
  };

  const handleSidebarMouseLeave = () => {
    if (!sidebarCollapsed) return;
    hoverTimerRef.current = window.setTimeout(() => {
      setSidebarHovered(false);
    }, 160);
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);
  const [showPassModal, setShowPassModal] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');
  const [submittingPass, setSubmittingPass] = useState(false);

  const handleSelfChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');
    setSubmittingPass(true);

    try {
      const res = await api.post('/auth/change-password', {
        currentPassword: currentPass,
        newPassword: newPass.trim(),
      });
      if (res.data?.success) {
        setPassSuccess('Your password has been changed successfully!');
        setCurrentPass('');
        setNewPass('');
        setTimeout(() => {
          setShowPassModal(false);
          setPassSuccess('');
        }, 1500);
      }
    } catch (err: any) {
      setPassError(err.response?.data?.message || 'Failed to update password');
    } finally {
      setSubmittingPass(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const canAccessTab = (path: string, defaultRoles: string[]) => {
    if (!user) return false;
    if (user.role === 'ADMIN') return true; // Admin has unrestricted access to all modules

    // If custom granular tab permissions are configured for this staff member, respect them directly
    if (user.permissions && Array.isArray(user.permissions)) {
      const tabPerms = user.permissions.filter((p: string) => p.startsWith('/'));
      if (tabPerms.length > 0) {
        return tabPerms.includes(path);
      }
    }

    // Default fallback to role-based access if no custom permissions have been explicitly set
    return defaultRoles.includes(user.role);
  };

  const navItemStyle = ({ isActive }: { isActive: boolean }) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '9px 12px',
    borderRadius: '8px',
    textDecoration: 'none',
    fontSize: '0.84rem',
    fontWeight: isActive ? 700 : 500,
    color: isActive ? '#ffffff' : '#B9C6D8',
    backgroundColor: isActive ? '#FF812B' : 'transparent',
    transition: 'all 0.14s ease',
    marginBottom: '2px',
  });

  return (
    <div className="app-container">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Desktop Left-Edge Auto-Open Trigger Strip when Sidebar is Collapsed */}
      {sidebarCollapsed && !sidebarHovered && (
        <div
          className="sidebar-trigger-strip"
          onMouseEnter={handleSidebarMouseEnter}
          onClick={toggleSidebarCollapse}
          role="button"
          tabIndex={0}
          title="Mouse layein menu khul jaye ga (Click to pin open)"
        >
          <div className="sidebar-trigger-pill">
            <ChevronRight size={14} />
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside
        className={`sidebar ${mobileMenuOpen ? 'mobile-open' : ''} ${sidebarCollapsed ? 'desktop-collapsed' : ''} ${sidebarHovered ? 'desktop-hover-open' : ''}`}
        onMouseEnter={handleSidebarMouseEnter}
        onMouseLeave={handleSidebarMouseLeave}
      >
        {/* Brand header */}
        <div style={{
          padding: '18px 16px',
          borderBottom: '1px solid #1e293b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              color: '#0f172a',
              fontWeight: 900,
              fontSize: '0.95rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              {brandInitials}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#f8fafc', letterSpacing: '0.02em', lineHeight: 1.2 }}>
                {brandName}
              </div>
              {brandUrdu ? (
                <div className="urdu-text" style={{ fontSize: '0.82rem', color: '#f59e0b', fontWeight: 700, lineHeight: 1.3 }}>
                  {brandUrdu}
                </div>
              ) : (
                <div style={{ fontSize: '0.7rem', color: '#f59e0b', fontWeight: 800, letterSpacing: '0.08em' }}>
                  DEMO WORKSPACE
                </div>
              )}
            </div>
          </div>

          {/* Desktop Collapse / Pin Button */}
          <button
            type="button"
            onClick={toggleSidebarCollapse}
            className="desktop-sidebar-toggle"
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: sidebarCollapsed ? '#f59e0b' : '#94a3b8',
              padding: '6px',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s ease',
            }}
            title={sidebarCollapsed ? 'Pin Sidebar Open (Hamesha Khuli Rakhein)' : 'Hide Sidebar (Band Karein - Mouse se auto open hogi)'}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>

          <button
            onClick={() => setMobileMenuOpen(false)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              padding: '6px',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
            className="mobile-nav-toggle"
            title="Close Menu"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation list - auto closes on mobile tap */}
        <nav
          style={{ padding: '16px 12px', flex: 1, overflowY: 'auto' }}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) {
              setMobileMenuOpen(false);
            }
          }}
        >
          {/* Role-specific home links (Can also be granted to other users by Admin) */}
          {canAccessTab('/admin', ['ADMIN']) && (
            <NavLink to="/admin" style={navItemStyle}>
              <LayoutDashboard size={18} /> Admin Dashboard
            </NavLink>
          )}

          {canAccessTab('/operator', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/operator" style={navItemStyle}>
              <LayoutDashboard size={18} /> Operator Desk
            </NavLink>
          )}

          {canAccessTab('/cashier', ['ADMIN', 'CASHIER']) && (
            <NavLink to="/cashier" style={navItemStyle}>
              <LayoutDashboard size={18} /> Cashier Desk
            </NavLink>
          )}

          {/* Sales Portal: available to SALESMAN, ADMIN, OPERATOR */}
          {canAccessTab('/salesman', ['SALESMAN', 'OPERATOR', 'ADMIN']) && (
            <NavLink to="/salesman" style={navItemStyle}>
              <Smartphone size={18} /> Sales Portal
            </NavLink>
          )}

          <div style={{ height: '1px', background: '#1e293b', margin: '12px 4px' }} />

          {/* Core ERP Modules - Dynamically Configurable Tabs A to Z by Admin */}
          
          {/* Products & Stock */}
          {canAccessTab('/products', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/products" style={navItemStyle}>
              <Package size={18} /> Products & Stock
            </NavLink>
          )}

          {/* Sales & POS */}
          {canAccessTab('/sales', ['ADMIN', 'OPERATOR', 'CASHIER']) && (
            <NavLink to="/sales" style={navItemStyle}>
              <ShoppingCart size={18} /> Sales & POS
            </NavLink>
          )}

          {/* Reclaimed Loose Oil Drum (ڈرم کا کھلا آئل) */}
          {canAccessTab('/reclaimed-drum', ['ADMIN', 'OPERATOR', 'CASHIER', 'SALESMAN']) && (
            <NavLink to="/reclaimed-drum" style={navItemStyle}>
              <Droplet size={18} /> Khula Oil Drum (ڈرم)
            </NavLink>
          )}

          {/* Warranty Claims & Defective Store (وارنٹی کلیمز) */}
          {canAccessTab('/claims', ['ADMIN', 'OPERATOR', 'CASHIER']) && (
            <NavLink to="/claims" style={navItemStyle}>
              <ShieldAlert size={18} /> Warranty Claims (کلیمز)
            </NavLink>
          )}

          {/* Web Orders Queue */}
          {canAccessTab('/web-orders', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/web-orders" style={navItemStyle}>
              <Inbox size={18} /> Web Orders Queue
            </NavLink>
          )}

          {/* Purchases (Inward) */}
          {canAccessTab('/purchases', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/purchases" style={navItemStyle}>
              <ShoppingBag size={18} /> Purchases (Inward)
            </NavLink>
          )}

          {/* Customers & Shops */}
          {canAccessTab('/customers', ['ADMIN', 'OPERATOR', 'SALESMAN', 'CASHIER']) && (
            <NavLink to="/customers" style={navItemStyle}>
              <Users size={18} /> Customers & Shops
            </NavLink>
          )}

          {/* Suppliers / Companies */}
          {canAccessTab('/suppliers', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/suppliers" style={navItemStyle}>
              <Building2 size={18} /> Suppliers / Companies
            </NavLink>
          )}

          {/* Ledgers & Accounts */}
          {canAccessTab('/ledgers', ['ADMIN', 'OPERATOR', 'CASHIER']) && (
            <NavLink to="/ledgers" style={navItemStyle}>
              <BookOpen size={18} /> Ledgers & Accounts
            </NavLink>
          )}

          {/* Van Delivery & Routes */}
          {canAccessTab('/delivery', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/delivery" style={navItemStyle}>
              <Truck size={18} /> Van Delivery & Routes
            </NavLink>
          )}

          {/* PDF Product Catalogue: All authenticated users */}
          {canAccessTab('/catalogue', ['ADMIN', 'OPERATOR', 'CASHIER', 'SALESMAN']) && (
            <NavLink to="/catalogue" style={navItemStyle}>
              <BookOpen size={18} /> PDF Product Catalogue
            </NavLink>
          )}

          {/* Daily Expenses */}
          {canAccessTab('/expenses', ['ADMIN', 'OPERATOR', 'CASHIER']) && (
            <NavLink to="/expenses" style={navItemStyle}>
              <Receipt size={18} /> Daily Expenses
            </NavLink>
          )}

          {/* Employees & Attendance */}
          {canAccessTab('/employees', ['ADMIN']) && (
            <NavLink to="/employees" style={navItemStyle}>
              <Users size={18} /> Employees & Attendance
            </NavLink>
          )}

          {/* Profit & Reports */}
          {canAccessTab('/reports', ['ADMIN']) && (
            <NavLink to="/reports" style={navItemStyle}>
              <TrendingUp size={18} /> Profit & Reports
            </NavLink>
          )}

          {/* User Management */}
          {canAccessTab('/admin/users', ['ADMIN', 'OPERATOR']) && (
            <NavLink to="/admin/users" style={navItemStyle}>
              <Shield size={18} /> User Management
            </NavLink>
          )}

          {/* Admin Vault, Audit, Settings & Utilities */}
          {(canAccessTab('/admin/confidential-brand', ['ADMIN']) ||
            canAccessTab('/admin/audit', ['ADMIN']) ||
            canAccessTab('/admin/settings', ['ADMIN']) ||
            canAccessTab('/admin/utilities', ['ADMIN'])) && (
            <>
              <div style={{ height: '1px', background: '#1e293b', margin: '12px 4px' }} />
              {canAccessTab('/admin/confidential-brand', ['ADMIN']) && (
                <NavLink to="/admin/confidential-brand" style={({ isActive }) => ({
                  ...navItemStyle({ isActive }),
                  color: isActive ? '#fff' : '#f87171',
                  backgroundColor: isActive ? '#991b1b' : 'transparent',
                })}>
                  <ShieldAlert size={18} /> Confidential Brand Vault
                </NavLink>
              )}
              {canAccessTab('/admin/audit', ['ADMIN']) && (
                <NavLink to="/admin/audit" style={navItemStyle}>
                  <FileText size={18} /> Audit Trail
                </NavLink>
              )}
              {canAccessTab('/admin/settings', ['ADMIN']) && (
                <NavLink to="/admin/settings" style={navItemStyle}>
                  <Settings size={18} /> System Settings
                </NavLink>
              )}
              {canAccessTab('/admin/utilities', ['ADMIN']) && (
                <NavLink to="/admin/utilities" style={navItemStyle}>
                  <Wrench size={18} /> Utilities
                </NavLink>
              )}
            </>
          )}

          <div style={{ height: '1px', background: '#1e293b', margin: '12px 4px' }} />
          <a
            href="/website"
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '11px 16px',
              borderRadius: '10px',
              textDecoration: 'none',
              fontSize: '0.875rem',
              fontWeight: 600,
              color: '#38bdf8',
              backgroundColor: 'rgba(56, 189, 248, 0.08)',
              border: '1px dashed rgba(56, 189, 248, 0.3)',
              marginBottom: '4px'
            }}
          >
            <Globe size={18} /> View Public Website ↗
          </a>
        </nav>

        {/* User Card & Logout */}
        <div style={{
          padding: '16px',
          borderTop: '1px solid #1e293b',
          backgroundColor: '#090d16',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#f8fafc' }}>
              {user?.fullName}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#d97706', fontWeight: 600 }}>
              {user?.role}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              onClick={() => {
                setShowPassModal(true);
                setPassError('');
                setPassSuccess('');
                setCurrentPass('');
                setNewPass('');
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#f59e0b',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: '6px'
              }}
              title="Change My Password"
            >
              <Key size={17} />
            </button>

            <button
              onClick={handleLogout}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: '6px'
              }}
              title="Log Out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        {/* Developer Credit */}
        <div style={{
          padding: '10px 16px',
          borderTop: '1px solid rgba(255, 255, 255, 0.05)',
          backgroundColor: '#070a12',
          textAlign: 'center',
          fontSize: '0.73rem',
          color: '#64748b'
        }}>
          Software by <a href="https://nexuradigi.site/" target="_blank" rel="noopener noreferrer" style={{ color: '#f59e0b', letterSpacing: '0.03em', fontWeight: 800, textDecoration: 'underline', textUnderlineOffset: '3px' }}>Nexura Digital</a>
        </div>
      </aside>

      {/* Main Area */}
      <div className="main-content">
        {/* Top Header */}
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 auto' }}>
            {/* Desktop Sidebar Pin/Collapse Button */}
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              onMouseEnter={() => sidebarCollapsed && handleSidebarMouseEnter()}
              className="desktop-sidebar-toggle"
              style={{
                background: sidebarCollapsed ? '#fef3c7' : '#f1f5f9',
                border: `1px solid ${sidebarCollapsed ? '#f59e0b' : '#cbd5e1'}`,
                padding: '8px',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: sidebarCollapsed ? '#b45309' : '#0f172a',
                transition: 'all 0.2s ease',
                flexShrink: 0,
              }}
              title={sidebarCollapsed ? 'Open / Pin Sidebar (Side menu band hai - mouse layein ya click karein)' : 'Collapse Sidebar (Side menu band karein)'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>

            {/* Mobile Hamburger Button */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              style={{
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                padding: '8px',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'none',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#0f172a',
                flexShrink: 0,
              }}
              className="mobile-nav-toggle"
              title="Open Navigation Menu"
            >
              <Menu size={20} />
            </button>

            <div
              className="topbar-logo"
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                color: '#0f172a',
                fontWeight: 900,
                fontSize: '0.9rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 2px 6px rgba(245, 158, 11, 0.25)'
              }}
            >
              {brandInitials}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="topbar-brand-row" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h1 className="topbar-title" style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.01em' }}>
                  {brandName}
                </h1>
                <span style={{
                  backgroundColor: '#f59e0b',
                  color: '#0f172a',
                  fontSize: '0.62rem',
                  fontWeight: 900,
                  padding: '2px 7px',
                  borderRadius: '999px',
                  letterSpacing: '0.08em',
                  flexShrink: 0
                }}>
                  DEMO
                </span>
                {brandUrdu && (
                  <>
                    <span className="topbar-sep" style={{ color: '#cbd5e1', fontSize: '0.85rem' }}>|</span>
                    <span
                      className="urdu-text topbar-urdu"
                      style={{
                        fontSize: '0.95rem',
                        color: '#d97706',
                        fontWeight: 700,
                        lineHeight: 1.2
                      }}
                    >
                      {brandUrdu}
                    </span>
                  </>
                )}
              </div>
              <div className="topbar-address" style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '1px', fontWeight: 500 }}>
                {brandAddress}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {/* Universal Search Bar (Ctrl+K) */}
            <div className="ws-search-wrap" ref={searchBoxRef} style={{ width: '240px', maxWidth: '34vw' }}>
              <Search size={14} color="#63748A" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input
                ref={searchInputRef}
                type="text"
                className="ws-search-input"
                value={globalQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search products, parties..."
              />
              <span className="ws-search-kbd">Ctrl K</span>
              {searchOpen && (globalQuery.trim().length > 0 || QUICK_MODULES.length > 0) && (
                <div className="ws-search-results">
                  {QUICK_MODULES.length > 0 && (
                    <>
                      <div className="ws-search-group-label">Pages</div>
                      {QUICK_MODULES.slice(0, 5).map((m) => (
                        <button
                          key={m.path}
                          type="button"
                          className="ws-search-item"
                          onClick={() => {
                            setSearchOpen(false);
                            setGlobalQuery('');
                            navigate(m.path);
                          }}
                        >
                          <span>{m.label}</span>
                          <span style={{ fontSize: '11px', color: '#8A99AC' }}>Go →</span>
                        </button>
                      ))}
                    </>
                  )}
                  {searchHits.products.length > 0 && (
                    <>
                      <div className="ws-search-group-label">Products</div>
                      {searchHits.products.map((p: any) => (
                        <button
                          key={p.id}
                          type="button"
                          className="ws-search-item"
                          onClick={() => {
                            setSearchOpen(false);
                            setGlobalQuery('');
                            navigate(`/products?search=${encodeURIComponent(p.sku || p.name)}`);
                          }}
                        >
                          <span>{p.name}</span>
                          <span style={{ fontSize: '11px', color: '#08795F', fontWeight: 600 }}>Rs.{Number(p.salePrice || 0).toLocaleString()}</span>
                        </button>
                      ))}
                    </>
                  )}
                  {searchHits.customers.length > 0 && (
                    <>
                      <div className="ws-search-group-label">Customers</div>
                      {searchHits.customers.map((c: any) => (
                        <button
                          key={c.id}
                          type="button"
                          className="ws-search-item"
                          onClick={() => {
                            setSearchOpen(false);
                            setGlobalQuery('');
                            navigate(`/partners?search=${encodeURIComponent(c.shopName || c.ownerName || '')}`);
                          }}
                        >
                          <span>{c.shopName || c.ownerName}</span>
                          <span style={{ fontSize: '11px', color: '#63748A' }}>{c.phone || ''}</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Audio Feedback Controller */}
            <button
              type="button"
              onClick={handleToggleSound}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: soundActive ? '#ecfdf5' : '#f8fafc',
                color: soundActive ? '#059669' : '#64748b',
                border: `1px solid ${soundActive ? '#a7f3d0' : '#e2e8f0'}`,
                borderRadius: '9999px',
                padding: '6px 12px',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                boxShadow: soundActive ? '0 1px 3px rgba(16, 185, 129, 0.12)' : 'none',
                touchAction: 'manipulation',
              }}
              title={soundActive ? 'Touch & Click Sound active (Tap to mute)' : 'Sound muted (Tap to enable)'}
            >
              {soundActive ? <Volume2 size={14} color="#059669" /> : <VolumeX size={14} color="#94a3b8" />}
              <span className="audio-pill-label">{soundActive ? 'Audio Feedback' : 'Muted'}</span>
            </button>

            {/* Cloud sync button disabled in multi-vendor demo mode */}

            <div className="topbar-date" style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              fontSize: '0.76rem',
              color: '#334155',
              fontWeight: 700
            }}>
              <span>{new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </div>
          </div>
        </header>

        {/* Dynamic Page Content with Aesthetic Entrance Transition */}
        <main key={location.pathname} className="content-body aesthetic-page-transition">
          {children}
        </main>
      </div>

      {/* Change Password Modal */}
      {showPassModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '420px',
            padding: '24px',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <div style={{ backgroundColor: '#fef3c7', padding: '10px', borderRadius: '10px', color: '#d97706' }}>
                <Key size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                  Change My Password
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Logged in as: <strong>{user?.username}</strong> ({user?.role})
                </div>
              </div>
            </div>

            {passError && (
              <div style={{
                backgroundColor: '#fee2e2',
                color: '#991b1b',
                padding: '10px 14px',
                borderRadius: '8px',
                marginBottom: '14px',
                fontSize: '0.85rem'
              }}>
                {passError}
              </div>
            )}

            {passSuccess && (
              <div style={{
                backgroundColor: '#dcfce7',
                color: '#166534',
                padding: '10px 14px',
                borderRadius: '8px',
                marginBottom: '14px',
                fontSize: '0.85rem',
                fontWeight: 600
              }}>
                ✓ {passSuccess}
              </div>
            )}

            <form onSubmit={handleSelfChangePassword}>
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                  Current Password *
                </label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Enter your current password"
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                  New Password *
                </label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Minimum 6 characters"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  required
                  minLength={6}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowPassModal(false)}
                  className="btn btn-outline"
                  disabled={submittingPass}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submittingPass || newPass.trim().length < 6}
                >
                  {submittingPass ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
