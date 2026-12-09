import { ChartNoAxesColumn, FilePlus2, GraduationCap, LayoutTemplate, Moon, Search, Settings, Sun } from 'lucide-react'
import { claveCuaderno, esTemaClaro, temaDe } from '@shared/material'
import { usarDisenoOriginal, useApp } from '../store'
import { useBarraCompacta } from './ui'
import { PildoraEstado } from './EstadoSistema'
import { BotonPerfil } from './Perfil'

/** Versión de respaldo si el proceso principal aún no la informó (se mantiene igual a package.json). */
export const VERSION_APP = '2.3.0'

export function BarraTitulo() {
  const cuaderno = useApp((s) => s.cuaderno)
  const preferencias = useApp((s) => s.preferencias)
  const version = useApp((s) => s.version)
  const set = useApp((s) => s.set)
  const setPreferencias = useApp((s) => s.setPreferencias)
  const { abrirAgregarFuentes, restaurarLayout } = useApp.getState()
  const tema = temaDe(preferencias)
  const buscador = useBarraCompacta<HTMLButtonElement>([preferencias?.escalaFuente])
  const claro = esTemaClaro(tema)
  const original = usarDisenoOriginal()

  // El botón alterna entre el último tema claro (crema o terracota) y el oscuro pizarra
  const alternarModo = () => {
    if (!preferencias) return
    if (claro) {
      localStorage.setItem('dm-tema-claro', tema)
      setPreferencias({ tema: 'pizarra' })
    } else {
      const ultimo = localStorage.getItem('dm-tema-claro')
      setPreferencias({ tema: ultimo === 'terracota' ? 'terracota' : 'crema' })
    }
  }

  return (
    <header className="titlebar">
      <div className="brand">
        <span className="mark" aria-hidden="true" />DocuMentor
        <span className="version num" title="Versión de DocuMentor">v{version || VERSION_APP}</span>
      </div>
      <div className="crumb">
        {cuaderno
          ? <><span className="mono">{claveCuaderno(cuaderno)}</span><strong>{cuaderno.titulo}</strong></>
          : <span style={{ color: 'var(--n8)' }}>Sin cuaderno abierto</span>}
      </div>
      <div className="tb-right">
        <button className="cmdk" ref={buscador} data-tour="buscar" onClick={() => set({ paletaAbierta: true })} aria-label="Buscar o ejecutar un comando (Ctrl K)">
          <Search size={15} /><span>Buscar o ejecutar…</span><kbd>Ctrl K</kbd>
        </button>
        <button className="btn tb-agregar" onClick={() => abrirAgregarFuentes('principal')} data-tour="agregar-fuentes"
          aria-label="Agregar fuentes" title="Agregar fuentes: archivo, PDF de contexto o texto">
          <FilePlus2 size={15} /><span className="btn-et">Agregar fuentes</span>
        </button>
        <PildoraEstado />
        {!original && (
          <button className="iconbtn" onClick={restaurarLayout} aria-label="Restaurar diseño original" title="Restaurar diseño original">
            <LayoutTemplate size={16} />
          </button>
        )}
        <button className="iconbtn" data-tour="progreso" onClick={() => set({ progresoAbierto: true })} aria-label="Mi Progreso" title="Mi Progreso · racha, promedios y tarjetas dominadas">
          <ChartNoAxesColumn size={16} />
        </button>
        <button className="iconbtn" onClick={() => set({ tutorialAbierto: true })} aria-label="Tutorial y guía" title="Tutorial / Guía">
          <GraduationCap size={16} />
        </button>
        <button className="iconbtn" onClick={alternarModo} aria-label={claro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
          title={claro ? 'Modo oscuro' : 'Modo claro'}>
          {claro ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <BotonPerfil />
        <button className="iconbtn" data-tour="config" onClick={() => useApp.getState().abrirConfig()} aria-label="Configuración" title="Configuración">
          <Settings size={16} />
        </button>
      </div>
    </header>
  )
}
