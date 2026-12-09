/**
 * Configuración de la app y manejo seguro de credenciales.
 *
 * - API key de OpenRouter: la guardada desde la app (cifrada con safeStorage, DPAPI en Windows)
 *   tiene prioridad; si no hay, se usa la variable de entorno OPENROUTER_API_KEY (igual que la v1.2).
 * - Supabase: SUPABASE_URL / SUPABASE_ANON_KEY o lo guardado desde la app.
 * - Las claves nunca salen del proceso principal: la interfaz solo recibe versiones enmascaradas.
 */
import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { EstadoConfigNube, EstadoIA, Preferencias } from '@shared/tipos'
import { analizarClaveAnon, limpiarClave, normalizarUrlSupabase, proyectoDeUrl } from './credenciales'
import { escenaDeTema, temaDe } from '@shared/material'
import { normalizarDistribucion } from '@shared/layout'

export const ROUTER_GRATIS = 'openrouter/free'
export const URL_OPENROUTER = 'https://openrouter.ai/api/v1'

/** DOCUMENTOR_PERFIL permite correr pruebas con una carpeta aislada (nunca la usa el usuario final). */
export const carpetaDocumentor = (): string =>
  process.env.DOCUMENTOR_PERFIL ? join(process.env.DOCUMENTOR_PERFIL, '.documentor') : join(homedir(), '.documentor')
/** Carpeta de la v1.2 y de esta versión por omisión: ~/.documentor/cuadernos. */
export const carpetaCuadernosPredeterminada = (): string => join(carpetaDocumentor(), 'cuadernos')

/** v2.1: el usuario puede mover sus cuadernos a otra carpeta (Configuración > Almacenamiento). */
export function carpetaCuadernos(): string {
  let elegida: string | undefined
  try {
    elegida = leer().almacen?.carpeta
  } catch {
    elegida = undefined   // fuera de Electron (pruebas): carpeta por omisión
  }
  return elegida && elegida.trim() ? elegida : carpetaCuadernosPredeterminada()
}

interface ArchivoConfig {
  version: 1
  preferencias: Preferencias
  openrouter: { modelos: string[]; descubrirModelos: boolean; timeoutSegundos: number; maxCaracteres: number }
  claveOpenRouter?: string        // cifrada (base64) con safeStorage
  supabase: {
    url: string
    claveAnonima?: string
    idDispositivo: string | null
    /** ID tomado del documentor.properties de la v1.2: así las dos apps son el mismo dispositivo en la nube. */
    vinculadoV12?: string
    /** IDs usados antes de vincular: sus filas en Supabase se borran en la siguiente sincronización. */
    idsAnteriores?: string[]
  }
  ultimoCuaderno: string | null
  /** v2.1: sesión de Supabase Auth cifrada con safeStorage (ver credenciales.ts). */
  sesion?: string
  /** v2.1: el tutorial interactivo ya se mostró en este equipo. */
  tutorialVisto?: boolean
  /** v2.1: carpeta de cuadernos elegida por el usuario (ausente = ~/.documentor/cuadernos). */
  almacen?: { carpeta?: string }
  /** v2.1: correos que pidieron desde este equipo un enlace de verificación o recuperación (documentor://auth). */
  enlacesPendientes?: EnlacePendiente[]
}

export interface EnlacePendiente {
  correo: string
  tipo: 'signup' | 'recovery'
  desde: number
}

const PREFERENCIAS_INICIALES: Preferencias = {
  escena: 'amanecer', tema: 'crema', escalaFuente: 1, densidad: 'comoda', modeloPreferido: null, actualizadoEn: 0
}

let cache: ArchivoConfig | null = null

const rutaConfig = (): string => join(app.getPath('userData'), 'config.json')

export function esModeloGratis(id: string | null | undefined): boolean {
  return !!id && (id.endsWith(':free') || id === ROUTER_GRATIS)
}

export { limpiarClave }

function cifrar(valor: string): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('El sistema no ofrece almacenamiento cifrado para guardar la clave.')
  return safeStorage.encryptString(valor).toString('base64')
}

function descifrar(valor: string | undefined): string {
  if (!valor) return ''
  try {
    return safeStorage.decryptString(Buffer.from(valor, 'base64'))
  } catch {
    return ''
  }
}

