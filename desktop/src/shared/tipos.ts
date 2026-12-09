/**
 * Modelo compartido entre el proceso principal y la interfaz.
 * El formato de Cuaderno es el mismo JSON que escribe la v1.2 en Java
 * (~/.documentor/cuadernos/<id>.json), así ambas versiones leen los mismos cuadernos.
 */

export type TipoMaterial = 'flashcards' | 'examen' | 'mapa_mental' | 'infografia'

export const ETIQUETA_TIPO: Record<TipoMaterial, string> = {
  flashcards: 'Flashcards',
  examen: 'Examen',
  mapa_mental: 'Mapa mental',
  infografia: 'Infografía'
}

/** Autoevaluación de una tarjeta (repaso espaciado sencillo). Sin nivel = pendiente. */
export type NivelTarjeta = 'dificil' | 'bien' | 'facil'

export interface Flashcard {
  pregunta: string
  respuesta: string
  nivel?: NivelTarjeta
  repasadaEn?: string         // ISO-8601 de la última calificación
}

/**
 * v2.2: tipo de reactivo. Ausente = 'opcion' (los exámenes de la v1.2 y la v2.1 siguen igual).
 * - opcion: 4 opciones, una correcta.
 * - vf: opciones ['Verdadero', 'Falso'], correcta 0 o 1, con justificación.
 * - abierta: sin opciones (correcta = -1); se califica de 0 a 100 con respuestaModelo y conceptosClave.
 */
export type TipoReactivo = 'opcion' | 'vf' | 'abierta'

export interface EvaluacionAbierta {
  puntaje: number             // 0–100
  retroalimentacion: string
  motor: string
  /** Conceptos clave que sí aparecen en la respuesta (evaluación local). */
  encontrados?: string[]
}

export interface PreguntaExamen {
  enunciado: string
  opciones: string[]          // 4 (opción múltiple), 2 (V/F) o 0 (abierta)
  correcta: number            // índice de la opción correcta; -1 en abiertas
  seleccionada: number        // -1 = sin responder (en abiertas: 0 = ya evaluada)
  /** Por qué la opción correcta es correcta, según la fuente (opcional). */
  justificacion?: string
  tipo?: TipoReactivo
  /** Abierta: respuesta de referencia y conceptos que se esperan. */
  respuestaModelo?: string
  conceptosClave?: string[]
  respuestaAlumno?: string
  evaluacion?: EvaluacionAbierta
}

/** v2.2: estrategia pedagógica con la que se generó o se generará el material. */
export type EstiloPedagogico = 'equilibrado' | 'memorizacion' | 'casos' | 'feynman'
export type Dificultad = 'introductorio' | 'intermedio' | 'avanzado'
export interface PresetEstudio {
  estilo: EstiloPedagogico
  dificultad: Dificultad
  /** Tipos de reactivo del examen (al menos uno). */
  reactivos: TipoReactivo[]
}

/** v2.2: páginas de un PDF que se usan (1-indexadas, inclusivas). */
export interface RangoPaginas { desde: number; hasta: number }

export interface Subrama { titulo: string; detalle: string }
export interface Rama { titulo: string; subramas: Subrama[] }
export interface MapaMental { titulo: string; ramas: Rama[] }

export interface DatoClave { valor: string; etiqueta: string }
export interface Seccion { titulo: string; puntos: string[] }
export interface Infografia {
  titulo: string
  subtitulo: string
  datosClave: DatoClave[]
  secciones: Seccion[]
  conclusion: string
}

export interface ReferenciaContexto {
  nombre: string
  ruta: string
  tamanoBytes: number
  modificadoEn: string        // ISO-8601
  /** v2.2: solo estas páginas se mandan a la IA. Ausente = todo el PDF. */
  paginas?: RangoPaginas
}

export interface IntentoExamen {
  fecha: string               // ISO-8601
  aciertos: number
  total: number
  sincronizado: boolean
  /** true = intento de «Repetir solo las falladas» (su total son solo esas preguntas). */
  repaso?: boolean
}

export interface DocumentoFuente {
  nombre: string
  ruta: string | null
  texto: string
  /** v2.2 (PDF): total de páginas del archivo y rango del que se extrajo el texto. */
  totalPaginas?: number
  paginas?: RangoPaginas
}

export interface Cuaderno {
  version: 1
  id: string
  titulo: string
  creadoEn: string
  actualizadoEn: string
  documento: DocumentoFuente | null
  contextos: ReferenciaContexto[]
  flashcards: Flashcard[]
  examen: PreguntaExamen[]
  mapaMental: MapaMental | null
  infografia: Infografia | null
  intentos: IntentoExamen[]
  /** Ronda de repaso del examen: índices de las preguntas falladas que se están repitiendo. */
  rondaExamen?: number[]
  /** Asistente del Kárdex (resumen y chat). Opcional: los cuadernos de la v1.2 no lo traen. */
  asistente?: DatosAsistente
  /** v2.1: false = este cuaderno no se respalda en Supabase. Ausente = sí (compatible con la v1.2). */
  respaldarEnNube?: boolean
  /** v2.2: estilo, dificultad y reactivos elegidos para este cuaderno. */
  preset?: PresetEstudio
}

