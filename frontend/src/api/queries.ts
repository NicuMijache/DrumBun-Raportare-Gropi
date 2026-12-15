import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './index'
import type {
  AdminUser,
  BBox,
  ChangePasswordInput,
  ChangeStatusInput,
  ConfirmationState,
  CreateReportInput,
  LoginInput,
  ProfileInput,
  RegisterInput,
  ReportStatus,
  User,
} from './types'

/*
  Hook-uri TanStack Query peste `api`. Componentele nu apelează fetch direct:
  primesc { data, isPending, error }, iar cache-ul și reîncercările vin gratuit.
*/

// ---------- rapoarte ----------

// Rotunjim bbox-ul (~100 m), ca mișcările mici ale hărții să refolosească același cache.
const roundBBox = (b: BBox) => b.map((n) => Math.round(n * 1000) / 1000) as BBox

export function useReportsInBBox(bbox: BBox | null) {
  const key = bbox && roundBBox(bbox)
  return useQuery({
    queryKey: ['reports', key],
    queryFn: () => api.getReports(key!),
    enabled: key !== null,
    // Cât timp se încarcă zona nouă, păstrăm markerele vechi (fără „pâlpâire”).
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function useReport(id: string | null) {
  return useQuery({
    queryKey: ['report', id],
    queryFn: () => api.getReport(id!),
    enabled: id !== null,
  })
}

export function useMyReports(enabled: boolean) {
  return useQuery({ queryKey: ['my-reports'], queryFn: api.getMyReports, enabled })
}

export function useCreateReport() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateReportInput) => api.createReport(input),
    // Raport nou → harta și „Rapoartele mele” trebuie reîmprospătate.
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['reports'] })
      client.invalidateQueries({ queryKey: ['my-reports'] })
    },
  })
}

// ---------- cont ----------

const ME = ['me']

/**
 * Utilizatorul logat (null = nimeni). Sursa unică de adevăr pentru starea de autentificare.
 * Îl recitim o dată pe minut: când sesiunea expiră (4 ore de la logare) sau contul e blocat, serverul
 * răspunde 401, `getMe` întoarce null și aplicația revine singură la logare, chiar dacă nu apeși nimic.
 */
export function useMe() {
  return useQuery({ queryKey: ME, queryFn: api.getMe, staleTime: 60_000, refetchInterval: 60_000 })
}

/** După login / register / profil, punem direct utilizatorul primit în cache. */
function useSetMe() {
  const client = useQueryClient()
  return (user: User) => {
    client.setQueryData(ME, user)
    client.invalidateQueries({ queryKey: ['my-reports'] })
  }
}

export function useLogin() {
  const setMe = useSetMe()
  return useMutation({ mutationFn: (i: LoginInput) => api.login(i), onSuccess: setMe })
}

export function useRegister() {
  const setMe = useSetMe()
  return useMutation({ mutationFn: (i: RegisterInput) => api.register(i), onSuccess: setMe })
}

export function useUpdateProfile() {
  const setMe = useSetMe()
  return useMutation({ mutationFn: (i: ProfileInput) => api.updateProfile(i), onSuccess: setMe })
}

export function useChangePassword() {
  return useMutation({ mutationFn: (i: ChangePasswordInput) => api.changePassword(i) })
}

export function useGoogleLogin() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.loginWithGoogle,
    // În aplicația reală pagina pleacă la Google; în mock reîncărcăm doar utilizatorul.
    onSuccess: () => client.invalidateQueries({ queryKey: ME }),
  })
}

export function useLogout() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      // Nu lăsăm datele altcuiva în cache: rapoartele au câmpuri calculate pentru cel logat
      // (isMine, confirmedByMe, nota moderatorului), iar următorul utilizator poate să nu fie moderator.
      client.clear()
      client.setQueryData(ME, null)
    },
  })
}

// ---------- confirmări („Am văzut-o și eu”) ----------

/** Gropile deja raportate la cel mult `radiusM` metri de pin (pentru „E aceeași groapă?”). */
export function useNearbyReports(point: { lat: number; lng: number } | null, radiusM: number) {
  return useQuery({
    queryKey: ['nearby', point?.lat, point?.lng, radiusM],
    queryFn: () => api.getNearby(point!.lat, point!.lng, radiusM),
    enabled: point !== null,
    staleTime: 30_000,
  })
}