function leer(): ArchivoConfig {
  if (cache) return cache
  let datos: Partial<ArchivoConfig> = {}
  try {
    if (existsSync(rutaConfig())) datos = JSON.parse(readFileSync(rutaConfig(), 'utf8'))
  } catch {
    datos = {}
  }
  cache = {
    version: 1,
    // Perfiles anteriores a los temas: se respeta su modo claro/oscuro en lugar del tema inicial
    preferencias: datos.preferencias
      ? { ...PREFERENCIAS_INICIALES, ...datos.preferencias, tema: temaDe(datos.preferencias) }
      : { ...PREFERENCIAS_INICIALES },
    openrouter: {
      modelos: [ROUTER_GRATIS], descubrirModelos: true, timeoutSegundos: 90, maxCaracteres: 15000,
      ...(datos.openrouter ?? {})
    },
    claveOpenRouter: datos.claveOpenRouter,
    supabase: { url: '', idDispositivo: null, ...(datos.supabase ?? {}) },
    ultimoCuaderno: datos.ultimoCuaderno ?? null,
    sesion: typeof datos.sesion === 'string' ? datos.sesion : undefined,
    tutorialVisto: datos.tutorialVisto === true,
    almacen: datos.almacen && typeof datos.almacen.carpeta === 'string' ? { carpeta: datos.almacen.carpeta } : {}
  }
  return cache
}

function guardar(): void {
  const datos = leer()
  mkdirSync(app.getPath('userData'), { recursive: true })
  const tmp = rutaConfig() + '.tmp'
  writeFileSync(tmp, JSON.stringify(datos, null, 2), 'utf8')
  renameSync(tmp, rutaConfig())
}

// ------------------------------------------------------------------ Preferencias

export function obtenerPreferencias(): Preferencias {
  return { ...leer().preferencias }
}

export function guardarPreferencias(p: Partial<Preferencias>): Preferencias {
  const datos = leer()
  const escala = typeof p.escalaFuente === 'number' ? Math.min(1.4, Math.max(0.85, p.escalaFuente)) : datos.preferencias.escalaFuente
  const cambio = { ...p }
  if (p.layoutModulos !== undefined) cambio.layoutModulos = normalizarDistribucion(p.layoutModulos)
  if (p.tema) cambio.escena = escenaDeTema(p.tema)            // la escena acompaña al tema (compatibilidad)
  else if (p.escena) cambio.tema = temaDe({ escena: p.escena })
  datos.preferencias = { ...datos.preferencias, ...cambio, escalaFuente: escala, actualizadoEn: Date.now() }
  guardar()
  return obtenerPreferencias()
}

/** Aplica preferencias que llegaron de la nube sin marcar un cambio local (conserva su fecha). */
export function aplicarPreferenciasRemotas(p: Partial<Preferencias>, fecha: number): Preferencias {
  const datos = leer()
  datos.preferencias = { ...datos.preferencias, ...p, actualizadoEn: fecha }
  if (p.layoutModulos !== undefined) datos.preferencias.layoutModulos = normalizarDistribucion(p.layoutModulos)
  if (typeof p.escalaFuente === 'number') datos.preferencias.escalaFuente = Math.min(1.4, Math.max(0.85, p.escalaFuente))
  guardar()
  return obtenerPreferencias()
}

// ------------------------------------------------------------------ v2.1: tutorial, sesión y carpeta

export function tutorialVisto(): boolean {
  return leer().tutorialVisto === true
}

export function enlacesPendientes(): EnlacePendiente[] {
  const v = leer().enlacesPendientes
  return Array.isArray(v) ? v.filter((e) => e && typeof e.correo === 'string' && typeof e.desde === 'number') : []
}

export function guardarEnlacesPendientes(lista: EnlacePendiente[]): void {
  leer().enlacesPendientes = lista.slice(-10)
  guardar()
}

export function marcarTutorial(visto: boolean): void {
  leer().tutorialVisto = visto
  guardar()
}

/** Sesión cifrada tal como está en config.json (la descifra nube/auth.ts). */
export function sesionGuardada(): string | null {
  return leer().sesion ?? null
}

