/**
 * v2.2 · Ollama (opcional): modelos que corren en el propio equipo, sin Internet ni API key.
 * Servidor local en http://localhost:11434 (se usa 127.0.0.1 porque Ollama no escucha en ::1).
 * Se intenta después de OpenRouter y antes del simulador, solo si el usuario lo activó en Configuración.
 */
import type { EstadoOllama } from '@shared/tipos'

export const URL_OLLAMA = 'http://127.0.0.1:11434'
const TIEMPO_LISTA_MS = 2500
const TIEMPO_GENERACION_MS = 180_000

/** Solo se acepta un servidor del propio equipo (la variable es para las pruebas). */
export function urlOllama(): string {
  const env = process.env.DOCUMENTOR_OLLAMA_URL ?? ''
  return /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(env) ? env : URL_OLLAMA
}

export class ErrorOllama extends Error {}

async function pedir(ruta: string, cuerpo: unknown, tiempoMs: number, senal?: AbortSignal): Promise<any> {
  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), tiempoMs)
  const cancelar = () => control.abort()
  senal?.addEventListener('abort', cancelar)
  try {
    const r = await fetch(urlOllama() + ruta, cuerpo === null
      ? { signal: control.signal }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: control.signal })
    const texto = await r.text()
    if (!r.ok) {
      let detalle = texto.slice(0, 200)
      try { detalle = JSON.parse(texto).error ?? detalle } catch { /* texto plano */ }
      throw new ErrorOllama(`Ollama respondió ${r.status}: ${detalle}`)
    }
    return JSON.parse(texto)
  } catch (e) {
    if (e instanceof ErrorOllama) throw e
    if (senal?.aborted) throw new ErrorOllama('Generación cancelada.')
    if (control.signal.aborted) throw new ErrorOllama('Ollama tardó demasiado en responder.')
    throw new ErrorOllama('No se pudo conectar con Ollama en localhost:11434. ¿Está abierto?')
  } finally {
    clearTimeout(reloj)
    senal?.removeEventListener('abort', cancelar)
  }
}

/** Modelos instalados (GET /api/tags). */
export async function estadoOllama(): Promise<EstadoOllama> {
  try {
    const json = await pedir('/api/tags', null, TIEMPO_LISTA_MS)
    const modelos: string[] = Array.isArray(json?.models)
      ? json.models.map((m: any) => (typeof m?.name === 'string' ? m.name : typeof m?.model === 'string' ? m.model : '')).filter(Boolean)
      : []
    modelos.sort((a, b) => a.localeCompare(b))
    return {
      disponible: true,
      modelos,
      mensaje: modelos.length
        ? `Ollama está activo con ${modelos.length} ${modelos.length === 1 ? 'modelo' : 'modelos'}.`
        : 'Ollama está activo pero no tiene modelos. Instala uno, por ejemplo: ollama pull llama3.2'
    }
  } catch (e) {
    return { disponible: false, modelos: [], mensaje: (e as Error).message }
  }
}

/** Chat sin streaming (POST /api/chat) pidiendo JSON. */
export async function completarOllama(modelo: string, sistema: string, usuario: string, senal?: AbortSignal): Promise<string> {
  const json = await pedir('/api/chat', {
    model: modelo,
    stream: false,
    format: 'json',
    options: { temperature: 0.3 },
    messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }]
  }, TIEMPO_GENERACION_MS, senal)
  const contenido = json?.message?.content
  if (typeof contenido !== 'string' || !contenido.trim()) throw new ErrorOllama(`El modelo local ${modelo} devolvió una respuesta vacía.`)
  return contenido
}
