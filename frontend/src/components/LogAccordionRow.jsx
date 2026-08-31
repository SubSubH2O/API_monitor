import React, { useState } from 'react';
import { ChevronDown, ChevronUp, AlertCircle, CheckCircle2, Terminal, Clock, Hash } from 'lucide-react';

export function LogAccordionRow({ log }) {
  const [isOpen, setIsOpen] = useState(false);
  const { 
    check_id, 
    http_status, 
    status_code, 
    latency_in_ms, 
    response_time_ms, 
    checked_at, 
    is_healthy, 
    is_success, 
    response_message, 
    error_message 
  } = log;

  const statusCode = http_status ?? status_code;
  const latency = latency_in_ms ?? response_time_ms;
  const isHealthy = is_healthy !== undefined ? is_healthy : (is_success ?? true);
  const errorMessage = response_message ?? error_message;

  // Format date helper
  const formatDate = (isoString) => {
    if (!isoString) return '—';
    const date = new Date(isoString);
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  // Status code tag color
  const getStatusCodeStyle = (code) => {
    if (!code) return 'bg-slate-500/10 text-slate-400 border-slate-500/30';
    if (code >= 200 && code < 300) return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30';
    if (code >= 400 && code < 500) return 'bg-amber-500/10 text-amber-500 border-amber-500/30';
    return 'bg-rose-500/10 text-rose-500 border-rose-500/30';
  };

  return (
    <div className="border-b border-[var(--border-subtle)] last:border-b-0 transition-colors">
      
      {/* Clickable Header Row */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[var(--bg-card-subtle)] transition-colors focus:outline-none"
      >
        <div className="flex items-center gap-3 sm:gap-6 min-w-0">
          
          {/* Status Code Badge */}
          <div className={`px-2.5 py-1 rounded font-mono text-xs font-bold border ${getStatusCodeStyle(statusCode)} flex items-center gap-1.5 flex-shrink-0`}>
            {isHealthy ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
            )}
            <span>{statusCode ? `HTTP ${statusCode}` : 'TIMEOUT'}</span>
          </div>

          {/* Timestamp */}
          <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--text-main)] truncate">
            <Clock className="w-3.5 h-3.5 text-[var(--text-dim)] flex-shrink-0" />
            <span>{formatDate(checked_at)}</span>
          </div>

        </div>

        {/* Right side: Latency & Chevron */}
        <div className="flex items-center gap-4 flex-shrink-0">
          
          <span className="text-xs font-mono font-semibold text-[var(--text-muted)]">
            {latency !== null && latency !== undefined ? `${latency} ms` : '—'}
          </span>

          <div className="p-1 rounded text-[var(--text-dim)]">
            {isOpen ? (
              <ChevronUp className="w-4 h-4 text-[var(--accent)]" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>

        </div>

      </button>

      {/* Expandable Accordion Body */}
      {isOpen && (
        <div className="px-4 py-4 bg-[var(--bg-card-subtle)]/70 border-t border-[var(--border-subtle)] font-mono text-xs animate-in slide-in-from-top-1 duration-150">
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3 text-[var(--text-muted)]">
            
            <div className="flex items-center gap-2">
              <Hash className="w-3.5 h-3.5 text-[var(--text-dim)]" />
              <span>Check ID: <code className="text-[var(--text-main)]">{check_id}</code></span>
            </div>

            <div className="flex items-center gap-2">
              <span>Status:</span>
              <span className={`font-semibold ${isHealthy ? 'text-emerald-500' : 'text-rose-500'}`}>
                {isHealthy ? 'HEALTHY / OPERATIONAL' : 'UNHEALTHY / SERVICE FAILURE'}
              </span>
            </div>

          </div>

          {/* Response Payload / Error Snippet */}
          {errorMessage ? (
            <div className="mt-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-dim)]">
                <span className="flex items-center gap-1 text-rose-400 font-semibold">
                  <Terminal className="w-3.5 h-3.5" />
                  Recorded Error Payload (Truncated to 1,000 chars)
                </span>
                <span className="text-[10px]">Worker 2x Retry Executed</span>
              </div>

              <pre className="p-3 rounded-lg bg-black/80 border border-rose-500/20 text-rose-300 font-mono text-xs overflow-x-auto whitespace-pre-wrap break-all leading-relaxed shadow-inner">
                {errorMessage}
              </pre>
            </div>
          ) : (
            <div className="p-2.5 rounded bg-emerald-500/5 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>Target responded with standard 2xx status. Zero errors recorded.</span>
            </div>
          )}


        </div>
      )}

    </div>
  );
}
