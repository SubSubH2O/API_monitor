import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Play, Pause, Trash2, ArrowRight, Clock, Activity, AlertTriangle, CheckCircle2, Bell } from 'lucide-react';

export function MonitorCard({ 
  monitor, 
  onTogglePause, 
  onDelete, 
  isToggling = false, 
  isDeleting = false 
}) {
  const { 
    url_id, 
    original_url, 
    url, 
    paused, 
    last_status_code, 
    last_latency_ms, 
    last_checked_at, 
    last_is_success,
    uptime_percentage_24h 
  } = monitor;
  const targetUrl = original_url || url;
  const isPaused = paused === true;
  // Determine status style
  let statusBadge = {
    label: 'ACTIVE',
    color: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30',
    dot: 'bg-emerald-500',
    icon: CheckCircle2
  };
  if (isPaused) {
    statusBadge = {
      label: 'PAUSED',
      color: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
      dot: 'bg-slate-500',
      icon: Pause
    };
  } else if (last_is_success === false) {
    statusBadge = {
      label: 'DOWN',
      color: 'bg-rose-500/10 text-rose-500 border-rose-500/30',
      dot: 'bg-rose-500',
      icon: AlertTriangle
    };
  }

  // Format latency tag
  const getLatencyColor = (ms) => {
    if (!ms) return 'text-[var(--text-dim)]';
    if (ms < 200) return 'text-emerald-500';
    if (ms < 800) return 'text-amber-500';
    return 'text-rose-500';
  };

  // Format date helper
  const formatTime = (isoString) => {
    if (!isoString) return 'Not checked yet';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="theme-card p-5 sm:p-6 flex flex-col justify-between gap-5 relative overflow-hidden group">
      
      {/* Top Header: URL & Status */}
      <div className="flex items-start justify-between gap-3">
        
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-[var(--bg-card-subtle)] text-[var(--text-muted)] border border-[var(--border-subtle)] font-medium">
              ID #{url_id}
            </span>
            <div className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-mono font-semibold ${statusBadge.color}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot} ${!isPaused ? 'animate-pulse' : ''}`} />
              {statusBadge.label}
            </div>
            {monitor.webhook_url && (
              <span 
                className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/30 flex items-center gap-1 font-semibold"
                title={`Webhook: ${monitor.webhook_url}`}
              >
                <Bell className="w-3 h-3" />
                <span>WEBHOOK</span>
              </span>
            )}
          </div>

          <a 
            href={targetUrl} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-base sm:text-lg font-mono font-semibold text-[var(--text-main)] hover:text-[var(--accent)] transition-colors truncate flex items-center gap-1.5 mt-1"
            title={targetUrl}
          >
            {targetUrl}
            <ExternalLink className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity flex-shrink-0" />
          </a>
        </div>

        {/* Action Button: View Logs */}
        <Link
          to={`/monitors/${url_id}/logs`}
          className="btn-secondary px-3 py-2 text-xs flex items-center gap-1.5 flex-shrink-0 group/link"
          title="Inspect Telemetry Logs"
        >
          <span>Logs</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover/link:translate-x-0.5 transition-transform" />
        </Link>

      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--border-subtle)]">
        
        {/* Status Code */}
        <div className="flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Last Code</span>
          <span className="text-sm font-mono font-bold text-[var(--text-main)] mt-0.5">
            {last_status_code ? (
              <span className={last_status_code >= 200 && last_status_code < 300 ? 'text-emerald-500' : 'text-rose-500'}>
                HTTP {last_status_code}
              </span>
            ) : (
              <span className="text-[var(--text-dim)] font-normal">Pending</span>
            )}
          </span>
        </div>

        {/* Response Latency */}
        <div className="flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Latency</span>
          <span className={`text-sm font-mono font-bold mt-0.5 ${getLatencyColor(last_latency_ms)}`}>
            {last_latency_ms ? `${last_latency_ms} ms` : <span className="text-[var(--text-dim)] font-normal">—</span>}
          </span>
        </div>

        {/* 24h Uptime */}
        <div className="flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Uptime (24h)</span>
          <span className="text-sm font-mono font-bold mt-0.5">
            {uptime_percentage_24h !== null && uptime_percentage_24h !== undefined ? (
              <span className={Number(uptime_percentage_24h) >= 99 ? 'text-emerald-500' : Number(uptime_percentage_24h) >= 90 ? 'text-amber-500' : 'text-rose-500'}>
                {uptime_percentage_24h}%
              </span>
            ) : (
              <span className="text-[var(--text-dim)] font-normal">—</span>
            )}
          </span>
        </div>

        {/* Last Checked */}
        <div className="flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Last Checked</span>
          <span className="text-xs font-mono text-[var(--text-muted)] mt-1 flex items-center gap-1 truncate">
            <Clock className="w-3 h-3 text-[var(--text-dim)] flex-shrink-0" />
            {formatTime(last_checked_at)}
          </span>
        </div>

      </div>

      {/* Footer Controls: Pause/Resume + Delete */}
      <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] text-xs">
        
        {/* Toggle Pause/Resume */}
        <button
          onClick={() => onTogglePause && onTogglePause(url_id, isPaused)}
          disabled={isToggling}
          type="button"
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-mono transition-all ${
            !isPaused 
              ? 'border-amber-500/20 text-amber-500 hover:bg-amber-500/10' 
              : 'border-emerald-500/20 text-emerald-500 hover:bg-emerald-500/10'
          }`}
        >
          {!isPaused ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Checks</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>Resume Checks</span>
            </>
          )}
        </button>

        {/* Delete Trigger */}
        <button
          onClick={() => onDelete && onDelete(url_id)}
          disabled={isDeleting}
          type="button"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 font-mono transition-colors"
          title="Delete Monitor & Logs"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>

      </div>

    </div>
  );
}
