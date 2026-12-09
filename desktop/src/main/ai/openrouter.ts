/**
 * Cliente de OpenRouter (porta ClienteOpenRouter de la v1.2).
 * - Solo modelos gratuitos (":free" u "openrouter/free"); cualquier otro se bloquea aquí mismo.
 * - PDF de contexto con el plugin file-parser y el motor gratuito cloudflare-ai (nunca mistral-ocr).
 */
import type { InfoClave, ReferenciaContexto } from '@shared/tipos'
import { URL_OPENROUTER, enmascarar, esModeloGratis, type ConfigIA } from '../configuracion'
import { leerBytesContexto } from '../documentos'
import { clasificarErrorRed, pedir } from '../red'
import { registrarLatenciaIA } from '../sistema'

export const MOTOR_PDF_GRATIS = 'cloudflare-ai'

export class ErrorIA extends Error {
  constructor(mensaje: string, readonly reintentable: boolean) {
    super(mensaje)
  }
}

export interface RespuestaModelo { contenido: string; modelo: string }

function mensajeDeError(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message)
  return String(error)
}

function errorHttp(codigo: number, cuerpo: string, config: ConfigIA): ErrorIA {
  let detalle = cuerpo
  try {
    const json = JSON.parse(cuerpo)
    if (json?.error) detalle = mensajeDeError(json.error)
  } catch {
    // cuerpo no JSON: se muestra recortado
  }
  if (detalle.length > 300) detalle = detalle.slice(0, 300) + '…'
  switch (codigo) {
    case 401:
      return new ErrorIA(`La API key de OpenRouter no es válida o ya fue dada de baja.\nClave usada: ${enmascarar(config.apiKey)}` +
        (config.apiKey.startsWith('sk-or-') ? '' : '\nLa clave no empieza con «sk-or-»: no parece una clave de OpenRouter.'), false)
    case 402: return new ErrorIA(`OpenRouter pide saldo para esta petición (402): ${detalle}`, true)
    case 403: return new ErrorIA(detalle.includes('agentic') ? 'Este modelo gratis solo se permite en apps de agentes (403).' : `Petición rechazada (403): ${detalle}`, true)
    case 404:
      if (detalle.includes('ZDR') || detalle.includes('data policy')) {
        return new ErrorIA('Bloqueado por tu configuración de privacidad (404): tu cuenta exige "Zero Data Retention" y los proveedores gratuitos no la cumplen. Desactívalo en openrouter.ai/settings/privacy.', false)
      }
      return new ErrorIA(`Modelo no disponible (404): ${detalle}`, true)
    case 413: return new ErrorIA('Los PDF de contexto son demasiado grandes para una sola petición (413). Quita alguno o usa archivos más ligeros.', false)
    case 429: return new ErrorIA(`Modelo gratis saturado o límite alcanzado (429). Límites: ~20 peticiones/min y 50/día sin créditos. Detalle: ${detalle}`, true)
    default: return new ErrorIA(`OpenRouter respondió ${codigo}: ${detalle}`, codigo >= 500 || codigo === 408)
  }
}

async function peticion(config: ConfigIA, metodo: 'GET' | 'POST', ruta: string, cuerpo: unknown, senal?: AbortSignal): Promise<any> {
  const limite = AbortSignal.timeout(config.timeoutSegundos * 1000)
  const senalFinal = senal ? AbortSignal.any([senal, limite]) : limite
  let respuesta: Response
  const inicio = Date.now()
  try {
    // pedir() usa la red de Chromium (certificados de Windows), igual que ConfianzaCertificados de la v1.2
    respuesta = await pedir(URL_OPENROUTER + ruta, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'X-Title': 'DocuMentor',
        Accept: 'application/json',
        ...(cuerpo ? { 'Content-Type': 'application/json; charset=utf-8' } : {})
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: senalFinal
    })
  } catch (e) {
    if (senal?.aborted) throw new ErrorIA('Generación cancelada.', false)
    const { tipo, detalle } = clasificarErrorRed(e)
    if (tipo === 'tiempo') throw new ErrorIA(`El modelo tardó demasiado en responder (más de ${config.timeoutSegundos} s).`, true)
    if (tipo === 'sin_conexion') throw new ErrorIA(`Sin conexión a Internet${detalle ? ` (${detalle})` : ''}.`, false)
    if (tipo === 'certificado') {
      throw new ErrorIA('No se pudo comprobar que la conexión con OpenRouter sea segura. Suele pasar cuando un antivirus revisa las conexiones de Internet: agrega openrouter.ai a sus excepciones.', false)
    }
    throw new ErrorIA(`Error de red al contactar OpenRouter: ${detalle || (e as Error).message}`, true)
  }
  const texto = await respuesta.text()
  if (!respuesta.ok) throw errorHttp(respuesta.status, texto, config)
  // Latencia para «Estado del Sistema»: solo las peticiones cortas (las de generación incluyen el tiempo del modelo)
  if (metodo === 'GET') registrarLatenciaIA(Date.now() - inicio, null)
  try {
    return JSON.parse(texto)
  } catch {
    throw new ErrorIA('OpenRouter devolvió una respuesta ilegible.', true)
  }
}

