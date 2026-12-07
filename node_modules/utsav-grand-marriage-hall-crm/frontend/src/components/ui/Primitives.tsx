import React from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/format';

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'bg-white rounded-2xl border border-ivory-300/80 shadow-card',
        className
      )}
    >
      {children}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'gold' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants = {
    primary: 'bg-navy-900 text-white hover:bg-navy-800 shadow-sm',
    gold: 'bg-gold-500 text-white hover:bg-gold-600 shadow-sm',
    secondary: 'bg-ivory-200 text-navy-900 hover:bg-ivory-300',
    outline:
      'border border-ivory-300 bg-white text-navy-900 hover:bg-ivory-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm',
    ghost: 'text-slate-600 hover:bg-ivory-200/70 hover:text-navy-900',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs rounded-lg',
    md: 'px-4 py-2 text-sm rounded-xl',
    lg: 'px-5 py-2.5 text-sm rounded-xl',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    COMPLETED: 'bg-sky-50 text-sky-700 border-sky-200',
    TENTATIVE: 'bg-amber-50 text-amber-700 border-amber-200',
    ENQUIRY: 'bg-slate-100 text-slate-700 border-slate-200',
    CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
    AVAILABLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    BLOCKED: 'bg-rose-50 text-rose-700 border-rose-200',
    INACTIVE: 'bg-slate-100 text-slate-500 border-slate-200',
    ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PAYMENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    REFUND: 'bg-rose-50 text-rose-700 border-rose-200',
    LOW_STOCK: 'bg-amber-50 text-amber-700 border-amber-200',
  };
  const label = status.replace(/_/g, ' ');
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tracking-wide',
        styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      )}
    >
      {label}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse rounded-xl bg-ivory-200/90', className)}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="h-14 w-14 rounded-2xl bg-ivory-200/80 text-gold-600 flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-navy-900">{title}</h3>
      <p className="text-sm text-slate-500 max-w-md mt-1">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/60 backdrop-blur-sm">
      <div
        className={cn(
          'bg-white rounded-2xl border border-ivory-300 shadow-elevated w-full max-h-[90vh] flex flex-col overflow-hidden',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between px-6 py-4 border-b border-ivory-200 bg-ivory-50">
          <div>
            <h3 className="text-lg font-bold text-navy-900">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-navy-900 hover:bg-ivory-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  children?: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-navy-950/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl border border-ivory-300 shadow-elevated max-w-md w-full p-6">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'h-10 w-10 rounded-xl flex items-center justify-center shrink-0',
              danger ? 'bg-rose-50 text-rose-600' : 'bg-gold-50 text-gold-600'
            )}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-navy-900">{title}</h4>
            <p className="text-sm text-slate-600 mt-1">{description}</p>
          </div>
        </div>
        {children && <div className="mt-4">{children}</div>}
        <div className="flex justify-end gap-2.5 mt-6">
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Input({
  label,
  error,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <div className="space-y-1">
      {label && (
        <label className="block text-xs font-semibold text-navy-800">
          {label}
        </label>
      )}
      <input
        className={cn(
          'w-full rounded-xl border border-ivory-300 bg-white px-3.5 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20',
          className
        )}
        {...props}
      />
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function Select({
  label,
  children,
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
}) {
  return (
    <div className="space-y-1">
      {label && (
        <label className="block text-xs font-semibold text-navy-800">
          {label}
        </label>
      )}
      <select
        className={cn(
          'w-full rounded-xl border border-ivory-300 bg-white px-3.5 py-2 text-sm text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20',
          className
        )}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}
