/** Nome do aparelho, para a pessoa reconhecê-lo na lista. */
export function deviceName(userAgent: string): string {
  if (/iPhone/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent)) return 'iPad';
  if (/Android/.test(userAgent))
    return /Mobile/.test(userAgent) ? 'Celular Android' : 'Tablet Android';
  if (/Windows/.test(userAgent)) return 'Computador com Windows';
  if (/Macintosh/.test(userAgent)) return 'Mac';
  return 'Computador';
}
