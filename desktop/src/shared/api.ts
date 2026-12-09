/** Contrato del puente seguro (preload → window.documentor). */
import type {
  CatalogoModelos, CuadernoRemoto, EventoEnlaceAuth, DestinoFuente, DispositivoUsuario, EstadoCuenta, EstadoSistema, InfoAlmacen, ModoCambioCarpeta,
  ResultadoAuth, ResultadoCambioCarpeta, Cuaderno, DiagnosticoNube, DocumentoFuente, EstadoConfigNube, EstadoIA, Flashcard, InfoClave, InfoContexto, Infografia,
  PreguntaExamen, Preferencias, ReferenciaContexto, Respuesta, ResultadoGeneracion, ResultadoSincronizacion,
  ResumenCuaderno, ResultadoAsistente, SolicitudAsistente, SolicitudGeneracion,
  EstadisticasEstudio, EstadoOllama, EvaluacionAbierta, PresetEstudio, RangoPaginas, SolicitudEvaluacion
} from './tipos'
import type { RevisionArchivo } from './validacion'

export interface ApiDocuMentor {
  app: {
    info(): Promise<{ version: string; plataforma: string; carpetaCuadernos: string }>
    temaVentana(oscuro: boolean): void
    abrirEnlace(url: 'openrouter-keys' | 'openrouter-privacy' | 'supabase'): void
    /** v2.1: ¿ya se mostró el tutorial interactivo en este equipo? */
    tutorialVisto(): Promise<boolean>
    marcarTutorial(visto: boolean): Promise<void>
  }
  auth: {
    estado(): Promise<EstadoCuenta>
    registrar(nombre: string, correo: string, contrasena: string): Promise<Respuesta<ResultadoAuth>>
    iniciar(correo: string, contrasena: string): Promise<Respuesta<ResultadoAuth>>
    cerrar(): Promise<Respuesta<void>>
    /** Confirma una cuenta nueva con el código del correo e inicia sesión. */
    verificar(correo: string, codigo: string): Promise<Respuesta<ResultadoAuth>>
    /** Reenvía el código de verificación de una cuenta sin confirmar. */
    reenviar(correo: string): Promise<Respuesta<{ mensaje: string }>>
    /** Cambia la contraseña de la sesión actual (tras abrir el enlace de recuperación). */
    cambiarContrasena(nueva: string): Promise<Respuesta<{ mensaje: string }>>
    /** Pone (data URL JPEG/PNG/WebP pequeño) o quita (null) la foto de perfil (v2.3). */
    cambiarFoto(foto: string | null): Promise<Respuesta<ResultadoAuth>>
    /** Avisa cuando Windows abre la app con un enlace documentor://auth del correo. Devuelve la función para dejar de escuchar. */
    alEnlace(cb: (evento: EventoEnlaceAuth) => void): () => void
    /** Envía el correo de recuperación de Supabase. */
    pedirRecuperacion(correo: string): Promise<Respuesta<{ mensaje: string }>>
    /** Verifica el código o enlace del correo, cambia la contraseña e inicia sesión. */
    recuperar(correo: string, codigo: string, contrasena: string): Promise<Respuesta<ResultadoAuth>>
  }
  almacen: {
    info(): Promise<Respuesta<InfoAlmacen>>
    elegirCarpeta(): Promise<Respuesta<string | null>>
    /** ruta null = volver a ~/.documentor/cuadernos. */
    cambiarCarpeta(ruta: string | null, modo: ModoCambioCarpeta): Promise<Respuesta<ResultadoCambioCarpeta>>
  }
  sistema: {
    estado(): Promise<EstadoSistema>
  }
  cuadernos: {
    listar(): Promise<Respuesta<ResumenCuaderno[]>>
    buscar(consulta: string): Promise<Respuesta<ResumenCuaderno[]>>
    cargar(id: string): Promise<Respuesta<Cuaderno>>
    guardar(c: Cuaderno): Promise<Respuesta<Cuaderno>>
    crear(titulo: string): Promise<Respuesta<Cuaderno>>
    renombrar(id: string, titulo: string): Promise<Respuesta<Cuaderno>>
    eliminar(id: string): Promise<Respuesta<void>>
    ultimo(): Promise<string | null>
    /** v2.1: activa o desactiva el respaldo en la nube de un cuaderno. */
    respaldar(id: string, activo: boolean): Promise<Respuesta<Cuaderno>>
    /** v2.2: guarda el cuaderno completo como .documentor.json (null si se cancela). */
    exportar(id: string): Promise<Respuesta<string | null>>
    /** v2.2: importa un .documentor.json (o un <id>.json); null si se cancela. */
    importar(): Promise<Respuesta<{ cuaderno: Cuaderno; duplicado: boolean } | null>>
    /** v2.2: datos de «Mi Progreso». */
    estadisticas(): Promise<Respuesta<EstadisticasEstudio>>
  }
  documentos: {
    abrir(): Promise<Respuesta<DocumentoFuente | null>>
    /** v2.1: valida archivos arrastrados (extensión y tamaño reales) antes de leerlos. */
    validar(rutas: string[], destino: DestinoFuente, contextosActuales: ReferenciaContexto[]): Promise<Respuesta<(RevisionArchivo & { ruta: string })[]>>
    contextoDesdeRuta(ruta: string): Promise<Respuesta<InfoContexto>>
    /** v2.2: rango opcional de páginas (solo PDF). */
    leerArrastrado(ruta: string, rango?: RangoPaginas | null): Promise<Respuesta<DocumentoFuente>>
    /** v2.2: elige la fuente principal sin leerla (null si se cancela). */
    elegirArchivo(): Promise<Respuesta<string | null>>
    /** v2.2: número de páginas de un PDF. */
    paginas(ruta: string): Promise<Respuesta<number>>
    rutaDeArchivo(archivo: File): string
    elegirContextos(): Promise<Respuesta<InfoContexto[]>>
    describirContextos(refs: ReferenciaContexto[]): Promise<Respuesta<InfoContexto[]>>
    ubicarContexto(nombre: string): Promise<Respuesta<InfoContexto | null>>
    abrirOriginal(ruta: string): Promise<Respuesta<void>>
  }
  ia: {
    generar(s: SolicitudGeneracion): Promise<Respuesta<ResultadoGeneracion>>
    /** Asistente del Kárdex: resumen, título sugerido o pregunta sobre las fuentes. */
    asistente(s: SolicitudAsistente): Promise<Respuesta<ResultadoAsistente>>
    cancelar(idSolicitud: string): void
    capacidad(texto: string, contextos: ReferenciaContexto[]): Promise<Respuesta<number>>
    estado(): Promise<EstadoIA>
    verificarClave(): Promise<Respuesta<InfoClave>>
    guardarClave(clave: string | null): Promise<Respuesta<EstadoIA>>
    /** v2.1: catálogo de modelos gratuitos (:free) de OpenRouter, con caché local de 24 h. */
    catalogo(forzar?: boolean): Promise<CatalogoModelos>
    /** v2.2: califica una respuesta abierta (IA → Ollama → evaluación local). */
    evaluar(s: SolicitudEvaluacion, preset?: PresetEstudio | null): Promise<Respuesta<EvaluacionAbierta>>
    /** v2.2: ¿Ollama está corriendo en localhost:11434 y qué modelos tiene? */
    ollama(): Promise<EstadoOllama>
  }
  preferencias: {
    obtener(): Promise<Preferencias>
    guardar(p: Partial<Preferencias>): Promise<Preferencias>
  }
  nube: {
    estado(): Promise<EstadoConfigNube>
    configurar(url: string, claveAnonima: string): Promise<Respuesta<EstadoConfigNube>>
    sincronizar(): Promise<ResultadoSincronizacion>
    /** Prueba URL, clave, tablas y RLS paso a paso, sin tocar los cuadernos. */
    probar(): Promise<DiagnosticoNube>
    /** Elige el documentor.properties de la v1.2 y usa su usuario.device.id (null si se cancela). */
    vincularV12(): Promise<Respuesta<EstadoConfigNube | null>>
    dispositivos(): Promise<Respuesta<DispositivoUsuario[]>>
    /** Cuadernos de la cuenta que no están en este equipo (o con copia más nueva en la nube). */
    remotos(): Promise<Respuesta<CuadernoRemoto[]>>
    restaurar(id: string): Promise<Respuesta<Cuaderno>>
  }
  exportar: {
    flashcards(lista: Flashcard[], nombreBase: string): Promise<Respuesta<string | null>>
    examen(lista: PreguntaExamen[], nombreBase: string): Promise<Respuesta<string | null>>
    infografia(info: Infografia, nombreBase: string, formato: 'html' | 'pdf'): Promise<Respuesta<string | null>>
    imagen(dataUrl: string, nombreBase: string): Promise<Respuesta<string | null>>
  }
}
