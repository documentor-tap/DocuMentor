/**
 * Estado de la interfaz (zustand). El proceso principal es la fuente de verdad de los archivos;
 * aquí vive el cuaderno abierto, el avance de estudio y lo que se está generando.
 */
import { create } from 'zustand'
import { toast } from 'sonner'
import type {
  AccionAsistente, Cuaderno, DestinoFuente, ModuloId, SesionUsuario, EstadoConfigNube, MensajeChat, EstadoIA, InfoClave, InfoContexto, Preferencias, ResultadoGeneracion,
  ResultadoSincronizacion, ResumenCuaderno, Respuesta, TipoMaterial, PresetEstudio
} from '@shared/tipos'
import { normalizarPreset } from '@shared/preset'
import { ETIQUETA_TIPO } from '@shared/tipos'
import { ajustar, MAXIMO_MENSAJES_CHAT, predeterminado, rondaDe, estaRespondida } from '@shared/material'
import { DISTRIBUCION_ORIGINAL, esLayoutOriginal, normalizarDistribucion } from '@shared/layout'
import { avisarDoku } from './components/doku/eventos'

const api = window.documentor

export type Pestana = TipoMaterial
export type PestanaAsistente = 'resumen' | 'chat'


export function valor<T>(r: Respuesta<T>): T {
  if (!r.ok) throw new Error(r.error)
  return r.valor
}

export function avisarError(e: unknown, titulo = 'Algo salió mal'): void {
  avisarDoku('error')
  toast.error(titulo, { description: e instanceof Error ? e.message : String(e), duration: 8000 })
}

interface Generacion {
  id: string
  tipo: TipoMaterial
  cantidad: number
  contextos: number
}

interface Estado {
  listo: boolean
  preferencias: Preferencias | null
  ia: EstadoIA | null
  cuota: InfoClave | null
  nube: EstadoConfigNube | null
  sincronizacion: ResultadoSincronizacion | null
  ultimoModelo: string | null

  lista: ResumenCuaderno[]
  busqueda: string
  cuaderno: Cuaderno | null
  contextos: InfoContexto[]
  guardando: 'guardado' | 'pendiente' | 'guardando' | 'error'

  pestana: Pestana
  indiceTarjeta: number
  volteada: boolean
  /** Flashcards: mostrar solo las pendientes (sin calificar o difíciles). */
  soloPendientes: boolean
  /** v2.2 · Examen: mostrar solo las preguntas sin responder o falladas. */
  soloFalladasExamen: boolean
  /** v2.2 · ventana «Mi Progreso». */
  progresoAbierto: boolean
  /** v2.2: guarda el estilo, la dificultad y los reactivos en el cuaderno abierto. */
  setPreset(p: Partial<PresetEstudio>): void
  exportarCuaderno(id: string): Promise<void>
  importarCuaderno(): Promise<void>
  indicePregunta: number
  capacidad: number
  cantidad: number
  generando: Generacion | null
  ampliado: boolean
  /** Barra lateral de cuadernos expandida (true) o plegada a una franja de iconos (false). */
  kardexAbierto: boolean
  /** Panel de Fuentes visible junto al estudio. */
  fuentesAbiertas: boolean
  alternarKardex(abierto?: boolean): void
  alternarFuentes(abiertas?: boolean): void

  /** Módulo Asistente: abierto o plegado a una franja (se recuerda en este equipo). */
  asistenteAbierto: boolean
  pestanaAsistente: PestanaAsistente
  consultaAsistente: { id: string; accion: AccionAsistente; cuadernoId: string } | null
  tituloSugerido: { cuadernoId: string; titulo: string; motor: string } | null
  alternarAsistente(abierto?: boolean): void
  setPestanaAsistente(p: PestanaAsistente): void
  consultarAsistente(accion: AccionAsistente, pregunta?: string): Promise<void>
  cancelarAsistente(): void
  limpiarChat(): void
  aplicarTituloSugerido(): Promise<void>
  paletaAbierta: boolean
  configAbierta: boolean
  /** v2.3 · pestaña de Configuración que se muestra (se recuerda mientras la app está abierta). */
  configPestana: PestanaConfig
  abrirConfig(pestana?: PestanaConfig): void
  editandoTexto: boolean

