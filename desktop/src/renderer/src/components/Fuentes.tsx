import { useEffect, useRef, useState } from 'react'
import {
  ClipboardPaste, ExternalLink, FileText, FolderOpen, Layers, ListChecks, Network, PanelsTopLeft, Pencil, Plus,
  Check, TextQuote, Trash2, TriangleAlert, FileType2, PanelLeftClose
} from 'lucide-react'
import { toast } from 'sonner'
import { contarPalabras, describirRango, formatearTamano, MAXIMO_BYTES_TOTAL, MAXIMO_CONTEXTOS, rangoValido } from '@shared/material'
import type { DocumentoFuente, RangoPaginas, TipoMaterial } from '@shared/tipos'
import { avisarError, useApp, valor } from '../store'
import { Dialogo, Tile, useBarraCompacta } from './ui'
import { AsaModulo, useModulo } from './ZonaModulos'
import { ControlLetra } from './ControlLetra'

const api = window.documentor

/** Si el cuaderno aún tiene el título por omisión, toma el nombre del archivo. */
function tituloDesdeArchivo(actual: string, nombre: string): string {
  return /^(Cuaderno nuevo|Cuaderno sin título)$/.test(actual) ? nombre.replace(/\.[^.]+$/, '') : actual
}

export async function cargarDocumento(doc: DocumentoFuente): Promise<void> {
  const s = useApp.getState()
  s.modificar((c) => ({ ...c, titulo: tituloDesdeArchivo(c.titulo, doc.nombre), documento: doc }), true)
  s.set({ editandoTexto: false })
  s.calcularCapacidad()
  const rango = doc.paginas ? ` · ${describirRango(doc.paginas, doc.totalPaginas)}` : ''
  toast.success('Documento cargado', { description: `${doc.nombre} · ${contarPalabras(doc.texto)} palabras${rango}` })
}

/** Ctrl O: abre «Agregar fuentes» (ahí se puede elegir el rango de páginas de un PDF). */
export async function abrirDocumento(): Promise<void> {
  useApp.getState().abrirAgregarFuentes('principal')
}

/** v2.2: formulario corto «desde … hasta …» para el rango de páginas de un PDF. */
export function CamposRango({ total, desde, hasta, onCambio, id }: {
  total: number; desde: string; hasta: string; onCambio: (desde: string, hasta: string) => void; id: string
}) {
  return (
    <span className="rango-campos">
      <label htmlFor={`${id}-desde`}>Desde</label>
      <input id={`${id}-desde`} type="number" inputMode="numeric" min={1} max={total} value={desde} placeholder="1"
        onChange={(e) => onCambio(e.target.value, hasta)} />
      <label htmlFor={`${id}-hasta`}>hasta</label>
      <input id={`${id}-hasta`} type="number" inputMode="numeric" min={1} max={total} value={hasta} placeholder={String(total)}
        onChange={(e) => onCambio(desde, e.target.value)} />
      <span className="rango-total num">de {total}</span>
    </span>
  )
}

/** Convierte lo escrito en los campos en un rango válido; null = todo el PDF; 'invalido' si no tiene sentido. */
export function leerRango(desde: string, hasta: string, total: number): RangoPaginas | null | 'invalido' {
  if (!desde.trim() && !hasta.trim()) return null
  const d = desde.trim() ? Number(desde) : 1
  const h = hasta.trim() ? Number(hasta) : total
  if (!Number.isInteger(d) || !Number.isInteger(h) || d < 1 || h < d || d > total) return 'invalido'
  return rangoValido({ desde: d, hasta: h }, total)
}

