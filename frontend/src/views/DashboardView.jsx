import React, { useState } from 'react';
import { StatCard } from '../components/StatCard';
import { MonitorCard } from '../components/MonitorCard';
import { AddMonitorModal } from '../components/AddMonitorModal';
import { Activity, Plus, ShieldCheck, Server, AlertCircle, RefreshCw, Cpu } from 'lucide-react';

export function DashboardView({
  monitors = [],
  isLoading = false,
  error = null,
  onRefresh,
  onAddMonitor,
  onTogglePause,
  onDeleteMonitor,
  isAdding = false,
  addError = null
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const maxMonitors = 2;
  const currentCount = monitors.length;
  const activeCount = monitors.filter(m => !m.paused).length;
  const healthyCount = monitors.filter(m => !m.paused && m.last_is_success !== false).length;




  const handleOpenModal = () => setIsModalOpen(true);
  const handleCloseModal = () => setIsModalOpen(false);

  const handleModalSubmit = async (url) => {
    if (onAddMonitor) {
      const success = await onAddMonitor(url);
      if (success) {
        setIsModalOpen(false);
      }
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-8">
      
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-main)]">
            Telemetry Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] font-mono mt-1 flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Active Ping Engine: Fixed 5-Minute Polling Cycle
          </p>
        </div>

        <div className="flex items-center gap-3">
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              type="button"
              className="btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5"
              title="Refresh telemetry"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}

          <button
            onClick={handleOpenModal}
            type="button"
            className="btn-accent px-4 py-2 text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Monitor</span>
          </button>
        </div>

      </div>

      {/* Stats Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Monitor Slots"
          value={`${currentCount} / ${maxMonitors}`}
          subtext={`${maxMonitors - currentCount} slots remaining`}
          icon={Server}
          color={currentCount >= maxMonitors ? 'amber' : 'accent'}
        />
        <StatCard
          label="Active Engines"
          value={activeCount}
          subtext={`${monitors.length - activeCount} paused`}
          icon={Activity}
          color="accent"
        />
        <StatCard
          label="System Health"
          value={activeCount === 0 ? 'Idle' : healthyCount === activeCount ? '100%' : `${Math.round((healthyCount / activeCount) * 100)}%`}
          subtext={activeCount === 0 ? 'No active monitors' : healthyCount === activeCount ? 'All targets responsive' : 'Failures detected'}
          icon={ShieldCheck}
          color={healthyCount === activeCount && activeCount > 0 ? 'green' : activeCount === 0 ? 'neutral' : 'rose'}
        />
      </div>

      {/* Global Error Banner */}
      {error && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-mono flex items-center gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Monitors List Section */}
      <div className="flex flex-col gap-4">
        
        <div className="flex items-center justify-between">
          <h2 className="text-sm uppercase font-mono tracking-wider text-[var(--text-dim)] font-semibold">
            Monitored Target Endpoints ({monitors.length})
          </h2>
          <span className="text-xs text-[var(--text-muted)] font-mono">
            Slot Cap: Max 2 URLs / User
          </span>
        </div>

        {isLoading && monitors.length === 0 ? (
          /* Loading Skeletons */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="theme-card p-6 h-48 animate-pulse bg-[var(--bg-card-subtle)]" />
            <div className="theme-card p-6 h-48 animate-pulse bg-[var(--bg-card-subtle)]" />
          </div>
        ) : monitors.length > 0 ? (
          /* Monitor Cards Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {monitors.map((monitor) => (
              <MonitorCard
                key={monitor.url_id}
                monitor={monitor}
                onTogglePause={onTogglePause}
                onDelete={onDeleteMonitor}
              />
            ))}
          </div>
        ) : (
          /* Empty State */
          <div className="theme-card p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)] shadow-sm">
              <Cpu className="w-7 h-7" />
            </div>
            
            <div className="max-w-md">
              <h3 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
                No Active URL Monitors Configured
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] font-mono mt-1">
                Register your first endpoint to start tracking HTTP response codes, latency spikes, and 5xx timeout retries.
              </p>
            </div>

            <button
              onClick={handleOpenModal}
              type="button"
              className="btn-accent px-5 py-2.5 text-xs font-semibold flex items-center gap-2 mt-2"
            >
              <Plus className="w-4 h-4" />
              <span>Register First Target URL</span>
            </button>
          </div>
        )}

      </div>

      {/* Add Monitor Modal */}
      <AddMonitorModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSubmit={handleModalSubmit}
        currentCount={currentCount}
        maxMonitors={maxMonitors}
        isLoading={isAdding}
        error={addError}
      />

    </div>
  );
}
