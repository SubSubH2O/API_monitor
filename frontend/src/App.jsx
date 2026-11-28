import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { DashboardView } from './views/DashboardView';
import { LogsView } from './views/LogsView';
import { AuthView } from './views/AuthView';
import { useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { apiClient } from './api/client';

export default function App() {
  const navigate = useNavigate();

  const { user, token, login, register, logout, loginDemo } = useAuth();
  const [authError, setAuthError] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [monitors, setMonitors] = useState([]);
  const [logs, setLogs] = useState([]);
  const [addError, setAddError] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isMonitorsLoading, setIsMonitorsLoading] = useState(false);
  const [monitorsError, setMonitorsError] = useState(null);

  const fetchMonitors = async () => {
    if (!token) return;
    setIsMonitorsLoading(true);
    setMonitorsError(null);
    try {
      const data = await apiClient('/urls');
      setMonitors(data);
    } catch (err) {
      setMonitorsError(err.message);
    } finally {
      setIsMonitorsLoading(false);
    }
  };

  // Handler stubs (you will wire these to real API clients)
  const handleLogout = () => {
    setUser(null);
    navigate('/login');
  };

  const handleAuthSubmit = async ({ email, password, mode }) => {
    setAuthError(null);
    setIsAuthLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        const username = email.split('@')[0];
        await register(username, email, password);
      }
      navigate('/');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleDemoSubmit = async () => {
    setAuthError(null);
    setIsAuthLoading(true);
    try {
      await loginDemo();
      navigate('/');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setIsAuthLoading(false);
    }
  };


  const handleAddMonitor = async (url, webhookUrl = null) => {
    console.log('[Add Monitor] URL requested:', url, webhookUrl);
    setAddError(null);
    setIsAdding(true);
    try {
      const data = await apiClient('/urls', {
        method: 'POST',
        body: { original_url: url, webhook_url: webhookUrl || null }
      })
      setMonitors((prev) => [...prev, data]);
      return true; // Modal closes
    } catch (err) {
      setAddError(err.message); // Displays error inside modal
      return false; // Keeps modal open so user can fix the URL
    } finally {
      setIsAdding(false);
    }
  };

  const handleTogglePause = async (id, newActive) => {
    const isPaused = !newActive;
    try {
      await apiClient(`/urls/${id}/pause`, {
        method: 'PATCH',
        body: { paused: isPaused },
      });

      // Update state locally:
      setMonitors((prev) =>
        prev.map((m) => (m.url_id === id ? { ...m, paused: isPaused } : m))
      );
    } catch (err) {
      alert(`Failed to update monitor: ${err.message}`);
    }
  };

  const handleDeleteMonitor = async (id) => {
    if (!window.confirm('Are you sure you want to delete this monitor and all its logs?')) {
      return;
    }

    try {
      await apiClient(`/urls/${id}`, { method: 'DELETE' });

      // Remove from state locally:
      setMonitors((prev) => prev.filter((m) => m.url_id !== id));
    } catch (err) {
      alert(`Failed to delete monitor: ${err.message}`);
    }
  };

  useEffect(() => {
    fetchMonitors();

    // Auto-poll telemetry metrics every 15 seconds:
    const interval = setInterval(() => {
      fetchMonitors();
    }, 15000);

    return () => clearInterval(interval);
  }, [token]);


  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] transition-colors">

      {/* Top Navigation */}
      <Navbar
        user={user}
        monitorCount={monitors.length}
        maxMonitors={2}
        onLogout={logout}
      />

      {/* Main Routed Content */}
      <main className="flex-1">
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardView
                  monitors={monitors}
                  isLoading={isMonitorsLoading}
                  error={monitorsError}
                  onAddMonitor={handleAddMonitor}
                  onTogglePause={handleTogglePause}
                  onDeleteMonitor={handleDeleteMonitor}
                  onRefresh={fetchMonitors}
                  isAdding={isAdding}
                  addError={addError}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/monitors/:id/logs"
            element={
              <ProtectedRoute>
                <LogsView
                  monitors={monitors}
                  logs={logs}
                  onRefresh={() => console.log('[Logs Refresh Triggered]')}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/login"
            element={
              token ? (
                <Navigate to="/" replace />
              ) : (
                <AuthView
                  initialMode="login"
                  onAuthSubmit={handleAuthSubmit}
                  onDemoSubmit={handleDemoSubmit}
                  isLoading={isAuthLoading}
                  error={authError}
                />
              )
            }
          />
          <Route
            path="/register"
            element={
              token ? (
                <Navigate to="/" replace />
              ) : (
                <AuthView
                  initialMode="register"
                  onAuthSubmit={handleAuthSubmit}
                  onDemoSubmit={handleDemoSubmit}
                  isLoading={isAuthLoading}
                  error={authError}
                />
              )
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

    </div>
  );
}
