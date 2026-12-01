/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCK?: string
  readonly VITE_API_URL?: string
  readonly VITE_MAP_STYLE_URL?: string
  readonly VITE_MAP_STYLE_URL_DARK?: string
  readonly VITE_GEOCODER_URL?: string
  /** Doar pentru mock: scor fix al detectorului (0..1), ca să testezi un anumit rezultat. */
  readonly VITE_MOCK_SCORE?: string
}
