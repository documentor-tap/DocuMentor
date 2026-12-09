/**
 * Respaldo opcional en Supabase por PostgREST (porta ClienteSupabase + SincronizadorNube de la v1.2).
 *
 * Dos modos, el mismo código:
 * - Sin cuenta: cada petición envía x-device-id y RLS solo deja leer y escribir las filas de ese
 *   dispositivo (igual que la v1.2, docs/sprint5/supabase_esquema.sql).
 * - Con cuenta (v2.1): además va el access_token del usuario; las filas llevan user_id y se ven
 *   desde todos sus equipos. Los conflictos se resuelven por actualizado_en (gana el más reciente).
 *
 * Si la base todavía no tiene el esquema v2.1 (supabase/schema_v2.1.sql), se usa el formato de
 * la v1.2 y las funciones de cuenta avisan que falta ejecutar el SQL.
 */
import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import type {
  Cuaderno, CuadernoRemoto, DiagnosticoNube, DispositivoUsuario, EstadoCuenta, PasoDiagnosticoNube, Preferencias,
  ResultadoSincronizacion, SesionUsuario as SesionUsuarioPublica, Tema, TipoFalloNube
} from '@shared/tipos'
import {
  calificacionActual, claveCuaderno, contarPalabras, cuadernoDesdeJson, esIdValido, esTemaClaro, porcentaje, resumenFuentes, temaDe, TEMAS
} from '@shared/material'
import { aplanar, normalizarDistribucion } from '@shared/layout'
import {
  aplicarPreferenciasRemotas, configNube, idsAnteriores, nubeConfigurada, obtenerPreferencias, olvidarIdAnterior, type ConfigNube
} from '../configuracion'
import * as almacen from '../cuadernos'
import { fotoLocal, fotoMostrable, guardarFotoLocal, validarFoto } from './fotoPerfil'
import { clasificarErrorRed, pedir } from '../red'
import { registrarEvento } from '../sistema'
import { publica, sesionLocal, sesionVigente } from './auth'

const TABLA_CUADERNOS = 'cuadernos_respaldo'
const TABLA_HISTORIAL = 'historial_examenes'
const TABLA_PREFERENCIAS = 'preferencias_usuario'
const TABLA_DISPOSITIVOS = 'dispositivos_usuario'
const MAXIMO_TEXTO_NUBE = 50_000
const TAMANO_LOTE = 10
const MAXIMO_RESTAURAR = 20

class ErrorNube extends Error {
  constructor(mensaje: string, readonly tipo: TipoFalloNube, readonly sugerencia: string | null = null, readonly http: number | null = null,
    readonly codigo: string = '') {
    super(mensaje)
  }
  get sinConexion(): boolean {
    return this.tipo === 'sin_conexion' || this.tipo === 'tiempo' || this.tipo === 'certificado' || this.tipo === 'servidor'
  }
}

const ARCHIVO_ESQUEMA = 'supabase/schema_v2.1.sql'

/** Columna inexistente (esquema anterior a la v2.1): PostgreSQL 42703 o PostgREST PGRST204. */
export function esErrorDeColumna(codigo: string, mensaje: string): boolean {
  return codigo === '42703' || codigo === 'PGRST204' || /column .* does not exist|Could not find the '.*' column/i.test(mensaje)
}

// ------------------------------------------------------------------ estado local de la sincronización

interface Estado {
  origen: string
  /** id → actualizadoEn de la última versión subida (o bajada) de ese cuaderno. */
  cuadernos: Record<string, string>
  intentos: string[]
  eliminacionesPendientes: string[]
  preferencias: number
  ultimaSincronizacion: number
}

const rutaEstado = () => join(app.getPath('userData'), 'sincronizacion.json')

function cargarEstado(cfg: ConfigNube): Estado {
  const origen = `${cfg.url}|${cfg.idDispositivo}`
  const vacio: Estado = { origen, cuadernos: {}, intentos: [], eliminacionesPendientes: [], preferencias: 0, ultimaSincronizacion: 0 }
  try {
    if (!existsSync(rutaEstado())) return vacio
    const e = JSON.parse(readFileSync(rutaEstado(), 'utf8')) as Partial<Estado>
    const pendientes = Array.isArray(e.eliminacionesPendientes) ? e.eliminacionesPendientes : []
    if (e.origen !== origen) return { ...vacio, eliminacionesPendientes: pendientes }   // otro servidor: se sube todo
    return { ...vacio, ...e, eliminacionesPendientes: pendientes }
  } catch {
    return vacio
  }
}

function guardarEstado(e: Estado): void {
  try {
    writeFileSync(rutaEstado(), JSON.stringify({ version: 1, ...e }, null, 2), 'utf8')
  } catch {
    // se reintenta en la siguiente sincronización
  }
}

export function registrarEliminacion(id: string): void {
  const cfg = configNube()
  if (!nubeConfigurada(cfg)) return
  const e = cargarEstado(cfg)
  if (!e.eliminacionesPendientes.includes(id)) e.eliminacionesPendientes.push(id)
  delete e.cuadernos[id]
  guardarEstado(e)
}

/** Al reactivar el respaldo de un cuaderno, deja de estar pendiente de borrarse en la nube. */
export function cancelarEliminacion(id: string): void {
  const cfg = configNube()
  if (!nubeConfigurada(cfg)) return
  const e = cargarEstado(cfg)
  e.eliminacionesPendientes = e.eliminacionesPendientes.filter((x) => x !== id)
  delete e.cuadernos[id]
  guardarEstado(e)
}

export function ultimaSincronizacion(): number | null {
  const cfg = configNube()
  if (!nubeConfigurada(cfg)) return null
  return cargarEstado(cfg).ultimaSincronizacion || null
}

