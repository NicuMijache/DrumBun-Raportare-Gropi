import { config } from '@/lib/config'
import { ApiError, type Api } from './shared'
import type { User } from './types'

/*
  Clientul real, care vorbește cu backend-ul ASP.NET Core.
  Autentificarea e prin cookie HttpOnly emis de ASP.NET Core Identity: JavaScript nu vede
  niciodată cookie-ul, browserul îl trimite singur. `credentials: 'include'` e necesar doar
  dacă API-ul e pe alt domeniu; în dezvoltare, proxy-ul Vite face totul să fie same-origin.
*/

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${config.apiUrl}${path}`, { credentials: 'include', ...init })
  if (!res.ok) {
    let errors: Record<string, string[]> = {}
    try {
      const body = await res.json()
      errors = body?.errors ?? {}
    } catch {
      /* răspuns fără corp JSON */
    }
    throw new ApiError(res.status, `Cererea a eșuat (${res.status}).`, errors)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const httpApi: Api = {
  getReports: (bbox) => request(`/api/reports?bbox=${bbox.join(',')}`),

  getReport: (id) => request(`/api/reports/${encodeURIComponent(id)}`),

  getMyReports: () => request('/api/reports/mine'),

  getNearby: (lat, lng, radiusM) => request(`/api/reports/nearby?lat=${lat}&lng=${lng}&radius=${radiusM}`),

  confirmReport: (id) => request(`/api/reports/${encodeURIComponent(id)}/confirm`, { method: 'POST' }),
  unconfirmReport: (id) => request(`/api/reports/${encodeURIComponent(id)}/confirm`, { method: 'DELETE' }),

  getModerationReports: (status) => request(`/api/moderation/reports${status ? `?status=${status}` : ''}`),
  changeStatus: (id, input) => request(`/api/moderation/reports/${encodeURIComponent(id)}/status`, json('POST', input)),

  createReport: ({ photo, lat, lng, description }) => {
    const body = new FormData()
    body.append('photo', photo, 'groapa.jpg')
    body.append('lat', String(lat))
    body.append('lng', String(lng))
    if (description) body.append('description', description)
    // Fără Content-Type manual: browserul pune singur boundary-ul pentru multipart.
    return request('/api/reports', { method: 'POST', body })
  },

  async getMe() {
    try {
      return await request<User>('/api/auth/me')
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null // nimeni logat: nu e o eroare
      throw e
    }
  },

  login: (input) => request('/api/auth/login', json('POST', input)),
  register: (input) => request('/api/auth/register', json('POST', input)),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  updateProfile: (input) => request('/api/auth/me', json('PUT', input)),
  changePassword: (input) => request('/api/auth/password', json('POST', input)),

  getAdminUsers: () => request('/api/admin/users'),
  // Același URL: POST pune rolul / blocarea, DELETE le scoate.
  setModerator: (id, on) =>
    request(`/api/admin/users/${encodeURIComponent(id)}/moderator`, { method: on ? 'POST' : 'DELETE' }),
  setLocked: (id, on) => request(`/api/admin/users/${encodeURIComponent(id)}/lock`, { method: on ? 'POST' : 'DELETE' }),

  async loginWithGoogle() {
    // Backend-ul face tot fluxul OAuth și ne trimite înapoi pe aceeași pagină, logați.
    const returnUrl = encodeURIComponent(window.location.href)
    window.location.assign(`${config.apiUrl}/api/auth/google?returnUrl=${returnUrl}`)
  },
}
