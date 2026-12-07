import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  PlusCircle,
  Building2,
  Users,
  ReceiptIndianRupee,
  Boxes,
  Sparkles,
  Wallet,
  BarChart3,
  Settings,
  Search,
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
  Crown,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatDateDisplay, formatINR } from '../../lib/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  perm?: string;
  highlight?: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    bookings: Array<{ id: string; bookingNumber: string; eventTitle?: string; customer: { fullName: string }; hall: { name: string } }>;
    customers: Array<{ id: string; customerCode: string; fullName: string; mobile: string }>;
    halls: Array<{ id: string; name: string; location: string }>;
  } | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [alerts, setAlerts] = useState<{
    lowStock: Array<{ id: string; name: string; availableForSlot: number }>;
    pending: Array<{ id: string; bookingNumber: string; balanceAmount: number; eventDate: string; customer: { fullName: string } }>;
  }>({ lowStock: [], pending: [] });

  useEffect(() => {
    Promise.all([
      hasPermission('inventory:view')
        ? apiFetch<{ lowStockAlerts: Array<{ id: string; name: string; availableForSlot: number }> }>('/api/inventory')
        : Promise.resolve({ lowStockAlerts: [] }),
      hasPermission('dashboard:view')
        ? apiFetch<{ pendingBalanceAlerts: Array<{ id: string; bookingNumber: string; balanceAmount: number; eventDate: string; customer: { fullName: string } }> }>('/api/dashboard/overview?range=month')
        : Promise.resolve({ pendingBalanceAlerts: [] }),
    ])
      .then(([inv, dash]) => {
        setAlerts({
          lowStock: inv.lowStockAlerts || [],
          pending: dash.pendingBalanceAlerts || [],
        });
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<typeof searchResults>(`/api/settings/global-search?q=${encodeURIComponent(q)}`)
        .then(setSearchResults)
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const navItems: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, perm: 'dashboard:view' },
    { to: '/bookings/new', label: 'New Booking', icon: <PlusCircle className="h-4 w-4" />, perm: 'bookings:manage', highlight: true },
    { to: '/bookings', label: 'Bookings & Calendar', icon: <CalendarDays className="h-4 w-4" />, perm: 'bookings:view' },
    { to: '/halls', label: 'Marriage Halls', icon: <Building2 className="h-4 w-4" />, perm: 'halls:view' },
    { to: '/customers', label: 'Customers (CRM)', icon: <Users className="h-4 w-4" />, perm: 'customers:view' },
    { to: '/billing', label: 'Billing & Receipts', icon: <ReceiptIndianRupee className="h-4 w-4" />, perm: 'payments:view' },
    { to: '/inventory', label: 'Inventory & Assets', icon: <Boxes className="h-4 w-4" />, perm: 'inventory:view' },
    { to: '/services', label: 'Add-on Services', icon: <Sparkles className="h-4 w-4" />, perm: 'services:view' },
    { to: '/expenses', label: 'Expenses', icon: <Wallet className="h-4 w-4" />, perm: 'expenses:view' },
    { to: '/reports', label: 'Reports & Analytics', icon: <BarChart3 className="h-4 w-4" />, perm: 'reports:view' },
    { to: '/settings', label: 'Settings & Staff', icon: <Settings className="h-4 w-4" />, perm: 'settings:view' },
  ].filter((item) => !item.perm || hasPermission(item.perm));

  const alertCount = alerts.lowStock.length + alerts.pending.length;

  const sidebarBody = (
    <div className="flex flex-col h-full bg-navy-900 text-slate-200 select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-white/10">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-gold-400 to-gold-600 flex items-center justify-center text-navy-950 shrink-0 shadow-sm">
            <Crown className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="leading-tight truncate">
              <p className="text-sm font-bold text-white tracking-tight">
                BTM Mahal A/c
              </p>
              <p className="text-[10px] uppercase tracking-widest text-gold-400 font-semibold">
                Marriage Hall CRM
              </p>
            </div>
          )}
        </div>
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/' || item.to === '/bookings'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              [
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                item.highlight && !isActive
                  ? 'bg-gold-500/15 text-gold-400 border border-gold-500/30 hover:bg-gold-500/25'
                  : isActive
                    ? 'bg-gradient-to-r from-gold-500 to-gold-600 text-navy-950 font-semibold shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white',
              ].join(' ')
            }
          >
            <span className="shrink-0">{item.icon}</span>
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Bottom User Card */}
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-2.5 px-2 py-2 rounded-xl bg-white/5">
          <div className="h-8 w-8 rounded-lg bg-gold-500/20 border border-gold-500/40 text-gold-400 flex items-center justify-center text-xs font-bold shrink-0">
            {user?.name?.slice(0, 2).toUpperCase() || 'UG'}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
              <p className="text-[10px] text-gold-400 truncate">{user?.roleName}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-ivory-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 no-print ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarBody}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-elevated">{sidebarBody}</div>
          <div
            className="flex-1 bg-navy-950/60"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-ivory-300/80 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-ivory-300 text-navy-900"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search bookings, customer name, mobile, or hall..."
                className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-ivory-300 bg-ivory-50 focus:bg-white focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20"
              />
              {searchResults && (
                <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-ivory-300 shadow-elevated p-3 z-50 max-h-96 overflow-y-auto">
                  {searchResults.bookings.length === 0 &&
                  searchResults.customers.length === 0 &&
                  searchResults.halls.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      No matching records found.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {searchResults.bookings.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1">
                            Bookings
                          </p>
                          {searchResults.bookings.map((b) => (
                            <button
                              key={b.id}
                              onClick={() => {
                                setSearchQuery('');
                                setSearchResults(null);
                                navigate(`/bookings?open=${b.id}`);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-ivory-100 flex items-center justify-between text-xs"
                            >
                              <span className="font-semibold text-navy-900">
                                {b.bookingNumber} · {b.customer.fullName}
                              </span>
                              <span className="text-slate-500">{b.hall.name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.customers.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-1">
                            Customers
                          </p>
                          {searchResults.customers.map((c) => (
                            <button
                              key={c.id}
                              onClick={() => {
                                setSearchQuery('');
                                setSearchResults(null);
                                navigate(`/customers?open=${c.id}`);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-ivory-100 flex items-center justify-between text-xs"
                            >
                              <span className="font-semibold text-navy-900">
                                {c.fullName}
                              </span>
                              <span className="text-slate-500">+91 {c.mobile}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-2.5 rounded-xl border border-ivory-300 bg-white hover:bg-ivory-100 text-navy-900"
              >
                <Bell className="h-4 w-4" />
                {alertCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-gold-500 text-navy-950 text-[10px] font-bold flex items-center justify-center">
                    {alertCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-ivory-300 shadow-elevated p-4 z-50">
                  <h4 className="text-sm font-bold text-navy-900 mb-3">
                    Operational Alerts
                  </h4>
                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {alerts.lowStock.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('/inventory');
                        }}
                        className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer flex items-start gap-2"
                      >
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <p className="font-semibold text-navy-900">
                            Low Stock: {item.name}
                          </p>
                          <p className="text-slate-600">
                            Only {item.availableForSlot} available today
                          </p>
                        </div>
                      </div>
                    ))}
                    {alerts.pending.slice(0, 4).map((b) => (
                      <div
                        key={b.id}
                        onClick={() => {
                          setNotifOpen(false);
                          navigate(`/bookings?open=${b.id}`);
                        }}
                        className="p-2.5 rounded-xl bg-ivory-100 border border-ivory-300 cursor-pointer text-xs"
                      >
                        <p className="font-semibold text-navy-900">
                          Pending Balance · {b.bookingNumber}
                        </p>
                        <p className="text-slate-600">
                          {b.customer.fullName} · {formatINR(b.balanceAmount)} due ({formatDateDisplay(b.eventDate)})
                        </p>
                      </div>
                    ))}
                    {alertCount === 0 && (
                      <p className="text-xs text-slate-500 text-center py-4">
                        All systems clear. No alerts.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-xl border border-ivory-300 bg-white hover:bg-ivory-100"
              >
                <div className="h-7 w-7 rounded-lg bg-navy-900 text-gold-400 flex items-center justify-center text-xs font-bold">
                  {user?.name?.slice(0, 2).toUpperCase()}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <p className="text-xs font-semibold text-navy-900">{user?.name}</p>
                  <p className="text-[10px] text-slate-500">{user?.roleName}</p>
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-ivory-300 shadow-elevated p-2 z-50">
                  <div className="px-3 py-2 border-b border-ivory-200 mb-1">
                    <p className="text-xs font-semibold text-navy-900">{user?.email}</p>
                    <p className="text-[11px] text-gold-600 font-medium">{user?.roleName}</p>
                  </div>
                  <button
                    onClick={() => {
                      logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 rounded-xl hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