/**
 * Confirmarea unei gropi, cu actualizare „optimistă”: numărul se schimbă pe ecran imediat,
 * înainte de răspunsul serverului; dacă serverul refuză, revenim la valoarea de dinainte.
 */
export function useConfirmation(report: { id: string } & ConfirmationState) {
  const client = useQueryClient()
  const [state, setState] = useState<ConfirmationState>({
    confirmations: report.confirmations,
    confirmedByMe: report.confirmedByMe,
  })
  const mutation = useMutation({
    mutationFn: (confirm: boolean) => (confirm ? api.confirmReport(report.id) : api.unconfirmReport(report.id)),
    onMutate: (confirm) => {
      const previous = state
      setState({ confirmations: previous.confirmations + (confirm ? 1 : -1), confirmedByMe: confirm })
      return previous
    },
    onError: (_err, _confirm, previous) => {
      if (previous) setState(previous)
    },
    onSuccess: (server) => {
      setState(server) // valoarea reală (poate au mai confirmat și alții între timp)
      // Harta (insignele), „Rapoartele mele” și căutarea de duplicate trebuie să vadă noul număr.
      client.invalidateQueries({ queryKey: ['reports'] })
      client.invalidateQueries({ queryKey: ['my-reports'] })
      client.invalidateQueries({ queryKey: ['nearby'] })
    },
  })
  return {
    ...state,
    toggle: () => mutation.mutate(!state.confirmedByMe),
    confirm: (opts?: { onSuccess?: () => void }) => mutation.mutate(true, opts),
    pending: mutation.isPending,
    error: mutation.error,
  }
}

// ---------- moderare (doar moderatori) ----------

/** Lista moderatorului: toate rapoartele (sau doar cele cu `status`), cele mai prioritare primele. */
export function useModerationReports(status: ReportStatus | null, enabled: boolean) {
  return useQuery({
    queryKey: ['moderation', status],
    queryFn: () => api.getModerationReports(status ?? undefined),
    enabled,
    // La schimbarea filtrului, lista veche rămâne pe ecran până sosește cea nouă.
    placeholderData: keepPreviousData,
  })
}

/** Schimbarea statusului unui raport de către moderator. */
export function useChangeStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & ChangeStatusInput) => api.changeStatus(id, input),
    onSuccess: (report) => {
      client.setQueryData(['report', report.id], report)
      // Statusul nou trebuie să apară peste tot: harta, „Rapoartele mele” și lista moderatorului.
      client.invalidateQueries({ queryKey: ['reports'] })
      client.invalidateQueries({ queryKey: ['my-reports'] })
      // Întoarcem promisiunea: mutația rămâne „în lucru” până sosește lista nouă, ca detaliul
      // să nu arate o clipă statusul vechi după confirmare.
      return client.invalidateQueries({ queryKey: ['moderation'] })
    },
    // Ex. 409 InvalidTransition (altcineva a schimbat statusul între timp): reîncărcăm lista.
    onError: () => client.invalidateQueries({ queryKey: ['moderation'] }),
  })
}

// ---------- administrare (doar administratori) ----------

const ADMIN_USERS = ['admin-users']

/** Toate conturile, pentru panoul de administrare. */
export function useAdminUsers(enabled: boolean) {
  return useQuery({ queryKey: ADMIN_USERS, queryFn: api.getAdminUsers, enabled })
}

/** O acțiune pe un cont: rolul Moderator sau blocarea. */
export type AdminAction = { id: string } & ({ kind: 'moderator'; on: boolean } | { kind: 'lock'; on: boolean })

export function useAdminAction() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (a: AdminAction) => (a.kind === 'moderator' ? api.setModerator(a.id, a.on) : api.setLocked(a.id, a.on)),
    // Serverul întoarce contul actualizat: îl înlocuim direct în listă, fără o cerere nouă.
    onSuccess: (updated) =>
      client.setQueryData<AdminUser[]>(ADMIN_USERS, (list) => list?.map((u) => (u.id === updated.id ? updated : u))),
    onError: () => client.invalidateQueries({ queryKey: ADMIN_USERS }),
  })
}
