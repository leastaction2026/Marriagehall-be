import React, { useEffect, useState } from 'react';
import {
  Boxes,
  Plus,
  AlertTriangle,
  Wrench,
  History,
  Search,
  Download,
} from 'lucide-react';
import { apiFetch, buildAuthDownloadUrl } from '../lib/api';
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

interface InventoryItem {
  id: string;
  itemCode: string;
  name: string;
  category: string;
  totalQuantity: number;
  damagedQuantity: number;
  underMaintenanceQuantity: number;
  missingQuantity: number;
  minimumStockAlert: number;
  unitPrice: number;
  storageLocation?: string;
  usableTotal: number;
  allocatedForSlot: number;
  availableForSlot: number;
}

interface Movement {
  id: string;
  movementType: string;
  quantity: number;
  previousTotal: number;
  newTotal: number;
  reason?: string;
  createdAt: string;
  item: { itemCode: string; name: string };
  performedBy?: { name: string } | null;
}

const CATEGORIES = [
  'CHAIRS',
  'TABLES',
  'SOFAS',
  'DINING_TABLES',
  'FANS',
  'AC_UNITS',
  'PROJECTORS',
  'SOUND_SYSTEMS',
  'STAGE_EQUIPMENT',
  'LIGHTING_EQUIPMENT',
  'OTHER_ASSETS',
];

