/**
 * Numărul cu substantivul acordat în română: „1 confirmare”, „5 confirmări”, „20 de confirmări”.
 * (De la 20 în sus, și la numerele care se termină în 00, româna cere „de” înainte de substantiv.)
 */
export function pluralRo(n: number, singular: string, plural: string): string {
  if (n === 1) return `1 ${singular}`
  const rest = n % 100
  const de = n !== 0 && (rest === 0 || rest >= 20) ? 'de ' : ''
  return `${n} ${de}${plural}`
}
