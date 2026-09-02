import { clearStoredAuthSession, getApiBaseUrl, getAuthHeaders, requireStoredAuthToken, authFetch } from "./exchange-hub-api";

const API_BASE_URL = `${getApiBaseUrl()}/auth`;

/**
 * Standardized response handler for Auth API
 * Backend returns: { success: boolean, data?: any, error?: string }
 */
async function handleAuthResponse(response: Response) {
    let json;
    try {
        json = await response.json();
    } catch (e) {
        if (response.status >= 500) {
            throw new Error('Servidor de autenticação indisponível. Tente novamente em instantes.');
        }
        throw new Error(`Resposta inválida do Auth Hub: ${response.status}`);
    }

    if (!response.ok || json.success === false) {
        const errorCode = json.code || json.error;
        const isDatabaseUnavailable = response.status === 503 || errorCode === 'DATABASE_UNAVAILABLE';
        const errorMsg = isDatabaseUnavailable
            ? 'Servidor temporariamente indisponível. Tente novamente em instantes.'
            : (json.message || json.error || `HTTP Error: ${response.status}`);
        if (response.status === 401 || errorCode === 'AUTH_REQUIRED' || errorCode === 'AUTH_INVALID') {
            clearStoredAuthSession(errorCode || 'AUTH_REQUIRED');
        }
        console.error(`🔴 [AUTH ERROR] ${errorMsg}`);
        throw new Error(errorMsg);
    }
    
    // Returns the unwrapped data
    return json.data;
}

async function handleProtectedJsonResponse(response: Response, fallbackMessage: string) {
    let res;
    try {
        res = await response.json();
    } catch (error) {
        if (response.status >= 500) {
            throw new Error('Servidor temporariamente indisponível. Tente novamente em instantes.');
        }
        throw new Error(fallbackMessage);
    }
    if (!response.ok || res.success === false) {
        const errorCode = res.code || res.error;
        if (response.status === 401 || errorCode === 'AUTH_REQUIRED' || errorCode === 'AUTH_INVALID') {
            clearStoredAuthSession(errorCode || 'AUTH_REQUIRED');
        }
        if (response.status === 503 || errorCode === 'DATABASE_UNAVAILABLE') {
            throw new Error('Servidor temporariamente indisponível. Tente novamente em instantes.');
        }
        throw new Error(res.message || res.error || fallbackMessage);
    }
    return res;
}

export const authApi = {
    async register(name, email, password) {
        const response = await fetch(`${API_BASE_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password })
        });
        return handleAuthResponse(response);
    },

    async sendOTP(email) {
        const response = await fetch(`${API_BASE_URL}/send-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        return handleAuthResponse(response);
    },

    async verifyOTP(email, code) {
        const response = await fetch(`${API_BASE_URL}/verify-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code })
        });
        const data = await handleAuthResponse(response);
        // data here is { tokens: { accessToken, refreshToken }, user: { ... } }
        if (data?.tokens?.accessToken) {
            localStorage.setItem('auth_token', data.tokens.accessToken);
        }
        if (data?.tokens?.refreshToken) {
            localStorage.setItem('refresh_token', data.tokens.refreshToken);
        }
        return { success: true, ...data };
    },

    async login(email, password) {
        const response = await fetch(`${API_BASE_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await handleAuthResponse(response);
        // data here is { token, user } or { requireOTP: true }
        if (data?.token) {
            localStorage.setItem('auth_token', data.token);
        }
        if (data?.refreshToken) {
            localStorage.setItem('refresh_token', data.refreshToken);
        }
        return { success: true, ...data };
    },

    async googleLogin(profile: { uid: string; email: string; name: string; photo?: string; idToken?: string }) {
        const response = await fetch(`${API_BASE_URL}/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                uid: profile.uid,
                email: profile.email,
                name: profile.name,
                photo: profile.photo,
                idToken: profile.idToken
            })
        });
        const data = await handleAuthResponse(response);
        // data here is { token, user: { ... } }
        if (data?.token) {
            localStorage.setItem('auth_token', data.token);
        }
        if (data?.refreshToken) {
            localStorage.setItem('refresh_token', data.refreshToken);
        }
        return { success: true, ...data };
    },

    async getMe() {
        const response = await authFetch(`${API_BASE_URL}/me`);
        const data = await handleAuthResponse(response);
        return data?.user;
    },

    async getWallet(limit = 30) {
        const response = await authFetch(`${API_BASE_URL}/wallet?limit=${limit}`);
        return handleAuthResponse(response);
    },

    async completeOnboarding(preferences = {}) {
        const response = await authFetch(`${API_BASE_URL}/me/onboarding`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ preferences })
        });
        return handleAuthResponse(response);
    },

    async forgotPassword(email) {
        const response = await fetch(`${API_BASE_URL}/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        return handleAuthResponse(response);
    },

    async resetPassword(email, code, newPassword) {
        const response = await fetch(`${API_BASE_URL}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code, newPassword })
        });
        return handleAuthResponse(response);
    },

    async logout(email?: string) {
        if (email) {
            try {
                await fetch(`${API_BASE_URL}/logout`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email })
                });
            } catch(e) {
                console.error('Erro ao deslogar no backend:', e);
            }
        }
        clearStoredAuthSession('LOGOUT');
        window.location.reload();
    },

    async toggleAutoSignals(enabled: boolean) {
        const response = await authFetch(`${API_BASE_URL}/me/auto-signals/toggle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
        });
        return handleAuthResponse(response);
    },

    async toggleAlphaRadar(enabled: boolean) {
        const response = await authFetch(`${API_BASE_URL}/me/alpha-radar/toggle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
        });
        return handleAuthResponse(response);
    },

    async updateActiveSegment(activeSegment: 'crypto' | 'forex' | 'stock' | 'commodity' | 'all') {
        const response = await authFetch(`${API_BASE_URL}/me/active-segment`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ activeSegment })
        });
        return handleAuthResponse(response);
    },

    async unlockSignal(signalId: string) {
        const response = await authFetch(`${getApiBaseUrl()}/market/auto-signals/unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ signalId })
        });
        return handleProtectedJsonResponse(response, 'Failed to unlock the signal.');
    },
 
    async fetchOpportunities(): Promise<any[]> {
        const response = await authFetch(`${getApiBaseUrl()}/market/opportunities`);
        const res = await handleProtectedJsonResponse(response, 'Failed to fetch opportunities.');
        return res.data || [];
    },

    async unlockOpportunity(opportunityId: string) {
        const response = await authFetch(`${getApiBaseUrl()}/market/opportunities/unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ opportunityId })
        });
        return handleProtectedJsonResponse(response, 'Failed to unlock opportunity.');
    },

    async fetchPatternHunterCards(): Promise<any[]> {
        const response = await authFetch(`${getApiBaseUrl()}/market/pattern-hunter`);
        const res = await handleProtectedJsonResponse(response, 'Failed to fetch pattern hunter cards.');
        return res.data || [];
    },

    async unlockPatternHunterCard(cardId: string) {
        const response = await authFetch(`${getApiBaseUrl()}/market/pattern-hunter/unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cardId })
        });
        return handleProtectedJsonResponse(response, 'Failed to unlock pattern card.');
    },

    async fetchPatternHunterAnalysis(cardId: string): Promise<any> {
        const response = await authFetch(`${getApiBaseUrl()}/market/pattern-hunter/analysis/${cardId}`);
        const res = await handleProtectedJsonResponse(response, 'Failed to fetch pattern analysis.');
        return res.data;
    },

    isLoggedIn() {
        return !!localStorage.getItem('auth_token');
    }
};