export function InventoryPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [lowStock, setLowStock] = useState<InventoryItem[]>([]);
  const [summary, setSummary] = useState({
    totalItems: 0,
    totalQuantity: 0,
    availableToday: 0,
    allocatedToday: 0,
    damagedQuantity: 0,
    underMaintenanceQuantity: 0,
    lowStockCount: 0,
  });
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    name: '',
    category: 'CHAIRS',
    totalQuantity: 100,
    minimumStockAlert: 20,
    unitPrice: 1200,
    storageLocation: 'Warehouse Bay A',
  });

  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjType, setAdjType] = useState('STOCK_IN');
  const [adjQty, setAdjQty] = useState(10);
  const [adjReason, setAdjReason] = useState('');

  const [movementsOpen, setMovementsOpen] = useState(false);
  const [movements, setMovements] = useState<Movement[]>([]);

  const loadInventory = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        date,
        ...(category ? { category } : {}),
        ...(search ? { search } : {}),
      });
      const res = await apiFetch<{
        items: InventoryItem[];
        lowStockAlerts: InventoryItem[];
        summary: typeof summary;
      }>(`/api/inventory?${qs}`);
      setItems(res.items);
      setLowStock(res.lowStockAlerts);
      setSummary(res.summary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, [date, category, search]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify(newForm),
      });
      toast({ title: 'Inventory item added', variant: 'success' });
      setAddOpen(false);
      loadInventory();
    } catch (err) {
      toast({ title: 'Error', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    try {
      await apiFetch(`/api/inventory/${adjustItem.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          movementType: adjType,
          quantity: Number(adjQty),
          reason: adjReason,
        }),
      });
      toast({ title: 'Stock updated', variant: 'success' });
      setAdjustItem(null);
      setAdjReason('');
      loadInventory();
    } catch (err) {
      toast({
        title: 'Adjustment blocked',
        description: (err as Error).message,
        variant: 'error',
      });
    }
  };

  const openMovements = async () => {
    setMovementsOpen(true);
    const res = await apiFetch<{ movements: Movement[] }>('/api/inventory/movements');
    setMovements(res.movements);
  };

  const handleDownloadStocks = (format: 'xlsx' | 'pdf') => {
    const qs = new URLSearchParams({
      date,
      format,
      ...(category ? { category } : {}),
      ...(search ? { search } : {}),
    });
    window.open(buildAuthDownloadUrl(`/api/inventory/export?${qs}`), '_blank');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Inventory &amp; Physical Asset Control
          </h1>
          <p className="text-sm text-slate-500">
            Track chairs, tables, AC units, sound rigs, and event allocations across overlapping dates.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => handleDownloadStocks('xlsx')}>
            <Download className="h-4 w-4" />
            Download Stocks (Excel)
          </Button>
          <Button variant="outline" onClick={() => handleDownloadStocks('pdf')}>
            <Download className="h-4 w-4" />
            PDF
          </Button>
          <Button variant="outline" onClick={openMovements}>
            <History className="h-4 w-4" />
            Movement History
          </Button>
          {hasPermission('inventory:manage') && (
            <Button variant="gold" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Asset Item
            </Button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500 font-semibold">Total Units</p>
          <p className="text-2xl font-extrabold text-navy-900 mt-1">
            {summary.totalQuantity.toLocaleString('en-IN')}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 font-semibold">Available ({date})</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">
            {summary.availableToday.toLocaleString('en-IN')}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 font-semibold">Allocated ({date})</p>
          <p className="text-2xl font-extrabold text-sky-700 mt-1">
            {summary.allocatedToday.toLocaleString('en-IN')}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 font-semibold">Damaged / Maint.</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-1">
            {summary.damagedQuantity + summary.underMaintenanceQuantity}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 font-semibold">Low Stock Alerts</p>
          <p className="text-2xl font-extrabold text-amber-600 mt-1">
            {summary.lowStockCount}
          </p>
        </Card>
      </div>

      {lowStock.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900">
            <p className="font-bold">Low Stock Alert on {date}:</p>
            <p className="mt-0.5">
              {lowStock
                .map((i) => `${i.name} (${i.availableForSlot} left)`)
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <Card className="p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search asset name or code..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-ivory-300 bg-ivory-50"
          />
        </div>
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-48 text-xs"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace(/_/g, ' ')}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Check Date:</span>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="py-1.5 text-xs"
          />
        </div>
      </Card>

      {/* Asset Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => {
            const pct =
              item.usableTotal > 0
                ? Math.round((item.availableForSlot / item.usableTotal) * 100)
                : 0;
            const isLow = item.availableForSlot <= item.minimumStockAlert;
            return (
              <Card key={item.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gold-600">
                      {item.itemCode} · {item.category.replace(/_/g, ' ')}
                    </span>
                    <h3 className="text-sm font-bold text-navy-900 mt-0.5">
                      {item.name}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {item.storageLocation || 'Main Store'} · Unit Value{' '}
                      {formatINR(item.unitPrice)}
                    </p>
                  </div>
                  {isLow && <StatusBadge status="LOW_STOCK" />}
                </div>

                {/* Visual Quantity Indicator */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600">
                      Available:{' '}
                      <strong className="text-emerald-700">
                        {item.availableForSlot}
                      </strong>
                    </span>
                    <span className="text-slate-600">
                      Booked: <strong>{item.allocatedForSlot}</strong> / Usable{' '}
                      {item.usableTotal}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-ivory-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isLow ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-ivory-200 text-[11px] text-slate-500">
                  <span>
                    Total: {item.totalQuantity} · Dmg: {item.damagedQuantity} · Maint:{' '}
                    {item.underMaintenanceQuantity}
                  </span>
                  {hasPermission('inventory:manage') && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAdjustItem(item)}
                    >
                      <Wrench className="h-3 w-3" />
                      Adjust
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Item Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Inventory Asset"
      >
        <form onSubmit={handleCreateItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Asset Name *"
              required
              value={newForm.name}
              onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
            />
            <Select
              label="Category"
              value={newForm.category}
              onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
            <Input
              label="Total Quantity *"
              type="number"
              required
              value={newForm.totalQuantity}
              onChange={(e) =>
                setNewForm({ ...newForm, totalQuantity: Number(e.target.value) })
              }
            />
            <Input
              label="Minimum Stock Alert *"
              type="number"
              required
              value={newForm.minimumStockAlert}
              onChange={(e) =>
                setNewForm({
                  ...newForm,
                  minimumStockAlert: Number(e.target.value),
                })
              }
            />
            <Input
              label="Unit Price (₹)"
              type="number"
              value={newForm.unitPrice}
              onChange={(e) =>
                setNewForm({ ...newForm, unitPrice: Number(e.target.value) })
              }
            />
            <Input
              label="Storage Location"
              value={newForm.storageLocation}
              onChange={(e) =>
                setNewForm({ ...newForm, storageLocation: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold">
              Save Asset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={adjustItem ? `Adjust Stock: ${adjustItem.name}` : ''}
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <Select
            label="Adjustment Action"
            value={adjType}
            onChange={(e) => setAdjType(e.target.value)}
          >
            <option value="STOCK_IN">Add New Stock (Purchase)</option>
            <option value="STOCK_OUT">Remove Stock (Write-off)</option>
            <option value="DAMAGED">Mark Damaged</option>
            <option value="MAINTENANCE">Send to Maintenance</option>
            <option value="RESTORED">Restore from Damaged/Maintenance</option>
            <option value="MISSING">Mark Missing</option>
          </Select>
          <Input
            label="Quantity *"
            type="number"
            min={1}
            required
            value={adjQty}
            onChange={(e) => setAdjQty(Number(e.target.value))}
          />
          <Input
            label="Reason / Audit Note *"
            required
            placeholder="e.g., Post-wedding inspection"
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjustItem(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Apply Adjustment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Movement History Modal */}
      <Modal
        open={movementsOpen}
        onClose={() => setMovementsOpen(false)}
        title="Inventory Movement Audit Trail"
        maxWidth="max-w-3xl"
      >
        <div className="divide-y divide-ivory-200 max-h-96 overflow-y-auto">
          {movements.map((m) => (
            <div key={m.id} className="py-2.5 flex justify-between text-xs gap-4">
              <div>
                <p className="font-bold text-navy-900">
                  {m.item.name} ({m.movementType})
                </p>
                <p className="text-slate-500">{m.reason}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold text-navy-900">Qty: {m.quantity}</p>
                <p className="text-[11px] text-slate-400">
                  {new Date(m.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
