import { clearStoredAuthSession, fetchWithTimeout, getApiBaseUrl, getAuthSessionVersion, getStoredAuthToken, authFetch } from "./exchange-hub-api";
import { getAuthDiagnosticCode, recordAuthDiagnostic } from "./auth-diagnostics";

export class AuthApiError extends Error {
    constructor(message: string, public status: number, public code: string) { super(message); }
}

const assertSessionUnchanged = (version: number) => {
    if (version !== getAuthSessionVersion()) throw new Error('A sessão mudou. Tente novamente.');
};

// Resolve this at request time. In an APK, Capacitor's native bridge may finish
// initializing after this module is imported; a module-level URL can point to
// the phone's localhost instead of the configured remote API.
export const getAuthApiBaseUrl = () => `${getApiBaseUrl()}/auth`;

/**
 * Standardized response handler for Auth API
 * Backend returns: { success: boolean, data?: any, error?: string }
 */
async function handleAuthResponse(response: Response, version = getAuthSessionVersion()) {
    let json;
    try {
        json = await response.json();
    } catch (e) {
        if (response.status >= 500) {
            throw new Error('Servidor de autenticação indisponível. Tente novamente em instantes.');
        }
        throw new Error(`Resposta inválida do Auth Hub: ${response.status}`);
    }

    assertSessionUnchanged(version);
    if (!response.ok || json.success === false) {
        const errorCode = json.code || json.error;
        const isDatabaseUnavailable = response.status === 503 || errorCode === 'DATABASE_UNAVAILABLE';
        const errorMsg = isDatabaseUnavailable
            ? 'Servidor temporariamente indisponível. Tente novamente em instantes.'
            : (json.message || json.error || `HTTP Error: ${response.status}`);
        if (response.status === 401 || errorCode === 'AUTH_REQUIRED' || errorCode === 'AUTH_INVALID') {
            clearStoredAuthSession(errorCode || 'AUTH_REQUIRED');
        }
        throw new AuthApiError(errorMsg, response.status, String(errorCode || 'AUTH_ERROR'));
    }
    
    // Returns the unwrapped data
    return json.data;
}

