/**
 * Peticiones HTTPS del proceso principal.
 *
 * Se usa la red de Chromium (net.fetch) y no el fetch de Node: Chromium confía en el almacén de
 * certificados de Windows, igual que el navegador. Así funciona aunque un antivirus (Kaspersky, Avast,
 * ESET…) revise las conexiones HTTPS con su propio certificado raíz, que Node no conoce.
 * Es el equivalente de ConfianzaCertificados (Java + Windows-ROOT) de la v1.2.
 */
import { app, net } from 'electron'

export function pedir(url: string, init: RequestInit): Promise<Response> {
  // En las pruebas (fuera de Electron) se usa el fetch de Node.
  if (app?.isReady?.() && net?.fetch) return net.fetch(url, init)
  return fetch(url, init)
}

export type TipoErrorRed = 'cancelado' | 'tiempo' | 'sin_conexion' | 'certificado' | 'otro'

export function clasificarErrorRed(e: unknown, cancelado = false): { tipo: TipoErrorRed; detalle: string } {
  const err = e as Error & { cause?: { code?: string; message?: string } }
  const texto = `${err?.message ?? ''} ${err?.cause?.code ?? ''} ${err?.cause?.message ?? ''}`
  const detalle = (texto.match(/net::ERR_[A-Z_]+/)?.[0] ?? err?.cause?.code ?? err?.message ?? '').trim()
  if (cancelado) return { tipo: 'cancelado', detalle }
  if (err?.name === 'TimeoutError' || /TIMED_OUT|ETIMEDOUT/.test(texto)) return { tipo: 'tiempo', detalle }
  if (/CERT|SSL|TLS|UNABLE_TO_(GET|VERIFY)|SELF_SIGNED/i.test(texto)) return { tipo: 'certificado', detalle }
  if (/INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NAME_RESOLUTION|ADDRESS_UNREACHABLE|NETWORK_CHANGED|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|CONNECTION_REFUSED|PROXY/.test(texto)) {
    return { tipo: 'sin_conexion', detalle }
  }
  return { tipo: 'otro', detalle }
}