// ------------------------------------------------------------------ Asistente contextual

export type RolMensaje = 'usuario' | 'asistente'

export interface MensajeChat {
  rol: RolMensaje
  texto: string
  fecha: string               // ISO-8601
  motor?: string
  /** Nombres de las fuentes en las que se basó la respuesta. */
  fuentes?: string[]
}

export interface ResumenAsistente {
  texto: string
  ideas: string[]
  motor: string
  fecha: string
  fuentes: string[]
}

export interface DatosAsistente {
  resumen: ResumenAsistente | null
  chat: MensajeChat[]
}

export type AccionAsistente = 'resumen' | 'titulo' | 'pregunta'

export interface SolicitudAsistente {
  idSolicitud: string
  accion: AccionAsistente
  /** Texto del documento principal y su nombre. */
  texto: string
  nombreDocumento: string | null
  contextos: ReferenciaContexto[]
  pregunta?: string
  historial?: MensajeChat[]
}

export interface ResultadoAsistente {
  accion: AccionAsistente
  texto: string
  ideas: string[]
  fuentes: string[]
  motor: string
  usoRespaldo: boolean
  aviso: string | null
  segundos: number
}

export interface ResumenCuaderno {
  id: string
  titulo: string
  actualizadoEn: string
  resumenFuentes: string
  flashcards: number
  preguntas: number
  /** Calificación del último intento (0–100) o null si no hay exámenes. */
  calificacion: number | null
  /** false si el usuario apagó el respaldo en la nube de este cuaderno. */
  respaldarEnNube: boolean
}

export type EstadoContexto = 'disponible' | 'modificado' | 'no_encontrado'

export interface InfoContexto extends ReferenciaContexto {
  estado: EstadoContexto
  /** Palabras legibles sin Internet; null si solo la IA en línea puede leerlo. */
  palabrasLegibles: number | null
  palabrasEstimadas: number
  /** v2.2: páginas del PDF (null si no se pudo leer). */
  totalPaginas: number | null
}

export type Escena = 'atardecer' | 'noche' | 'bosque' | 'amanecer'
/** Paleta de la interfaz (Etapa 3). «escena» se conserva por compatibilidad con perfiles anteriores. */
export type Tema = 'crema' | 'pizarra' | 'terracota'
export type Densidad = 'comoda' | 'compacta'

/** Módulos de la ventana principal que se pueden reordenar arrastrando su cabecera (v2.1). */
export type ModuloId = 'kardex' | 'fuentes' | 'estudio' | 'asistente'

export interface Preferencias {
  escena: Escena
  tema?: Tema
  escalaFuente: number        // 0.85 – 1.40
  densidad: Densidad
  /** null = modo automático (recomendado); un id «:free» = modelo fijo preferido. */
  modeloPreferido: string | null
  /**
   * Distribución de los paneles (v2.3): columnas, cada una con sus paneles de arriba abajo. Ausente = diseño original.
   * Los datos de la v2.1 (lista plana) se convierten al leerlos.
   */
  layoutModulos?: ModuloId[][]
  /** v2.2: modelos locales de Ollama (http://localhost:11434). Ausente = apagado. */
  ollama?: { activo: boolean; modelo: string | null }
  actualizadoEn: number
}

export interface EstadoIA {
  conClave: boolean
  origenClave: 'app' | 'entorno' | null
  claveEnmascarada: string | null
  modelos: string[]
  descartados: string[]
  maxCaracteres: number
}

export interface InfoClave {
  nombre: string
  planGratis: boolean
  usadasHoy: number
  limiteHoy: number           // -1 si OpenRouter no lo informa
  restantesHoy: number
}

export type EstadoNube = 'desactivada' | 'sincronizando' | 'al_dia' | 'sin_conexion' | 'error'

export interface ResultadoSincronizacion {
  estado: EstadoNube
  mensaje: string
  fecha: number
}

export interface EstadoConfigNube {
  configurada: boolean
  host: string | null
  idDispositivo: string | null
  origen: 'integrada' | 'app' | 'entorno' | null
  /** Problema de formato en la URL o la clave (se muestra en Configuración). */
  problema: string | null
  /** true si el ID de dispositivo es el mismo que usa la v1.2 (Java) en documentor.properties. */
  vinculadoV12: boolean
}

/** Resultado de «Probar conexión» con Supabase, paso por paso. */
export interface PasoDiagnosticoNube {
  nombre: string
  ok: boolean
  detalle: string
}

export type TipoFalloNube =
  | 'sin_configurar' | 'url' | 'clave' | 'sin_conexion' | 'certificado' | 'tiempo'
  | 'tabla' | 'rls' | 'servidor' | 'otro'

export interface DiagnosticoNube {
  ok: boolean
  host: string | null
  milisegundos: number
  pasos: PasoDiagnosticoNube[]
  /** Resumen en una línea y, si falló, qué hacer. */
  mensaje: string
  sugerencia: string | null
  fallo: TipoFalloNube | null
}

