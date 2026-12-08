/**
 * Límite de errores por módulo (v2.2.1). Sin él, un error al dibujar un módulo (por ejemplo, el resumen del
 * Asistente) desmontaba toda la aplicación y la ventana quedaba vacía, solo con el color del tema.
 * Ahora el módulo muestra un aviso con «Reintentar» y el resto de la ventana sigue funcionando.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  /** Nombre del módulo para el aviso («el Asistente», «Estudio»…). */
  nombre: string
  children: ReactNode
  /** Acción extra al reintentar (por ejemplo, limpiar un estado que provocó el error). */
  alReintentar?: () => void
  className?: string
  /** Para ventanas y paneles globales (Configuración, Perfil, paleta…): el aviso flota sobre la app. */
  flotante?: boolean
}

interface Estado { error: Error | null }

export class LimiteError extends Component<Props, Estado> {
  state: Estado = { error: null }

  static getDerivedStateFromError(error: Error): Estado {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[DocuMentor] Error en ${this.props.nombre}:`, error, info.componentStack)
  }

  private reintentar = () => {
    this.props.alReintentar?.()
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    if (this.props.flotante) return (
      <div className="limite-error limite-flotante" role="alert">
        <AlertTriangle size={20} aria-hidden="true" />
        <h2>No se pudo mostrar {this.props.nombre}</h2>
        <p>Tu cuaderno no se perdió.</p>
        <code title={this.state.error.message}>{this.state.error.message}</code>
        <button className="btn primary sm" onClick={this.reintentar}><RotateCcw size={14} />Cerrar aviso</button>
      </div>
    )
    return (
      <section className={`col limite-error ${this.props.className ?? ''}`} role="alert">
        <AlertTriangle size={22} aria-hidden="true" />
        <h2>No se pudo mostrar {this.props.nombre}</h2>
        <p>El resto de la ventana sigue funcionando y tu cuaderno no se perdió.</p>
        <code title={this.state.error.message}>{this.state.error.message}</code>
        <button className="btn primary sm" onClick={this.reintentar}><RotateCcw size={14} />Reintentar</button>
      </section>
    )
  }
}
