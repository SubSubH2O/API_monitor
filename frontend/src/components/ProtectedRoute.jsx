// frontend/src/components/ProtectedRoute.jsx
import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }) {
  const { token, loading } = useAuth();

  if (loading) {
    return <div className="p-8 text-center text-xs font-mono">Checking authentication...</div>;
  }

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}