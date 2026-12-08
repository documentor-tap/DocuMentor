/**
 * Proceso principal de DocuMentor v2.
 * Ventana con barra de título integrada (titleBarOverlay en Windows), aislamiento de contexto,
 * sandbox y sin Node en la interfaz.
 */
import { app, BrowserWindow, Menu, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { obtenerPreferencias } from './configuracion'
import { esTemaClaro, FONDO_TEMA, temaDe } from '@shared/material'
import { registrarIpc } from './ipc'
import { enlaceEnArgumentos, registrarProtocolo } from './enlaces'
import { sesionDesdeEnlace } from './nube/auth'
import type { EventoEnlaceAuth } from '@shared/tipos'

const esDesarrollo = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL

if (process.env.DOCUMENTOR_PERFIL) app.setPath('userData', join(process.env.DOCUMENTOR_PERFIL, 'userData'))

// Una sola ventana: si Windows abre otra instancia con un enlace documentor://, lo recibe la que ya está abierta.
const instanciaUnica = app.requestSingleInstanceLock()
if (!instanciaUnica) app.quit()

let ventanaPrincipal: BrowserWindow | null = null
let enlacePendiente: string | null = enlaceEnArgumentos(process.argv)

async function atenderEnlace(url: string): Promise<void> {
  const v = ventanaPrincipal
  if (!v || v.isDestroyed()) { enlacePendiente = url; return }
  if (v.isMinimized()) v.restore()
  v.focus()
  let evento: EventoEnlaceAuth
  try {
    evento = { ok: true, ...(await sesionDesdeEnlace(url)) }
  } catch (e) {
    evento = { ok: false, mensaje: e instanceof Error ? e.message : String(e) }
  }
  if (!v.isDestroyed()) v.webContents.send('auth:enlace', evento)
}

app.on('second-instance', (_e, argv) => {
  const url = enlaceEnArgumentos(argv)
  if (url) atenderEnlace(url)
  else if (ventanaPrincipal) { if (ventanaPrincipal.isMinimized()) ventanaPrincipal.restore(); ventanaPrincipal.focus() }
})

function crearVentana(): void {
  const tema = temaDe(obtenerPreferencias())
  const claro = esTemaClaro(tema)
  const ventana = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    title: 'DocuMentor',
    backgroundColor: FONDO_TEMA[tema],
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'win32'
      ? { color: '#00000000', symbolColor: claro ? '#18181B' : '#ECEDEF', height: 46 }
      : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })

  ventanaPrincipal = ventana
  ventana.once('ready-to-show', () => ventana.show())
  // Un enlace con el que se abrió la app se atiende cuando la interfaz ya escucha
  ventana.webContents.once('did-finish-load', () => {
    if (enlacePendiente) { const url = enlacePendiente; enlacePendiente = null; setTimeout(() => atenderEnlace(url), 600) }
  })

  // Ningún enlace abre ventanas dentro de la app; los externos van al navegador del sistema.
  // v2.2.1: si el proceso de la interfaz se cae (memoria, GPU…), se recarga en lugar de dejar la ventana en blanco
  let recargas = 0
  ventana.webContents.on('render-process-gone', (_e, detalle) => {
    console.error('[DocuMentor] El proceso de la interfaz terminó:', detalle.reason)
    if (detalle.reason !== 'clean-exit' && !ventana.isDestroyed() && recargas++ < 3) ventana.webContents.reload()
  })

  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  ventana.webContents.on('will-navigate', (e, url) => {
    if (!esDesarrollo || !url.startsWith(process.env.ELECTRON_RENDERER_URL!)) e.preventDefault()
  })

  if (esDesarrollo) ventana.loadURL(process.env.ELECTRON_RENDERER_URL!)
  else ventana.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  if (!instanciaUnica) return
  app.setAppUserModelId('mx.tecnm.pachuca.documentor')
  try { registrarProtocolo(app) } catch { /* sin permiso para registrar: el enlace se puede pegar a mano */ }
  nativeTheme.themeSource = 'system'
  if (!esDesarrollo) Menu.setApplicationMenu(null)
  registrarIpc()
  crearVentana()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) crearVentana()
  })
})

app.on('web-contents-created', (_e, contenido) => {
  contenido.on('will-attach-webview', (e) => e.preventDefault())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
