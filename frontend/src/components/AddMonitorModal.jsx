import React, { useState } from 'react';
import { Plus, X, Globe, ShieldAlert, AlertCircle, Loader2, Bell } from 'lucide-react';

export function AddMonitorModal({ 
  isOpen, 
  onClose, 
  onSubmit, 
  currentCount = 0, 
  maxMonitors = 2,
  isLoading = false,
  error = null 
}) {
  const [urlInput, setUrlInput] = useState('');
  const [webhookInput, setWebhookInput] = useState('');
  const [localError, setLocalError] = useState('');

  if (!isOpen) return null;

  const isLimitReached = currentCount >= maxMonitors;

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');

    const trimmed = urlInput.trim();
    if (!trimmed) {
      setLocalError('Please enter a valid URL.');
      return;
    }

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setLocalError('URL must start with http:// or https://');
      return;
    }

    const trimmedWebhook = webhookInput.trim();
    if (trimmedWebhook && !trimmedWebhook.startsWith('http://') && !trimmedWebhook.startsWith('https://')) {
      setLocalError('Webhook URL must start with http:// or https://');
      return;
    }

    onSubmit(trimmed, trimmedWebhook || null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      
      {/* Modal Card */}
      <div className="theme-card w-full max-w-md p-6 relative shadow-2xl animate-in zoom-in-95 duration-150">
        
        {/* Close Button */}
        <button
          onClick={onClose}
          type="button"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card-subtle)] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title & Description */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
            <Plus className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold tracking-tight text-[var(--text-main)]">
              Add Monitored URL
            </h3>
            <p className="text-xs text-[var(--text-muted)] font-mono">
              Engine pings target every 5 mins
            </p>
          </div>
        </div>

        {/* Slot Limit Warning (If full) */}
        {isLimitReached ? (
          <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-500 text-xs font-mono mb-4 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Slot Limit Reached ({currentCount}/{maxMonitors})</p>
              <p className="text-[11px] opacity-90 mt-0.5">
                Each account is restricted to 2 active monitors. Delete an existing monitor to add a new URL.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            
            {/* Server / Local Error Banner */}
            {(error || localError) && (
              <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-mono flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error || localError}</span>
              </div>
            )}

            {/* URL Input */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="monitor-url" className="text-xs font-mono text-[var(--text-dim)] uppercase">
                Target Endpoint URL
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="monitor-url"
                  type="url"
                  placeholder="https://api.yourdomain.com/health"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  disabled={isLoading}
                  autoFocus
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--border-subtle)] focus:border-[var(--accent)] bg-[var(--bg-card-subtle)] text-[var(--text-main)] font-mono text-sm placeholder:text-[var(--text-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-glow)] transition-all"
                />
              </div>
            </div>

            {/* Webhook URL Input (Optional) */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="webhook-url" className="text-xs font-mono text-[var(--text-dim)] uppercase">
                  Webhook Alert URL (Optional)
                </label>
                <span className="text-[10px] font-mono text-[var(--text-dim)]">Discord / Slack / Endpoint</span>
              </div>
              <div className="relative">
                <Bell className="w-4 h-4 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="webhook-url"
                  type="url"
                  placeholder="https://discord.com/api/webhooks/..."
                  value={webhookInput}
                  onChange={(e) => setWebhookInput(e.target.value)}
                  disabled={isLoading}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[var(--border-subtle)] focus:border-[var(--accent)] bg-[var(--bg-card-subtle)] text-[var(--text-main)] font-mono text-sm placeholder:text-[var(--text-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-glow)] transition-all"
                />
              </div>
            </div>

            {/* SSRF Security Note */}
            <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-subtle)] flex items-start gap-2 text-[11px] text-[var(--text-muted)] font-mono">
              <ShieldAlert className="w-4 h-4 text-[var(--accent)] flex-shrink-0 mt-0.5" />
              <span>
                SSRF Guard Active: Localhost (<code className="text-[var(--text-main)]">127.0.0.1</code>) and internal private network IPs are automatically rejected.
              </span>
            </div>

            {/* Submit / Cancel Buttons */}
            <div className="flex items-center justify-end gap-3 mt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading || !urlInput.trim()}
                className="btn-accent px-4 py-2 text-xs flex items-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>Register Monitor</span>
                )}
              </button>
            </div>

          </form>
        )}

        {isLimitReached && (
          <div className="flex justify-end mt-4">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Close
            </button>
          </div>
        )}

      </div>

    </div>
  );
}
