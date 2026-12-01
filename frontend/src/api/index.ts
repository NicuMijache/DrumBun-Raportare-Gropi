import { config } from '@/lib/config'
import { httpApi } from './http'
import { mockApi } from './mock'
import type { Api } from './shared'

/**
 * Singurul punct de acces la date din aplicație.
 * VITE_USE_MOCK=true → date false în memorie; false → backend-ul real de la VITE_API_URL.
 */
export const api: Api = config.useMock ? mockApi : httpApi

export { ApiError } from './shared'