// ------------------------------------------------------------------ cliente PostgREST

const TIEMPO_MAXIMO_MS = 25_000

/** Contexto de cada petición: conexión, dispositivo y (si hay sesión) el usuario y su token. */
interface Ctx {
  cfg: ConfigNube
  token: string | null
  userId: string | null
}

function errorDeRed(cfg: ConfigNube, e: unknown): ErrorNube {
  const host = cfg.url.replace(/^https?:\/\//, '')
  const { tipo, detalle } = clasificarErrorRed(e)
  const sufijo = detalle ? ` (${detalle})` : ''
  switch (tipo) {
    case 'tiempo':
      return new ErrorNube(`La nube no respondió en ${TIEMPO_MAXIMO_MS / 1000} segundos.`, 'tiempo',
        'Tu Internet está lento o la nube se está despertando. Inténtalo de nuevo en un minuto.')
    case 'certificado':
      return new ErrorNube(`No se pudo comprobar que la conexión con la nube sea segura${sufijo}.`, 'certificado',
        'Suele pasar cuando un antivirus revisa las conexiones de Internet. Agrega *.supabase.co a sus excepciones.')
    case 'sin_conexion':
      return /NAME_NOT_RESOLVED|ENOTFOUND/.test(detalle)
        ? new ErrorNube(`No se encontró el servidor de la nube (${host}).`, 'sin_conexion',
          'Revisa tu conexión a Internet. Si tienes Internet, avisa a quien administra DocuMentor: la dirección de la nube puede estar mal.')
        : new ErrorNube('Sin conexión con la nube.', 'sin_conexion',
          'Revisa tu conexión a Internet. En redes de escuela u oficina, puede que estén bloqueando *.supabase.co.')
    default:
      return new ErrorNube(`Falló la conexión con la nube: ${detalle || (e as Error)?.message || 'error desconocido'}.`, 'otro', null)
  }
}

function errorHttp(estado: number, texto: string, tabla: string): ErrorNube {
  let detalle = texto
  let codigo = ''
  try {
    const json = JSON.parse(texto)
    detalle = json.message ?? texto
    codigo = String(json.code ?? '')
  } catch { /* no JSON */ }
  if (detalle.length > 240) detalle = detalle.slice(0, 240) + '…'
  // PostgREST responde 401 (rol anon) o 403 cuando RLS rechaza la fila: se distingue por el código 42501.
  if (codigo === '42501' || /row-level security|permission denied/i.test(detalle)) {
    return new ErrorNube(`La nube no dio permiso para guardar tus datos (${tabla}, código ${estado}).`, 'rls',
      `Avisa a quien administra DocuMentor. Para quien administra la nube: ejecuta ${ARCHIVO_ESQUEMA} en el SQL Editor (políticas RLS por cuenta y por equipo). Detalle: ${detalle}`, estado, codigo)
  }
  if (codigo === 'PGRST301' || codigo === 'PGRST303' || /JWT expired|invalid JWT/i.test(detalle)) {
    return new ErrorNube('Tu sesión venció.', 'clave', 'Vuelve a iniciar sesión en Perfil.', estado, codigo)
  }
  if (estado === 401 || estado === 403) {
    return new ErrorNube(`La nube no aceptó la conexión de esta versión de DocuMentor (código ${estado}).`, 'clave',
      `Avisa a quien administra DocuMentor. Para quien administra la nube: revisa la clave anon (Project Settings → API). Detalle: ${detalle}`, estado, codigo)
  }
  if (esErrorDeColumna(codigo, detalle)) {
    return new ErrorNube(`La base de datos de la nube no está actualizada.`, 'tabla',
      `Avisa a quien administra DocuMentor. Para quien administra la nube: ejecuta ${ARCHIVO_ESQUEMA} en el SQL Editor. Detalle: ${detalle}`, estado, codigo)
  }
  if (estado === 404 || codigo === 'PGRST205' || codigo === '42P01') {
    return codigo
      ? new ErrorNube(`A la base de datos de la nube le falta una parte (${tabla}).`, 'tabla',
        `Avisa a quien administra DocuMentor. Para quien administra la nube: ejecuta ${ARCHIVO_ESQUEMA} en el SQL Editor.`, estado, codigo)
      : new ErrorNube(`La dirección de la nube no es correcta (código ${estado}).`, 'url',
        'Avisa a quien administra DocuMentor. Para quien administra la nube: usa solo la URL del proyecto (https://<id>.supabase.co).', estado, codigo)
  }
  if (estado >= 500) {
    return new ErrorNube(`La nube tuvo una falla (código ${estado}).`, 'servidor',
      'Puede ser algo pasajero: inténtalo más tarde. Si sigue, avisa a quien administra DocuMentor (el plan gratuito se pausa tras días sin uso).', estado, codigo)
  }
  return new ErrorNube(`La nube respondió con un error (código ${estado}): ${detalle}`, 'otro', null, estado, codigo)
}

async function peticion(ctx: Ctx, metodo: string, rutaYConsulta: string, cuerpo?: unknown, prefer?: string): Promise<any> {
  const { cfg } = ctx
  let r: Response
  try {
    // pedir() usa la red de Chromium: confía en los certificados de Windows (antivirus que revisan HTTPS).
    r = await pedir(`${cfg.url}/rest/v1/${rutaYConsulta}`, {
      method: metodo,
      headers: {
        apikey: cfg.claveAnonima,
        Authorization: `Bearer ${ctx.token ?? cfg.claveAnonima}`,
        'x-device-id': cfg.idDispositivo,
        Accept: 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json; charset=utf-8' } : {})
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
    })
  } catch (e) {
    throw errorDeRed(cfg, e)
  }
  const texto = await r.text()
  if (!r.ok) throw errorHttp(r.status, texto, rutaYConsulta.split('?')[0])
  if (!texto.trim()) return []
  try {
    return JSON.parse(texto)
  } catch {
    throw new ErrorNube('Supabase devolvió una respuesta ilegible.', 'otro')
  }
}

const cod = encodeURIComponent

/** Contexto actual: con sesión si hay una vigente; si no, solo por dispositivo. */
async function contexto(cfg: ConfigNube): Promise<Ctx> {
  const t = await sesionVigente()
  return { cfg, token: t?.accessToken ?? null, userId: t?.usuario.id ?? null }
}

// ------------------------------------------------------------------ detección del esquema v2.1

let esquemaV21: boolean | null = null
let esquemaDe = ''

export function esquemaV21Detectado(): boolean | null {
  return esquemaV21
}

async function detectarEsquema(ctx: Ctx): Promise<boolean> {
  const clave = `${ctx.cfg.url}`
  if (esquemaV21 !== null && esquemaDe === clave) return esquemaV21
  try {
    await peticion(ctx, 'GET', `${TABLA_CUADERNOS}?select=id,user_id,eliminado,clave_materia,resumen_meta&limit=1`)
    esquemaV21 = true
  } catch (e) {
    if (!(e instanceof ErrorNube) || !esErrorDeColumna(e.codigo, e.message)) throw e
    esquemaV21 = false
  }
  esquemaDe = clave
  return esquemaV21
}

// ------------------------------------------------------------------ filas

/** Resumen ligero que la nube guarda aparte del JSON completo (para listar sin descargar todo). */
export function metaDe(c: Cuaderno): Record<string, unknown> {
  return {
    version: '2.1',
    flashcards: c.flashcards.length,
    preguntas: c.examen.length,
    calificacion: calificacionActual(c),
    palabras: contarPalabras(c.documento?.texto ?? ''),
    contextos: c.contextos.length,
    equipo: hostname().slice(0, 80)
  }
}

/**
 * Fila de cuadernos_respaldo. Con esquema v2.1 agrega las columnas nuevas; user_id solo va con
 * sesión: sin sesión se omite para no quitarle el dueño a un cuaderno ya reclamado por la cuenta.
 */
export function filaCuaderno(c: Cuaderno, idDispositivo: string, userId: string | null, v21: boolean): Record<string, unknown> {
  const contenido: Record<string, unknown> = JSON.parse(JSON.stringify(c))
  const doc = contenido.documento as Record<string, unknown> | null
  if (doc && typeof doc.texto === 'string' && doc.texto.length > MAXIMO_TEXTO_NUBE) {
    doc.texto = doc.texto.slice(0, MAXIMO_TEXTO_NUBE)
    doc.textoRecortado = true
  }
  const fila: Record<string, unknown> = {
    id: c.id, device_id: idDispositivo, titulo: c.titulo, resumen_fuentes: resumenFuentes(c),
    contenido_json: contenido, actualizado_en: c.actualizadoEn
  }
  if (v21) {
    fila.clave_materia = claveCuaderno(c)
    fila.resumen_meta = metaDe(c)
    fila.eliminado = false
    if (userId) fila.user_id = userId
  }
  return fila
}

export type Decision = 'subir' | 'bajar' | 'nada'

/**
 * Resolución de conflictos por actualizado_en (gana el más reciente).
 * - Sin copia remota: se sube si cambió desde el último respaldo.
 * - Copia remota borrada en otro equipo: no se toca, salvo que el cuaderno local sea posterior al borrado.
 */
export function decidirCuaderno(local: string, remoto: { actualizadoEn: string; eliminado: boolean } | null, ultimoRespaldo: string | undefined): Decision {
  const tLocal = Date.parse(local) || 0
  if (!remoto) return ultimoRespaldo && ultimoRespaldo >= local ? 'nada' : 'subir'
  const tRemoto = Date.parse(remoto.actualizadoEn) || 0
  if (remoto.eliminado) return tLocal > tRemoto ? 'subir' : 'nada'
  if (tRemoto > tLocal) return 'bajar'
  if (tLocal > tRemoto) return 'subir'
  return 'nada'
}

function filaPreferencias(ctx: Ctx, v21: boolean): Record<string, unknown> {
  const prefs = obtenerPreferencias()
  const fila: Record<string, unknown> = {
    device_id: ctx.cfg.idDispositivo,
    tema: esTemaClaro(temaDe(prefs)) ? 'claro' : 'oscuro',   // la v1.2 solo entiende claro/oscuro
    escala_fuente: prefs.escalaFuente,
    densidad: prefs.densidad,
    modelo_preferido: prefs.modeloPreferido,
    actualizado_en: new Date(prefs.actualizadoEn || Date.now()).toISOString()
  }
  if (v21) {
    fila.escala_texto = prefs.escalaFuente
    // El tema completo (crema, pizarra, terracota) viaja aquí porque «tema» es claro/oscuro para la v1.2.
    // «orden» (lista plana) lo leen las versiones 2.1 y 2.2; «columnas» guarda los paneles apilados (v2.3).
    const columnas = normalizarDistribucion(prefs.layoutModulos)
    fila.layout_modulos = { orden: aplanar(columnas), columnas, tema: temaDe(prefs) }
    if (ctx.userId) fila.user_id = ctx.userId
  }
  return fila
}

/** Convierte la fila remota de preferencias en un cambio local. */
export function preferenciasDesdeFila(f: any): Partial<Preferencias> {
  const cambio: Partial<Preferencias> = {}
  const escala = Number(f?.escala_texto ?? f?.escala_fuente)
  if (Number.isFinite(escala) && escala > 0) cambio.escalaFuente = escala
  if (f?.densidad === 'comoda' || f?.densidad === 'compacta') cambio.densidad = f.densidad
  if (f?.modelo_preferido === null || (typeof f?.modelo_preferido === 'string' && f.modelo_preferido.endsWith(':free'))) {
    cambio.modeloPreferido = f.modelo_preferido
  }
  const lm = f?.layout_modulos
  if (lm && (Array.isArray(lm.columnas) || Array.isArray(lm.orden))) cambio.layoutModulos = normalizarDistribucion(Array.isArray(lm.columnas) ? lm.columnas : lm.orden)
  if (lm && TEMAS.includes(lm.tema as Tema)) cambio.tema = lm.tema as Tema
  else if (f?.tema === 'claro' || f?.tema === 'oscuro') cambio.tema = f.tema === 'claro' ? 'crema' : 'pizarra'
  if (cambio.tema) cambio.escena = esTemaClaro(cambio.tema) ? 'amanecer' : 'noche'
  return cambio
}

// ------------------------------------------------------------------ pasos de la sincronización

/**
 * Tras vincular el ID de la v1.2 se borran las filas que esta app subió con su ID anterior: si no, ese
 * cuaderno seguiría «perteneciendo» al ID viejo y la clave primaria (id) bloquearía el nuevo respaldo.
 * Cada borrado va con la cabecera del ID viejo y sin sesión, así que RLS lo permite.
 */
async function limpiarIdsAnteriores(ctx: Ctx): Promise<void> {
  for (const viejo of idsAnteriores()) {
    if (viejo === ctx.cfg.idDispositivo) { olvidarIdAnterior(viejo); continue }
    const ctxViejo: Ctx = { cfg: { ...ctx.cfg, idDispositivo: viejo }, token: null, userId: null }
    try {
      for (const tabla of [TABLA_CUADERNOS, TABLA_HISTORIAL, TABLA_PREFERENCIAS]) {
        await peticion(ctxViejo, 'DELETE', `${tabla}?device_id=eq.${cod(viejo)}`, undefined, 'return=minimal')
      }
      olvidarIdAnterior(viejo)
    } catch (e) {
      if (e instanceof ErrorNube && e.sinConexion) throw e
    }
  }
}

const reclamados = new Set<string>()

/** Con sesión: registra este equipo en la cuenta y le pasa las filas anónimas de este dispositivo. */
async function prepararCuenta(ctx: Ctx): Promise<void> {
  if (!ctx.userId) return
  await peticion(ctx, 'POST', `${TABLA_DISPOSITIVOS}?on_conflict=user_id,device_id`, [{
    user_id: ctx.userId, device_id: ctx.cfg.idDispositivo, nombre_equipo: hostname().slice(0, 80), ultima_conexion: new Date().toISOString()
  }], 'resolution=merge-duplicates,return=minimal')
  const clave = `${ctx.userId}|${ctx.cfg.idDispositivo}`
  if (reclamados.has(clave)) return
  const filtro = `device_id=eq.${cod(ctx.cfg.idDispositivo)}&user_id=is.null`
  for (const tabla of [TABLA_CUADERNOS, TABLA_HISTORIAL, TABLA_PREFERENCIAS]) {
    await peticion(ctx, 'PATCH', `${tabla}?${filtro}`, { user_id: ctx.userId }, 'return=minimal')
  }
  reclamados.add(clave)
  registrarEvento('cuenta', 'ok', 'Este equipo quedó unido a tu cuenta y sus respaldos ahora están en ella.')
}

/**
 * Sube un lote de cuadernos. Si RLS rechaza el lote, se reintenta uno por uno: el cuaderno cuyo id ya
 * existe en la nube a nombre de otro dispositivo o cuenta se omite (y se informa) sin frenar a los demás.
 */
async function subirLote(ctx: Ctx, lote: Cuaderno[], omitidos: Cuaderno[], v21: boolean): Promise<Cuaderno[]> {
  const ruta = `${TABLA_CUADERNOS}?on_conflict=id`
  const prefer = 'resolution=merge-duplicates,return=minimal'
  const fila = (c: Cuaderno) => filaCuaderno(c, ctx.cfg.idDispositivo, ctx.userId, v21)
  try {
    await peticion(ctx, 'POST', ruta, lote.map(fila), prefer)
    return lote
  } catch (e) {
    if (!(e instanceof ErrorNube) || e.tipo !== 'rls') throw e
  }
  const subidos: Cuaderno[] = []
  for (const c of lote) {
    try {
      await peticion(ctx, 'POST', ruta, [fila(c)], prefer)
      subidos.push(c)
    } catch (e) {
      if (!(e instanceof ErrorNube) || e.tipo !== 'rls') throw e
      omitidos.push(c)
    }
  }
  if (!subidos.length && omitidos.length === lote.length && lote.length > 1) {
    // Ninguno pasó: no es un conflicto puntual sino las políticas mismas.
    throw new ErrorNube(`La nube no dio permiso para guardar ninguno de tus cuadernos.`, 'rls',
      `Avisa a quien administra DocuMentor. Para quien administra la nube: ejecuta ${ARCHIVO_ESQUEMA} en el SQL Editor (políticas RLS por cuenta y por equipo).`)
  }
  return subidos
}

interface FilaRemota { id: string; device_id: string; actualizado_en: string; eliminado?: boolean }

async function descargarCuaderno(ctx: Ctx, id: string): Promise<Cuaderno> {
  const datos: any[] = await peticion(ctx, 'GET', `${TABLA_CUADERNOS}?select=contenido_json&id=eq.${cod(id)}`)
  if (!datos.length) throw new Error('El respaldo ya no existe en la nube.')
  const c = cuadernoDesdeJson(datos[0]?.contenido_json)
  if (c.id !== id) throw new Error('El respaldo pertenece a otro cuaderno.')
  return c
}

/** Guarda en este equipo la copia de la nube, con la fecha del respaldo. */
async function guardarDescargado(c: Cuaderno, estado: Estado): Promise<Cuaderno> {
  const doc = c.documento as (Cuaderno['documento'] & { textoRecortado?: boolean }) | null
  if (doc) delete doc.textoRecortado
  const guardado = await almacen.guardar({ ...c, respaldarEnNube: true }, { conservarFecha: true })
  estado.cuadernos[guardado.id] = guardado.actualizadoEn
  return guardado
}

let enProceso: Promise<ResultadoSincronizacion> | null = null

export function sincronizar(): Promise<ResultadoSincronizacion> {
  enProceso ??= ejecutar().finally(() => { enProceso = null })
  return enProceso
}

async function ejecutar(): Promise<ResultadoSincronizacion> {
  const cfg = configNube()
  if (!nubeConfigurada(cfg)) {
    return cfg.problema
      ? { estado: 'error', mensaje: cfg.problema, fecha: Date.now() }
      : { estado: 'desactivada', mensaje: 'La nube no está configurada: tus cuadernos se guardan solo en este equipo.', fecha: Date.now() }
  }
  const estado = cargarEstado(cfg)
  let subidos = 0, intentos = 0, eliminados = 0, restaurados = 0, actualizados = 0
  const omitidos: Cuaderno[] = []
  let avisoEsquema = ''
  try {
    const ctxAnonimo: Ctx = { cfg, token: null, userId: null }
    await limpiarIdsAnteriores(ctxAnonimo)
    let ctx = await contexto(cfg)
    const v21 = await detectarEsquema(ctx)
    if (ctx.userId && !v21) {
      // Sin el esquema v2.1 la base no conoce user_id: se respalda como dispositivo y se avisa.
      ctx = ctxAnonimo
      avisoEsquema = ` Tu cuenta aún no puede usarse porque la base de datos de la nube no está actualizada; se respaldó solo para este equipo (quien administra DocuMentor debe ejecutar ${ARCHIVO_ESQUEMA}).`
    }
    if (ctx.userId) await prepararCuenta(ctx)
    if (ctx.userId) await subirFotoPendiente(ctx).catch(() => { /* se reintenta en la siguiente */ })

    // 1. Borrados pendientes (con cuenta se marcan como eliminados para que los otros equipos lo sepan)
    for (const id of [...estado.eliminacionesPendientes]) {
      if (ctx.userId) {
        await peticion(ctx, 'PATCH', `${TABLA_CUADERNOS}?id=eq.${cod(id)}`,
          { eliminado: true, actualizado_en: new Date().toISOString() }, 'return=minimal')
      } else {
        await peticion(ctx, 'DELETE', `${TABLA_CUADERNOS}?id=eq.${cod(id)}&device_id=eq.${cod(cfg.idDispositivo)}`, undefined, 'return=minimal')
      }
      estado.eliminacionesPendientes = estado.eliminacionesPendientes.filter((x) => x !== id)
      eliminados++
    }

    // 2. Qué hay en la nube (solo metadatos)
    const columnas = v21 ? 'id,device_id,actualizado_en,eliminado' : 'id,device_id,actualizado_en'
    const filtroRemoto = ctx.userId ? '' : `&device_id=eq.${cod(cfg.idDispositivo)}`
    const remotas: FilaRemota[] = await peticion(ctx, 'GET', `${TABLA_CUADERNOS}?select=${columnas}${filtroRemoto}`)
    const porId = new Map(remotas.filter((f) => esIdValido(f?.id)).map((f) => [f.id, f]))

    // 3. Cuadernos locales: subir, bajar o nada
    const locales = await almacen.listar()
    const cambiados: Cuaderno[] = []
    for (const r of locales) {
      if (!r.respaldarEnNube) continue
      const remota = porId.get(r.id)
      // Sin cuenta se mantiene el criterio de la v1.2: subir lo que cambió desde el último respaldo.
      const decision: Decision = ctx.userId
        ? decidirCuaderno(r.actualizadoEn, remota ? { actualizadoEn: remota.actualizado_en, eliminado: remota.eliminado === true } : null, estado.cuadernos[r.id])
        : (estado.cuadernos[r.id] && estado.cuadernos[r.id] >= r.actualizadoEn ? 'nada' : 'subir')
      if (decision === 'subir') {
        try { cambiados.push(await almacen.cargar(r.id)) } catch { /* dañado: no se sube */ }
      } else if (decision === 'bajar') {
        try {
          await guardarDescargado(await descargarCuaderno(ctx, r.id), estado)
          actualizados++
        } catch { /* respaldo dañado: se conserva el local */ }
      }
    }
    const respaldados: Cuaderno[] = []
    for (let i = 0; i < cambiados.length; i += TAMANO_LOTE) {
      for (const c of await subirLote(ctx, cambiados.slice(i, i + TAMANO_LOTE), omitidos, v21)) {
        estado.cuadernos[c.id] = c.actualizadoEn
        respaldados.push(c)
        subidos++
      }
    }

    // 4. Historial de exámenes
    const filas: Record<string, unknown>[] = []
    const claves: string[] = []
    for (const c of respaldados) {
      for (const it of c.intentos) {
        // Los repasos de falladas son locales: el historial de la nube solo guarda exámenes completos.
        if (it.repaso) continue
        const clave = `${c.id}|${Date.parse(it.fecha)}`
        if (estado.intentos.includes(clave)) continue
        const fila: Record<string, unknown> = {
          device_id: cfg.idDispositivo, cuaderno_id: c.id, titulo_cuaderno: c.titulo, aciertos: it.aciertos,
          total_preguntas: it.total, porcentaje: porcentaje(it), fecha_intento: it.fecha
        }
        if (v21) {
          fila.calificacion = porcentaje(it)
          fila.fecha = it.fecha
          if (ctx.userId) fila.user_id = ctx.userId
        }
        filas.push(fila)
        claves.push(clave)
      }
    }
    if (filas.length) await peticion(ctx, 'POST', TABLA_HISTORIAL, filas, 'return=minimal')
    estado.intentos.push(...claves)
    intentos = filas.length

    // 5. Preferencias: con cuenta se adoptan las más recientes de cualquier equipo
    if (ctx.userId && v21) {
      const ultimas: any[] = await peticion(ctx, 'GET',
        `${TABLA_PREFERENCIAS}?select=*&user_id=eq.${cod(ctx.userId)}&order=actualizado_en.desc&limit=1`)
      const f = ultimas[0]
      const fecha = Date.parse(f?.actualizado_en ?? '') || 0
      if (f && f.device_id !== cfg.idDispositivo && fecha > obtenerPreferencias().actualizadoEn) {
        aplicarPreferenciasRemotas(preferenciasDesdeFila(f), fecha)
        estado.preferencias = fecha
        registrarEvento('nube', 'info', 'Se aplicaron las preferencias más recientes de la cuenta.')
      }
    }
    const prefs = obtenerPreferencias()
    if (prefs.actualizadoEn > 0 && estado.preferencias < prefs.actualizadoEn) {
      await peticion(ctx, 'POST', `${TABLA_PREFERENCIAS}?on_conflict=device_id`, [filaPreferencias(ctx, v21)], 'resolution=merge-duplicates,return=minimal')
      estado.preferencias = prefs.actualizadoEn
    }

    // 6. Respaldos de ESTE dispositivo que ya no están en el equipo (p. ej. tras reinstalar)
    const idsLocales = new Set(locales.map((r) => r.id))
    for (const fila of remotas) {
      const id = fila?.id
      if (!esIdValido(id) || fila.device_id !== cfg.idDispositivo || fila.eliminado === true) continue
      if (idsLocales.has(id) || estado.eliminacionesPendientes.includes(id) || restaurados >= MAXIMO_RESTAURAR) continue
      try {
        await guardarDescargado(await descargarCuaderno(ctx, id), estado)
        restaurados++
      } catch {
        // respaldo dañado: se ignora
      }
    }

    estado.ultimaSincronizacion = Date.now()
    guardarEstado(estado)
    const partes: string[] = []
    if (subidos) partes.push(`${subidos} ${subidos === 1 ? 'cuaderno subido' : 'cuadernos subidos'}`)
    if (actualizados) partes.push(`${actualizados} ${actualizados === 1 ? 'actualizado' : 'actualizados'} desde otro equipo`)
    if (intentos) partes.push(`${intentos} ${intentos === 1 ? 'intento' : 'intentos'} de examen`)
    if (eliminados) partes.push(`${eliminados} ${eliminados === 1 ? 'eliminado' : 'eliminados'}`)
    if (restaurados) partes.push(`${restaurados} ${restaurados === 1 ? 'restaurado' : 'restaurados'} desde la nube`)
    let mensaje = partes.length ? partes.join(', ') + '.' : 'Todo al día.'
    if (omitidos.length) {
      const nombres = omitidos.slice(0, 3).map((c) => `«${c.titulo}»`).join(', ') + (omitidos.length > 3 ? '…' : '')
      mensaje += ` ${omitidos.length === 1 ? 'Se omitió 1 cuaderno que' : `Se omitieron ${omitidos.length} cuadernos que`} ya está${omitidos.length === 1 ? '' : 'n'} ` +
        `respaldado${omitidos.length === 1 ? '' : 's'} desde otro equipo: ${nombres}. Si es la versión anterior (v1.2) en esta computadora, en Configuración usa «Unir con la versión anterior (v1.2)».`
    }
    mensaje += avisoEsquema
    registrarEvento('nube', avisoEsquema || omitidos.length ? 'info' : 'ok', `Sincronización${ctx.userId ? ' con cuenta' : ''}: ${mensaje}`)
    return { estado: 'al_dia', mensaje, fecha: Date.now() }
  } catch (e) {
    guardarEstado(estado)
    const err = e instanceof ErrorNube ? e : new ErrorNube((e as Error).message, 'otro')
    const mensaje = err.sugerencia ? `${err.message} ${err.sugerencia}` : err.message
    registrarEvento('nube', 'error', mensaje)
    return { estado: err.sinConexion ? 'sin_conexion' : 'error', mensaje, fecha: Date.now() }
  }
}

// ------------------------------------------------------------------ cuenta: dispositivos y cuadernos de otros equipos

async function ctxConCuenta(): Promise<Ctx> {
  const cfg = configNube()
  if (!nubeConfigurada(cfg)) throw new Error('Supabase no está configurado en esta versión.')
  const ctx = await contexto(cfg)
  if (!ctx.userId) throw new Error('Inicia sesión para ver los cuadernos de tus otros equipos.')
  if (!(await detectarEsquema(ctx))) throw new Error(`La base de datos de la nube no está actualizada (quien administra DocuMentor debe ejecutar ${ARCHIVO_ESQUEMA}).`)
  return ctx
}

const textoError = (e: unknown) => (e instanceof ErrorNube && e.sugerencia ? `${e.message} ${e.sugerencia}` : (e as Error).message)

export async function listarDispositivos(): Promise<DispositivoUsuario[]> {
  try {
    const ctx = await ctxConCuenta()
    const filas: any[] = await peticion(ctx, 'GET', `${TABLA_DISPOSITIVOS}?select=device_id,nombre_equipo,ultima_conexion&order=ultima_conexion.desc`)
    return filas.filter((f) => typeof f?.device_id === 'string').map((f) => ({
      deviceId: f.device_id, nombreEquipo: String(f.nombre_equipo ?? ''), ultimaConexion: String(f.ultima_conexion ?? ''),
      esEste: f.device_id === ctx.cfg.idDispositivo
    }))
  } catch (e) {
    throw new Error(textoError(e))
  }
}

/** Datos de la cuenta para el modal Perfil (los dispositivos son opcionales: sin red, lista vacía). */
export async function estadoCuenta(): Promise<EstadoCuenta> {
  const sesion = publica(sesionLocal())
  if (!sesion) return { sesion: null, esquemaV21, dispositivos: [] }
  let dispositivos: DispositivoUsuario[] = []
  try { dispositivos = await listarDispositivos() } catch { /* sin red o sin esquema */ }
  // Foto de perfil puesta desde otro equipo: se trae una vez y se guarda aquí (v2.3)
  if (fotoLocal(sesion.id) === undefined) {
    try {
      const ctx = await ctxConCuenta()
      const filas: any[] = await peticion(ctx, 'GET', `perfiles?select=avatar_url&id=eq.${cod(sesion.id)}`)
      const foto = fotoMostrable(filas[0]?.avatar_url)
      if (foto) guardarFotoLocal(sesion.id, foto)
    } catch { /* sin red: se intenta la próxima vez */ }
  }
  return { sesion: publica(sesionLocal()), esquemaV21, dispositivos }
}

/**
 * Pone o quita la foto de perfil (v2.3). Siempre queda en este equipo; si hay red y esquema v2.1, también en
 * public.perfiles para que se vea en los demás equipos de la cuenta.
 */
export async function cambiarFotoPerfil(foto: unknown): Promise<{ sesion: SesionUsuarioPublica; mensaje: string }> {
  const valida = validarFoto(foto)
  const t = await sesionVigente()
  if (!t) throw new Error('Inicia sesión para poner una foto de perfil.')
  guardarFotoLocal(t.usuario.id, valida)
  let mensaje = valida ? 'Foto de perfil actualizada.' : 'Foto de perfil quitada.'
  try {
    const ctx = await ctxConCuenta()
    await peticion(ctx, 'PATCH', `perfiles?id=eq.${cod(t.usuario.id)}`, { avatar_url: valida }, 'return=minimal')
  } catch {
    mensaje += ' Se guardó en este equipo; se verá en tus otros equipos cuando haya conexión con la nube.'
    pendienteFoto = true
  }
  registrarEvento('cuenta', 'ok', mensaje)
  return { sesion: publica(t)!, mensaje }
}

/** Si la foto no se pudo subir, se reintenta en la siguiente sincronización con cuenta. */
let pendienteFoto = false
async function subirFotoPendiente(ctx: Ctx): Promise<void> {
  if (!pendienteFoto || !ctx.userId) return
  const foto = fotoLocal(ctx.userId)
  if (foto === undefined) return
  await peticion(ctx, 'PATCH', `perfiles?id=eq.${cod(ctx.userId)}`, { avatar_url: foto }, 'return=minimal')
  pendienteFoto = false
}

/** Cuadernos de la cuenta que no están en este equipo o cuya copia en la nube es más reciente. */
export async function listarRemotos(): Promise<CuadernoRemoto[]> {
  try {
    const ctx = await ctxConCuenta()
    const [filas, equipos, locales] = await Promise.all([
      peticion(ctx, 'GET', `${TABLA_CUADERNOS}?select=id,device_id,titulo,resumen_fuentes,clave_materia,resumen_meta,actualizado_en` +
        `&eliminado=eq.false&order=actualizado_en.desc&limit=200`) as Promise<any[]>,
      peticion(ctx, 'GET', `${TABLA_DISPOSITIVOS}?select=device_id,nombre_equipo`) as Promise<any[]>,
      almacen.listar()
    ])
    const nombres = new Map(equipos.map((d) => [d.device_id, String(d.nombre_equipo ?? '')]))
    const localPorId = new Map(locales.map((r) => [r.id, r]))
    const salida: CuadernoRemoto[] = []
    for (const f of filas) {
      if (!esIdValido(f?.id)) continue
      const local = localPorId.get(f.id)
      if (local && (!local.respaldarEnNube || (Date.parse(local.actualizadoEn) || 0) >= (Date.parse(f.actualizado_en) || 0))) continue
      const meta = f.resumen_meta && typeof f.resumen_meta === 'object' ? f.resumen_meta : {}
      salida.push({
        id: f.id, titulo: String(f.titulo ?? 'Cuaderno'), resumenFuentes: String(f.resumen_fuentes ?? ''),
        claveMateria: typeof f.clave_materia === 'string' ? f.clave_materia : null, actualizadoEn: String(f.actualizado_en ?? ''),
        deviceId: String(f.device_id ?? ''), nombreEquipo: nombres.get(f.device_id) || (typeof meta.equipo === 'string' ? meta.equipo : null),
        flashcards: Number(meta.flashcards) || 0, preguntas: Number(meta.preguntas) || 0, existeLocal: !!local
      })
    }
    return salida
  } catch (e) {
    throw new Error(textoError(e))
  }
}

/** Descarga un cuaderno de la cuenta a este equipo (reemplaza la copia local si existe). */
export async function restaurarCuaderno(id: string): Promise<Cuaderno> {
  if (!esIdValido(id)) throw new Error('Identificador de cuaderno inválido.')
  try {
    const ctx = await ctxConCuenta()
    const estado = cargarEstado(ctx.cfg)
    const c = await guardarDescargado(await descargarCuaderno(ctx, id), estado)
    guardarEstado(estado)
    registrarEvento('nube', 'ok', `Cuaderno «${c.titulo}» restaurado en este equipo.`)
    return c
  } catch (e) {
    throw new Error(textoError(e))
  }
}

// ------------------------------------------------------------------ diagnóstico («Probar conexión»)

/**
 * Comprueba la conexión paso a paso sin tocar los cuadernos:
 * 1) URL y clave bien formadas, 2) servidor y clave, 3) que existan las tablas,
 * 4) que RLS acepte x-device-id (upsert de la fila de preferencias de ESTE dispositivo, la misma que sube la sincronización),
 * 5) si la base ya tiene el esquema v2.1 (cuentas).
 */
export async function probarConexion(): Promise<DiagnosticoNube> {
  const inicio = Date.now()
  const cfg = configNube()
  const pasos: PasoDiagnosticoNube[] = []
  const host = cfg.url ? cfg.url.replace(/^https?:\/\//, '') : null
  const fin = (fallo: TipoFalloNube | null, mensaje: string, sugerencia: string | null = null): DiagnosticoNube => {
    registrarEvento('nube', fallo ? 'error' : 'ok', `Prueba de conexión: ${mensaje}`)
    return { ok: !fallo, host, milisegundos: Date.now() - inicio, pasos, mensaje, sugerencia, fallo }
  }

  if (!cfg.url && !cfg.claveAnonima && !cfg.problema) {
    pasos.push({ nombre: 'Configuración', ok: false, detalle: 'Esta compilación no incluye URL ni clave de Supabase.' })
    return fin('sin_configurar', 'El respaldo en la nube no está configurado.',
      'Compila la app con SUPABASE_URL y SUPABASE_ANON_KEY (archivo .env.local o documentor.properties).')
  }
  if (!nubeConfigurada(cfg)) {
    pasos.push({ nombre: 'Configuración', ok: false, detalle: cfg.problema ?? 'Configuración incompleta.' })
    const tipo: TipoFalloNube = /clave|service_role|secret/i.test(cfg.problema ?? '') ? 'clave' : 'url'
    return fin(tipo, cfg.problema ?? 'Configuración incompleta.', 'Corrige el valor en .env.local o documentor.properties y vuelve a compilar.')
  }
  pasos.push({ nombre: 'Configuración', ok: true, detalle: `URL ${host} y clave anónima con formato válido.` })
  const ctx: Ctx = { cfg, token: null, userId: null }

  const ejecutarPaso = async (nombre: string, tarea: () => Promise<string>): Promise<ErrorNube | null> => {
    try {
      pasos.push({ nombre, ok: true, detalle: await tarea() })
      return null
    } catch (e) {
      const err = e instanceof ErrorNube ? e : new ErrorNube((e as Error).message, 'otro')
      pasos.push({ nombre, ok: false, detalle: err.message })
      return err
    }
  }

  let err = await ejecutarPaso('Servidor y clave', async () => {
    const t0 = Date.now()
    await peticion(ctx, 'GET', `${TABLA_PREFERENCIAS}?select=device_id&limit=1`)
    return `Supabase respondió en ${Date.now() - t0} ms y aceptó la clave.`
  })
  if (err) return fin(err.tipo, err.message, err.sugerencia)

  err = await ejecutarPaso('Tablas', async () => {
    for (const t of [TABLA_CUADERNOS, TABLA_HISTORIAL]) await peticion(ctx, 'GET', `${t}?select=id&limit=1`)
    return `${TABLA_CUADERNOS}, ${TABLA_HISTORIAL} y ${TABLA_PREFERENCIAS} existen.`
  })
  if (err) return fin(err.tipo, err.message, err.sugerencia)

  esquemaV21 = null   // se vuelve a detectar en la prueba
  const v21 = await detectarEsquema(ctx).catch(() => false)

  err = await ejecutarPaso('Permisos (RLS)', async () => {
    const filas: any[] = await peticion(ctx, 'POST', `${TABLA_PREFERENCIAS}?on_conflict=device_id`, [filaPreferencias(ctx, v21)],
      'resolution=merge-duplicates,return=representation')
    if (!Array.isArray(filas) || filas[0]?.device_id !== cfg.idDispositivo) {
      throw new ErrorNube('Supabase guardó la fila de prueba pero no la devolvió para este dispositivo.', 'rls',
        `Revisa que documentor_device_id() lea la cabecera x-device-id (${ARCHIVO_ESQUEMA}).`)
    }
    return `Escritura y lectura permitidas para el dispositivo ${cfg.idDispositivo.slice(0, 8)} (x-device-id).`
  })
  if (err) return fin(err.tipo, err.message, err.sugerencia)

  pasos.push({
    nombre: 'Cuentas (v2.1)', ok: true,
    detalle: v21 ? 'La base tiene el esquema v2.1: se pueden usar cuentas y sincronizar entre equipos.'
      : `La base usa el esquema de la v1.2: el respaldo funciona por dispositivo. Para cuentas, ejecuta ${ARCHIVO_ESQUEMA}.`
  })
  return fin(null, `Conexión correcta con ${host}.`)
}
