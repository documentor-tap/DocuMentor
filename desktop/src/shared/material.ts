/**
 * Reglas del dominio portadas de la v1.2 (LimitesGeneracion, MapaMental, Infografia,
 * ConvertidorCuaderno y CuadernoEstudio). Sin dependencias de Node ni del DOM.
 */
import type {
  Cuaderno, DatosAsistente, Flashcard, MensajeChat, NivelTarjeta, Infografia, IntentoExamen, MapaMental, PreguntaExamen,
  ReferenciaContexto, ResumenCuaderno, Seccion, DatoClave, Rama, Tema, RangoPaginas, TipoReactivo, EvaluacionAbierta
} from './tipos'
import { normalizarPreset } from './preset'

// ------------------------------------------------------------------ Temas

export const TEMAS: readonly Tema[] = ['crema', 'pizarra', 'terracota']
export const NOMBRE_TEMA: Record<Tema, string> = { crema: 'Claro crema', pizarra: 'Oscuro pizarra', terracota: 'Atardecer terracota' }
/** Fondo de la ventana antes de pintar la interfaz (evita el destello al abrir). */
export const FONDO_TEMA: Record<Tema, string> = { crema: '#F7F3EE', pizarra: '#14171F', terracota: '#C68B6E' }

/** Tema efectivo: el elegido o, en perfiles anteriores, el que corresponde a su escena. */
export function temaDe(p: { tema?: Tema; escena?: string } | null | undefined): Tema {
  if (p?.tema && TEMAS.includes(p.tema)) return p.tema
  return p?.escena === 'amanecer' ? 'crema' : 'pizarra'
}
export const esTemaClaro = (t: Tema): boolean => t !== 'pizarra'
/** Escena equivalente, para que la v1.2 y versiones anteriores sigan entendiendo la preferencia. */
export const escenaDeTema = (t: Tema): 'amanecer' | 'noche' => (esTemaClaro(t) ? 'amanecer' : 'noche')

// ------------------------------------------------------------------ Límites de generación

export const MAXIMO_ABSOLUTO = 25
export const PALABRAS_POR_ELEMENTO = 20
export const NUMERO_OPCIONES = 4
export const MAXIMO_CONTEXTOS = 5
export const MAXIMO_BYTES_CONTEXTO = 10 * 1024 * 1024
export const MAXIMO_BYTES_TOTAL = 20 * 1024 * 1024
export const MAXIMO_BYTES_DOCUMENTO = 50 * 1024 * 1024
export const PALABRAS_ESTIMADAS_POR_50KB = 400
export const MAXIMO_TITULO_CUADERNO = 120

export function contarPalabras(texto: string | null | undefined): number {
  const t = (texto ?? '').trim()
  return t ? t.split(/\s+/).length : 0
}

export function maximoPorPalabras(palabras: number): number {
  if (palabras <= 0) return 0
  return Math.max(1, Math.min(MAXIMO_ABSOLUTO, Math.ceil(palabras / PALABRAS_POR_ELEMENTO)))
}

export function predeterminado(maximo: number): number {
  return Math.max(1, Math.min(8, maximo))
}

export function ajustar(cantidad: number, maximo: number): number {
  return Math.max(1, Math.min(cantidad, Math.max(1, maximo)))
}

export function formatearTamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// ------------------------------------------------------------------ Utilidades de JSON tolerante

const comoMapa = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
const comoLista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const texto = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim())
const entero = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : d)
export const recortar = (t: string, max: number): string => (t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…')

function fechaIso(v: unknown, d: string): string {
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return new Date(v).toISOString()
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v).toISOString()
  return d
}

// ------------------------------------------------------------------ Mapa mental e infografía

export const MAXIMO_RAMAS = 8
export const MAXIMO_SUBRAMAS = 6

export function mapaDesdeJson(json: unknown): MapaMental {
  const raiz = comoMapa(json)
  if (!raiz) throw new Error('El mapa mental no es un objeto JSON.')
  const ramas: Rama[] = []
  for (const r of comoLista(raiz.ramas)) {
    const rama = comoMapa(r)
    const titulo = rama ? texto(rama.titulo) : ''
    if (!titulo) continue
    const subramas = []
    for (const s of comoLista(rama!.subramas)) {
      const sub = comoMapa(s)
      const t = sub ? texto(sub.titulo) : texto(s)
      if (t) subramas.push({ titulo: recortar(t, 80), detalle: recortar(sub ? texto(sub.detalle) : '', 160) })
    }
    ramas.push({ titulo: recortar(titulo, 80), subramas: subramas.slice(0, MAXIMO_SUBRAMAS) })
  }
  const titulo = texto(raiz.titulo)
  if (!titulo) throw new Error('El título del mapa mental no puede estar vacío.')
  if (!ramas.length) throw new Error('El mapa mental necesita al menos una rama.')
  return { titulo: recortar(titulo, 80), ramas: ramas.slice(0, MAXIMO_RAMAS) }
}

