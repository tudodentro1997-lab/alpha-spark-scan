import { getApiBaseUrl } from "./exchange-hub-api";

const API_BASE_URL = `${getApiBaseUrl()}/auth`;

export const authApi = {
    async register(name, email, password) {
        const response = await fetch(`${API_BASE_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password })
        });
        return response.json();
    },

    async sendOTP(email) {
        const response = await fetch(`${API_BASE_URL}/send-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        return response.json();
    },

    async verifyOTP(email, code) {
        const response = await fetch(`${API_BASE_URL}/verify-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code })
        });
        const data = await response.json();
        if (data.token) localStorage.setItem('auth_token', data.token);
        return data;
    },

    async login(email, password) {
        const response = await fetch(`${API_BASE_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        return response.json();
    },

    async googleLogin(profile: { email: string; name: string; photo?: string }) {
        const response = await fetch(`${API_BASE_URL}/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: profile.email,
                name: profile.name,
                photo: profile.photo // Corrigido de imageUrl para photo
            })
        });
        const data = await response.json();
        if (data.token) localStorage.setItem('auth_token', data.token);
        return data;
    },

    async forgotPassword(email) {
        const response = await fetch(`${API_BASE_URL}/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        return response.json();
    },

    async resetPassword(email, code, newPassword) {
        const response = await fetch(`${API_BASE_URL}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code, newPassword })
        });
        return response.json();
    },

    logout() {
        localStorage.removeItem('auth_token');
        window.location.reload();
    },

    isLoggedIn() {
        return !!localStorage.getItem('auth_token');
    }
};
