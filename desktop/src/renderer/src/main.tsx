import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './estilos/index.css'
import { App } from './App'

// v2.2.1: los errores que no atrapa ningún límite quedan en la consola (diagnóstico) en lugar de perderse
window.addEventListener('error', (e) => console.error('[DocuMentor] Error no controlado:', e.error ?? e.message))
window.addEventListener('unhandledrejection', (e) => console.error('[DocuMentor] Promesa rechazada sin atender:', e.reason))

/** Último recurso: si algo tumba toda la interfaz, se muestra un aviso con «Recargar» en vez de una ventana vacía. */
class LimiteRaiz extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error('[DocuMentor] La interfaz falló:', error) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="limite-error limite-raiz" role="alert">
        <h2>DocuMentor encontró un error</h2>
        <p>Tus cuadernos están guardados. Recarga la ventana para continuar.</p>
        <code title={this.state.error.message}>{this.state.error.message}</code>
        <button className="btn primary sm" onClick={() => window.location.reload()}>Recargar</button>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LimiteRaiz>
      <App />
    </LimiteRaiz>
  </StrictMode>
)