  // ---------------------------------------------------------------- v2.1
  version: string
  estadoAbierto: boolean
  perfilAbierto: boolean
  /** Se abrió el enlace de recuperación: el Perfil pide la nueva contraseña. */
  nuevaContrasena: boolean
  /** Modal «Agregar fuentes»: null = cerrado; si no, el destino preseleccionado. */
  agregarFuentes: DestinoFuente | null
  tutorialAbierto: boolean
  sesion: SesionUsuario | null
  /** v2.3 · mascota Doku: visible y con sonido (se recuerda en este equipo). */
  dokuVisible: boolean
  dokuSonido: boolean
  alternarDoku(campo: 'dokuVisible' | 'dokuSonido', valor: boolean): void
  dokuTamano: number
  setDokuTamano(px: number): void
  /** v2.3 · ancho (px) y alturas (proporciones) de los paneles, por columna; se recuerdan en este equipo. */
  tamanosPaneles: TamanosPaneles
  setTamanosPaneles(cambio: Partial<TamanosPaneles>, guardar?: boolean): void
  /** v2.3 · tamaño de letra propio de Estudio y de Fuentes (se multiplica por el tamaño general). */
  escalaPanel: Record<PanelConLetra, number>
  setEscalaPanel(panel: PanelConLetra, valor: number): void
  /** Ctrl + / Ctrl − / Ctrl 0: tamaño general del texto. */
  cambiarEscalaGeneral(delta: number | 'normal'): void
  abrirAgregarFuentes(destino?: DestinoFuente): void
  refrescarSesion(): Promise<void>
  setLayout(distribucion: ModuloId[][]): Promise<void>
  restaurarLayout(): Promise<void>
  cerrarTutorial(): void
  alternarRespaldo(id: string, activo: boolean): Promise<void>
  /** Tras cambiar la carpeta de cuadernos: vuelve a leer todo desde disco. */
  recargarCuadernos(): Promise<void>

  iniciar(): Promise<void>
  refrescarLista(): Promise<void>
  buscar(q: string): Promise<void>
  abrirCuaderno(id: string): Promise<void>
  nuevoCuaderno(titulo?: string): Promise<Cuaderno | null>
  renombrar(id: string, titulo: string): Promise<void>
  eliminar(id: string): Promise<void>
  modificar(cambio: (c: Cuaderno) => Cuaderno, inmediato?: boolean): void
  guardarAhora(): Promise<void>
  refrescarContextos(): Promise<void>
  calcularCapacidad(): Promise<void>
  generar(tipo: TipoMaterial, texto?: string): Promise<void>
  cancelarGeneracion(): void
  setPestana(p: Pestana): void
  setCantidad(n: number): void
  setPreferencias(p: Partial<Preferencias>): Promise<void>
  sincronizar(silencioso?: boolean): Promise<void>
  actualizarIA(): Promise<void>
  set(parcial: Partial<Estado>): void
}

/** Recuerda en este equipo si los paneles laterales quedaron abiertos o plegados. */
export type PestanaConfig = 'diseno' | 'ia' | 'nube' | 'almacen' | 'privacidad' | 'atajos'
/** ¿Todo está como el diseño original? (acomodo, tamaños de los paneles y letra de Estudio y Fuentes) */
export function usarDisenoOriginal(): boolean {
  return useApp((s) => esLayoutOriginal(s.preferencias?.layoutModulos) && !Object.keys(s.tamanosPaneles.anchos).length &&
    !Object.keys(s.tamanosPaneles.alturas).length && s.escalaPanel.estudio === 1 && s.escalaPanel.fuentes === 1)
}

export type PanelConLetra = 'estudio' | 'fuentes'
export interface TamanosPaneles { anchos: Record<string, number>; alturas: Record<string, number[]> }
export const ESCALA_PANEL_MIN = 0.7, ESCALA_PANEL_MAX = 1.6

function leerJson<T>(clave: string, inicial: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(clave) ?? 'null')
    return v && typeof v === 'object' ? { ...inicial, ...v } : inicial
  } catch {
    return inicial
  }
}

