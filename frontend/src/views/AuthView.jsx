import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Activity, Lock, Mail, Eye, EyeOff, AlertCircle, Loader2, ShieldCheck, Sparkles } from 'lucide-react';

export function AuthView({ initialMode = 'login', onAuthSubmit, onDemoSubmit, isLoading = false, error = null }) {
  const [mode, setMode] = useState(initialMode); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');

  const location = useLocation();

  useEffect(() => {
    if (location.pathname === '/register') {
      setMode('register');
    } else if (location.pathname === '/login') {
      setMode('login');
    }
  }, [location.pathname]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');

    if (!email.trim() || !password.trim()) {
      setLocalError('Please fill in both email and password.');
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    if (onAuthSubmit) {
      onAuthSubmit({ email: email.trim(), password, mode });
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4 sm:p-6">
      
      <div className="theme-card w-full max-w-md p-6 sm:p-8 shadow-2xl relative">
        
        {/* Brand Icon Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)] mb-3 shadow-sm">
            <Activity className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-main)]">
            {mode === 'login' ? 'Welcome Back' : 'Create an Account'}
          </h1>
          <p className="text-xs text-[var(--text-muted)] font-mono mt-1">
            {mode === 'login' 
              ? 'Access your live API monitors & telemetry logs' 
              : 'Register to monitor up to 2 endpoints simultaneously'}
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--bg-card-subtle)] border border-[var(--border-subtle)] mb-6 text-xs font-mono">
          <Link
            to="/login"
            onClick={() => setMode('login')}
            className={`py-2 text-center rounded-lg font-semibold transition-all ${
              mode === 'login'
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] shadow-sm border border-[var(--border-subtle)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            Log In
          </Link>
          <Link
            to="/register"
            onClick={() => setMode('register')}
            className={`py-2 text-center rounded-lg font-semibold transition-all ${
              mode === 'register'
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] shadow-sm border border-[var(--border-subtle)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            Register
          </Link>
        </div>

        {/* Error Banner */}
        {(error || localError) && (
          <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-mono flex items-center gap-2.5 mb-5">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error || localError}</span>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          
          {/* Email Field */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono text-[var(--text-dim)] uppercase">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                placeholder="developer@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
                required
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--border-subtle)] focus:border-[var(--accent)] bg-[var(--bg-card-subtle)] text-[var(--text-main)] font-mono text-sm placeholder:text-[var(--text-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-glow)] transition-all"
              />
            </div>
          </div>

          {/* Password Field */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-mono text-[var(--text-dim)] uppercase">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                required
                className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-[var(--border-subtle)] focus:border-[var(--accent)] bg-[var(--bg-card-subtle)] text-[var(--text-main)] font-mono text-sm placeholder:text-[var(--text-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-glow)] transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text-main)] transition-colors focus:outline-none"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="btn-accent w-full py-2.5 text-xs font-semibold flex items-center justify-center gap-2 mt-2 shadow-md"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <span>{mode === 'login' ? 'Sign In to Dashboard' : 'Create Free Account'}</span>
            )}
          </button>

          {/* Evaluator Demo Mode Divider */}
          {onDemoSubmit && (
            <>
              <div className="relative my-3 flex items-center justify-center">
                <div className="border-t border-[var(--border-subtle)] w-full"></div>
                <span className="bg-[var(--bg-card)] px-3 text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] absolute">
                  recruiter / interviewer preview
                </span>
              </div>

              <button
                type="button"
                onClick={onDemoSubmit}
                disabled={isLoading}
                className="w-full py-2.5 px-4 rounded-lg border border-[var(--accent)]/40 hover:border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-all text-xs font-semibold flex items-center justify-center gap-2 shadow-sm font-mono cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Launch 1-Click Demo Sandbox</span>
              </button>
            </>
          )}

        </form>


        {/* Security Badge Footnote */}
        <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-center gap-2 text-[11px] text-[var(--text-dim)] font-mono">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span>Stateless JWT Bearer Auth with Bcrypt Protection</span>
        </div>

      </div>

    </div>
  );
}