export function infografiaDesdeJson(json: unknown): Infografia {
  const raiz = comoMapa(json)
  if (!raiz) throw new Error('La infografía no es un objeto JSON.')
  const datosClave: DatoClave[] = []
  for (const d of comoLista(raiz.datosClave)) {
    const dato = comoMapa(d)
    if (dato && texto(dato.valor) && texto(dato.etiqueta)) {
      datosClave.push({ valor: recortar(texto(dato.valor), 14), etiqueta: recortar(texto(dato.etiqueta), 90) })
    }
  }
  const secciones: Seccion[] = []
  for (const s of comoLista(raiz.secciones)) {
    const sec = comoMapa(s)
    if (!sec || !texto(sec.titulo)) continue
    const puntos = comoLista(sec.puntos).map((p) => texto(p).replace(/\s+/g, ' ')).filter(Boolean)
      .slice(0, 6).map((p) => recortar(p, 180))
    if (puntos.length) secciones.push({ titulo: recortar(texto(sec.titulo), 70), puntos })
  }
  const titulo = texto(raiz.titulo)
  if (!titulo) throw new Error('El título de la infografía no puede estar vacío.')
  if (!secciones.length) throw new Error('La infografía necesita al menos una sección.')
  return {
    titulo: recortar(titulo, 90),
    subtitulo: recortar(texto(raiz.subtitulo), 140),
    datosClave: datosClave.slice(0, 4),
    secciones: secciones.slice(0, 6),
    conclusion: recortar(texto(raiz.conclusion), 280)
  }
}

// ------------------------------------------------------------------ Validación de material

export function flashcardValida(f: Partial<Flashcard> | null | undefined): f is Flashcard {
  return !!f && texto(f.pregunta) !== '' && texto(f.respuesta) !== ''
}

export const OPCIONES_VF = ['Verdadero', 'Falso'] as const
/** Las preguntas sin «tipo» son de opción múltiple (formato de la v1.2 y la v2.1). */
export const tipoDe = (p: Pick<PreguntaExamen, 'tipo'>): TipoReactivo => p.tipo ?? 'opcion'
/** Calificación mínima (0–100) para contar una respuesta abierta como acierto. */
export const APROBATORIO_ABIERTA = 60

export function preguntaValida(p: Partial<PreguntaExamen> | null | undefined): p is PreguntaExamen {
  if (!p || !texto(p.enunciado) || !Array.isArray(p.opciones)) return false
  const tipo = p.tipo ?? 'opcion'
  if (tipo === 'abierta') {
    return p.opciones.length === 0 && !!texto(p.respuestaModelo) && Array.isArray(p.conceptosClave) && p.conceptosClave.length > 0
  }
  const n = tipo === 'vf' ? 2 : NUMERO_OPCIONES
  if (p.opciones.length !== n || p.opciones.some((o) => !texto(o))) return false
  return typeof p.correcta === 'number' && p.correcta >= 0 && p.correcta < n
}

/** true si el alumno ya respondió (en abiertas: si ya hay evaluación). */
export function estaRespondida(p: PreguntaExamen): boolean {
  return tipoDe(p) === 'abierta' ? !!p.evaluacion : p.seleccionada >= 0
}

/** true si la respuesta cuenta como acierto. */
export function esAcierto(p: PreguntaExamen): boolean {
  if (tipoDe(p) === 'abierta') return !!p.evaluacion && p.evaluacion.puntaje >= APROBATORIO_ABIERTA
  return p.seleccionada >= 0 && p.seleccionada === p.correcta
}

/** Borra la respuesta del alumno (reiniciar examen o repetir falladas). */
export function sinResponder(p: PreguntaExamen): PreguntaExamen {
  const { respuestaAlumno: _r, evaluacion: _e, ...resto } = p
  return { ...resto, seleccionada: -1 }
}

