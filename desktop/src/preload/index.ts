/**
 * Puente seguro entre la interfaz y el proceso principal.
 * La interfaz no tiene Node ni acceso a archivos: solo puede llamar estas funciones.
 */
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ApiDocuMentor } from '../shared/api'

const invocar = (canal: string, ...args: unknown[]) => ipcRenderer.invoke(canal, ...args)

const api: ApiDocuMentor = {
  app: {
    info: () => invocar('app:info'),
    temaVentana: (oscuro) => ipcRenderer.send('app:tema-ventana', oscuro),
    abrirEnlace: (url) => ipcRenderer.send('app:abrir-enlace', url),
    tutorialVisto: () => invocar('app:tutorial-visto'),
    marcarTutorial: (v) => invocar('app:marcar-tutorial', v)
  },
  auth: {
    estado: () => invocar('auth:estado'),
    registrar: (n, c, k) => invocar('auth:registrar', n, c, k),
    iniciar: (c, k) => invocar('auth:iniciar', c, k),
    cerrar: () => invocar('auth:cerrar'),
    verificar: (c, cod) => invocar('auth:verificar', c, cod),
    reenviar: (c) => invocar('auth:reenviar', c),
    cambiarContrasena: (k) => invocar('auth:cambiar-contrasena', k),
    cambiarFoto: (f) => invocar('auth:foto', f),
    alEnlace: (cb) => {
      const h = (_e: Electron.IpcRendererEvent, ev: Parameters<typeof cb>[0]) => cb(ev)
      ipcRenderer.on('auth:enlace', h)
      return () => { ipcRenderer.removeListener('auth:enlace', h) }
    },
    pedirRecuperacion: (c) => invocar('auth:pedir-recuperacion', c),
    recuperar: (c, cod, k) => invocar('auth:recuperar', c, cod, k)
  },
  almacen: {
    info: () => invocar('almacen:info'),
    elegirCarpeta: () => invocar('almacen:elegir-carpeta'),
    cambiarCarpeta: (r, m) => invocar('almacen:cambiar-carpeta', r, m)
  },
  sistema: {
    estado: () => invocar('sistema:estado')
  },
  cuadernos: {
    listar: () => invocar('cuadernos:listar'),
    buscar: (q) => invocar('cuadernos:buscar', q),
    cargar: (id) => invocar('cuadernos:cargar', id),
    guardar: (c) => invocar('cuadernos:guardar', c),
    crear: (t) => invocar('cuadernos:crear', t),
    renombrar: (id, t) => invocar('cuadernos:renombrar', id, t),
    eliminar: (id) => invocar('cuadernos:eliminar', id),
    ultimo: () => invocar('cuadernos:ultimo'),
    respaldar: (id, activo) => invocar('cuadernos:respaldar', id, activo),
    exportar: (id) => invocar('cuadernos:exportar', id),
    importar: () => invocar('cuadernos:importar'),
    estadisticas: () => invocar('cuadernos:estadisticas')
  },
  documentos: {
    abrir: () => invocar('documentos:abrir'),
    validar: (rutas, destino, actuales) => invocar('documentos:validar', rutas, destino, actuales),
    contextoDesdeRuta: (ruta) => invocar('documentos:contexto-desde-ruta', ruta),
    leerArrastrado: (ruta, rango) => invocar('documentos:leer-arrastrado', ruta, rango ?? null),
    elegirArchivo: () => invocar('documentos:elegir-archivo'),
    paginas: (ruta) => invocar('documentos:paginas', ruta),
    rutaDeArchivo: (archivo) => webUtils.getPathForFile(archivo),
    elegirContextos: () => invocar('documentos:elegir-contextos'),
    describirContextos: (refs) => invocar('documentos:describir-contextos', refs),
    ubicarContexto: (nombre) => invocar('documentos:ubicar-contexto', nombre),
    abrirOriginal: (ruta) => invocar('documentos:abrir-original', ruta)
  },
  ia: {
    generar: (s) => invocar('ia:generar', s),
    asistente: (s) => invocar('ia:asistente', s),
    cancelar: (id) => ipcRenderer.send('ia:cancelar', id),
    capacidad: (t, c) => invocar('ia:capacidad', t, c),
    estado: () => invocar('ia:estado'),
    verificarClave: () => invocar('ia:verificar-clave'),
    guardarClave: (k) => invocar('ia:guardar-clave', k),
    catalogo: (forzar) => invocar('ia:catalogo', forzar === true),
    evaluar: (s, preset) => invocar('ia:evaluar', s, preset ?? null),
    ollama: () => invocar('ia:ollama')
  },
  preferencias: {
    obtener: () => invocar('preferencias:obtener'),
    guardar: (p) => invocar('preferencias:guardar', p)
  },
  nube: {
    estado: () => invocar('nube:estado'),
    configurar: (u, k) => invocar('nube:configurar', u, k),
    sincronizar: () => invocar('nube:sincronizar'),
    probar: () => invocar('nube:probar'),
    vincularV12: () => invocar('nube:vincular-v12'),
    dispositivos: () => invocar('nube:dispositivos'),
    remotos: () => invocar('nube:remotos'),
    restaurar: (id) => invocar('nube:restaurar', id)
  },
  exportar: {
    flashcards: (l, n) => invocar('exportar:flashcards', l, n),
    examen: (l, n) => invocar('exportar:examen', l, n),
    infografia: (i, n, f) => invocar('exportar:infografia', i, n, f),
    imagen: (d, n) => invocar('exportar:imagen', d, n)
  }
}

contextBridge.exposeInMainWorld('documentor', api)
