const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

export async function apiClient(endpoint, options = {}) {
    let header = {'Content-Type': 'application/json'};

    const token = localStorage.getItem('token');
    if (token) {
        header = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        };
    }
    const url = `${BASE_URL}${endpoint}`;
    const response = await fetch(url, {
        ...options,
        headers: header,
        body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        if (response.status === 401 && token) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.location.href = '/login';
        }
        throw new Error(data.message || data.error || `HTTP error ${response.status}`);
    }
    return data;

}