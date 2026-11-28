import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiClient  } from '../api/client';

const AuthContext = createContext();

export function AuthProvider({ children }) {
    const [token, setToken] = useState(() => localStorage.getItem('token'));
    const [user, setUser] = useState(() => {
        const saved = localStorage.getItem('user');
        return saved ? JSON.parse(saved) : null;
    });
    const [loading, setLoading] = useState(false);
    
    const login = async (email, password) => {
        const data = await apiClient('/auth/login', {
            method: 'POST',
            body: {email, password},
        });
    
        const userData = { email };
    
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(userData));
    
        setToken(data.token);
        setUser(userData);
    
        return data;
    }
    
    const register = async (username, email, password) => {
        const data = await apiClient('/auth/register', {
            method: 'POST',
            body: {email, username, password}
        });

        return await login(email, password);
    }

    const loginDemo = async () => {
        const data = await apiClient('/auth/demo', {
            method: 'POST'
        });

        const userData = { email: data.email, username: data.username };

        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(userData));

        setToken(data.token);
        setUser(userData);

        return data;
    }
    
    const logout = async () => {
        try {
            await apiClient('/auth/logout', {method: 'POST'});
        } catch (err) {
            console.warn('Logout request failed on server, clearing client state anyway');
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user');
    
        setToken(null);
        setUser(null);
    }

    return (
        <AuthContext.Provider value={{ token, user, loading, login, register, logout, loginDemo }}>
            {children}
    </AuthContext.Provider>
    );

}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
}