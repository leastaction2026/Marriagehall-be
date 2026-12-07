import React, { useEffect, useState } from 'react';
import { Settings, Users, Shield, Plus, Save } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  Button,
  Card,
  Input,
  Modal,
  Select,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../contexts/AuthContext';

interface BusinessSettings {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  receiptPrefix: string;
  bookingPrefix: string;
  defaultTaxRate: number;
  currency: string;
  timezone: string;
  tentativeExpiryHours: number;
  paymentTerms: string;
  receiptFooter: string;
  whatsappContact: string;
}

interface StaffUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  roleId: string;
  roleName: string;
  roleCode: string;
  isActive: boolean;
}

interface AuditEntry {
  id: string;
  userName?: string;
  userRole?: string;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
}

export function SettingsPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<'business' | 'users' | 'audit'>('business');
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [roles, setRoles] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const [userModal, setUserModal] = useState(false);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    roleId: '',
  });

  useEffect(() => {
    apiFetch<{ settings: BusinessSettings }>('/api/settings').then((res) =>
      setSettings(res.settings)
    );
    if (hasPermission('users:manage')) {
      Promise.all([
        apiFetch<{ users: StaffUser[] }>('/api/settings/users'),
        apiFetch<{ roles: Array<{ id: string; name: string; code: string }> }>(
          '/api/settings/roles'
        ),
      ]).then(([uRes, rRes]) => {
        setUsers(uRes.users);
        setRoles(rRes.roles);
        if (rRes.roles.length > 0) {
          setNewUser((p) => ({ ...p, roleId: rRes.roles[0].id }));
        }
      });
    }
    if (hasPermission('audit:view')) {
      apiFetch<{ logs: AuditEntry[] }>('/api/settings/audit-logs').then((res) =>
        setLogs(res.logs)
      );
    }
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      toast({ title: 'Business settings saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Save failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      });
      toast({ title: 'Staff account created', variant: 'success' });
      setUserModal(false);
      const uRes = await apiFetch<{ users: StaffUser[] }>('/api/settings/users');
      setUsers(uRes.users);
    } catch (err) {
      toast({ title: 'Error', description: (err as Error).message, variant: 'error' });
    }
  };

  const toggleUserActive = async (u: StaffUser) => {
    await apiFetch(`/api/settings/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const uRes = await apiFetch<{ users: StaffUser[] }>('/api/settings/users');
    setUsers(uRes.users);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Settings, Staff Roles &amp; Audit Logs
          </h1>
          <p className="text-sm text-slate-500">
            Configure GSTIN, prefixes, tentative expiry, user permissions, and activity logs.
          </p>
        </div>

        <div className="flex bg-white border border-ivory-300 rounded-xl p-1">
          <button
            onClick={() => setTab('business')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
              tab === 'business' ? 'bg-navy-900 text-white' : 'text-slate-600'
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> Business
          </button>
          {hasPermission('users:manage') && (
            <button
              onClick={() => setTab('users')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
                tab === 'users' ? 'bg-navy-900 text-white' : 'text-slate-600'
              }`}
            >
              <Users className="h-3.5 w-3.5" /> Staff &amp; Roles
            </button>
          )}
          {hasPermission('audit:view') && (
            <button
              onClick={() => setTab('audit')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
                tab === 'audit' ? 'bg-navy-900 text-white' : 'text-slate-600'
              }`}
            >
              <Shield className="h-3.5 w-3.5" /> Audit Logs
            </button>
          )}
        </div>
      </div>

      {tab === 'business' && (
        <Card className="p-6">
          {!settings ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <Input
                  label="Business Name"
                  value={settings.businessName}
                  onChange={(e) =>
                    setSettings({ ...settings, businessName: e.target.value })
                  }
                />
                <Input
                  label="Phone Number"
                  value={settings.phone}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                />
                <Input
                  label="Email"
                  value={settings.email}
                  onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                />
                <Input
                  label="GSTIN"
                  value={settings.gstin}
                  onChange={(e) => setSettings({ ...settings, gstin: e.target.value })}
                />
                <Input
                  label="Booking Prefix"
                  value={settings.bookingPrefix}
                  onChange={(e) =>
                    setSettings({ ...settings, bookingPrefix: e.target.value })
                  }
                />
                <Input
                  label="Receipt Prefix"
                  value={settings.receiptPrefix}
                  onChange={(e) =>
                    setSettings({ ...settings, receiptPrefix: e.target.value })
                  }
                />
                <Input
                  label="Default GST Rate (%)"
                  type="number"
                  value={settings.defaultTaxRate}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultTaxRate: Number(e.target.value),
                    })
                  }
                />
                <Input
                  label="Tentative Hold Expiry (Hours)"
                  type="number"
                  value={settings.tentativeExpiryHours}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      tentativeExpiryHours: Number(e.target.value),
                    })
                  }
                />
                <Input
                  label="WhatsApp Contact"
                  value={settings.whatsappContact}
                  onChange={(e) =>
                    setSettings({ ...settings, whatsappContact: e.target.value })
                  }
                />
              </div>
              <Input
                label="Address"
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              />
              <Input
                label="Payment Terms"
                value={settings.paymentTerms}
                onChange={(e) =>
                  setSettings({ ...settings, paymentTerms: e.target.value })
                }
              />
              <Input
                label="Receipt Footer"
                value={settings.receiptFooter}
                onChange={(e) =>
                  setSettings({ ...settings, receiptFooter: e.target.value })
                }
              />
              {hasPermission('settings:manage') && (
                <div className="flex justify-end">
                  <Button type="submit" variant="gold" disabled={saving}>
                    <Save className="h-4 w-4" />
                    {saving ? 'Saving...' : 'Save Configuration'}
                  </Button>
                </div>
              )}
            </form>
          )}
        </Card>
      )}

      {tab === 'users' && (
        <Card className="p-6 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-base font-bold text-navy-900">
              Staff Accounts &amp; Role Assignments
            </h3>
            <Button variant="gold" size="sm" onClick={() => setUserModal(true)}>
              <Plus className="h-4 w-4" />
              Add Staff User
            </Button>
          </div>
          <div className="divide-y divide-ivory-200">
            {users.map((u) => (
              <div
                key={u.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-bold text-navy-900">{u.name}</p>
                  <p className="text-slate-500">
                    {u.email} {u.phone ? `· ${u.phone}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-full bg-navy-900 text-gold-400 font-semibold">
                    {u.roleName}
                  </span>
                  <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleUserActive(u)}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'audit' && (
        <Card className="p-6">
          <h3 className="text-base font-bold text-navy-900 mb-4">
            System Activity &amp; Security Audit Trail
          </h3>
          <div className="divide-y divide-ivory-200 max-h-[520px] overflow-y-auto">
            {logs.map((l) => (
              <div key={l.id} className="py-2.5 flex justify-between gap-4 text-xs">
                <div>
                  <span className="font-bold text-navy-900">{l.action}</span>
                  <p className="text-slate-600 mt-0.5">{l.summary}</p>
                </div>
                <div className="text-right shrink-0 text-slate-500">
                  <p className="font-semibold text-navy-800">
                    {l.userName || 'System'} ({l.userRole || 'SYS'})
                  </p>
                  <p>{new Date(l.createdAt).toLocaleString('en-IN')}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={userModal}
        onClose={() => setUserModal(false)}
        title="Create Staff Account"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <Input
            label="Full Name *"
            required
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
          />
          <Input
            label="Email *"
            type="email"
            required
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
          />
          <Input
            label="Phone"
            value={newUser.phone}
            onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
          />
          <Input
            label="Initial Password *"
            type="password"
            required
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
          />
          <Select
            label="Role *"
            value={newUser.roleId}
            onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setUserModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold">
              Create Staff User
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
