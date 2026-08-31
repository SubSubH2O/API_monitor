import React from 'react';

export function StatCard({ label, value, subtext, icon: Icon, color = 'accent' }) {
  const colorStyles = {
    accent: 'text-[var(--accent)] bg-[var(--accent-subtle)] border-[var(--accent)]/30',
    green: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/30',
    rose: 'text-rose-500 bg-rose-500/10 border-rose-500/30',
    amber: 'text-amber-500 bg-amber-500/10 border-amber-500/30',
    neutral: 'text-[var(--text-muted)] bg-[var(--bg-card-subtle)] border-[var(--border-subtle)]'
  };

  return (
    <div className="theme-card p-4 sm:p-5 flex items-start justify-between">
      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase font-mono tracking-wider text-[var(--text-dim)]">
          {label}
        </span>
        <span className="text-2xl sm:text-3xl font-bold font-mono tracking-tight text-[var(--text-main)]">
          {value}
        </span>
        {subtext && (
          <span className="text-xs text-[var(--text-muted)] font-mono mt-0.5">
            {subtext}
          </span>
        )}
      </div>

      {Icon && (
        <div className={`p-2.5 rounded-xl border ${colorStyles[color] || colorStyles.accent} shadow-sm`}>
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}