export function guardarSesionCifrada(valor: string | null): void {
  const datos = leer()
  if (valor) datos.sesion = valor
  else delete datos.sesion
  guardar()
}

/** null = volver a la carpeta por omisión. */
export function establecerCarpetaCuadernos(ruta: string | null): void {
  const datos = leer()
  datos.almacen = ruta ? { carpeta: ruta } : {}
  guardar()
}

/** safeStorage como Cifrador (credenciales.ts lo recibe inyectado para poder probarlo). */
export const cifradorSistema = {
  disponible: (): boolean => safeStorage.isEncryptionAvailable(),
  cifrar: (texto: string): Buffer => safeStorage.encryptString(texto),
  descifrar: (datos: Buffer): string => safeStorage.decryptString(datos)
}

export function ultimoCuaderno(): string | null {
  return leer().ultimoCuaderno
}

export function recordarCuaderno(id: string | null): void {
  leer().ultimoCuaderno = id
  guardar()
}

// ------------------------------------------------------------------ OpenRouter

export interface ConfigIA {
  apiKey: string
  origen: 'app' | 'entorno' | null
  modelos: string[]
  descartados: string[]
  descubrirModelos: boolean
  timeoutSegundos: number
  maxCaracteres: number
}

export function configIA(): ConfigIA {
  const datos = leer()
  const guardada = limpiarClave(descifrar(datos.claveOpenRouter))
  const entorno = limpiarClave(process.env.OPENROUTER_API_KEY ?? '')
  const apiKey = guardada || entorno
  const aceptados = new Set<string>()
  const descartados: string[] = []
  const preferido = datos.preferencias.modeloPreferido
  for (const m of [...(preferido ? [preferido] : []), ...datos.openrouter.modelos]) {
    const t = m.trim()
    if (!t) continue
    if (esModeloGratis(t)) aceptados.add(t)
    else descartados.push(t)
  }
  if (!aceptados.size) aceptados.add(ROUTER_GRATIS)
  return {
    apiKey,
    origen: guardada ? 'app' : entorno ? 'entorno' : null,
    modelos: [...aceptados],
    descartados,
    descubrirModelos: datos.openrouter.descubrirModelos,
    timeoutSegundos: Math.min(600, Math.max(10, datos.openrouter.timeoutSegundos)),
    maxCaracteres: Math.min(200000, Math.max(1000, datos.openrouter.maxCaracteres))
  }
}

/** v2.2: Ollama solo se usa si está activo y tiene un modelo elegido. */
export function configOllama(): { activo: boolean; modelo: string | null } {
  const o = leer().preferencias.ollama
  const modelo = typeof o?.modelo === 'string' && o.modelo.trim() ? o.modelo.trim() : null
  return { activo: o?.activo === true && !!modelo, modelo }
}

export function enmascarar(clave: string): string {
  if (!clave) return ''
  if (clave.length <= 14) return '•'.repeat(clave.length)
  return `${clave.slice(0, 10)}…${clave.slice(-4)}`
}

export function estadoIA(): EstadoIA {
  const c = configIA()
  return {
    conClave: !!c.apiKey, origenClave: c.origen, claveEnmascarada: c.apiKey ? enmascarar(c.apiKey) : null,
    modelos: c.modelos, descartados: c.descartados, maxCaracteres: c.maxCaracteres
  }
}

export function guardarClaveOpenRouter(clave: string | null): void {
  const datos = leer()
  const limpia = limpiarClave(clave ?? '')
  datos.claveOpenRouter = limpia ? cifrar(limpia) : undefined
  guardar()
}

// ------------------------------------------------------------------ Supabase

export interface ConfigNube {
  url: string
  claveAnonima: string
  idDispositivo: string
  origen: 'integrada' | 'app' | 'entorno' | null
  /** Problema detectado al leer la configuración (URL o clave mal formadas); null si está bien. */
  problema: string | null
}

/** Conexión incluida al compilar (electron.vite.config.ts). En las pruebas no existe y queda vacía. */
const URL_INTEGRADA = typeof __SUPABASE_URL__ === 'string' ? __SUPABASE_URL__ : ''
const CLAVE_INTEGRADA = typeof __SUPABASE_ANON_KEY__ === 'string' ? __SUPABASE_ANON_KEY__ : ''

