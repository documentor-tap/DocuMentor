/**
 * v2.3 · A− / A+ de un panel (Estudio o Fuentes): cambia solo la letra de ese panel. Se multiplica por el tamaño
 * general (Configuración → Diseño o Ctrl + / Ctrl −). «Restaurar diseño original» lo regresa a 100 %.
 */
import { ESCALA_PANEL_MAX, ESCALA_PANEL_MIN, useApp, type PanelConLetra } from '../store'

const NOMBRE: Record<PanelConLetra, string> = { estudio: 'Estudio', fuentes: 'Fuentes' }

export function ControlLetra({ panel, className = '' }: { panel: PanelConLetra; className?: string }) {
  const escala = useApp((s) => s.escalaPanel[panel])
  const cambiar = (d: number) => useApp.getState().setEscalaPanel(panel, escala + d)
  return (
    <div className={`readctl ${className}`} role="group" aria-label={`Tamaño de la letra de ${NOMBRE[panel]}`}>
      <button className="iconbtn" onClick={() => cambiar(-0.05)} disabled={escala <= ESCALA_PANEL_MIN} aria-label={`Reducir la letra de ${NOMBRE[panel]}`} title={`Reducir la letra de ${NOMBRE[panel]}`}>
        <span className="aa">A−</span>
      </button>
      <button className="val num" onClick={() => useApp.getState().setEscalaPanel(panel, 1)} title="Volver a 100 %" aria-label={`Letra de ${NOMBRE[panel]} al ${Math.round(escala * 100)} %. Volver a 100 %`}>
        {Math.round(escala * 100)} %
      </button>
      <button className="iconbtn" onClick={() => cambiar(0.05)} disabled={escala >= ESCALA_PANEL_MAX} aria-label={`Aumentar la letra de ${NOMBRE[panel]}`} title={`Aumentar la letra de ${NOMBRE[panel]}`}>
        <span className="aa grande">A+</span>
      </button>
    </div>
  )
}