export interface SolicitudGeneracion {
  idSolicitud: string
  tipo: TipoMaterial
  texto: string
  cantidad: number
  contextos: ReferenciaContexto[]
  /** v2.2: estrategia pedagógica. Ausente = equilibrado, intermedio, solo opción múltiple. */
  preset?: PresetEstudio
}

export interface ResultadoGeneracion {
  tipo: TipoMaterial
  flashcards?: Flashcard[]
  preguntas?: PreguntaExamen[]
  mapaMental?: MapaMental
  infografia?: Infografia
  motor: string
  usoRespaldo: boolean
  aviso: string | null
  segundos: number
}

// ------------------------------------------------------------------ v2.1 · cuenta, nube y sistema

/** Datos públicos de la sesión de Supabase Auth. Los tokens nunca salen del proceso principal. */
export interface SesionUsuario {
  id: string
  nombre: string
  correo: string
  avatarUrl: string | null
  creadoEn: string | null
}

export interface ResultadoAuth {
  /** null cuando Supabase pide confirmar el correo antes de iniciar sesión. */
  sesion: SesionUsuario | null
  mensaje: string
}

export interface DispositivoUsuario {
  deviceId: string
  nombreEquipo: string
  ultimaConexion: string
  esEste: boolean
}

/** Cuaderno respaldado en la nube que no está en este equipo (u otra versión más nueva). */
export interface CuadernoRemoto {
  id: string
  titulo: string
  resumenFuentes: string
  claveMateria: string | null
  actualizadoEn: string
  deviceId: string
  nombreEquipo: string | null
  flashcards: number
  preguntas: number
  /** true si el cuaderno ya existe en este equipo (la copia remota es más nueva). */
  existeLocal: boolean
}

export interface EstadoCuenta {
  sesion: SesionUsuario | null
  /** false si la base aún no tiene el esquema v2.1 (falta ejecutar supabase/schema_v2.1.sql). */
  esquemaV21: boolean | null
  dispositivos: DispositivoUsuario[]
}

export interface InfoAlmacen {
  carpeta: string
  predeterminada: boolean
  carpetaPredeterminada: string
  cuadernos: number
  bytes: number
  indiceOk: boolean
  danados: number
  detalleIndice: string
}

export type ModoCambioCarpeta = 'migrar' | 'limpio'

export interface ResultadoCambioCarpeta {
  info: InfoAlmacen
  copiados: number
  omitidos: number
}

export interface ModeloCatalogo {
  id: string
  nombre: string
  contexto: number
}

export interface CatalogoModelos {
  modelos: ModeloCatalogo[]
  /** Epoch ms de la descarga. */
  fecha: number
  origen: 'red' | 'cache'
  aviso: string | null
}

export type NivelEvento = 'info' | 'ok' | 'error'

export interface EventoSistema {
  fecha: number
  area: 'ia' | 'nube' | 'almacen' | 'cuenta'
  nivel: NivelEvento
  mensaje: string
}

export interface EstadoSistema {
  ia: {
    proveedor: string
    modo: 'auto' | 'fijo'
    modelo: string
    latenciaMs: number | null
    ultimaPeticion: number | null
  }
  almacen: InfoAlmacen
  nube: {
    configurada: boolean
    host: string | null
    cuenta: string | null
    idDispositivo: string | null
    ultimaSincronizacion: number | null
    esquemaV21: boolean | null
  }
  eventos: EventoSistema[]
}

export type DestinoFuente = 'principal' | 'contexto'

export type Respuesta<T> = { ok: true; valor: T } | { ok: false; error: string }

/** v2.1: resultado de abrir un enlace documentor://auth desde el correo. */
export type EventoEnlaceAuth =
  | { ok: true; tipo: 'recovery' | 'signup'; sesion: SesionUsuario | null; mensaje: string }
  | { ok: false; mensaje: string }

// ------------------------------------------------------------------ v2.2

export interface SolicitudEvaluacion {
  enunciado: string
  respuestaModelo: string
  conceptosClave: string[]
  respuestaAlumno: string
}

export interface EstadoOllama {
  disponible: boolean
  modelos: string[]
  mensaje: string
}

export interface PuntoEvolucion { fecha: string; porcentaje: number }

export interface ProgresoCuaderno {
  id: string
  titulo: string
  intentos: number
  promedio: number | null
  ultimo: number | null
  evolucion: PuntoEvolucion[]
  dominadas: number
  pendientes: number
}

export interface EstadisticasEstudio {
  rachaDias: number
  mejorRacha: number
  diasActivos: number
  /** Promedio de todos los intentos (0–100) o null. */
  promedioGeneral: number | null
  totalIntentos: number
  flashcardsDominadas: number
  flashcardsPendientes: number
  /** Días con actividad (AAAA-MM-DD) de las últimas 5 semanas, para el mapa de calor. */
  actividad: { dia: string; cantidad: number }[]
  porCuaderno: ProgresoCuaderno[]
}
