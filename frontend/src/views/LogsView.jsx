import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LogAccordionRow } from '../components/LogAccordionRow';
import { apiClient } from '../api/client';
import { ArrowLeft, RefreshCw, Globe, AlertCircle, Clock, CheckCircle2, XCircle, ShieldAlert } from 'lucide-react';

export function LogsView({ monitors = [] }) {
  const { id } = useParams();
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');

  // Find the specific monitor details from the monitors array
  const monitor = monitors.find((m) => String(m.url_id) === String(id));

  const fetchLogs = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiClient(`/urls/${id}/logs`);
      // Backend returns { url_id, logs: [...] }
      const logsArray = Array.isArray(data) ? data : (data.logs || []);
      setLogs(logsArray);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [id]);

  const safeLogs = Array.isArray(logs) ? logs : [];

  const filteredLogs = safeLogs.filter(log => {
    const isSuccess = log.is_healthy ?? log.is_success;
    if (filter === 'success') return isSuccess === true;
    if (filter === 'failed') return isSuccess === false;
    return true;
  });

  const successCount = safeLogs.filter(l => (l.is_healthy ?? l.is_success) === true).length;
  const failureCount = safeLogs.filter(l => (l.is_healthy ?? l.is_success) === false).length;
  
  // Calculate average latency
  const validLatencies = safeLogs
    .map(l => l.latency_in_ms ?? l.response_time_ms)
    .filter(val => typeof val === 'number' && val >= 0);

  const avgLatency = validLatencies.length > 0 
    ? Math.round(validLatencies.reduce((acc, l) => acc + l, 0) / validLatencies.length)
    : null;


  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      
      {/* Back Link */}
      <div>
        <Link 
          to="/" 
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      {/* Header Banner */}
      <div className="theme-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        
        <div className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-[var(--bg-card-subtle)] text-[var(--text-muted)] border border-[var(--border-subtle)] font-medium">
              Monitor #{id}
            </span>
            {monitor && (
              <span className={`text-xs font-mono px-2 py-0.5 rounded-full border ${
                !monitor.paused 
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' 
                  : 'bg-slate-500/10 text-slate-400 border-slate-500/30'
              }`}>
                {!monitor.paused ? 'ACTIVE' : 'PAUSED'}
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-mono font-bold text-[var(--text-main)] truncate flex items-center gap-2">
            <Globe className="w-5 h-5 text-[var(--accent)] flex-shrink-0" />
            <span>{monitor?.original_url || monitor?.url || `Target Endpoint #${id}`}</span>
          </h1>


          <p className="text-xs text-[var(--text-muted)] font-mono">
            Historical ping logs & telemetry diagnostics
          </p>
        </div>

        {/* Action / Refresh Button */}
        <div className="flex items-center gap-3">
            <button
              onClick={fetchLogs}
              disabled={isLoading}
              type="button"
              className="btn-secondary px-4 py-2 text-xs flex items-center gap-2 flex-shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Logs</span>
            </button>
        </div>

      </div>

      {/* Telemetry Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="theme-card p-4 flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Total Checks</span>
          <span className="text-xl font-bold font-mono text-[var(--text-main)] mt-1">{logs.length}</span>
        </div>
        <div className="theme-card p-4 flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Healthy Checks</span>
          <span className="text-xl font-bold font-mono text-emerald-500 mt-1">{successCount}</span>
        </div>
        <div className="theme-card p-4 flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Failures / 5xx</span>
          <span className="text-xl font-bold font-mono text-rose-500 mt-1">{failureCount}</span>
        </div>
        <div className="theme-card p-4 flex flex-col">
          <span className="text-[11px] font-mono text-[var(--text-dim)] uppercase">Avg Latency</span>
          <span className="text-xl font-bold font-mono text-[var(--accent)] mt-1">
            {avgLatency !== null ? `${avgLatency} ms` : '—'}
          </span>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-mono flex items-center gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Tabs & Logs Container */}
      <div className="theme-card overflow-hidden">
        
        {/* Controls Header */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-card-subtle)]/40">
          
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                filter === 'all' 
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold' 
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              All ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('success')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                filter === 'success' 
                  ? 'bg-emerald-500 text-white font-bold' 
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              Healthy ({successCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('failed')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                filter === 'failed' 
                  ? 'bg-rose-500 text-white font-bold' 
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              Failures ({failureCount})
            </button>
          </div>

          <span className="text-[11px] text-[var(--text-dim)] font-mono">
            Click any row to inspect error payload & UUID
          </span>

        </div>

        {/* Logs Feed */}
        {isLoading && logs.length === 0 ? (
          <div className="p-12 text-center text-xs font-mono text-[var(--text-dim)] animate-pulse">
            Loading telemetry logs...
          </div>
        ) : filteredLogs.length > 0 ? (
          <div>
            {filteredLogs.map((log) => (
              <LogAccordionRow key={log.check_id} log={log} />
            ))}
          </div>
        ) : (
          <div className="p-12 text-center flex flex-col items-center justify-center gap-2">
            <Clock className="w-8 h-8 text-[var(--text-dim)]" />
            <p className="text-sm font-bold text-[var(--text-main)]">No Check Logs Found</p>
            <p className="text-xs text-[var(--text-muted)] font-mono">
              {filter === 'all' 
                ? 'The background worker has not run a scheduled check for this URL yet.' 
                : `No logs match the current filter "${filter}".`}
            </p>
          </div>
        )}

      </div>

    </div>
  );
}
