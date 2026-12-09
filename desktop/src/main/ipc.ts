/** Registro de los canales IPC. Toda entrada de la interfaz se valida antes de usarse. */
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type {
  AccionAsistente, Cuaderno, DestinoFuente, EstadoSistema, MensajeChat, ModoCambioCarpeta, ReferenciaContexto, Respuesta,
  SolicitudAsistente, SolicitudEvaluacion, SolicitudGeneracion, TipoMaterial
} from '@shared/tipos'
import { esIdValido, FONDO_TEMA, MAXIMO_ABSOLUTO, rangoValido, temaDe } from '@shared/material'
import { normalizarPreset } from '@shared/preset'
import { EXTENSION_EXPORTACION, nombreExportacion, prepararImportacion } from '@shared/intercambio'
import { calcularEstadisticas } from '@shared/estadisticas'
import { evaluar } from './ai/evaluador'
import { estadoOllama } from './ai/ollama'
import { MODULOS, normalizarDistribucion } from '@shared/layout'
import { revisarTanda } from '@shared/validacion'
import * as cfg from './configuracion'
import * as almacen from './cuadernos'
import * as docs from './documentos'
import * as agente from './ai/agente'
import * as asistente from './ai/asistente'
import { verificarClave } from './ai/openrouter'
import * as nube from './nube/sincronizador'
import * as exp from './exportacion'
import * as auth from './nube/auth'
import * as almacenamiento from './almacen'
import * as sistema from './sistema'
import { obtenerCatalogo } from './ai/catalogo'

