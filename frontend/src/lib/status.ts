import { BadgeCheck, CircleCheckBig, CircleX, Clock3, Construction, type LucideIcon } from 'lucide-react'
import { REJECTED_TTL_HOURS, type Report, type ReportStatus } from '@/api/types'
import { pluralRo } from './plural'

interface StatusMeta {
  label: string
  /** Culoare din paleta Okabe–Ito (distinctă și pentru daltoniști). */
  color: string
  /** Iconița + eticheta fac ca statusul să nu depindă doar de culoare. */
  icon: LucideIcon
  /** Culoarea iconiței pe cerc: albă sau închisă, cea cu contrast ≥ 3:1 (WCAG pentru grafică). */
  iconColor: string
}

const LIGHT = '#FFFFFF'
const DARK = '#111827'

export const STATUS_META: Record<ReportStatus, StatusMeta> = {
  // Galben (Okabe–Ito), nu portocaliu: portocaliul e acum culoarea de accent a aplicației.
  in_verificare: { label: 'În verificare', color: '#F0E442', icon: Clock3, iconColor: DARK },
  verificat: { label: 'Verificat', color: '#0072B2', icon: BadgeCheck, iconColor: LIGHT },
  in_reparatie: { label: 'În reparație', color: '#CC79A7', icon: Construction, iconColor: DARK },
  reparat: { label: 'Reparat', color: '#009E73', icon: CircleCheckBig, iconColor: LIGHT },
  // Roșu (cerut de autor), nu din Okabe–Ito: roșul-portocaliu de acolo s-ar confunda cu accentul.
  // Respinsele nu apar pe hartă; roșul se vede în dashboard și în „Rapoartele mele”. Alb pe el: 4,8:1.
  respins: { label: 'Respins', color: '#DC2626', icon: CircleX, iconColor: LIGHT },
}

/** Statusurile afișate pe hartă și în legendă (cele respinse apar doar în detaliu). */
export const MAP_STATUSES: ReportStatus[] = ['in_verificare', 'verificat', 'in_reparatie', 'reparat']

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
}

const HOUR_MS = 3_600_000

/** Momentul în care un raport respins va fi șters automat (24 h după respingere); null dacă nu e respins. */
export function deletionTime(r: Pick<Report, 'status' | 'statusHistory'>): Date | null {
  if (r.status !== 'respins') return null
  const rejected = r.statusHistory.findLast((h) => h.status === 'respins')
  return rejected ? new Date(Date.parse(rejected.at) + REJECTED_TTL_HOURS * HOUR_MS) : null
}

/** „Se șterge automat în 5 ore” (pentru autorul unui raport respins). */
export function deletionLabel(r: Pick<Report, 'status' | 'statusHistory'>): string {
  const t = deletionTime(r)
  if (!t) return ''
  const hours = Math.ceil((t.getTime() - Date.now()) / HOUR_MS)
  return hours <= 1 ? 'Se șterge automat în mai puțin de o oră' : `Se șterge automat în ${pluralRo(hours, 'oră', 'ore')}`
}
