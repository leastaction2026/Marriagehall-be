import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crown, Lock, Mail, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { Button, Input } from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';

interface DemoAccount {
  name: string;
  email: string;
  roleCode: string;
  roleName: string;
}

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('admin@utsavgrand.in');
  const [password, setPassword] = useState('Admin@123');
  const [submitting, setSubmitting] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (user) navigate('/');
  }, [user, navigate]);

  useEffect(() => {
    apiFetch<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      toast({
        title: 'Welcome back',
        description: 'Signed in to BTM Mahal A/c CRM',
        variant: 'success',
      });
      navigate('/');
    } catch (err) {
      toast({
        title: 'Sign-in failed',
        description: (err as Error).message,
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-ivory-100">
      {/* Left Luxury Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-navy-900 text-white relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold-500/10 blur-3xl" />
        <div className="absolute -left-24 -bottom-24 h-96 w-96 rounded-full bg-gold-500/10 blur-3xl" />

        <div className="flex items-center gap-3 relative z-10">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-gold-400 to-gold-600 flex items-center justify-center text-navy-950 shadow-md">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">BTM Mahal A/c</p>
            <p className="text-xs uppercase tracking-widest text-gold-400 font-semibold">
              Enterprise Marriage Hall CRM
            </p>
          </div>
        </div>

        <div className="space-y-6 relative z-10 max-w-lg">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold-500/15 border border-gold-500/30 text-gold-400 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4" />
            Zero Double-Booking Guarantee
          </span>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Orchestrate Grand Celebrations with Precision.
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            Manage multi-hall slot reservations, automated GST billing & WhatsApp receipts, live inventory allocations across concurrent events, and complete P&amp;L analytics from one unified command center.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10">
            <div>
              <p className="text-2xl font-bold text-gold-400">100%</p>
              <p className="text-xs text-slate-400">Atomic Slot Locks</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-gold-400">A4 + 80mm</p>
              <p className="text-xs text-slate-400">Instant PDF Receipts</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-gold-400">5 Roles</p>
              <p className="text-xs text-slate-400">Granular RBAC</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 relative z-10">
          © 2026 BTM Mahal A/c · No 24, 1st West Cross Road, Gandhi Nagar (West), Vellore - 632006
        </p>
      </div>

      {/* Right Login Card */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="bg-white rounded-3xl border border-ivory-300 shadow-elevated p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-navy-900">Staff Sign In</h2>
              <p className="text-sm text-slate-500 mt-1">
                Access your venue dashboard, calendar, and billing workspace.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="relative">
                <Input
                  label="Work Email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-10"
                />
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-[34px]" />
              </div>

              <div className="relative">
                <Input
                  label="Password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10"
                />
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-[34px]" />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full mt-2"
                disabled={submitting}
              >
                {submitting ? 'Signing in...' : 'Sign In to Dashboard'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            {demoAccounts.length > 0 && (
              <div className="mt-6 pt-6 border-t border-ivory-200">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Quick Demo Accounts (Password: Admin@123)
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {demoAccounts.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword('Admin@123');
                      }}
                      className={`text-left px-3.5 py-2.5 rounded-xl border text-xs transition flex items-center justify-between ${
                        email === acc.email
                          ? 'border-gold-500 bg-gold-50'
                          : 'border-ivory-300 hover:bg-ivory-50'
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-navy-900">{acc.name}</p>
                        <p className="text-slate-500">{acc.email}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-navy-900 text-gold-400 text-[10px] font-semibold">
                        {acc.roleName}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