/** Valida un rango de páginas contra el total; null = todo el documento. */
export function rangoValido(r: unknown, total: number | null | undefined): RangoPaginas | null {
  const m = comoMapa(r)
  if (!m) return null
  const desde = entero(m.desde, 0)
  const hasta = entero(m.hasta, 0)
  if (desde < 1 || hasta < desde) return null
  if (total && total > 0) {
    if (desde > total) return null
    const h = Math.min(hasta, total)
    return desde === 1 && h === total ? null : { desde, hasta: h }
  }
  return { desde, hasta }
}

export const describirRango = (r: RangoPaginas | null | undefined, total?: number | null): string =>
  r ? `págs. ${r.desde}–${r.hasta}${total ? ` de ${total}` : ''}` : total ? `${total} ${total === 1 ? 'página' : 'páginas'}` : ''

function evaluacionDesdeJson(v: unknown): EvaluacionAbierta | undefined {
  const m = comoMapa(v)
  if (!m || typeof m.puntaje !== 'number') return undefined
  const e: EvaluacionAbierta = {
    puntaje: Math.max(0, Math.min(100, Math.round(m.puntaje))),
    retroalimentacion: recortar(texto(m.retroalimentacion), 1200),
    motor: recortar(texto(m.motor), 120) || 'Desconocido'
  }
  const enc = comoLista(m.encontrados).map(texto).filter(Boolean).slice(0, 12)
  if (enc.length) e.encontrados = enc
  return e
}

/** Lee una pregunta de examen tolerando los tres tipos (y el formato antiguo sin «tipo»). */
export function preguntaDesdeJson(json: unknown): PreguntaExamen | null {
  const m = comoMapa(json)
  if (!m) return null
  const tipo: TipoReactivo = m.tipo === 'vf' || m.tipo === 'abierta' ? m.tipo : 'opcion'
  const enunciado = texto(m.enunciado)
  const opciones = tipo === 'abierta' ? [] : comoLista(m.opciones).map(texto)
  const maxSel = tipo === 'abierta' ? 1 : tipo === 'vf' ? 2 : NUMERO_OPCIONES
  const sel = entero(m.seleccionada, -1)
  const p: PreguntaExamen = {
    enunciado, opciones, correcta: tipo === 'abierta' ? -1 : entero(m.correcta, -1), seleccionada: sel >= 0 && sel < maxSel ? sel : -1
  }
  if (tipo !== 'opcion') p.tipo = tipo
  const j = texto(m.justificacion)
  if (j) p.justificacion = recortar(j, 600)
  if (tipo === 'abierta') {
    p.respuestaModelo = recortar(texto(m.respuestaModelo), 1500)
    p.conceptosClave = comoLista(m.conceptosClave).map(texto).filter(Boolean).slice(0, 8).map((c) => recortar(c, 80))
    const r = typeof m.respuestaAlumno === 'string' ? m.respuestaAlumno.slice(0, 4000) : ''
    if (r) p.respuestaAlumno = r
    const ev = evaluacionDesdeJson(m.evaluacion)
    if (ev) { p.evaluacion = ev; p.seleccionada = 0 } else p.seleccionada = -1
  }
  return preguntaValida(p) ? p : null
}

export const letraOpcion = (i: number): string => String.fromCharCode(65 + i)

// ------------------------------------------------------------------ Cuaderno

export function esIdValido(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id)
}

export function crearCuaderno(titulo: string, id: string): Cuaderno {
  const ahora = new Date().toISOString()
  return {
    version: 1, id, titulo: normalizarTitulo(titulo), creadoEn: ahora, actualizadoEn: ahora,
    documento: null, contextos: [], flashcards: [], examen: [], mapaMental: null, infografia: null, intentos: []
  }
}

export function normalizarTitulo(titulo: string): string {
  const t = (titulo ?? '').replace(/\s+/g, ' ').trim()
  return recortar(t || 'Cuaderno sin título', MAXIMO_TITULO_CUADERNO)
}