async function envolver<T>(tarea: () => Promise<T>): Promise<Respuesta<T>> {
  try {
    return { ok: true, valor: await tarea() }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

const TIPOS: TipoMaterial[] = ['flashcards', 'examen', 'mapa_mental', 'infografia']
const texto = (v: unknown, max = 2_000_000) => (typeof v === 'string' ? v.slice(0, max) : '')

function refsValidas(v: unknown): ReferenciaContexto[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 5).filter((r) => r && typeof r.ruta === 'string' && typeof r.nombre === 'string')
    .map((r) => {
      const ref: ReferenciaContexto = { nombre: String(r.nombre), ruta: String(r.ruta), tamanoBytes: Number(r.tamanoBytes) || 0, modificadoEn: String(r.modificadoEn ?? '') }
      const rango = rangoValido(r.paginas, null)
      if (rango) ref.paginas = rango
      return ref
    })
}

function nombreSeguro(base: unknown): string {
  return (texto(base, 80).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'DocuMentor')
}

async function elegirDestino(ventana: BrowserWindow | null, base: string, filtros: Electron.FileFilter[]): Promise<string | null> {
  const r = ventana
    ? await dialog.showSaveDialog(ventana, { defaultPath: base, filters: filtros })
    : await dialog.showSaveDialog({ defaultPath: base, filters: filtros })
  return r.canceled || !r.filePath ? null : r.filePath
}

export function registrarIpc(): void {
  const ventanaDe = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender)

  // ---------------------------------------------------------------- app
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), plataforma: process.platform, carpetaCuadernos: cfg.carpetaCuadernos() }))
  ipcMain.on('app:tema-ventana', (e, oscuro: boolean) => {
    const v = BrowserWindow.fromWebContents(e.sender)
    if (v && process.platform === 'win32') {
      v.setTitleBarOverlay({ color: '#00000000', symbolColor: oscuro ? '#ECEDEF' : '#18181B', height: 46 })
    }
    if (v) v.setBackgroundColor(FONDO_TEMA[temaDe(cfg.obtenerPreferencias())])
  })
  const ENLACES = {
    'openrouter-keys': 'https://openrouter.ai/keys',
    'openrouter-privacy': 'https://openrouter.ai/settings/privacy',
    supabase: 'https://supabase.com/dashboard'
  } as const
  ipcMain.on('app:abrir-enlace', (_e, clave: keyof typeof ENLACES) => {
    if (ENLACES[clave]) shell.openExternal(ENLACES[clave])
  })
  ipcMain.handle('app:tutorial-visto', () => cfg.tutorialVisto())
  ipcMain.handle('app:marcar-tutorial', (_e, visto) => cfg.marcarTutorial(visto === true))

  // ---------------------------------------------------------------- cuenta (Supabase Auth)
  // Las contraseñas solo pasan por aquí hacia Supabase: no se guardan ni se registran.
  ipcMain.handle('auth:estado', () => nube.estadoCuenta())
  ipcMain.handle('auth:registrar', (_e, nombre, correo, contrasena) =>
    envolver(() => auth.crearCuenta(texto(nombre, 80), texto(correo, 254), texto(contrasena, 200))))
  ipcMain.handle('auth:iniciar', (_e, correo, contrasena) => envolver(() => auth.entrar(texto(correo, 254), texto(contrasena, 200))))
  ipcMain.handle('auth:cerrar', () => envolver(() => auth.salir()))
  ipcMain.handle('auth:verificar', (_e, correo, codigo) => envolver(() => auth.confirmarCuenta(texto(correo, 254), texto(codigo, 40))))
  ipcMain.handle('auth:reenviar', (_e, correo) => envolver(() => auth.reenviarCodigo(texto(correo, 254))))
  ipcMain.handle('auth:cambiar-contrasena', (_e, nueva) => envolver(() => auth.cambiarContrasena(texto(nueva, 200))))
  ipcMain.handle('auth:foto', (_e, foto) => envolver(() => nube.cambiarFotoPerfil(foto)))
  ipcMain.handle('auth:pedir-recuperacion', (_e, correo) => envolver(() => auth.pedirRecuperacion(texto(correo, 254))))
  ipcMain.handle('auth:recuperar', (_e, correo, codigo, contrasena) =>
    envolver(() => auth.recuperar(texto(correo, 254), texto(codigo, 2000), texto(contrasena, 200))))

  // ---------------------------------------------------------------- almacenamiento
  ipcMain.handle('almacen:info', () => envolver(() => almacenamiento.info()))
  ipcMain.handle('almacen:elegir-carpeta', (e) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: 'Elige la carpeta para tus cuadernos', properties: ['openDirectory', 'createDirectory', 'promptToCreate']
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
  }))
  ipcMain.handle('almacen:cambiar-carpeta', (_e, ruta, modo) => envolver(async () => {
    const m: ModoCambioCarpeta = modo === 'limpio' ? 'limpio' : 'migrar'
    const resultado = await almacenamiento.cambiarCarpeta(ruta === null ? null : texto(ruta, 1000), m)
    cfg.recordarCuaderno(null)
    return resultado
  }))

  // ---------------------------------------------------------------- estado del sistema
  ipcMain.handle('sistema:estado', async (): Promise<EstadoSistema> => {
    const ia = cfg.configIA()
    const lat = sistema.ultimaLatenciaIA()
    const nubeCfg = cfg.estadoConfigNube()
    const cuenta = auth.publica(auth.sesionLocal())
    const preferido = cfg.obtenerPreferencias().modeloPreferido
    return {
      ia: {
        proveedor: ia.apiKey ? 'OpenRouter' : 'Simulador local',
        modo: preferido ? 'fijo' : 'auto',
        modelo: ia.apiKey ? (lat?.modelo ?? preferido ?? ia.modelos[0]) : 'Análisis local sin Internet',
        latenciaMs: lat?.ms ?? null,
        ultimaPeticion: lat?.fecha ?? null
      },
      almacen: await almacenamiento.info(),
      nube: {
        configurada: nubeCfg.configurada,
        host: nubeCfg.host,
        cuenta: cuenta?.correo ?? null,
        idDispositivo: nubeCfg.idDispositivo,
        ultimaSincronizacion: nube.ultimaSincronizacion(),
        esquemaV21: nube.esquemaV21Detectado()
      },
      eventos: sistema.listarEventos()
    }
  })

  // ---------------------------------------------------------------- cuadernos
  ipcMain.handle('cuadernos:listar', () => envolver(() => almacen.listar()))
  ipcMain.handle('cuadernos:buscar', (_e, q) => envolver(() => almacen.buscar(texto(q, 200))))
  ipcMain.handle('cuadernos:cargar', (_e, id) => envolver(async () => {
    if (!esIdValido(id)) throw new Error('Identificador de cuaderno inválido.')
    const c = await almacen.cargar(id)
    c.contextos.forEach((r) => docs.permitirRuta(r.ruta))
    if (c.documento?.ruta) docs.permitirRuta(c.documento.ruta)
    cfg.recordarCuaderno(id)
    return c
  }))
  ipcMain.handle('cuadernos:guardar', (_e, c: Cuaderno) => envolver(async () => {
    const guardado = await almacen.guardar(c)
    return guardado
  }))
  ipcMain.handle('cuadernos:crear', (_e, t) => envolver(async () => {
    const c = await almacen.crear(texto(t, 200))
    cfg.recordarCuaderno(c.id)
    return c
  }))
  ipcMain.handle('cuadernos:renombrar', (_e, id, t) => envolver(() => {
    if (!esIdValido(id)) throw new Error('Identificador de cuaderno inválido.')
    return almacen.renombrar(id, texto(t, 200))
  }))
  ipcMain.handle('cuadernos:eliminar', (_e, id) => envolver(async () => {
    if (!esIdValido(id)) throw new Error('Identificador de cuaderno inválido.')
    await almacen.eliminar(id)
    nube.registrarEliminacion(id)
    if (cfg.ultimoCuaderno() === id) cfg.recordarCuaderno(null)
  }))
  ipcMain.handle('cuadernos:ultimo', () => cfg.ultimoCuaderno())
  ipcMain.handle('cuadernos:respaldar', (_e, id, activo) => envolver(async () => {
    if (!esIdValido(id)) throw new Error('Identificador de cuaderno inválido.')
    const c = await almacen.cargar(id)
    const si = activo === true
    // Al desactivarlo se quita la copia de la nube; al reactivarlo se sube en la siguiente sincronización.
    if (si) nube.cancelarEliminacion(id)
    else nube.registrarEliminacion(id)
    return almacen.guardar({ ...c, respaldarEnNube: si ? undefined : false }, { conservarFecha: true })
  }))

  // ---------------------------------------------------------------- v2.2 · cuaderno portable y progreso
  ipcMain.handle('cuadernos:exportar', (e, id) => envolver(async () => {
    if (!esIdValido(id)) throw new Error('Identificador de cuaderno inválido.')
    const c = await almacen.cargar(id)
    const destino = await elegirDestino(ventanaDe(e), nombreExportacion(c.titulo), [{ name: 'Cuaderno de DocuMentor', extensions: ['json'] }])
    if (!destino) return null
    const final = destino.toLowerCase().endsWith(EXTENSION_EXPORTACION) ? destino : destino.replace(/\.json$/i, '') + EXTENSION_EXPORTACION
    await exp.exportarCuaderno(c, final, app.getVersion())
    return final
  }))
  ipcMain.handle('cuadernos:importar', (e) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: 'Importar cuaderno', properties: ['openFile'], filters: [{ name: 'Cuaderno de DocuMentor', extensions: ['json'] }]
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    if (r.canceled || !r.filePaths[0]) return null
    const json = await exp.leerArchivoImportacion(r.filePaths[0])
    const { cuaderno, duplicado } = prepararImportacion(json, almacen.existe, almacen.nuevoId)
    const guardado = await almacen.guardar(cuaderno)
    guardado.contextos.forEach((x) => docs.permitirRuta(x.ruta))
    if (guardado.documento?.ruta) docs.permitirRuta(guardado.documento.ruta)
    cfg.recordarCuaderno(guardado.id)
    sistema.registrarEvento('almacen', 'ok', `Se importó el cuaderno «${guardado.titulo}».`)
    return { cuaderno: guardado, duplicado }
  }))
  ipcMain.handle('cuadernos:estadisticas', () => envolver(async () => {
    const lista: Cuaderno[] = []
    for (const r of await almacen.listar()) {
      try { lista.push(await almacen.cargar(r.id)) } catch { /* dañado: no cuenta */ }
    }
    return calcularEstadisticas(lista)
  }))

  // ---------------------------------------------------------------- documentos
  ipcMain.handle('documentos:abrir', (e) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: 'Abrir documento', properties: ['openFile'], filters: [{ name: 'Documentos', extensions: ['txt', 'md', 'pdf'] }]
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    if (r.canceled || !r.filePaths[0]) return null
    docs.permitirRuta(r.filePaths[0])
    return docs.leerDocumento(r.filePaths[0])
  }))
  ipcMain.handle('documentos:leer-arrastrado', (_e, ruta, rango) => envolver(async () => {
    const r = texto(ruta, 1000)
    if (!/\.(txt|md|pdf)$/i.test(r)) throw new Error('Solo se aceptan archivos .txt, .md o .pdf.')
    docs.permitirRuta(r)
    return docs.leerDocumento(r, rangoValido(rango, null))
  }))
  // v2.2: elegir la fuente principal sin leerla todavía (para preguntar el rango de páginas de un PDF)
  ipcMain.handle('documentos:elegir-archivo', (e) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: 'Abrir documento', properties: ['openFile'], filters: [{ name: 'Documentos', extensions: ['txt', 'md', 'pdf'] }]
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    if (r.canceled || !r.filePaths[0]) return null
    docs.permitirRuta(r.filePaths[0])
    return r.filePaths[0]
  }))
  ipcMain.handle('documentos:paginas', (_e, ruta) => envolver(async () => {
    const r = texto(ruta, 1000)
    if (!/\.pdf$/i.test(r)) throw new Error('Solo los PDF tienen páginas.')
    return docs.contarPaginas(r)
  }))
  ipcMain.handle('documentos:validar', (_e, rutas, destino, actuales) => envolver(async () => {
    const d: DestinoFuente = destino === 'contexto' ? 'contexto' : 'principal'
    const lista = (Array.isArray(rutas) ? rutas : []).slice(0, 20).map((x) => texto(x, 1000)).filter(Boolean)
    const tamanos = await Promise.all(lista.map(async (ruta) => {
      const info = await stat(ruta).catch(() => null)
      return info?.isFile() ? info.size : 0
    }))
    const refs = refsValidas(actuales)
    const revision = revisarTanda(lista.map((ruta, i) => ({ nombre: basename(ruta), bytes: tamanos[i] })), d,
      { contextos: refs.length, bytesContexto: refs.reduce((s, x) => s + x.tamanoBytes, 0) })
    return revision.map((rv, i) => ({ ...rv, ruta: lista[i] }))
  }))
  ipcMain.handle('documentos:contexto-desde-ruta', (_e, ruta) => envolver(() => docs.crearContexto(texto(ruta, 1000))))
  ipcMain.handle('documentos:elegir-contextos', (e) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: 'Agregar PDF de contexto', properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDF', extensions: ['pdf'] }]
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    if (r.canceled) return []
    const lista = []
    for (const ruta of r.filePaths.slice(0, 5)) lista.push(await docs.crearContexto(ruta))
    return lista
  }))
  ipcMain.handle('documentos:describir-contextos', (_e, refs) => envolver(() => Promise.all(refsValidas(refs).map((r) => docs.describirContexto(r)))))
  ipcMain.handle('documentos:ubicar-contexto', (e, nombre) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: `Ubicar «${texto(nombre, 200)}»`, properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }]
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    if (r.canceled || !r.filePaths[0]) return null
    return docs.crearContexto(r.filePaths[0])
  }))
  ipcMain.handle('documentos:abrir-original', (_e, ruta) => envolver(async () => {
    const r = texto(ruta, 1000)
    if (!docs.rutaPermitida(r)) throw new Error('No se puede abrir ese archivo.')
    const error = await shell.openPath(r)
    if (error) throw new Error(error)
  }))

  // ---------------------------------------------------------------- IA
  ipcMain.handle('ia:generar', (_e, s: SolicitudGeneracion) => envolver(() => {
    if (!s || !TIPOS.includes(s.tipo)) throw new Error('Tipo de material inválido.')
    return agente.generar({
      idSolicitud: texto(s.idSolicitud, 80),
      tipo: s.tipo,
      texto: texto(s.texto),
      cantidad: Math.max(1, Math.min(MAXIMO_ABSOLUTO, Math.trunc(Number(s.cantidad) || 8))),
      contextos: refsValidas(s.contextos),
      preset: normalizarPreset(s.preset)
    })
  }))
  ipcMain.handle('ia:evaluar', (_e, s: SolicitudEvaluacion, preset) => envolver(() => {
    if (!s || typeof s !== 'object') throw new Error('Solicitud de evaluación inválida.')
    return evaluar({
      enunciado: texto(s.enunciado, 2000),
      respuestaModelo: texto(s.respuestaModelo, 2000),
      conceptosClave: (Array.isArray(s.conceptosClave) ? s.conceptosClave : []).slice(0, 8).map((c) => texto(c, 120)).filter(Boolean),
      respuestaAlumno: texto(s.respuestaAlumno, 4000)
    }, preset ? normalizarPreset(preset) : null)
  }))
  ipcMain.handle('ia:ollama', () => estadoOllama())
  ipcMain.on('ia:cancelar', (_e, id) => {
    agente.cancelar(texto(id, 80))
    asistente.cancelar(texto(id, 80))
  })
  ipcMain.handle('ia:asistente', (_e, s: SolicitudAsistente) => envolver(() => {
    const acciones: AccionAsistente[] = ['resumen', 'titulo', 'pregunta']
    if (!s || !acciones.includes(s.accion)) throw new Error('Acción del asistente inválida.')
    const historial: MensajeChat[] = Array.isArray(s.historial)
      ? s.historial.slice(-12).filter((m) => m && (m.rol === 'usuario' || m.rol === 'asistente') && typeof m.texto === 'string')
        .map((m) => ({ rol: m.rol, texto: texto(m.texto, 4000), fecha: texto(m.fecha, 40) }))
      : []
    return asistente.ejecutar({
      idSolicitud: texto(s.idSolicitud, 80),
      accion: s.accion,
      texto: texto(s.texto),
      nombreDocumento: s.nombreDocumento ? texto(s.nombreDocumento, 260) : null,
      contextos: refsValidas(s.contextos),
      pregunta: texto(s.pregunta, 2000),
      historial
    })
  }))
  ipcMain.handle('ia:capacidad', (_e, t, refs) => envolver(() => agente.calcularCapacidad(texto(t), refsValidas(refs))))
  ipcMain.handle('ia:estado', () => cfg.estadoIA())
  ipcMain.handle('ia:catalogo', (_e, forzar) => obtenerCatalogo(forzar === true))
  ipcMain.handle('ia:verificar-clave', () => envolver(() => verificarClave(cfg.configIA())))
  ipcMain.handle('ia:guardar-clave', (_e, clave) => envolver(async () => {
    cfg.guardarClaveOpenRouter(clave === null ? null : texto(clave, 400))
    return cfg.estadoIA()
  }))

  // ---------------------------------------------------------------- preferencias y nube
  ipcMain.handle('preferencias:obtener', () => cfg.obtenerPreferencias())
  ipcMain.handle('preferencias:guardar', (_e, p) => {
    const limpio: Record<string, unknown> = {}
    if (['atardecer', 'noche', 'bosque', 'amanecer'].includes(p?.escena)) limpio.escena = p.escena
    if (['crema', 'pizarra', 'terracota'].includes(p?.tema)) limpio.tema = p.tema
    if (typeof p?.escalaFuente === 'number') limpio.escalaFuente = p.escalaFuente
    if (p?.densidad === 'comoda' || p?.densidad === 'compacta') limpio.densidad = p.densidad
    if (p?.modeloPreferido === null || (typeof p?.modeloPreferido === 'string' && cfg.esModeloGratis(p.modeloPreferido))) limpio.modeloPreferido = p.modeloPreferido
    if (Array.isArray(p?.layoutModulos) && p.layoutModulos.flat().every((m: unknown) => MODULOS.includes(m as never))) limpio.layoutModulos = normalizarDistribucion(p.layoutModulos)
    if (p?.ollama && typeof p.ollama === 'object') {
      const modelo = typeof p.ollama.modelo === 'string' && p.ollama.modelo.trim() ? texto(p.ollama.modelo, 200).trim() : null
      limpio.ollama = { activo: p.ollama.activo === true, modelo }
    }
    return cfg.guardarPreferencias(limpio)
  })
  ipcMain.handle('nube:estado', () => cfg.estadoConfigNube())
  ipcMain.handle('nube:configurar', (_e, url, clave) => envolver(async () => {
    cfg.guardarNube(texto(url, 300), texto(clave, 2000))
    return cfg.estadoConfigNube()
  }))
  ipcMain.handle('nube:sincronizar', () => nube.sincronizar())
  ipcMain.handle('nube:probar', () => nube.probarConexion())
  ipcMain.handle('nube:dispositivos', () => envolver(() => nube.listarDispositivos()))
  ipcMain.handle('nube:remotos', () => envolver(() => nube.listarRemotos()))
  ipcMain.handle('nube:restaurar', (_e, id) => envolver(async () => {
    const c = await nube.restaurarCuaderno(texto(id, 80))
    c.contextos.forEach((r) => docs.permitirRuta(r.ruta))
    return c
  }))
  ipcMain.handle('nube:vincular-v12', (e) => envolver(async () => {
    const v = ventanaDe(e)
    const opciones: Electron.OpenDialogOptions = {
      title: 'Elige el documentor.properties de DocuMentor v1.2',
      properties: ['openFile'], filters: [{ name: 'Propiedades de DocuMentor', extensions: ['properties'] }]
    }
    const r = v ? await dialog.showOpenDialog(v, opciones) : await dialog.showOpenDialog(opciones)
    if (r.canceled || !r.filePaths[0]) return null
    const id = cfg.idDeProperties(r.filePaths[0])
    if (!id) throw new Error('Ese archivo no tiene un usuario.device.id válido.')
    cfg.vincularIdDispositivo(id)
    return cfg.estadoConfigNube()
  }))

  // ---------------------------------------------------------------- exportación
  ipcMain.handle('exportar:flashcards', (e, lista, base) => envolver(async () => {
    const destino = await elegirDestino(ventanaDe(e), `${nombreSeguro(base)}_flashcards.txt`,
      [{ name: 'Texto', extensions: ['txt'] }, { name: 'CSV (Excel)', extensions: ['csv'] }])
    if (destino) await exp.exportarFlashcards(Array.isArray(lista) ? lista : [], destino, nombreSeguro(base))
    return destino
  }))
  ipcMain.handle('exportar:examen', (e, lista, base) => envolver(async () => {
    const destino = await elegirDestino(ventanaDe(e), `${nombreSeguro(base)}_examen.txt`,
      [{ name: 'Texto', extensions: ['txt'] }, { name: 'CSV (Excel)', extensions: ['csv'] }])
    if (destino) await exp.exportarExamen(Array.isArray(lista) ? lista : [], destino, nombreSeguro(base))
    return destino
  }))
  ipcMain.handle('exportar:infografia', (e, info, base, formato) => envolver(async () => {
    const pdf = formato === 'pdf'
    const destino = await elegirDestino(ventanaDe(e), `${nombreSeguro(base)}_infografia.${pdf ? 'pdf' : 'html'}`,
      [pdf ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Página web', extensions: ['html'] }])
    if (destino) await (pdf ? exp.exportarInfografiaPdf : exp.exportarInfografiaHtml)(info, destino, nombreSeguro(base))
    return destino
  }))
  ipcMain.handle('exportar:imagen', (e, dataUrl, base) => envolver(async () => {
    const destino = await elegirDestino(ventanaDe(e), `${nombreSeguro(base)}.png`, [{ name: 'Imagen PNG', extensions: ['png'] }])
    if (destino) await exp.guardarPng(texto(dataUrl, 60_000_000), destino)
    return destino ? basename(destino) : null
  }))
}