function construir(urlCruda: string, claveCruda: string, idDispositivo: string, origen: ConfigNube['origen']): ConfigNube {
  const u = normalizarUrlSupabase(urlCruda)
  const k = analizarClaveAnon(claveCruda)
  let problema = u.error ?? k.error
  if (!problema && u.url && !k.clave) problema = 'Falta la clave anónima de Supabase.'
  if (!problema && k.clave && !u.url) problema = 'Falta la URL del proyecto de Supabase.'
  const ref = proyectoDeUrl(u.url)
  if (!problema && ref && k.proyecto && k.proyecto.toLowerCase() !== ref) {
    problema = `La clave anónima es del proyecto «${k.proyecto}», pero la URL apunta a «${ref}».`
  }
  return { url: u.url, claveAnonima: k.clave, idDispositivo, origen: u.url || k.clave ? origen : null, problema }
}

const ID_VALIDO = /^[A-Za-z0-9-]{8,64}$/

/** Lee usuario.device.id de un documentor.properties de la v1.2 (null si no existe o no es válido). */
export function idDeProperties(ruta: string): string | null {
  try {
    if (!existsSync(ruta)) return null
    for (const linea of readFileSync(ruta, 'utf8').split(/\r?\n/)) {
      const m = /^\s*usuario\.device\.id\s*[=:]\s*(.*?)\s*$/.exec(linea)
      if (m && ID_VALIDO.test(m[1])) return m[1]
    }
  } catch { /* ilegible: se ignora */ }
  return null
}

/**
 * Escribe (o reemplaza) usuario.device.id en un documentor.properties conservando el resto del archivo
 * byte a byte. Usa ISO-8859-1, la codificación de java.util.Properties, igual que la v1.2.
 */
export function guardarIdEnProperties(ruta: string, id: string): void {
  if (!ID_VALIDO.test(id)) throw new Error('El código de equipo no es válido.')
  const linea = `usuario.device.id=${id}`
  let texto = existsSync(ruta) ? readFileSync(ruta, 'latin1') : ''
  const salto = texto.includes('\r\n') || !texto ? '\r\n' : '\n'
  const patron = /^[ \t]*usuario\.device\.id[ \t]*(?:[=:].*)?$/m
  if (patron.test(texto)) texto = texto.replace(patron, linea)
  else texto += (texto && !texto.endsWith('\n') ? salto : '') + linea + salto
  mkdirSync(dirname(ruta), { recursive: true })
  const tmp = `${ruta}.tmp`
  writeFileSync(tmp, texto, 'latin1')
  renameSync(tmp, ruta)
}

/**
 * Punto de encuentro entre versiones: ~/.documentor/documentor.properties. Está fuera de AppData (Windows
 * no lo redirige ni lo borra al desinstalar) y la v1.2 lo lee como una de sus ubicaciones de configuración.
 */
export const rutaPropertiesCompartido = (): string => join(carpetaDocumentor(), 'documentor.properties')

/**
 * La v1.2 (Java) y esta versión comparten la carpeta de cuadernos. Si cada una usa un ID de dispositivo
 * distinto, Supabase rechaza (RLS) los cuadernos que la otra ya respaldó. Se busca el ID primero junto al
 * proyecto Java (donde la v1.2 lo guarda) y al final en el archivo compartido de ~/.documentor.
 */
function buscarIdV12(): string | null {
  const entorno = (process.env.DOCUMENTOR_DEVICE_ID ?? '').trim()
  if (ID_VALIDO.test(entorno)) return entorno
  const candidatos = [
    join(process.cwd(), 'documentor.properties'),
    join(app.getAppPath(), '..', 'documentor.properties'),        // desarrollo: desktop/ dentro del proyecto Java
    join(dirname(process.execPath), 'documentor.properties'),      // junto al ejecutable
    rutaPropertiesCompartido()
  ]
  for (const ruta of candidatos) {
    const id = idDeProperties(ruta)
    if (id) return id
  }
  return null
}

/** Deja el ID en el archivo compartido para que lo encuentre una reinstalación o la otra versión. */
function compartirId(id: string): void {
  try {
    if (idDeProperties(rutaPropertiesCompartido()) !== id) guardarIdEnProperties(rutaPropertiesCompartido(), id)
  } catch {
    // sin permisos de escritura: la app sigue con el ID guardado en su propia configuración
  }
}