/** Lectura tolerante del JSON de un cuaderno (equivalente a ConvertidorCuaderno.desdeMapa). */
export function cuadernoDesdeJson(json: unknown): Cuaderno {
  const raiz = comoMapa(json)
  if (!raiz) throw new Error('El cuaderno no es un objeto JSON.')
  const version = entero(raiz.version, 1)
  if (version > 1) throw new Error(`El cuaderno se guardó con una versión más nueva de DocuMentor (formato ${version}).`)
  const id = texto(raiz.id)
  if (!esIdValido(id)) throw new Error(`Identificador de cuaderno inválido: ${id}`)
  const creadoEn = fechaIso(raiz.creadoEn, new Date(0).toISOString())
  const doc = comoMapa(raiz.documento)
  const contextos: ReferenciaContexto[] = []
  for (const c of comoLista(raiz.contextos)) {
    const m = comoMapa(c)
    if (!m || !texto(m.ruta)) continue
    const ruta = texto(m.ruta)
    const ref: ReferenciaContexto = {
      nombre: texto(m.nombre) || ruta.split(/[\\/]/).pop() || ruta,
      ruta,
      tamanoBytes: Math.max(0, entero(m.tamanoBytes, 0)),
      modificadoEn: fechaIso(m.modificadoEn, new Date(0).toISOString())
    }
    const rango = rangoValido(m.paginas, null)
    if (rango) ref.paginas = rango
    contextos.push(ref)
  }
  const flashcards = comoLista(raiz.flashcards).map(comoMapa)
    .map((m) => {
      const f: Flashcard = { pregunta: texto(m?.pregunta), respuesta: texto(m?.respuesta) }
      if (NIVELES.includes(m?.nivel as NivelTarjeta)) f.nivel = m!.nivel as NivelTarjeta
      if (f.nivel && m?.repasadaEn) f.repasadaEn = fechaIso(m.repasadaEn, creadoEn)
      return f
    })
    .filter(flashcardValida)
  const examen = comoLista(raiz.examen).map(preguntaDesdeJson).filter((p): p is PreguntaExamen => p !== null)
  const ronda = [...new Set(comoLista(raiz.rondaExamen).filter((i): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < examen.length))]
  let mapaMental: MapaMental | null = null
  let infografia: Infografia | null = null
  try { if (raiz.mapaMental) mapaMental = mapaDesdeJson(raiz.mapaMental) } catch { mapaMental = null }
  try { if (raiz.infografia) infografia = infografiaDesdeJson(raiz.infografia) } catch { infografia = null }
  const intentos: IntentoExamen[] = []
  for (const i of comoLista(raiz.intentos)) {
    const m = comoMapa(i)
    const total = entero(m?.total, 0)
    const aciertos = entero(m?.aciertos, -1)
    if (!m || total <= 0 || aciertos < 0 || aciertos > total) continue
    intentos.push({ fecha: fechaIso(m.fecha, creadoEn), aciertos, total, sincronizado: m.sincronizado === true, ...(m.repaso === true ? { repaso: true } : {}) })
  }
  const asistente = asistenteDesdeJson(raiz.asistente, creadoEn)
  return {
    version: 1,
    id,
    titulo: normalizarTitulo(texto(raiz.titulo)),
    creadoEn,
    actualizadoEn: fechaIso(raiz.actualizadoEn, creadoEn),
    documento: doc && texto(doc.nombre) ? documentoDesdeJson(doc) : null,
    contextos: contextos.slice(0, MAXIMO_CONTEXTOS),
    flashcards,
    examen,
    mapaMental,
    infografia,
    intentos,
    ...(ronda.length ? { rondaExamen: ronda } : {}),
    ...(asistente ? { asistente } : {}),
    ...(raiz.respaldarEnNube === false ? { respaldarEnNube: false } : {}),
    ...(raiz.preset ? { preset: normalizarPreset(raiz.preset) } : {})
  }
}

function documentoDesdeJson(doc: Record<string, unknown>): NonNullable<Cuaderno['documento']> {
  const d: NonNullable<Cuaderno['documento']> = {
    nombre: texto(doc.nombre), ruta: doc.ruta ? texto(doc.ruta) : null, texto: typeof doc.texto === 'string' ? doc.texto : ''
  }
  const total = entero(doc.totalPaginas, 0)
  if (total > 0) d.totalPaginas = total
  const rango = rangoValido(doc.paginas, total || null)
  if (rango) d.paginas = rango
  return d
}

export const NIVELES: readonly NivelTarjeta[] = ['dificil', 'bien', 'facil']
export const ETIQUETA_NIVEL: Record<NivelTarjeta, string> = { dificil: 'Difícil', bien: 'Bien', facil: 'Fácil' }
/** Pendiente = nunca calificada o marcada como difícil. */
export const esPendiente = (f: Flashcard): boolean => !f.nivel || f.nivel === 'dificil'

/** Índices de la ronda actual del examen (repaso de falladas o el examen completo). */
export function rondaDe(c: Pick<Cuaderno, 'examen' | 'rondaExamen'>): number[] {
  const r = (c.rondaExamen ?? []).filter((i) => i >= 0 && i < c.examen.length)
  return r.length ? r : c.examen.map((_, i) => i)
}