async function handleProtectedJsonResponse(response: Response, fallbackMessage: string) {
    const version = getAuthSessionVersion();
    let res;
    try {
        res = await response.json();
    } catch (error) {
        if (response.status >= 500) {
            throw new Error('Servidor temporariamente indisponível. Tente novamente em instantes.');
        }
        throw new Error(fallbackMessage);
    }
    assertSessionUnchanged(version);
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
        const response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password })
        });
        return handleAuthResponse(response);
    },

    async sendOTP(email) {
        const response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/send-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        return handleAuthResponse(response);
    },

    async verifyOTP(email, code) {
        const version = getAuthSessionVersion();
        const response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/verify-code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code })
        });
        const data = await handleAuthResponse(response, version);
        assertSessionUnchanged(version);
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
        const version = getAuthSessionVersion();
        const response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await handleAuthResponse(response, version);
        assertSessionUnchanged(version);
        // data here is { token, user } or { requireOTP: true }
        if (data?.token) {
            localStorage.setItem('auth_token', data.token);
        }
        if (data?.refreshToken) {
            localStorage.setItem('refresh_token', data.refreshToken);
        }
        return { success: true, ...data };
    },

    async googleLogin(profile: { uid: string; email: string; name: string; photo?: string; idToken?: string }, diagnosticAttemptId?: string | null) {
        const version = getAuthSessionVersion();
        recordAuthDiagnostic(diagnosticAttemptId, "google_post_started");
        let response: Response;
        try {
            response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/google`, {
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
        } catch (error) {
            recordAuthDiagnostic(diagnosticAttemptId, "google_post_network_error", {
                code: getAuthDiagnosticCode(error),
            });
            throw error;
        }
        recordAuthDiagnostic(diagnosticAttemptId, "google_post_response", {
            status: response.status,
            requestId: response.headers.get("x-request-id") || response.headers.get("x-correlation-id"),
        });
        let data;
        try {
            data = await handleAuthResponse(response, version);
        } catch (error) {
            recordAuthDiagnostic(diagnosticAttemptId, "google_post_rejected", {
                status: response.status,
                code: getAuthDiagnosticCode(error),
            });
            throw error;
        }
        recordAuthDiagnostic(diagnosticAttemptId, "google_post_accepted", { status: response.status });
        assertSessionUnchanged(version);
        // data here is { token, user: { ... } }
        if (data?.token) {
            localStorage.setItem('auth_token', data.token);
        }
        if (data?.refreshToken) {
            localStorage.setItem('refresh_token', data.refreshToken);
        }
        return { success: true, ...data };
    },

    async getMe(diagnosticAttemptId?: string | null) {
        recordAuthDiagnostic(diagnosticAttemptId, "auth_me_started");
        let response: Response;
        try {
            response = await authFetch(`${getAuthApiBaseUrl()}/me`);
        } catch (error) {
            recordAuthDiagnostic(diagnosticAttemptId, "auth_me_network_error", {
                code: getAuthDiagnosticCode(error),
            });
            throw error;
        }
        recordAuthDiagnostic(diagnosticAttemptId, "auth_me_response", {
            status: response.status,
            requestId: response.headers.get("x-request-id") || response.headers.get("x-correlation-id"),
        });
        let data;
        try {
            data = await handleAuthResponse(response);
        } catch (error) {
            recordAuthDiagnostic(diagnosticAttemptId, "auth_me_rejected", {
                status: response.status,
                code: getAuthDiagnosticCode(error),
            });
            throw error;
        }
        recordAuthDiagnostic(diagnosticAttemptId, "auth_me_accepted", { status: response.status });
        return data?.user;
    },

    async getWallet(limit = 30) {
        const response = await authFetch(`${getAuthApiBaseUrl()}/wallet?limit=${limit}`);
        return handleAuthResponse(response);
    },

    async completeOnboarding(preferences = {}) {
        const response = await authFetch(`${getAuthApiBaseUrl()}/me/onboarding`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ preferences })
        });
        return handleAuthResponse(response);
    },

    async forgotPassword(email) {
        const response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        return handleAuthResponse(response);
    },

    async resetPassword(email, code, newPassword) {
        const response = await fetchWithTimeout(`${getAuthApiBaseUrl()}/reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code, newPassword })
        });
        return handleAuthResponse(response);
    },

    async logout(email?: string) {
        const token = getStoredAuthToken();
        clearStoredAuthSession('LOGOUT');
        if (token) {
            try {
                await fetchWithTimeout(`${getAuthApiBaseUrl()}/logout`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({})
                });
            } catch(e) {
                console.warn('Não foi possível confirmar a revogação da sessão no servidor.');
            }
        }
    },

    async toggleAutoSignals(enabled: boolean) {
        const response = await authFetch(`${getAuthApiBaseUrl()}/me/auto-signals/toggle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
        });
        return handleAuthResponse(response);
    },

    async toggleAlphaRadar(enabled: boolean) {
        const response = await authFetch(`${getAuthApiBaseUrl()}/me/alpha-radar/toggle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
        });
        return handleAuthResponse(response);
    },

    async updateActiveSegment(activeSegment: 'crypto' | 'forex' | 'stock' | 'commodity' | 'all') {
        const response = await authFetch(`${getAuthApiBaseUrl()}/me/active-segment`, {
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
 
    async fetchOpportunities(): Promise<import('@/components/OverviewOpportunities').Opportunity[]> {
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

    async fetchPatternHunterCards(): Promise<import('@/components/PatternHunterCards').PatternCard[]> {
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

    async fetchPatternHunterAnalysis(cardId: string): Promise<import('@/components/PatternHunterCards').PatternHunterAnalysis> {
        const response = await authFetch(`${getApiBaseUrl()}/market/pattern-hunter/analysis/${cardId}`);
        const res = await handleProtectedJsonResponse(response, 'Failed to fetch pattern analysis.');
        return res.data;
    },

    isLoggedIn() {
        return !!localStorage.getItem('auth_token');
    }
};
