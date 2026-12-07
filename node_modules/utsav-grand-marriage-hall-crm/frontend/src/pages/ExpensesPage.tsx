import React, { useEffect, useState } from 'react';
import { Wallet, Plus, Trash2, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateDisplay, formatINR } from '../lib/format';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
} from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../contexts/AuthContext';

interface ExpenseRow {
  id: string;
  expenseCode: string;
  category: string;
  description: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  vendorName: string;
  notes?: string;
}

const EXPENSE_CATEGORIES = [
  'ELECTRICITY',
  'STAFF_SALARY',
  'MAINTENANCE',
  'CLEANING',
  'REPAIRS',
  'WATER',
  'OTHER',
];

export function ExpensesPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [summary, setSummary] = useState<{
    totalExpenses: number;
    count: number;
    byCategory: Array<{ category: string; total: number }>;
  }>({ totalExpenses: 0, count: 0, byCategory: [] });
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    category: 'MAINTENANCE',
    description: '',
    amount: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'UPI',
    vendorName: '',
    notes: '',
  });

  const loadExpenses = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        ...(category ? { category } : {}),
        ...(search ? { search } : {}),
      });
      const res = await apiFetch<{
        expenses: ExpenseRow[];
        summary: typeof summary;
      }>(`/api/expenses?${qs}`);
      setExpenses(res.expenses);
      setSummary(res.summary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses();
  }, [category, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      toast({ title: 'Expense recorded', variant: 'success' });
      setModalOpen(false);
      setForm({
        category: 'MAINTENANCE',
        description: '',
        amount: '',
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMethod: 'UPI',
        vendorName: '',
        notes: '',
      });
      loadExpenses();
    } catch (err) {
      toast({ title: 'Error', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    await apiFetch(`/api/expenses/${deleteId}`, { method: 'DELETE' });
    toast({ title: 'Expense deleted', variant: 'success' });
    setDeleteId(null);
    loadExpenses();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900">
            Expense Management
          </h1>
          <p className="text-sm text-slate-500">
            Track electricity, payroll, AC maintenance, cleaning, repairs, and vendor payouts.
          </p>
        </div>
        {hasPermission('expenses:manage') && (
          <Button variant="gold" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Record Expense
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 bg-navy-900 text-white">
          <p className="text-xs text-gold-400 font-semibold uppercase">
            Total Recorded Expenses
          </p>
          <p className="text-2xl font-extrabold mt-1">
            {formatINR(summary.totalExpenses)}
          </p>
          <p className="text-xs text-slate-300 mt-1">{summary.count} vouchers</p>
        </Card>
        {summary.byCategory.slice(0, 3).map((c) => (
          <Card key={c.category} className="p-4">
            <p className="text-xs text-slate-500 font-semibold uppercase">
              {c.category.replace(/_/g, ' ')}
            </p>
            <p className="text-xl font-extrabold text-navy-900 mt-1">
              {formatINR(c.total)}
            </p>
          </Card>
        ))}
      </div>

      <Card className="p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor, description, code..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-ivory-300 bg-ivory-50"
          />
        </div>
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-48 text-xs"
        >
          <option value="">All Categories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace(/_/g, ' ')}
            </option>
          ))}
        </Select>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : expenses.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6" />}
            title="No expenses found"
            description="Record operating expenses to track net profit accurately."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-ivory-100 border-b border-ivory-300 font-bold uppercase text-navy-900">
                <tr>
                  <th className="px-4 py-3">Expense ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Vendor &amp; Description</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {expenses.map((e) => (
                  <tr key={e.id} className="hover:bg-ivory-50">
                    <td className="px-4 py-3 font-bold text-navy-900">
                      {e.expenseCode}
                    </td>
                    <td className="px-4 py-3">
                      {formatDateDisplay(e.paymentDate)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-navy-800">
                      {e.category.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">{e.vendorName}</p>
                      <p className="text-slate-500">{e.description}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {e.paymentMethod.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-rose-700">
                      {formatINR(e.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {hasPermission('expenses:manage') && (
                        <button
                          onClick={() => setDeleteId(e.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Business Expense"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Category *"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
            <Input
              label="Amount (₹) *"
              type="number"
              step="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
            <Input
              label="Payment Date *"
              type="date"
              required
              value={form.paymentDate}
              onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
            />
            <Select
              label="Payment Method"
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
            >
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CARD">Card</option>
              <option value="CHEQUE">Cheque</option>
            </Select>
          </div>
          <Input
            label="Vendor / Payee Name *"
            required
            value={form.vendorName}
            onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
          />
          <Input
            label="Description *"
            required
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <Input
            label="Notes"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold">
              Save Expense
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="Delete Expense Entry?"
        description="This will remove the expense voucher from financial summaries."
        confirmLabel="Delete"
        danger
      />
    </div>
  );
}