function leerEscala(clave: string): number {
  try {
    const n = Number(localStorage.getItem(clave))
    return n >= ESCALA_PANEL_MIN && n <= ESCALA_PANEL_MAX ? n : 1
  } catch {
    return 1
  }
}

/** Tamaño de Doku en píxeles (barra deslizable de Configuración → Diseño). */
export const DOKU_MIN = 40, DOKU_MAX = 96, DOKU_INICIAL = 56
export const limitarDoku = (px: number): number => Math.round(Math.min(DOKU_MAX, Math.max(DOKU_MIN, px)))

function leerTamanoDoku(): number {
  try {
    const v = localStorage.getItem('dm-doku-tamano')
    // Valores de la primera versión (pequeño / mediano / grande)
    const anterior: Record<string, number> = { pequeno: 44, mediano: 56, grande: 72 }
    if (v && v in anterior) return anterior[v]!
    const n = Number(v)
    return v !== null && Number.isFinite(n) ? limitarDoku(n) : DOKU_INICIAL
  } catch {
    return DOKU_INICIAL
  }
}

function leerPanel(clave: string, inicial: boolean): boolean {
  try {
    const v = localStorage.getItem(clave)
    return v === null ? inicial : v === '1'
  } catch {
    return inicial
  }
}
function guardarPanel(clave: string, valor: boolean): void {
  try { localStorage.setItem(clave, valor ? '1' : '0') } catch { /* sin almacenamiento: solo dura la sesión */ }
}
const ahoraIso = () => new Date().toISOString()
const conChat = (c: Cuaderno, mensaje: MensajeChat): Cuaderno => ({
  ...c, asistente: { resumen: c.asistente?.resumen ?? null, chat: [...(c.asistente?.chat ?? []), mensaje].slice(-MAXIMO_MENSAJES_CHAT) }
})

let temporizadorGuardado: ReturnType<typeof setTimeout> | undefined
let temporizadorNube: ReturnType<typeof setTimeout> | undefined
let temporizadorCapacidad: ReturnType<typeof setTimeout> | undefined

