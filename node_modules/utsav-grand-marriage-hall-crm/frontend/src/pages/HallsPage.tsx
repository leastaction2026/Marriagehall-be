import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  MapPin,
  Users,
  Wind,
  Plus,
  Edit3,
  Calendar,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, uploadImageFile } from '../lib/api';
import { formatDateDisplay, formatINR } from '../lib/format';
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

interface Hall {
  id: string;
  hallCode: string;
  name: string;
  location: string;
  seatingCapacity: number;
  description?: string;
  images: string[];
  isAc: boolean;
  facilities: string[];
  baseRentalPrice: number;
  status: 'ACTIVE' | 'INACTIVE';
  _count?: { bookings: number };
}

export function HallsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [halls, setHalls] = useState<Hall[]>([]);
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState<Hall | 'new' | null>(null);
  const [calendarHall, setCalendarHall] = useState<Hall | null>(null);
  const [hallBookings, setHallBookings] = useState<
    Array<{
      id: string;
      bookingNumber: string;
      eventDate: string;
      slotType: string;
      status: string;
      customer: { fullName: string };
    }>
  >([]);

  // Form fields
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [seatingCapacity, setSeatingCapacity] = useState(500);
  const [baseRentalPrice, setBaseRentalPrice] = useState(125000);
  const [isAc, setIsAc] = useState(true);
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [description, setDescription] = useState('');
  const [facilitiesText, setFacilitiesText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const res = await uploadImageFile(file);
      setImageUrl(res.url);
      toast({ title: 'Image uploaded to Cloudinary', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Image upload failed',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const loadHalls = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ halls: Hall[] }>('/api/halls');
      setHalls(res.halls);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHalls();
  }, []);

  const openModal = (hall: Hall | 'new') => {
    setEditModal(hall);
    if (hall === 'new') {
      setName('');
      setLocation('');
      setSeatingCapacity(500);
      setBaseRentalPrice(125000);
      setIsAc(true);
      setStatus('ACTIVE');
      setDescription('');
      setFacilitiesText('Central AC, Bridal Suite, Valet Parking');
      setImageUrl('');
    } else {
      setName(hall.name);
      setLocation(hall.location);
      setSeatingCapacity(hall.seatingCapacity);
      setBaseRentalPrice(hall.baseRentalPrice);
      setIsAc(hall.isAc);
      setStatus(hall.status);
      setDescription(hall.description || '');
      setFacilitiesText(hall.facilities.join(', '));
      setImageUrl(hall.images[0] || '');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        location,
        seatingCapacity,
        baseRentalPrice,
        isAc,
        status,
        description,
        facilities: facilitiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        images: imageUrl ? [imageUrl] : [],
      };
      if (editModal === 'new') {
        await apiFetch('/api/halls', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast({ title: 'Hall added', variant: 'success' });
      } else if (editModal) {
        await apiFetch(`/api/halls/${editModal.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast({ title: 'Hall updated', variant: 'success' });
      }
      setEditModal(null);
      loadHalls();
    } catch (err) {
      toast({
        title: 'Save failed',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const openHallCalendar = async (hall: Hall) => {
    setCalendarHall(hall);
    const res = await apiFetch<{ bookings: typeof hallBookings }>(
      `/api/halls/${hall.id}/calendar`
    );
    setHallBookings(res.bookings);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Marriage Halls &amp; Venues
          </h1>
          <p className="text-sm text-slate-500">
            Configure halls, seating capacity, AC status, slot pricing, and per-hall calendars.
          </p>
        </div>
        {hasPermission('halls:manage') && (
          <Button variant="gold" onClick={() => openModal('new')}>
            <Plus className="h-4 w-4" />
            Add Marriage Hall
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {halls.map((h) => (
            <Card key={h.id} className="overflow-hidden flex flex-col">
              <div className="h-44 bg-navy-900 relative overflow-hidden">
                {h.images[0] ? (
                  <img
                    src={h.images[0]}
                    alt={h.name}
                    className="w-full h-full object-cover opacity-85"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gold-400">
                    <Building2 className="h-12 w-12" />
                  </div>
                )}
                <div className="absolute top-3 left-3 flex gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-navy-900/90 text-gold-400 text-xs font-bold">
                    {h.hallCode}
                  </span>
                  <StatusBadge status={h.status} />
                </div>
                <div className="absolute bottom-3 right-3 px-3 py-1 rounded-xl bg-navy-900/90 text-white text-xs font-bold">
                  Base: {formatINR(h.baseRentalPrice)}
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <h3 className="text-lg font-bold text-navy-900">{h.name}</h3>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3.5 w-3.5 text-gold-600" />
                    {h.location}
                  </p>
                  {h.description && (
                    <p className="text-xs text-slate-600 mt-2 line-clamp-2">
                      {h.description}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-3 mt-3 text-xs font-medium text-navy-800">
                    <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ivory-100 border border-ivory-300">
                      <Users className="h-3.5 w-3.5 text-gold-600" />
                      {h.seatingCapacity} Guests
                    </span>
                    <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ivory-100 border border-ivory-300">
                      <Wind className="h-3.5 w-3.5 text-gold-600" />
                      {h.isAc ? 'Air Conditioned' : 'Non-AC / Open Air'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {h.facilities.map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded-md bg-ivory-50 border border-ivory-200 text-[11px] text-slate-600"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-ivory-200">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openHallCalendar(h)}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Hall Schedule ({h._count?.bookings ?? 0})
                  </Button>
                  <div className="flex gap-2">
                    {hasPermission('halls:manage') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openModal(h)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    )}
                    {hasPermission('bookings:manage') && h.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => navigate(`/bookings/new?hallId=${h.id}`)}
                      >
                        Book Hall
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add/Edit Hall Modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={editModal === 'new' ? 'Add New Marriage Hall' : 'Edit Marriage Hall'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Hall Name *"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Location *"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
            <Input
              label="Seating Capacity *"
              type="number"
              required
              value={seatingCapacity}
              onChange={(e) => setSeatingCapacity(Number(e.target.value))}
            />
            <Input
              label="Base Rental Price (₹) *"
              type="number"
              required
              value={baseRentalPrice}
              onChange={(e) => setBaseRentalPrice(Number(e.target.value))}
            />
            <Select
              label="Cooling"
              value={isAc ? 'true' : 'false'}
              onChange={(e) => setIsAc(e.target.value === 'true')}
            >
              <option value="true">AC Hall</option>
              <option value="false">Non-AC / Open-Air Lawn</option>
            </Select>
            <Select
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-navy-800">
              Hall Image (Upload or Paste URL)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-ivory-300 bg-ivory-50 hover:bg-ivory-100 text-xs font-semibold text-navy-900 cursor-pointer transition">
                <Upload className="h-4 w-4 text-gold-600" />
                {uploadingImage ? 'Uploading...' : 'Upload Image'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingImage}
                  onChange={handleImageUpload}
                />
              </label>
              <div className="flex-1 min-w-[200px]">
                <Input
                  placeholder="https://... (auto-filled on upload)"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                />
              </div>
              {imageUrl && (
                <div className="relative h-12 w-16 rounded-lg overflow-hidden border border-ivory-300 shrink-0">
                  <img
                    src={imageUrl}
                    alt="Hall preview"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="absolute top-0.5 right-0.5 h-4 w-4 rounded-full bg-navy-900/80 text-white flex items-center justify-center"
                    title="Remove image"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
          <Input
            label="Facilities (comma separated)"
            value={facilitiesText}
            onChange={(e) => setFacilitiesText(e.target.value)}
          />
          <Input
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditModal(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" disabled={saving}>
              {saving ? 'Saving...' : 'Save Hall'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Per-Hall Calendar Modal */}
      <Modal
        open={Boolean(calendarHall)}
        onClose={() => setCalendarHall(null)}
        title={calendarHall ? `${calendarHall.name} — Hall Calendar` : ''}
        subtitle="Confirmed & tentative schedule for this venue"
      >
        <div className="space-y-2.5 max-h-96 overflow-y-auto">
          {hallBookings.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No active bookings scheduled for this hall.
            </p>
          ) : (
            hallBookings.map((b) => (
              <div
                key={b.id}
                onClick={() => {
                  setCalendarHall(null);
                  navigate(`/bookings?open=${b.id}`);
                }}
                className="p-3 rounded-xl border border-ivory-300 hover:border-gold-400 cursor-pointer flex items-center justify-between text-xs"
              >
                <div>
                  <p className="font-bold text-navy-900">
                    {b.bookingNumber} · {b.customer.fullName}
                  </p>
                  <p className="text-slate-500">
                    {formatDateDisplay(b.eventDate)} · {b.slotType.replace('_', ' ')}
                  </p>
                </div>
                <StatusBadge status={b.status} />
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
