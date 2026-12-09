import { useEffect, useRef, useState } from 'react'
import { Download, FileJson, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Search, Tag, Trash2 } from 'lucide-react'
import { claveCuaderno } from '@shared/material'
import type { ResumenCuaderno } from '@shared/tipos'
import { useApp } from '../store'
import { Dialogo, colorDeId, useBarraCompacta } from './ui'
import { AsaModulo, useModulo } from './ZonaModulos'

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })

export function Kardex() {
  const lista = useApp((s) => s.lista)
  const activo = useApp((s) => s.cuaderno?.id)
  const busqueda = useApp((s) => s.busqueda)
  const abierto = useApp((s) => s.kardexAbierto)
  const modulo = useModulo('kardex')
  const { abrirCuaderno, nuevoCuaderno, renombrar, eliminar, buscar, alternarKardex, alternarAsistente, consultarAsistente, importarCuaderno, exportarCuaderno } = useApp.getState()
  const escala = useApp((s) => s.preferencias?.escalaFuente ?? 1)
  const botonNuevo = useBarraCompacta<HTMLButtonElement>([escala, abierto])
  const buscadorRef = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState(busqueda)
  const [editando, setEditando] = useState<string | null>(null)
  const [borrar, setBorrar] = useState<ResumenCuaderno | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; r: ResumenCuaderno } | null>(null)
  const sinCuadernos = lista.length === 0 && !busqueda

  useEffect(() => {
    const t = setTimeout(() => buscar(texto), 220)
    return () => clearTimeout(t)
  }, [texto, buscar])

  useEffect(() => {
    if (!menu) return
    const cerrar = () => setMenu(null)
    window.addEventListener('mousedown', cerrar)
    return () => window.removeEventListener('mousedown', cerrar)
  }, [menu])

  const alTeclear = (e: React.KeyboardEvent, r: ResumenCuaderno) => {
    if (e.key === 'F2') { e.preventDefault(); setEditando(r.id) }
    if (e.key === 'Delete') { e.preventDefault(); setBorrar(r) }
  }

  if (!abierto) {
    // Plegado: una franja de iconos, como el historial de chats de los asistentes de IA
    return (
      <nav className="col kardex plegado" aria-label="Cuadernos" data-tour="kardex" {...modulo}>
        <AsaModulo id="kardex" />
        <button className="iconbtn" onClick={() => alternarKardex(true)} aria-label="Mostrar cuadernos (Ctrl B)" title="Mostrar cuadernos · Ctrl B">
          <PanelLeftOpen size={18} />
        </button>
        {/* Nombre visible del panel plegado (vertical en el riel, horizontal en la franja) */}
        <button className="plegado-nombre" onClick={() => alternarKardex(true)} tabIndex={-1} aria-hidden="true" title="Mostrar cuadernos · Ctrl B">Kárdex</button>
        <button className="iconbtn nuevo" onClick={() => nuevoCuaderno()} aria-label="Nuevo cuaderno (Ctrl N)" title="Nuevo cuaderno · Ctrl N">
          <Plus size={18} />
        </button>
        <button className="iconbtn" disabled={sinCuadernos} aria-label="Buscar cuadernos" title="Buscar cuadernos"
          onClick={() => { alternarKardex(true); requestAnimationFrame(() => buscadorRef.current?.focus()) }}>
          <Search size={17} />
        </button>
        <span className="k-rail-sep" aria-hidden="true" />
        <ul className="k-rail">
          {lista.map((r) => (
            <li key={r.id}>
              <button className={`k-av mono ${colorDeId(r.id)}`} aria-current={r.id === activo} onClick={() => abrirCuaderno(r.id)}
                aria-label={r.titulo} title={r.titulo}>
                {claveCuaderno(r).slice(0, 3)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    )
  }

  return (
    <nav className="col kardex" aria-label="Cuadernos" data-tour="kardex" {...modulo}>
      <div className="col-head">
        <AsaModulo id="kardex" />
        <button className="iconbtn" onClick={() => alternarKardex(false)} aria-label="Ocultar cuadernos (Ctrl B)" title="Ocultar cuadernos · Ctrl B">
          <PanelLeftClose size={18} />
        </button>
        <h2>Kárdex</h2>
        <span className="count num">{sinCuadernos ? 'sin cuadernos' : `${lista.length}`}</span>
      </div>
      <button className="k-nuevo" ref={botonNuevo} onClick={() => nuevoCuaderno()} title="Nuevo cuaderno · Ctrl N">
        <Plus size={17} />Nuevo cuaderno<kbd>Ctrl N</kbd>
      </button>
      <button className="k-importar" onClick={() => importarCuaderno()} title="Importar un cuaderno que exportaste de DocuMentor">
        <FileJson size={15} />Importar cuaderno
      </button>
      <div className="search">
        <Search size={15} />
        <input ref={buscadorRef} type="search" placeholder="Buscar cuadernos" aria-label="Buscar cuadernos"
          value={texto} onChange={(e) => setTexto(e.target.value)} disabled={sinCuadernos} />
      </div>
      {sinCuadernos ? (
        <div className="k-empty">
          <div className="k-ghost"><i /><i /><i /></div>
          <div className="k-ghost"><i /><i /><i /></div>
          <p>Cada cuaderno aparece aquí con su clave y la calificación de tu último examen.</p>
        </div>
      ) : (
        <>
          <div className="k-legend" aria-hidden="true">Recientes</div>
          <ul className="k-list">
            {lista.map((r) => (
              <li key={r.id}>
                {editando === r.id ? (
                  <EditorTitulo inicial={r.titulo} onListo={(t) => { setEditando(null); if (t && t !== r.titulo) renombrar(r.id, t) }} />
                ) : (
                  <button className="k-row" aria-current={r.id === activo} onClick={() => abrirCuaderno(r.id)}
                    onKeyDown={(e) => alTeclear(e, r)} onDoubleClick={() => setEditando(r.id)}
                    onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, r }) }}
                    title={`${r.resumenFuentes} · actualizado ${fecha(r.actualizadoEn)}`}>
                    <span className={`clave mono ${colorDeId(r.id)}`}>{claveCuaderno(r)}</span>
                    <span>
                      <span className="t">{r.titulo}</span>
                      <span className="meta num">{r.flashcards ? `${r.flashcards} tarjetas` : 'Sin tarjetas'} · {fecha(r.actualizadoEn)}</span>
                    </span>
                    <span className={`cal mono ${r.calificacion === null ? 'none' : r.calificacion >= 70 ? 'ok' : 'low'}`}>
                      {r.calificacion ?? '—'}
                    </span>
                  </button>
                )}
              </li>
            ))}
            {!lista.length && <li className="k-sin-resultados">Ningún cuaderno coincide con «{busqueda}».</li>}
          </ul>
        </>
      )}


      {menu && (
        <div className="pop open ctxmenu" role="menu" style={{ left: menu.x, top: menu.y, transformOrigin: 'top left' }}
          onMouseDown={(e) => e.stopPropagation()}>
          <button role="menuitem" onClick={() => { setEditando(menu.r.id); setMenu(null) }}><Pencil size={15} />Renombrar<kbd>F2</kbd></button>
          {menu.r.id === activo && (
            <button role="menuitem" onClick={() => { setMenu(null); alternarAsistente(true); consultarAsistente('titulo') }}>
              <Tag size={15} />Sugerir nombre con IA
            </button>
          )}
          <button role="menuitem" onClick={() => { const id = menu.r.id; setMenu(null); exportarCuaderno(id) }}>
            <Download size={15} />Exportar cuaderno a un archivo
          </button>
          <button role="menuitem" className="peligro" onClick={() => { setBorrar(menu.r); setMenu(null) }}><Trash2 size={15} />Eliminar<kbd>Supr</kbd></button>
        </div>
      )}

      <Dialogo abierto={!!borrar} titulo="Eliminar cuaderno" onCerrar={() => setBorrar(null)} ancho={440}
        pie={<>
          <button className="btn ghost" onClick={() => setBorrar(null)}>Conservar</button>
          <button className="btn peligro" onClick={() => { eliminar(borrar!.id); setBorrar(null) }}>Eliminar cuaderno</button>
        </>}>
        <p className="dialogo-texto">
          Se borrará «{borrar?.titulo}» con sus tarjetas, exámenes e historial. Tus archivos originales (.txt y PDF) no se tocan.
          Esta acción no se puede deshacer.
        </p>
      </Dialogo>
    </nav>
  )
}

function EditorTitulo({ inicial, onListo }: { inicial: string; onListo: (t: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus(); ref.current?.select() }, [])
  return (
    <input ref={ref} className="k-editor" defaultValue={inicial} aria-label="Nuevo título del cuaderno" maxLength={120}
      onBlur={(e) => onListo(e.target.value.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') onListo(null)
      }} />
  )
}