export async function completar(config: ConfigIA, modelo: string, sistema: string, usuario: string,
  pdfs: ReferenciaContexto[], senal?: AbortSignal): Promise<RespuestaModelo> {
  if (!esModeloGratis(modelo)) throw new ErrorIA(`El modelo «${modelo}» no es gratuito y fue bloqueado.`, true)
  let contenidoUsuario: unknown = usuario
  const cuerpo: Record<string, unknown> = { model: modelo, temperature: 0.3, max_tokens: 6000 }
  if (pdfs.length) {
    const partes: unknown[] = [{ type: 'text', text: usuario }]
    for (const pdf of pdfs) {
      let bytes: Buffer
      try {
        bytes = await leerBytesContexto(pdf)
      } catch (e) {
        throw new ErrorIA(`No se pudo leer el PDF de contexto «${pdf.nombre}»: ${(e as Error).message}`, false)
      }
      partes.push({ type: 'file', file: { filename: pdf.nombre, file_data: `data:application/pdf;base64,${bytes.toString('base64')}` } })
    }
    contenidoUsuario = partes
    cuerpo.plugins = [{ id: 'file-parser', pdf: { engine: MOTOR_PDF_GRATIS } }]
  }
  cuerpo.messages = [{ role: 'system', content: sistema }, { role: 'user', content: contenidoUsuario }]
  const inicioModelo = Date.now()
  const json = await peticion(config, 'POST', '/chat/completions', cuerpo, senal)
  if (json?.error) throw new ErrorIA(`El modelo devolvió un error: ${mensajeDeError(json.error)}`, true)
  registrarLatenciaIA(Date.now() - inicioModelo, typeof json?.model === 'string' ? json.model : modelo)
  const contenido = json?.choices?.[0]?.message?.content
  if (typeof contenido !== 'string' || !contenido.trim()) throw new ErrorIA(`El modelo ${modelo} devolvió una respuesta vacía.`, true)
  return { contenido, modelo: typeof json.model === 'string' ? json.model : modelo }
}

export async function verificarClave(config: ConfigIA): Promise<InfoClave> {
  if (!config.apiKey) throw new ErrorIA('Escribe una API key para verificarla.', false)
  const json = await peticion(config, 'GET', '/key', null)
  const d = json?.data
  if (!d || typeof d !== 'object') throw new ErrorIA('OpenRouter no devolvió información de la clave.', true)
  const diario = d.free_model_daily_requests
  const usadas = typeof diario?.used === 'number' ? diario.used : 0
  const limite = typeof diario?.limit === 'number' ? diario.limit : -1
  return {
    nombre: typeof d.label === 'string' ? d.label : '',
    planGratis: d.is_free_tier === true,
    usadasHoy: usadas,
    limiteHoy: limite,
    restantesHoy: typeof diario?.remaining === 'number' ? diario.remaining : limite - usadas
  }
}

const FAMILIAS_PREFERIDAS = ['gemma', 'llama', 'qwen', 'mistral', 'deepseek', 'gpt-oss', 'nemotron-3-super', 'glm', 'kimi']

export async function listarModelosGratis(config: ConfigIA): Promise<string[]> {
  const json = await peticion(config, 'GET', '/models', null)
  const datos: any[] = Array.isArray(json?.data) ? json.data : []
  const cero = (v: unknown) => v !== undefined && v !== null && Number(v) === 0
  const prioridad = (id: string) => {
    const m = id.toLowerCase()
    if (/(code|coder|vision|-vl|omni|audio|inkling|lightning)/.test(m)) return 2
    return FAMILIAS_PREFERIDAS.some((f) => m.includes(f)) ? 0 : 1
  }
  return datos
    .filter((m) => typeof m?.id === 'string' && m.id.endsWith(':free') && cero(m.pricing?.prompt) && cero(m.pricing?.completion)
      && (!Array.isArray(m.architecture?.output_modalities) || m.architecture.output_modalities.includes('text'))
      && !/(safety|guard)/.test(m.id))
    .map((m) => ({ id: m.id as string, contexto: typeof m.context_length === 'number' ? m.context_length : 0 }))
    .sort((a, b) => prioridad(a.id) - prioridad(b.id) || b.contexto - a.contexto)
    .map((m) => m.id)
}
