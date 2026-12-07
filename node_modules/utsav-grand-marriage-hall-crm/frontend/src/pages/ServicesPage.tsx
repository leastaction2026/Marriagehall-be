import React, { useEffect, useState } from 'react';
import { Sparkles, Plus, Edit3 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatINR } from '../lib/format';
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

interface ServiceItem {
  id: string;
  name: string;
  description?: string;
  pricingType: 'FIXED' | 'PER_GUEST' | 'PER_HOUR' | 'CUSTOM';
  defaultPrice: number;
  isActive: boolean;
}

export function ServicesPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    pricingType: 'FIXED' as ServiceItem['pricingType'],
    defaultPrice: 15000,
    isActive: true,
  });

  const loadServices = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ services: ServiceItem[] }>('/api/services');
      setServices(res.services);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, []);

  const openEdit = (svc?: ServiceItem) => {
    if (svc) {
      setEditing(svc);
      setForm({
        name: svc.name,
        description: svc.description || '',
        pricingType: svc.pricingType,
        defaultPrice: svc.defaultPrice,
        isActive: svc.isActive,
      });
    } else {
      setEditing(null);
      setForm({
        name: '',
        description: '',
        pricingType: 'FIXED',
        defaultPrice: 15000,
        isActive: true,
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/services/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        toast({ title: 'Service updated', variant: 'success' });
      } else {
        await apiFetch('/api/services', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        toast({ title: 'Service created', variant: 'success' });
      }
      setModalOpen(false);
      loadServices();
    } catch (err) {
      toast({ title: 'Error', description: (err as Error).message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Additional Services Catalog
          </h1>
          <p className="text-sm text-slate-500">
            Configure catering, floral decor, photography, DJ, valet, and power backup add-ons.
          </p>
        </div>
        {hasPermission('services:manage') && (
          <Button variant="gold" onClick={() => openEdit()}>
            <Plus className="h-4 w-4" />
            Add Service
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {services.map((s) => (
            <Card key={s.id} className="p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="h-9 w-9 rounded-xl bg-gold-50 border border-gold-100 text-gold-600 flex items-center justify-center">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <StatusBadge status={s.isActive ? 'ACTIVE' : 'INACTIVE'} />
                </div>
                <h3 className="text-base font-bold text-navy-900 mt-3">{s.name}</h3>
                {s.description && (
                  <p className="text-xs text-slate-500 mt-1">{s.description}</p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-ivory-200">
                <div>
                  <p className="text-sm font-extrabold text-navy-900">
                    {formatINR(s.defaultPrice)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {s.pricingType.replace('_', ' ')}
                  </p>
                </div>
                {hasPermission('services:manage') && (
                  <Button size="sm" variant="outline" onClick={() => openEdit(s)}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Service' : 'Create Additional Service'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Service Name *"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Pricing Type"
              value={form.pricingType}
              onChange={(e) =>
                setForm({
                  ...form,
                  pricingType: e.target.value as ServiceItem['pricingType'],
                })
              }
            >
              <option value="FIXED">Fixed Package</option>
              <option value="PER_GUEST">Per Guest / Plate</option>
              <option value="PER_HOUR">Per Hour</option>
              <option value="CUSTOM">Custom</option>
            </Select>
            <Input
              label="Default Price (₹) *"
              type="number"
              required
              value={form.defaultPrice}
              onChange={(e) =>
                setForm({ ...form, defaultPrice: Number(e.target.value) })
              }
            />
            <Select
              label="Status"
              value={form.isActive ? 'true' : 'false'}
              onChange={(e) =>
                setForm({ ...form, isActive: e.target.value === 'true' })
              }
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold">
              Save Service
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