/** Usa el ID de la v1.2 como ID de este dispositivo; el anterior queda pendiente de limpieza en la nube. */
export function vincularIdDispositivo(nuevo: string): boolean {
  if (!ID_VALIDO.test(nuevo)) throw new Error('El código de equipo no es válido.')
  compartirId(nuevo)   // antes que nada: si no, la siguiente búsqueda volvería al ID compartido anterior
  const datos = leer()
  const actual = datos.supabase.idDispositivo
  datos.supabase.vinculadoV12 = nuevo
  if (actual === nuevo) { guardar(); return false }
  if (actual && ID_VALIDO.test(actual)) {
    datos.supabase.idsAnteriores = [...new Set([...(datos.supabase.idsAnteriores ?? []), actual])].filter((x) => x !== nuevo)
  }
  datos.supabase.idDispositivo = nuevo
  guardar()
  return true
}

export function idsAnteriores(): string[] {
  return [...(leer().supabase.idsAnteriores ?? [])]
}

export function olvidarIdAnterior(id: string): void {
  const datos = leer()
  datos.supabase.idsAnteriores = (datos.supabase.idsAnteriores ?? []).filter((x) => x !== id)
  guardar()
}

export function configNube(): ConfigNube {
  const datos = leer()
  // DOCUMENTOR_SIN_NUBE=1 apaga la nube en las pruebas automáticas para no escribir en la base real.
  const sinNube = process.env.DOCUMENTOR_SIN_NUBE === '1'
  if (!sinNube) {
    const v12 = buscarIdV12()
    if (v12 && v12 !== datos.supabase.idDispositivo) vincularIdDispositivo(v12)
  }
  let id = datos.supabase.idDispositivo
  if (!id || !ID_VALIDO.test(id)) {
    id = randomUUID()
    datos.supabase.idDispositivo = id
    guardar()
  }
  if (!sinNube) compartirId(id)
  // 1. La conexión integrada en la app: el usuario no tiene que configurar nada.
  if (sinNube) {
    // Solo pruebas e2e: un Supabase simulado en 127.0.0.1 (nunca el proyecto real ni otra máquina).
    const prueba = process.env.DOCUMENTOR_SUPABASE_PRUEBA ?? ''
    if (/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(prueba)) return { url: prueba, claveAnonima: 'anon-de-prueba', idDispositivo: id, origen: 'entorno', problema: null }
    return { url: '', claveAnonima: '', idDispositivo: id, origen: null, problema: null }
  }
  if (URL_INTEGRADA.trim() && CLAVE_INTEGRADA.trim()) return construir(URL_INTEGRADA, CLAVE_INTEGRADA, id, 'integrada')
  // 2. Respaldo para compilaciones sin Supabase: lo guardado por versiones anteriores o las variables de entorno.
  const urlApp = datos.supabase.url.trim()
  const claveApp = descifrar(datos.supabase.claveAnonima).trim()
  if (urlApp && claveApp) return construir(urlApp, claveApp, id, 'app')
  return construir(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_ANON_KEY ?? '', id, 'entorno')
}

export function nubeConfigurada(c: ConfigNube = configNube()): boolean {
  return !c.problema && !!c.url && !!c.claveAnonima
}

export function estadoConfigNube(): EstadoConfigNube {
  const c = configNube()
  const ok = nubeConfigurada(c)
  return {
    configurada: ok, host: c.url ? c.url.replace(/^https?:\/\//, '') : null, idDispositivo: c.idDispositivo,
    origen: c.origen, problema: c.problema, vinculadoV12: leer().supabase.vinculadoV12 === c.idDispositivo
  }
}

export function guardarNube(url: string, claveAnonima: string): void {
  const datos = leer()
  const u = normalizarUrlSupabase(url)
  const k = analizarClaveAnon(claveAnonima)
  if (u.error || k.error) throw new Error((u.error ?? k.error) as string)
  datos.supabase.url = u.url
  datos.supabase.claveAnonima = k.clave ? cifrar(k.clave) : undefined
  guardar()
}