export const MAXIMO_MENSAJES_CHAT = 60
const MAXIMO_TEXTO_MENSAJE = 8000

const listaTextos = (v: unknown, max: number, largo: number): string[] =>
  comoLista(v).map(texto).filter(Boolean).slice(0, max).map((t) => recortar(t, largo))

/** Lee el bloque «asistente» (opcional). Devuelve null si no hay nada útil. */
export function asistenteDesdeJson(json: unknown, fechaPorDefecto: string): DatosAsistente | null {
  const m = comoMapa(json)
  if (!m) return null
  const r = comoMapa(m.resumen)
  const resumen = r && texto(r.texto)
    ? {
        texto: recortar(texto(r.texto), MAXIMO_TEXTO_MENSAJE),
        ideas: listaTextos(r.ideas, 10, 400),
        motor: recortar(texto(r.motor), 120) || 'Desconocido',
        fecha: fechaIso(r.fecha, fechaPorDefecto),
        fuentes: listaTextos(r.fuentes, 6, 200)
      }
    : null
  const chat: MensajeChat[] = []
  for (const e of comoLista(m.chat)) {
    const x = comoMapa(e)
    const t = texto(x?.texto)
    if (!x || !t || (x.rol !== 'usuario' && x.rol !== 'asistente')) continue
    const msg: MensajeChat = { rol: x.rol, texto: recortar(t, MAXIMO_TEXTO_MENSAJE), fecha: fechaIso(x.fecha, fechaPorDefecto) }
    if (texto(x.motor)) msg.motor = recortar(texto(x.motor), 120)
    const fuentes = listaTextos(x.fuentes, 6, 200)
    if (fuentes.length) msg.fuentes = fuentes
    chat.push(msg)
  }
  if (!resumen && !chat.length) return null
  return { resumen, chat: chat.slice(-MAXIMO_MENSAJES_CHAT) }
}

export function resumenFuentes(c: Cuaderno): string {
  const pdf = c.contextos.length
  if (!c.documento) return pdf === 0 ? 'Sin fuentes' : `${pdf} PDF de contexto`
  return pdf === 0 ? c.documento.nombre : `${c.documento.nombre} + ${pdf} PDF`
}

export function porcentaje(i: Pick<IntentoExamen, 'aciertos' | 'total'>): number {
  return Math.round((i.aciertos * 10000) / i.total) / 100
}

export function calificacionActual(c: Cuaderno): number | null {
  // Un repaso de falladas no es la calificación del examen: cuenta el último intento completo.
  const completos = c.intentos.filter((i) => !i.repaso)
  const ultimo = completos[completos.length - 1]
  return ultimo ? Math.round(porcentaje(ultimo)) : null
}

export function resumenDe(c: Cuaderno): ResumenCuaderno {
  return {
    id: c.id, titulo: c.titulo, actualizadoEn: c.actualizadoEn, resumenFuentes: resumenFuentes(c),
    flashcards: c.flashcards.length, preguntas: c.examen.length, calificacion: calificacionActual(c),
    respaldarEnNube: c.respaldarEnNube !== false
  }
}

export function cuadernoContiene(c: Cuaderno, consulta: string): boolean {
  const q = consulta.trim().toLowerCase()
  if (!q) return true
  if (c.titulo.toLowerCase().includes(q) || resumenFuentes(c).toLowerCase().includes(q)) return true
  if ((c.documento?.texto ?? '').toLowerCase().includes(q)) return true
  if (c.flashcards.some((f) => f.pregunta.toLowerCase().includes(q) || f.respuesta.toLowerCase().includes(q))) return true
  return c.examen.some((p) => p.enunciado.toLowerCase().includes(q) || (p.respuestaModelo ?? '').toLowerCase().includes(q))
}

/** Clave corta y estable para el kárdex: letras del título + número derivado del id (p. ej. «REQ-210»). */
export function claveCuaderno(c: Pick<Cuaderno, 'id' | 'titulo'>): string {
  const sinAcentos = c.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '')
  const palabras = sinAcentos.split(/[^A-Za-z0-9]+/).filter((p) => p.length > 2)
  const letras = (palabras.length >= 3
    ? palabras.slice(0, 3).map((p) => p[0]).join('')
    : (palabras[0] ?? 'CUA').slice(0, 3)).toUpperCase().padEnd(3, 'X')
  let h = 0
  for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `${letras}-${100 + (h % 900)}`
}
