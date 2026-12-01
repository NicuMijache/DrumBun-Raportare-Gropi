import type {
  BBox,
  ConfirmationState,
  ChangePasswordInput,
  CreateReportInput,
  LoginInput,
  ProfileInput,
  RegisterInput,
  Report,
  ReportFeatureCollection,
  User,
} from './types'

/** Interfața comună pe care o implementează atât mock-ul, cât și clientul HTTP. */
export interface Api {
  // rapoarte
  getReports(bbox: BBox): Promise<ReportFeatureCollection>
  getReport(id: string): Promise<Report>
  createReport(input: CreateReportInput): Promise<Report>
  getMyReports(): Promise<Report[]>
  /** Rapoartele aflate la cel mult `radiusM` metri de punct, cele mai apropiate primele. */
  getNearby(lat: number, lng: number, radiusM: number): Promise<Report[]>
  confirmReport(id: string): Promise<ConfirmationState>
  unconfirmReport(id: string): Promise<ConfirmationState>
  // cont
  /** Utilizatorul logat, sau null dacă nu e nimeni logat. */
  getMe(): Promise<User | null>
  login(input: LoginInput): Promise<User>
  register(input: RegisterInput): Promise<User>
  logout(): Promise<void>
  updateProfile(input: ProfileInput): Promise<User>
  changePassword(input: ChangePasswordInput): Promise<void>
  /** Pornește logarea cu Google (în aplicația reală: redirect către backend → Google). */
  loginWithGoogle(): Promise<void>
}

/**
 * Eroare venită de la API. `errors` urmează formatul ValidationProblem din ASP.NET Core:
 * { "DuplicateEmail": ["..."], "PasswordTooShort": ["..."] }.
 */
export class ApiError extends Error {
  readonly status: number
  readonly errors: Record<string, string[]>
  constructor(status: number, message: string, errors: Record<string, string[]> = {}) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

export function toFeatureCollection(reports: Report[]): ReportFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: reports.map(({ lat, lng, ...properties }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties,
    })),
  }
}