export const useApp = create<Estado>((set, get) => ({
  listo: false,
  preferencias: null,
  ia: null,
  cuota: null,
  nube: null,
  sincronizacion: null,
  ultimoModelo: null,
  lista: [],
  busqueda: '',
  cuaderno: null,
  contextos: [],
  guardando: 'guardado',
  pestana: 'flashcards',
  indiceTarjeta: 0,
  volteada: false,
  soloPendientes: false,
  soloFalladasExamen: false,
  progresoAbierto: false,
  setPreset(p) {
    const c = get().cuaderno
    if (!c) return
    get().modificar((x) => ({ ...x, preset: normalizarPreset({ ...normalizarPreset(x.preset), ...p }) }), true)
  },
  async exportarCuaderno(id) {
    try {
      await get().guardarAhora()
      const ruta = valor(await api.cuadernos.exportar(id))
      if (ruta) toast.success('Cuaderno exportado', { description: ruta })
    } catch (e) {
      avisarError(e, 'No se pudo exportar el cuaderno')
    }
  },
  async importarCuaderno() {
    try {
      const r = valor(await api.cuadernos.importar())
      if (!r) return
      await get().refrescarLista()
      await get().abrirCuaderno(r.cuaderno.id)
      toast.success('Cuaderno importado', {
        description: r.duplicado ? `Ya tenías un cuaderno igual; se guardó como «${r.cuaderno.titulo}».` : `«${r.cuaderno.titulo}» está listo para estudiar.`
      })
      if (get().contextos.some((x) => x.estado === 'no_encontrado')) {
        toast.warning('Faltan PDF de contexto', { description: 'Algunos PDF no están en este equipo. Ubícalos desde Fuentes.' })
      }
    } catch (e) {
      avisarError(e, 'No se pudo importar el cuaderno')
    }
  },
  indicePregunta: 0,
  capacidad: 0,
  cantidad: 8,
  generando: null,
  ampliado: false,
  kardexAbierto: leerPanel('dm-kardex-abierto', true),
  fuentesAbiertas: leerPanel('dm-fuentes-abiertas', true),
  alternarKardex: (abierto) => {
    const v = abierto ?? !get().kardexAbierto
    guardarPanel('dm-kardex-abierto', v)
    set({ kardexAbierto: v })
  },
  alternarFuentes: (abiertas) => {
    const v = abiertas ?? !get().fuentesAbiertas
    guardarPanel('dm-fuentes-abiertas', v)
    set({ fuentesAbiertas: v, ampliado: v ? false : get().ampliado })
  },
  asistenteAbierto: leerPanel('dm-asistente-abierto', true),
  pestanaAsistente: 'resumen',
  consultaAsistente: null,
  tituloSugerido: null,
  alternarAsistente: (abierto) => {
    const v = abierto ?? !get().asistenteAbierto
    guardarPanel('dm-asistente-abierto', v)
    set({ asistenteAbierto: v })
  },
  setPestanaAsistente: (p) => set({ pestanaAsistente: p }),

  async consultarAsistente(accion, pregunta) {
    const c = get().cuaderno
    if (!c || get().consultaAsistente) return
    const refs = get().contextos.filter((x) => x.estado !== 'no_encontrado')
    const texto = c.documento?.texto ?? ''
    if (!texto.trim() && !refs.length) {
      toast.warning('Sin fuentes', { description: 'Abre o pega un documento, o agrega un PDF de contexto, para usar el asistente.' })
      return
    }
    const historial = c.asistente?.chat ?? []
    if (accion === 'pregunta') {
      if (!pregunta?.trim()) return
      get().modificar((x) => conChat(x, { rol: 'usuario', texto: pregunta.trim(), fecha: ahoraIso() }), true)
    }
    const id = crypto.randomUUID()
    set({
      consultaAsistente: { id, accion, cuadernoId: c.id },
      pestanaAsistente: accion === 'pregunta' ? 'chat' : accion === 'resumen' ? 'resumen' : get().pestanaAsistente,
      tituloSugerido: accion === 'titulo' ? null : get().tituloSugerido
    })
    // Aplica el resultado al cuaderno correcto aunque el usuario haya abierto otro mientras esperaba
    const aplicar = async (cambio: (x: Cuaderno) => Cuaderno) => {
      if (get().cuaderno?.id === c.id) {
        get().modificar(cambio, true)
        return
      }
      const enDisco = valor(await api.cuadernos.cargar(c.id))
      valor(await api.cuadernos.guardar(cambio(enDisco)))
      get().refrescarLista()
    }
    try {
      const r = valor(await api.ia.asistente({
        idSolicitud: id, accion, texto, nombreDocumento: c.documento?.nombre ?? null, contextos: refs,
        pregunta: pregunta?.trim(), historial: historial.slice(-12)
      }))
      if (get().consultaAsistente?.id !== id) return
      if (accion === 'resumen') {
        await aplicar((x) => ({
          ...x,
          asistente: {
            chat: x.asistente?.chat ?? [],
            resumen: { texto: r.texto, ideas: r.ideas, motor: r.motor, fecha: ahoraIso(), fuentes: r.fuentes }
          }
        }))
      } else if (accion === 'titulo') {
        set({ tituloSugerido: { cuadernoId: c.id, titulo: r.texto, motor: r.motor } })
      } else {
        await aplicar((x) => conChat(x, { rol: 'asistente', texto: r.texto, fecha: ahoraIso(), motor: r.motor, fuentes: r.fuentes }))
      }
      avisarDoku('listo')
      if (r.aviso) toast.warning('Se usó el análisis local', { description: r.aviso, duration: 10000 })
    } catch (e) {
      if (get().consultaAsistente?.id === id) avisarError(e, 'El asistente no pudo responder')
    } finally {
      if (get().consultaAsistente?.id === id) set({ consultaAsistente: null })
    }
  },

  cancelarAsistente() {
    const q = get().consultaAsistente
    if (!q) return
    api.ia.cancelar(q.id)
    set({ consultaAsistente: null })
  },

  limpiarChat() {
    get().modificar((x) => ({ ...x, asistente: { resumen: x.asistente?.resumen ?? null, chat: [] } }), true)
  },

  async aplicarTituloSugerido() {
    const t = get().tituloSugerido
    if (!t) return
    set({ tituloSugerido: null })
    await get().renombrar(t.cuadernoId, t.titulo)
    toast.success('Cuaderno renombrado', { description: `«${t.titulo}»` })
  },

  paletaAbierta: false,
  configAbierta: false,
  configPestana: 'diseno',
  abrirConfig(pestana) {
    // Sin pestaña indicada se abre en la última que se usó
    set({ configAbierta: true, configPestana: pestana ?? get().configPestana, paletaAbierta: false })
  },
  editandoTexto: false,

  version: '',
  estadoAbierto: false,
  perfilAbierto: false,
  nuevaContrasena: false,
  agregarFuentes: null,
  tutorialAbierto: false,
  dokuVisible: leerPanel('dm-doku-visible', true),
  dokuSonido: leerPanel('dm-doku-sonido', true),
  alternarDoku(campo, v) {
    try { localStorage.setItem(campo === 'dokuVisible' ? 'dm-doku-visible' : 'dm-doku-sonido', v ? '1' : '0') } catch { /* nada */ }
    set({ [campo]: v } as Partial<Estado>)
  },
  tamanosPaneles: leerJson<TamanosPaneles>('dm-tamanos-paneles', { anchos: {}, alturas: {} }),
  setTamanosPaneles(cambio, guardarlo = true) {
    const nuevo = { ...get().tamanosPaneles, ...cambio }
    set({ tamanosPaneles: nuevo })
    if (guardarlo) try { localStorage.setItem('dm-tamanos-paneles', JSON.stringify(nuevo)) } catch { /* nada */ }
  },
  escalaPanel: { estudio: leerEscala('dm-escala-estudio'), fuentes: leerEscala('dm-escala-fuentes') },
  setEscalaPanel(panel, v) {
    const limpio = Math.round(Math.min(ESCALA_PANEL_MAX, Math.max(ESCALA_PANEL_MIN, v)) * 100) / 100
    try { localStorage.setItem(`dm-escala-${panel}`, String(limpio)) } catch { /* nada */ }
    set({ escalaPanel: { ...get().escalaPanel, [panel]: limpio } })
  },
  cambiarEscalaGeneral(delta) {
    const actual = get().preferencias?.escalaFuente ?? 1
    const nueva = delta === 'normal' ? 1 : Math.round(Math.min(1.4, Math.max(0.85, actual + delta)) * 100) / 100
    if (nueva !== actual) get().setPreferencias({ escalaFuente: nueva })
  },
  dokuTamano: leerTamanoDoku(),
  setDokuTamano(px) {
    const t = limitarDoku(px)
    try { localStorage.setItem('dm-doku-tamano', String(t)) } catch { /* nada */ }
    set({ dokuTamano: t })
  },
  sesion: null,

  abrirAgregarFuentes(destino = 'principal') {
    set({ agregarFuentes: destino, paletaAbierta: false })
  },

  async refrescarSesion() {
    try {
      const c = await api.auth.estado()
      set({ sesion: c.sesion })
    } catch {
      // sin cambios
    }
  },

  async setLayout(distribucion) {
    const limpio = normalizarDistribucion(distribucion)
    const prefs = get().preferencias
    if (prefs) set({ preferencias: { ...prefs, layoutModulos: limpio } })   // respuesta inmediata al soltar
    await get().setPreferencias({ layoutModulos: limpio })
  },

  async restaurarLayout() {
    await get().setLayout(DISTRIBUCION_ORIGINAL.map((c) => [...c]))
    // También vuelven los tamaños: anchos, alturas y letra de Estudio y Fuentes
    get().setTamanosPaneles({ anchos: {}, alturas: {} })
    get().setEscalaPanel('estudio', 1)
    get().setEscalaPanel('fuentes', 1)
    get().alternarKardex(true)
    if (get().cuaderno) get().alternarFuentes(true)
    set({ ampliado: false })
    avisarDoku('base')
    toast.success('Diseño original restaurado', { description: 'Los paneles volvieron a su lugar y a su tamaño, con la letra normal; Doku también regresó a su lugar.' })
  },

  cerrarTutorial() {
    set({ tutorialAbierto: false })
    api.app.marcarTutorial(true).catch(() => undefined)
  },

  async alternarRespaldo(id, activo) {
    try {
      const c = valor(await api.cuadernos.respaldar(id, activo))
      if (get().cuaderno?.id === id) set({ cuaderno: { ...get().cuaderno!, respaldarEnNube: c.respaldarEnNube } })
      await get().refrescarLista()
      get().sincronizar(true)
    } catch (e) {
      avisarError(e, 'No se pudo cambiar el respaldo del cuaderno')
    }
  },

  async recargarCuadernos() {
    clearTimeout(temporizadorGuardado)
    set({ cuaderno: null, contextos: [], guardando: 'guardado', busqueda: '' })
    await get().refrescarLista()
    const primero = get().lista[0]
    if (primero) await get().abrirCuaderno(primero.id)
  },

  set: (parcial) => set(parcial),

  async iniciar() {
    const [preferencias, ia, nube, info, cuenta, tutorialVisto] = await Promise.all([
      api.preferencias.obtener(), api.ia.estado(), api.nube.estado(), api.app.info(),
      api.auth.estado().catch(() => null), api.app.tutorialVisto().catch(() => true)
    ])
    set({ preferencias, ia, nube, version: info.version, sesion: cuenta?.sesion ?? null })
    // Enlaces del correo (verificar cuenta / restablecer contraseña) que Windows abre con documentor://
    api.auth.alEnlace((ev) => {
      if (!ev.ok) {
        toast.error('No se pudo usar el enlace del correo', { description: ev.mensaje, duration: 10000 })
        set({ perfilAbierto: true })
        return
      }
      set({ sesion: ev.sesion, perfilAbierto: true, nuevaContrasena: ev.tipo === 'recovery' })
      toast.success(ev.mensaje)
      if (ev.tipo === 'signup') get().sincronizar(true)
    })
    await get().refrescarLista()
    const ultimo = await api.cuadernos.ultimo()
    const lista = get().lista
    const id = lista.find((r) => r.id === ultimo)?.id ?? lista[0]?.id
    if (id) await get().abrirCuaderno(id)
    set({ listo: true })
    // Primera ejecución de la v2.1 en este equipo: el tutorial se muestra solo una vez.
    if (!tutorialVisto) setTimeout(() => set({ tutorialAbierto: true }), 600)
    if (ia.conClave) {
      api.ia.verificarClave().then((r) => r.ok && set({ cuota: r.valor })).catch(() => undefined)
    }
    if (nube.configurada) get().sincronizar(true)
  },

  async refrescarLista() {
    try {
      const q = get().busqueda
      set({ lista: valor(q ? await api.cuadernos.buscar(q) : await api.cuadernos.listar()) })
    } catch (e) {
      avisarError(e, 'No se pudo leer la lista de cuadernos')
    }
  },

  async buscar(q) {
    set({ busqueda: q })
    await get().refrescarLista()
  },

  async abrirCuaderno(id) {
    if (get().cuaderno?.id === id) return
    await get().guardarAhora()
    try {
      const c = valor(await api.cuadernos.cargar(id))
      const ronda = rondaDe(c)
      const primeraSinResponder = ronda.find((i) => !estaRespondida(c.examen[i])) ?? -1
      set({
        cuaderno: c, contextos: [], indiceTarjeta: 0, volteada: false, soloPendientes: false, soloFalladasExamen: false, editandoTexto: false,
        indicePregunta: primeraSinResponder < 0 ? (ronda[ronda.length - 1] ?? 0) : primeraSinResponder
      })
      await get().refrescarContextos()
      get().calcularCapacidad()
    } catch (e) {
      avisarError(e, 'No se pudo abrir el cuaderno')
    }
  },

  async nuevoCuaderno(titulo = 'Cuaderno nuevo') {
    await get().guardarAhora()
    try {
      const c = valor(await api.cuadernos.crear(titulo))
      set({ cuaderno: c, contextos: [], indiceTarjeta: 0, indicePregunta: 0, volteada: false, soloPendientes: false, soloFalladasExamen: false, capacidad: 0, pestana: 'flashcards' })
      await get().refrescarLista()
      return c
    } catch (e) {
      avisarError(e, 'No se pudo crear el cuaderno')
      return null
    }
  },

  async renombrar(id, titulo) {
    try {
      const c = valor(await api.cuadernos.renombrar(id, titulo))
      if (get().cuaderno?.id === id) set({ cuaderno: { ...get().cuaderno!, titulo: c.titulo, actualizadoEn: c.actualizadoEn } })
      await get().refrescarLista()
    } catch (e) {
      avisarError(e, 'No se pudo renombrar')
    }
  },

  async eliminar(id) {
    try {
      valor(await api.cuadernos.eliminar(id))
      if (get().cuaderno?.id === id) {
        clearTimeout(temporizadorGuardado)
        set({ cuaderno: null, contextos: [], guardando: 'guardado' })
      }
      await get().refrescarLista()
      const siguiente = get().lista[0]
      if (!get().cuaderno && siguiente) await get().abrirCuaderno(siguiente.id)
      get().sincronizar(true)
    } catch (e) {
      avisarError(e, 'No se pudo eliminar')
    }
  },

  modificar(cambio, inmediato = false) {
    const actual = get().cuaderno
    if (!actual) return
    set({ cuaderno: cambio(actual), guardando: 'pendiente' })
    clearTimeout(temporizadorGuardado)
    temporizadorGuardado = setTimeout(() => get().guardarAhora(), inmediato ? 0 : 700)
  },

  async guardarAhora() {
    clearTimeout(temporizadorGuardado)
    const c = get().cuaderno
    if (!c || get().guardando === 'guardado') return
    set({ guardando: 'guardando' })
    try {
      const guardado = valor(await api.cuadernos.guardar(c))
      if (get().cuaderno?.id === guardado.id) set({ cuaderno: { ...get().cuaderno!, actualizadoEn: guardado.actualizadoEn } })
      set({ guardando: get().guardando === 'guardando' ? 'guardado' : get().guardando })
      get().refrescarLista()
      if (get().nube?.configurada) {
        clearTimeout(temporizadorNube)
        temporizadorNube = setTimeout(() => get().sincronizar(true), 20_000)
      }
    } catch (e) {
      set({ guardando: 'error' })
      avisarError(e, 'No se pudo guardar el cuaderno')
    }
  },

  async refrescarContextos() {
    const c = get().cuaderno
    if (!c?.contextos.length) {
      set({ contextos: [] })
      return
    }
    try {
      set({ contextos: valor(await api.documentos.describirContextos(c.contextos)) })
    } catch (e) {
      avisarError(e, 'No se pudieron revisar los PDF de contexto')
    }
  },

  async calcularCapacidad() {
    clearTimeout(temporizadorCapacidad)
    temporizadorCapacidad = setTimeout(async () => {
      const c = get().cuaderno
      const texto = c?.documento?.texto ?? ''
      const refs = get().contextos.filter((x) => x.estado !== 'no_encontrado')
      if (!c || (!texto.trim() && !refs.length)) {
        set({ capacidad: 0 })
        return
      }
      try {
        const max = valor(await api.ia.capacidad(texto, refs))
        set({ capacidad: max, cantidad: get().cantidad > max || get().capacidad === 0 ? predeterminado(max) : get().cantidad })
      } catch {
        set({ capacidad: 0 })
      }
    }, 250)
  },

  async generar(tipo, textoSeleccion) {
    const c = get().cuaderno
    if (!c || get().generando) return
    const refs = get().contextos.filter((x) => x.estado !== 'no_encontrado')
    const texto = textoSeleccion ?? c.documento?.texto ?? ''
    if (!texto.trim() && !refs.length) {
      toast.warning('Sin fuentes', { description: 'Abre o pega un documento, o agrega un PDF de contexto, antes de generar.' })
      return
    }
    const visual = tipo === 'mapa_mental' || tipo === 'infografia'
    const cantidad = visual ? 1 : ajustar(get().cantidad, get().capacidad || 25)
    const id = crypto.randomUUID()
    set({ generando: { id, tipo, cantidad, contextos: refs.length }, pestana: tipo, ampliado: get().ampliado })
    try {
      const r: ResultadoGeneracion = valor(await api.ia.generar({ idSolicitud: id, tipo, texto, cantidad, contextos: refs, preset: normalizarPreset(c.preset) }))
      if (get().generando?.id !== id) return
      get().modificar((x) => {
        switch (r.tipo) {
          case 'flashcards': return { ...x, flashcards: r.flashcards ?? [] }
          case 'examen': return { ...x, examen: r.preguntas ?? [], rondaExamen: undefined }
          case 'mapa_mental': return { ...x, mapaMental: r.mapaMental ?? null }
          default: return { ...x, infografia: r.infografia ?? null }
        }
      }, true)
      set({ indiceTarjeta: 0, volteada: false, soloPendientes: false, soloFalladasExamen: false, indicePregunta: 0, ultimoModelo: r.usoRespaldo ? null : r.motor })
      const cuantos = r.flashcards?.length ?? r.preguntas?.length
      const titulo = cuantos !== undefined
        ? `${cuantos} ${r.tipo === 'flashcards' ? (cuantos === 1 ? 'flashcard generada' : 'flashcards generadas') : (cuantos === 1 ? 'pregunta generada' : 'preguntas generadas')}`
        : r.tipo === 'infografia' ? 'Infografía generada' : `${ETIQUETA_TIPO[r.tipo]} generado`
      avisarDoku('listo')
      toast.success(titulo, { description: `${r.motor} · ${r.segundos < 1 ? 'menos de 1 s' : `${r.segundos} s`} · guardado en el cuaderno` })
      if (r.aviso) toast.warning(r.usoRespaldo ? `Se usó ${r.motor.startsWith('Ollama') ? r.motor : 'el simulador local'}` : 'Aviso de la IA', { description: r.aviso, duration: 12000 })
      if (get().ia?.conClave) api.ia.verificarClave().then((k) => k.ok && set({ cuota: k.valor })).catch(() => undefined)
    } catch (e) {
      if (get().generando?.id === id) avisarError(e, 'No se pudo generar')
    } finally {
      if (get().generando?.id === id) set({ generando: null })
    }
  },

  cancelarGeneracion() {
    const g = get().generando
    if (!g) return
    api.ia.cancelar(g.id)
    set({ generando: null })
    toast('Generación cancelada', { description: 'Se detuvo la petición al modelo.' })
  },

  setPestana(p) {
    set({ pestana: p })
  },

  setCantidad(n) {
    set({ cantidad: ajustar(n, get().capacidad || 25) })
  },

  async setPreferencias(p) {
    const nuevas = await api.preferencias.guardar(p)
    set({ preferencias: nuevas })
  },

  async sincronizar(silencioso = false) {
    if (!get().nube?.configurada) return
    set({ sincronizacion: { estado: 'sincronizando', mensaje: 'Sincronizando…', fecha: Date.now() } })
    const r = await api.nube.sincronizar()
    set({ sincronizacion: r })
    if (/restaurado|actualizado/.test(r.mensaje)) {
      await get().refrescarLista()
      // Si el cuaderno abierto llegó más nuevo de otro equipo y aquí no hay cambios sin guardar, se recarga.
      const abierto = get().cuaderno
      const enLista = abierto && get().lista.find((x) => x.id === abierto.id)
      if (abierto && enLista && enLista.actualizadoEn > abierto.actualizadoEn && get().guardando === 'guardado') {
        try {
          const c = valor(await api.cuadernos.cargar(abierto.id))
          set({ cuaderno: c, indiceTarjeta: 0, volteada: false })
          await get().refrescarContextos()
        } catch { /* se queda la versión abierta */ }
      }
    }
    // Con cuenta, las preferencias pueden venir de otro equipo
    api.preferencias.obtener().then((p) => {
      const actual = get().preferencias
      if (!actual || p.actualizadoEn !== actual.actualizadoEn) set({ preferencias: p })
    }).catch(() => undefined)
    if (!silencioso) {
      if (r.estado === 'al_dia') toast.success('Supabase al día', { description: r.mensaje })
      else toast.error('No se pudo sincronizar', { description: r.mensaje })
    }
  },

  async actualizarIA() {
    const ia = await api.ia.estado()
    set({ ia, cuota: null })
    if (ia.conClave) api.ia.verificarClave().then((r) => r.ok && set({ cuota: r.valor })).catch(() => undefined)
    get().calcularCapacidad()
  }
}))
