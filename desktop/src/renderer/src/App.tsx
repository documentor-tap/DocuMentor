import { useEffect } from 'react'
import { Toaster } from 'sonner'
import { esTemaClaro, temaDe } from '@shared/material'
import { useApp } from './store'
import { BarraTitulo } from './components/BarraTitulo'
import { Kardex } from './components/Kardex'
import { Fuentes, abrirDocumento } from './components/Fuentes'
import { Estudio } from './components/Estudio'
import { Asistente } from './components/Asistente'
import { Bienvenida } from './components/Bienvenida'
import { Paleta } from './components/Paleta'
import { Configuracion } from './components/Configuracion'
import { EstadoSistema } from './components/EstadoSistema'
import { Perfil } from './components/Perfil'
import { ModalAgregarFuentes } from './components/ModalAgregarFuentes'
import { TutorialInteractivo } from './components/TutorialInteractivo'
import { Estadisticas } from './components/Estadisticas'
import { LimiteError } from './components/LimiteError'
import { Doku } from './components/doku/Doku'
import { DivisoresPaneles, useCuadriculaPrincipal, VistaPreviaDistribucion } from './components/ZonaModulos'

const cerrar = (cambio: Parameters<ReturnType<typeof useApp.getState>['set']>[0]) => useApp.getState().set(cambio)

