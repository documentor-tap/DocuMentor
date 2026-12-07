import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Barra que se compacta sola: si su contenido no cabe (ventana angosta, texto al 120–140 %),
 * marca data-compacta="1" y el CSS oculta las etiquetas .btn-et dejando solo los iconos.
 * Mide el ancho natural quitando la marca un instante, sin pasar por React (sin parpadeo).
 */
export function useBarraCompacta<T extends HTMLElement>(dependencias: unknown[] = []) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      delete el.dataset.compacta
      if (el.scrollWidth > el.clientWidth + 1) el.dataset.compacta = '1'
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencias)
  return ref
}
import { X } from 'lucide-react'

export type Color = 'c-blue' | 'c-teal' | 'c-amber' | 'c-pink' | 'c-violet'
export const COLORES_CUADERNO: Color[] = ['c-blue', 'c-teal', 'c-amber', 'c-pink', 'c-violet']

export function colorDeId(id: string): Color {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORES_CUADERNO[h % COLORES_CUADERNO.length]
}

export function Tile({ color, children, className = '' }: { color: Color; children: ReactNode; className?: string }) {
  return <span className={`tile ${color} ${className}`} aria-hidden="true">{children}</span>
}

/** Diálogo modal nativo (<dialog>): foco atrapado, Esc para cerrar y fondo inerte. */
export function Dialogo({ abierto, titulo, onCerrar, children, ancho = 520, pie }: {
  abierto: boolean
  titulo: string
  onCerrar: () => void
  children: ReactNode
  ancho?: number
  pie?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    if (!abierto && d.open) d.close()
  }, [abierto])
  return (
    <dialog ref={ref} className="dialogo" style={{ width: ancho }} onCancel={(e) => { e.preventDefault(); onCerrar() }}
      onMouseDown={(e) => { if (e.target === ref.current) onCerrar() }}>
      {abierto && (
        <div className="dialogo-cuerpo">
          <header className="dialogo-cab">
            <h2>{titulo}</h2>
            <button className="iconbtn" onClick={onCerrar} aria-label="Cerrar"><X size={16} /></button>
          </header>
          <div className="dialogo-contenido">{children}</div>
          {pie && <footer className="dialogo-pie">{pie}</footer>}
        </div>
      )}
    </dialog>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>
}

/** v2.2: insignia de atajo de teclado dentro de botones y pistas. */
export function Tecla({ children }: { children: ReactNode }) {
  return <kbd className="tecla" aria-hidden="true">{children}</kbd>
}
