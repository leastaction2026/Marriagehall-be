import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Button, Input } from '../components/ui/Primitives';
import { useToast } from '../components/ui/Toast';
import btmMahalImg from '../assets/btm-mahal.jpg';

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) navigate('/');
  }, [user, navigate]);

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
    <div className="min-h-screen lg:h-screen lg:overflow-hidden grid lg:grid-cols-2 bg-ivory-100">
      {/* Left Image Panel */}
      <div className="hidden lg:block relative h-full overflow-hidden bg-navy-900">
        <img
          src={btmMahalImg}
          alt="BTM Mahal A/c"
          className="h-full w-full object-cover"
        />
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
                  placeholder="Enter your email"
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
                  placeholder="Enter your password"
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
          </div>
        </div>
      </div>
    </div>
  );
}
