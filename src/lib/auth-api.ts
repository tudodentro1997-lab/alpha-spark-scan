import { getApiBaseUrl } from "./exchange-hub-api";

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
        throw new Error(`Invalid JSON response from Auth Hub: ${response.status}`);
    }

    if (!response.ok || json.success === false) {
        const errorMsg = json.error || json.message || `HTTP Error: ${response.status}`;
        console.error(`🔴 [AUTH ERROR] ${errorMsg}`);
        throw new Error(errorMsg);
    }
    
    // Returns the unwrapped data
    return json.data;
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
        return { success: true, ...data };
    },

    async getMe() {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${API_BASE_URL}/me`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = await handleAuthResponse(response);
        return data?.user;
    },

    async getWallet(limit = 30) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${API_BASE_URL}/wallet?limit=${limit}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        return handleAuthResponse(response);
    },

    async completeOnboarding(preferences = {}) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${API_BASE_URL}/me/onboarding`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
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
        localStorage.removeItem('auth_token');
        window.location.reload();
    },

    async toggleAutoSignals(enabled: boolean) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${API_BASE_URL}/me/auto-signals/toggle`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ enabled })
        });
        return handleAuthResponse(response);
    },

    async toggleAlphaRadar(enabled: boolean) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${API_BASE_URL}/me/alpha-radar/toggle`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ enabled })
        });
        return handleAuthResponse(response);
    },

    async updateActiveSegment(activeSegment: 'crypto' | 'forex' | 'stock' | 'commodity' | 'all') {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${API_BASE_URL}/me/active-segment`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ activeSegment })
        });
        return handleAuthResponse(response);
    },

    async unlockSignal(signalId: string) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${getApiBaseUrl()}/market/auto-signals/unlock`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ signalId })
        });
        const res = await response.json();
        if (!response.ok || res.success === false) {
            throw new Error(res.error || 'Failed to unlock the signal.');
        }
        return res;
    },
 
    async fetchOpportunities(): Promise<any[]> {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${getApiBaseUrl()}/market/opportunities`, {
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            }
        });
        const res = await response.json();
        if (!response.ok || res.success === false) {
            throw new Error(res.error || 'Failed to fetch opportunities.');
        }
        return res.data || [];
    },

    async unlockOpportunity(opportunityId: string) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${getApiBaseUrl()}/market/opportunities/unlock`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ opportunityId })
        });
        const res = await response.json();
        if (!response.ok || res.success === false) {
            throw new Error(res.error || 'Failed to unlock opportunity.');
        }
        return res;
    },

    async fetchPatternHunterCards(): Promise<any[]> {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${getApiBaseUrl()}/market/pattern-hunter`, {
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            }
        });
        const res = await response.json();
        if (!response.ok || res.success === false) {
            throw new Error(res.error || 'Failed to fetch pattern hunter cards.');
        }
        return res.data || [];
    },

    async unlockPatternHunterCard(cardId: string) {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${getApiBaseUrl()}/market/pattern-hunter/unlock`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ cardId })
        });
        const res = await response.json();
        if (!response.ok || res.success === false) {
            throw new Error(res.error || 'Failed to unlock pattern card.');
        }
        return res;
    },

    async fetchPatternHunterAnalysis(cardId: string): Promise<any> {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(`${getApiBaseUrl()}/market/pattern-hunter/analysis/${cardId}`, {
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            }
        });
        const res = await response.json();
        if (!response.ok || res.success === false) {
            throw new Error(res.error || 'Failed to fetch pattern analysis.');
        }
        return res.data;
    },

    isLoggedIn() {
        return !!localStorage.getItem('auth_token');
    }
};