export function App() {
  const listo = useApp((s) => s.listo)
  const cuaderno = useApp((s) => s.cuaderno)
  const lista = useApp((s) => s.lista)
  const busqueda = useApp((s) => s.busqueda)
  const prefs = useApp((s) => s.preferencias)
  const ampliado = useApp((s) => s.ampliado)
  const cuadricula = useCuadriculaPrincipal()
  const fuentesAbiertas = useApp((s) => s.fuentesAbiertas)

  useEffect(() => { useApp.getState().iniciar() }, [])

  // Un cuaderno sin fuentes abre el panel de Fuentes para que se vea por dónde empezar
  const idCuaderno = cuaderno?.id
  const sinFuentes = !!cuaderno && !cuaderno.documento && !cuaderno.contextos.length
  useEffect(() => {
    if (idCuaderno && sinFuentes) useApp.getState().alternarFuentes(true)
  }, [idCuaderno, sinFuentes])

  // Escena, modo claro/oscuro, escala y densidad
  useEffect(() => {
    if (!prefs) return
    const raiz = document.documentElement
    const tema = temaDe(prefs)
    const claro = esTemaClaro(tema)
    delete raiz.dataset.scene   // el diseño tipo cuaderno usa superficies lisas en lugar de paisajes
    raiz.dataset.theme = claro ? 'light' : 'dark'   // base clara u oscura
    raiz.dataset.tema = tema                         // paleta: crema, pizarra o terracota
    raiz.dataset.densidad = prefs.densidad
    raiz.style.setProperty('--scale', String(prefs.escalaFuente))
    window.documentor.app.temaVentana(!claro)
  }, [prefs])

  // Atajos globales
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const s = useApp.getState()
      const tecla = e.key.toLowerCase()
      if (e.ctrlKey && tecla === 'k') { e.preventDefault(); s.set({ paletaAbierta: !s.paletaAbierta }) }
      else if (e.ctrlKey && tecla === 'n') { e.preventDefault(); s.nuevoCuaderno() }
      else if (e.ctrlKey && tecla === 'o') { e.preventDefault(); abrirDocumento() }
      else if (e.ctrlKey && e.key === ',') { e.preventDefault(); s.abrirConfig() }
      else if (e.ctrlKey && (e.key === '/' || e.code === 'NumpadDivide')) { e.preventDefault(); s.abrirConfig('atajos') }
      else if (e.ctrlKey && e.shiftKey && tecla === 'f') { e.preventDefault(); s.alternarFuentes() }
      else if (e.ctrlKey && tecla === 'b') { e.preventDefault(); s.alternarKardex() }
      else if (e.ctrlKey && tecla === 'j') { e.preventDefault(); s.alternarAsistente() }
      // v2.3 · tamaño general del texto: Ctrl + (también Ctrl = y el + del teclado numérico), Ctrl −, Ctrl 0
      else if (e.ctrlKey && !e.altKey && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) { e.preventDefault(); s.cambiarEscalaGeneral(0.05) }
      else if (e.ctrlKey && !e.altKey && (e.key === '-' || e.code === 'NumpadSubtract')) { e.preventDefault(); s.cambiarEscalaGeneral(-0.05) }
      else if (e.ctrlKey && !e.altKey && (e.key === '0' || e.code === 'Numpad0')) { e.preventDefault(); s.cambiarEscalaGeneral('normal') }
    }
    window.addEventListener('keydown', h)
    const alCerrar = () => { useApp.getState().guardarAhora() }
    window.addEventListener('beforeunload', alCerrar)
    return () => { window.removeEventListener('keydown', h); window.removeEventListener('beforeunload', alCerrar) }
  }, [])

  const sinCuadernos = listo && !cuaderno && lista.length === 0 && !busqueda

  return (
    <div className="app">
      <LimiteError nombre="la barra de título" flotante><BarraTitulo /></LimiteError>
      <div className={`main ${ampliado ? 'ampliado' : ''}`} style={cuadricula}>
        <VistaPreviaDistribucion />
        <DivisoresPaneles />
        {!ampliado && <LimiteError nombre="el kárdex"><Kardex /></LimiteError>}
        {!listo ? null : sinCuadernos ? <Bienvenida /> : cuaderno ? (
          <>
            {!ampliado && fuentesAbiertas && <LimiteError nombre="las fuentes" key={`f-${cuaderno.id}`}><Fuentes /></LimiteError>}
            <LimiteError nombre="el área de estudio" key={`e-${cuaderno.id}`}><Estudio /></LimiteError>
            {!ampliado && (
              <LimiteError nombre="el asistente" key={`a-${cuaderno.id}`} className="asistente abierto"
                alReintentar={() => useApp.getState().set({ consultaAsistente: null, tituloSugerido: null })}>
                <Asistente />
              </LimiteError>
            )}
          </>
        ) : (
          <section className="welcome sin-seleccion"><div className="w-inner"><h1>Elige un cuaderno</h1><p className="lead">Selecciona un cuaderno del kárdex o crea uno nuevo con Ctrl N.</p></div></section>
        )}
      </div>
      {/* v2.2.1: cada ventana global tiene su propio límite; si una falla, se cierra y la app sigue visible */}
      <LimiteError nombre="la paleta de comandos" flotante alReintentar={() => cerrar({ paletaAbierta: false })}><Paleta /></LimiteError>
      <LimiteError nombre="la configuración" flotante alReintentar={() => cerrar({ configAbierta: false })}><Configuracion /></LimiteError>
      <LimiteError nombre="el estado del sistema" flotante alReintentar={() => cerrar({ estadoAbierto: false })}><EstadoSistema /></LimiteError>
      <LimiteError nombre="el perfil" flotante alReintentar={() => cerrar({ perfilAbierto: false })}><Perfil /></LimiteError>
      <LimiteError nombre="agregar fuentes" flotante alReintentar={() => cerrar({ agregarFuentes: null })}><ModalAgregarFuentes /></LimiteError>
      <LimiteError nombre="Mi Progreso" flotante alReintentar={() => cerrar({ progresoAbierto: false })}><Estadisticas /></LimiteError>
      <LimiteError nombre="Doku" flotante alReintentar={() => useApp.getState().alternarDoku('dokuVisible', false)}><Doku /></LimiteError>
      <LimiteError nombre="el tutorial" flotante alReintentar={() => cerrar({ tutorialAbierto: false })}><TutorialInteractivo /></LimiteError>
      <Toaster position="bottom-right" offset={{ bottom: 18, right: 18 }} theme={esTemaClaro(temaDe(prefs)) ? 'light' : 'dark'} visibleToasts={2} expand={false}
        toastOptions={{ className: 'toast-dm' }} closeButton />
    </div>
  )
}
