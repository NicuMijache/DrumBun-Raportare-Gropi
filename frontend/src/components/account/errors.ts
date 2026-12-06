import { ApiError } from '@/api'

/** Codurile de eroare ale ASP.NET Core Identity, traduse în română. */
const IDENTITY_MESSAGES: Record<string, string> = {
  DuplicateEmail: 'Există deja un cont cu acest email.',
  DuplicateUserName: 'Există deja un cont cu acest email.',
  InvalidEmail: 'Adresa de email nu e validă.',
  PasswordMismatch: 'Parola actuală nu e corectă.',
  AccountLocked: 'Contul tău a fost blocat de un administrator.',
  // administrare
  ProtectedAccount: 'Contul unui administrator nu poate fi blocat.',
  NotAdmin: 'Doar administratorii au acces.',
  // confirmări
  OwnReport: 'Nu îți poți confirma propria groapă: ești deja autorul ei.',
  StatusNotConfirmable: 'Groapa nu mai poate fi confirmată (e reparată sau respinsă).',
  PasswordTooShort: 'Parola trebuie să aibă minimum 8 caractere.',
  PasswordRequiresUpper: 'Parola trebuie să conțină o literă mare.',
  PasswordRequiresLower: 'Parola trebuie să conțină o literă mică.',
  PasswordRequiresDigit: 'Parola trebuie să conțină o cifră.',
  PasswordRequiresNonAlphanumeric: 'Parola trebuie să conțină un simbol (ex. ! sau #).',
}

/** Transformă o eroare de la API în mesaje pe înțelesul utilizatorului. */
export function errorMessages(error: unknown, fallback: string): string[] {
  if (error instanceof ApiError) {
    const known = Object.keys(error.errors)
      .map((code) => IDENTITY_MESSAGES[code])
      .filter(Boolean)
    if (known.length) return known
    if (error.status === 401) return ['Email sau parolă greșită.']
    if (error.status === 429) return ['Prea multe încercări. Așteaptă puțin și încearcă din nou.']
  }
  return [fallback]
}