export function Fuentes() {
  const cuaderno = useApp((s) => s.cuaderno)!
  const contextos = useApp((s) => s.contextos)
  const editando = useApp((s) => s.editandoTexto)
  const generando = useApp((s) => s.generando)
  const escala = useApp((s) => (s.preferencias?.escalaFuente ?? 1) * s.escalaPanel.fuentes)
  const { modificar, set, generar, refrescarContextos, calcularCapacidad, alternarFuentes, abrirAgregarFuentes } = useApp.getState()
  const [borrador, setBorrador] = useState('')
  const [pegar, setPegar] = useState(false)
  const [seleccion, setSeleccion] = useState<{ texto: string; x: number; y: number } | null>(null)
  const [rangoAbierto, setRangoAbierto] = useState<string | null>(null)
  const textoRef = useRef<HTMLDivElement>(null)
  const doc = cuaderno.documento
  const total = cuaderno.contextos.reduce((s, c) => s + c.tamanoBytes, 0)
  const cabecera = useBarraCompacta<HTMLDivElement>([escala, editando, !!doc])
  const modulo = useModulo('fuentes')

  useEffect(() => {
    if (!seleccion) return
    const cerrar = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.pop')) setSeleccion(null) }
    window.addEventListener('mousedown', cerrar)
    return () => window.removeEventListener('mousedown', cerrar)
  }, [seleccion])

  const alSoltarMouse = () => {
    requestAnimationFrame(() => {
      const s = window.getSelection()
      const texto = s && !s.isCollapsed && textoRef.current?.contains(s.anchorNode) ? s.toString().trim() : ''
      if (!texto || contarPalabras(texto) < 3) { setSeleccion(null); return }
      const r = s!.getRangeAt(0).getBoundingClientRect()
      setSeleccion({ texto, x: Math.min(r.left, window.innerWidth - 250), y: r.bottom + 6 })
    })
  }

  const generarSeleccion = (tipo: TipoMaterial) => {
    if (!seleccion) return
    const t = seleccion.texto
    setSeleccion(null)
    window.getSelection()?.removeAllRanges()
    generar(tipo, t)
  }

  const alternarEdicion = () => {
    if (!editando) {
      setBorrador(doc?.texto ?? '')
      set({ editandoTexto: true })
      return
    }
    const limpio = borrador.replace(/\r\n?/g, '\n').trim()
    modificar((c) => ({ ...c, documento: limpio ? { nombre: c.documento?.nombre ?? 'Texto pegado.txt', ruta: c.documento?.ruta ?? null, texto: limpio } : null }))
    set({ editandoTexto: false })
    calcularCapacidad()
    toast.success('Texto guardado', { description: `${contarPalabras(limpio)} palabras · la capacidad se recalculó.` })
  }

  const quitarPdf = async (ruta: string) => {
    modificar((c) => ({ ...c, contextos: c.contextos.filter((x) => x.ruta !== ruta) }), true)
    await refrescarContextos()
    calcularCapacidad()
  }

  const aplicarRango = async (ruta: string, rango: RangoPaginas | null) => {
    modificar((c) => ({
      ...c, contextos: c.contextos.map((x) => {
        if (x.ruta !== ruta) return x
        const { paginas: _p, ...resto } = x
        return rango ? { ...resto, paginas: rango } : resto
      })
    }), true)
    await refrescarContextos()
    calcularCapacidad()
    toast.success(rango ? `Se usarán las páginas ${rango.desde}–${rango.hasta}` : 'Se usará el PDF completo')
  }

  const ubicarPdf = async (ruta: string, nombre: string) => {
    try {
      const n = valor(await api.documentos.ubicarContexto(nombre))
      if (!n) return
      modificar((c) => ({ ...c, contextos: c.contextos.map((x) => x.ruta === ruta ? { nombre: n.nombre, ruta: n.ruta, tamanoBytes: n.tamanoBytes, modificadoEn: n.modificadoEn } : x) }), true)
      await refrescarContextos()
      calcularCapacidad()
    } catch (e) {
      avisarError(e, 'No se pudo ubicar el PDF')
    }
  }

  return (
    <section className="col fuentes" aria-label="Fuentes" data-tour="fuentes" {...modulo}>
      <div className="col-head" ref={cabecera}>
        <AsaModulo id="fuentes" />
        <h2>Fuentes</h2>
        <span className="count num">{(doc ? 1 : 0) + cuaderno.contextos.length}</span>
        <span className="spacer" />
        <ControlLetra panel="fuentes" className="anidado" />
        {doc && (
          <button className={`btn ${editando ? 'primary' : 'ghost'}`} onClick={alternarEdicion}
            aria-label={editando ? 'Guardar cambios' : 'Editar texto'} title={editando ? 'Guardar cambios' : 'Editar texto'}>
            {editando ? <><Check size={15} /><span className="btn-et">Guardar cambios</span></> : <><Pencil size={15} /><span className="btn-et">Editar texto</span></>}
          </button>
        )}
        <button className="btn ghost" onClick={() => abrirAgregarFuentes('principal')} title="Agregar fuentes: archivo, PDF de contexto o texto"
          aria-label="Agregar fuentes"><Plus size={15} /><span className="btn-et">Agregar</span></button>
        <button className="iconbtn" onClick={() => alternarFuentes(false)} aria-label="Ocultar fuentes" title="Ocultar fuentes · Ctrl Mayús F">
          <PanelLeftClose size={17} />
        </button>
      </div>
      <div className="scroll">
        {doc ? (
          <>
            <div className="doc-chip">
              <Tile color="c-teal" className="f"><FileText size={17} /></Tile>
              <div className="doc-chip-texto">
                <div className="name">{doc.nombre}</div>
                <div className="sub num">{contarPalabras(doc.texto)} palabras{doc.ruta ? '' : ' · texto pegado'}
                  {doc.totalPaginas ? <span className="chip-rango" title={doc.paginas ? 'Solo se leyeron estas páginas' : undefined}>{describirRango(doc.paginas, doc.totalPaginas)}</span> : null}
                </div>
              </div>
              {doc.ruta && (
                <button className="iconbtn" title="Abrir el archivo original" aria-label="Abrir el archivo original"
                  onClick={async () => { const r = await api.documentos.abrirOriginal(doc.ruta!); if (!r.ok) avisarError(r.error) }}>
                  <ExternalLink size={15} />
                </button>
              )}
            </div>
            {editando ? (
              <textarea className="doc-editor" value={borrador} onChange={(e) => setBorrador(e.target.value)} autoFocus
                aria-label="Texto del documento" spellCheck={false} />
            ) : (
              <div className="doc-text" ref={textoRef} onMouseUp={alSoltarMouse} style={{ fontSize: `calc(14.5px * ${escala})` }}>
                {doc.texto.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
              </div>
            )}
          </>
        ) : (
          <div className="fuente-vacia">
            <Tile color="c-teal"><FileText size={18} /></Tile>
            <h3>Agrega tu documento</h3>
            <p>Abre un .txt o un PDF con tus apuntes, o pega el texto directamente. DocuMentor genera el material a partir de él.</p>
            <div className="acts">
              <button className="btn primary" onClick={() => abrirAgregarFuentes('principal')}><FolderOpen size={15} />Agregar fuentes</button>
              <button className="btn" onClick={() => setPegar(true)}><ClipboardPaste size={15} />Pegar texto</button>
            </div>
          </div>
        )}

        <div className="ctx-head">
          <h3>PDF de contexto</h3><span className="count num">{cuaderno.contextos.length} de {MAXIMO_CONTEXTOS}</span><span className="spacer" />
          <button className="btn tint c-teal" onClick={() => abrirAgregarFuentes('contexto')} disabled={cuaderno.contextos.length >= MAXIMO_CONTEXTOS || !!generando}>
            <Plus size={15} />Agregar PDF
          </button>
        </div>
        {cuaderno.contextos.length ? (
          <>
            <ul className="ctx">
              {cuaderno.contextos.map((ref) => {
                const info = contextos.find((c) => c.ruta === ref.ruta)
                const falta = info?.estado === 'no_encontrado'
                const cambio = info?.estado === 'modificado'
                const paginas = info?.totalPaginas ?? null
                return (
                  <li key={ref.ruta} className={rangoAbierto === ref.ruta ? 'con-rango' : ''}>
                    <Tile color={falta || cambio ? 'c-amber' : 'c-pink'}>{falta || cambio ? <TriangleAlert size={15} /> : <FileType2 size={15} />}</Tile>
                    <div>
                      <span className="n">{ref.nombre}</span>
                      <span className={`s num ${falta || cambio ? 'warn' : ''}`}>
                        {formatearTamano(ref.tamanoBytes)} · {falta ? 'ya no está en su carpeta' : cambio ? 'cambió desde que lo agregaste'
                          : info?.palabrasLegibles ? `${info.palabrasLegibles} palabras legibles sin Internet` : 'solo lo lee la IA en línea'}
                      </span>
                      {paginas ? (
                        <button className={`chip-rango boton ${ref.paginas ? 'activo' : ''}`} disabled={!!generando}
                          onClick={() => setRangoAbierto(rangoAbierto === ref.ruta ? null : ref.ruta)} aria-expanded={rangoAbierto === ref.ruta}
                          title="Elegir qué páginas se usan">{ref.paginas ? describirRango(ref.paginas, paginas) : `${paginas} págs. · todas`}</button>
                      ) : null}
                    </div>
                    {falta ? <button className="btn warn" onClick={() => ubicarPdf(ref.ruta, ref.nombre)}>Ubicar</button>
                      : <button className="iconbtn" aria-label={`Quitar ${ref.nombre}`} onClick={() => quitarPdf(ref.ruta)}><Trash2 size={15} /></button>}
                    {rangoAbierto === ref.ruta && paginas ? (
                      <RangoContexto total={paginas} actual={ref.paginas ?? null}
                        onAplicar={(r) => { setRangoAbierto(null); aplicarRango(ref.ruta, r) }} onCerrar={() => setRangoAbierto(null)} />
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <div className="ctx-total num"><span>{formatearTamano(total)} de 20 MB</span><span className="bar"><i style={{ width: `${Math.min(100, (total / MAXIMO_BYTES_TOTAL) * 100)}%` }} /></span></div>
          </>
        ) : (
          <p className="ctx-vacio">Hasta 5 PDF (10 MB cada uno) que la IA lee como contexto adicional (completos o solo un rango de páginas).</p>
        )}
      </div>

      {seleccion && (
        <div className="pop open" role="menu" style={{ left: seleccion.x, top: seleccion.y, transformOrigin: 'top left' }}>
          <div className="lbl">Generar desde {contarPalabras(seleccion.texto)} palabras seleccionadas</div>
          <button role="menuitem" onClick={() => generarSeleccion('flashcards')}><Layers size={15} />Flashcards</button>
          <button role="menuitem" onClick={() => generarSeleccion('examen')}><ListChecks size={15} />Examen</button>
          <button role="menuitem" onClick={() => generarSeleccion('mapa_mental')}><Network size={15} />Mapa mental</button>
          <button role="menuitem" onClick={() => generarSeleccion('infografia')}><PanelsTopLeft size={15} />Infografía</button>
        </div>
      )}

      <DialogoPegar abierto={pegar} onCerrar={() => setPegar(false)} />
    </section>
  )
}

/** Rango de páginas de un PDF de contexto, editable en la propia lista. */
function RangoContexto({ total, actual, onAplicar, onCerrar }: {
  total: number; actual: RangoPaginas | null; onAplicar: (r: RangoPaginas | null) => void; onCerrar: () => void
}) {
  const [desde, setDesde] = useState(actual ? String(actual.desde) : '')
  const [hasta, setHasta] = useState(actual ? String(actual.hasta) : '')
  const rango = leerRango(desde, hasta, total)
  return (
    <form className="rango-form" onSubmit={(e) => { e.preventDefault(); if (rango !== 'invalido') onAplicar(rango) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar() } }}>
      <CamposRango id="ctx-rango" total={total} desde={desde} hasta={hasta} onCambio={(d, h) => { setDesde(d); setHasta(h) }} />
      {rango === 'invalido' && <span className="rango-error" role="alert">Revisa el rango (1 a {total}).</span>}
      <span className="rango-acciones">
        {actual && <button type="button" className="btn ghost" onClick={() => onAplicar(null)}>Usar todo</button>}
        <button type="submit" className="btn primary" disabled={rango === 'invalido'}>Aplicar</button>
      </span>
    </form>
  )
}

export function DialogoPegar({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const [texto, setTexto] = useState('')
  const palabras = contarPalabras(texto)
  const listo = async () => {
    if (!useApp.getState().cuaderno) await useApp.getState().nuevoCuaderno()
    await cargarDocumento({ nombre: 'Texto pegado.txt', ruta: null, texto: texto.replace(/\r\n?/g, '\n').trim() })
    setTexto('')
    onCerrar()
  }
  return (
    <Dialogo abierto={abierto} titulo="Pegar texto" onCerrar={onCerrar} ancho={640}
      pie={<>
        <span className="dialogo-nota num">{palabras} palabras</span>
        <button className="btn ghost" onClick={onCerrar}>Cancelar</button>
        <button className="btn primary" disabled={palabras < 5} onClick={listo}><TextQuote size={15} />Usar este texto</button>
      </>}>
      <textarea className="doc-editor alto" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
        placeholder="Pega aquí tus apuntes, un artículo o el temario…" aria-label="Texto a usar como fuente" />
    </Dialogo>
  )
}
