import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ThemeToggle } from './ThemeToggle';
import { Activity, LogOut, ShieldCheck, User } from 'lucide-react';

export function Navbar({ user, monitorCount = 0, maxMonitors = 2, onLogout }) {
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[var(--border-subtle)] bg-[var(--bg-page)]/80 backdrop-blur-md transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        
        {/* Brand / Logo */}
        <Link to="/" className="flex items-center gap-3 group focus:outline-none">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-subtle)] border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)] group-hover:scale-105 transition-transform shadow-sm">
            <Activity className="w-5 h-5" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold tracking-tight text-base text-[var(--text-main)] flex items-center gap-1.5">
              PULSE <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--accent-subtle)] text-[var(--accent)] font-semibold border border-[var(--accent)]/20">API Telemetry</span>
            </span>
            <span className="text-[11px] text-[var(--text-dim)] font-mono">Uptime & Latency Monitor</span>
          </div>
        </Link>

        {/* Right Actions */}
        <div className="flex items-center gap-3 sm:gap-4">
          
          {/* Monitor Slot Meter (When Logged In) */}
          {user && (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-subtle)] text-xs font-mono">
              <span className="text-[var(--text-muted)]">Slots:</span>
              <div className="flex items-center gap-1">
                <span className="font-bold text-[var(--text-main)]">{monitorCount}</span>
                <span className="text-[var(--text-dim)]">/</span>
                <span className="text-[var(--text-dim)]">{maxMonitors}</span>
              </div>
              <div className="w-12 h-1.5 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                <div 
                  className={`h-full transition-all duration-300 ${monitorCount >= maxMonitors ? 'bg-rose-500' : 'bg-[var(--accent)]'}`}
                  style={{ width: `${(monitorCount / maxMonitors) * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* Theme Toggle Button */}
          <ThemeToggle />

          {/* User Profile & Logout */}
          {user ? (
            <div className="flex items-center gap-2 pl-2 border-l border-[var(--border-subtle)]">
              <div className="hidden md:flex items-center gap-1.5 text-xs text-[var(--text-muted)] font-mono px-2 py-1 rounded bg-[var(--bg-card-subtle)]">
                <User className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span className="max-w-[120px] truncate">{user.email}</span>
              </div>

              <button
                onClick={onLogout}
                type="button"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all focus:outline-none"
                title="Log out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card-subtle)] transition-colors"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="btn-accent px-3 py-1.5 text-xs"
              >
                Register
              </Link>
            </div>
          )}

        </div>

      </div>
    </header>
  );
}
