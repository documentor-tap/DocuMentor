import { useEffect, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Download, Pencil, RotateCcw, TextQuote, Trash2 } from 'lucide-react'
import type { NivelTarjeta } from '@shared/tipos'
import { esPendiente, ETIQUETA_NIVEL, NIVELES } from '@shared/material'
import { toast } from 'sonner'
import { useApp, avisarError, valor } from '../store'
import { Tecla } from './ui'
import { Esqueleto, Vacio } from './Estudio'
import { avisarDoku } from './doku/eventos'

export function VistaFlashcards() {
  const tarjetas = useApp((s) => s.cuaderno!.flashcards)
  const titulo = useApp((s) => s.cuaderno!.titulo)
  const soloPendientes = useApp((s) => s.soloPendientes)
  const indiceGuardado = useApp((s) => s.indiceTarjeta)
  const volteada = useApp((s) => s.volteada)
  const generando = useApp((s) => s.generando?.tipo === 'flashcards')
  const capacidad = useApp((s) => s.capacidad)
  const { set, modificar } = useApp.getState()
  const [editar, setEditar] = useState(false)
  const [instantaneo, setInstantaneo] = useState(false)

  if (generando) return <Esqueleto />
  if (!tarjetas.length) {
    return <Vacio tipo="flashcards" texto={capacidad
      ? `Con tus fuentes caben hasta ${capacidad} tarjetas. Elige cuántas abajo y genera.`
      : 'Agrega un documento en Fuentes para generar tarjetas de pregunta y respuesta.'} />
  }

  // Índices reales de las tarjetas visibles (todas o solo las pendientes).
  const visibles = tarjetas.map((_, i) => i).filter((i) => !soloPendientes || esPendiente(tarjetas[i]))
  const pendientes = tarjetas.filter(esPendiente).length
  const filtro = (
    <div className="as-tabs fc-filtro" role="tablist" aria-label="Qué tarjetas repasar">
      <button role="tab" aria-selected={!soloPendientes} onClick={() => set({ soloPendientes: false, indiceTarjeta: 0, volteada: false })}>
        Todas <span className="num">{tarjetas.length}</span>
      </button>
      <button role="tab" aria-selected={soloPendientes} onClick={() => set({ soloPendientes: true, indiceTarjeta: 0, volteada: false })}>
        Pendientes o difíciles <span className="num">{pendientes}</span>
      </button>
    </div>
  )

  if (!visibles.length) {
    const reiniciar = () => {
      modificar((c) => ({ ...c, flashcards: c.flashcards.map(({ nivel: _n, repasadaEn: _r, ...x }) => x) }))
      set({ indiceTarjeta: 0, volteada: false })
    }
    return (
      <>
        {filtro}
        <div className="fc-listo" role="status">
          <CheckCircle2 size={28} aria-hidden />
          <b>Sin tarjetas pendientes</b>
          <p>Calificaste todas como «Bien» o «Fácil». Repasa todas o empieza otra vuelta desde cero.</p>
          <div className="fc-listo-acciones">
            <button className="btn ghost" onClick={() => set({ soloPendientes: false, indiceTarjeta: 0, volteada: false })}>Ver todas</button>
            <button className="btn" onClick={reiniciar}><RotateCcw size={14} /> Reiniciar calificaciones</button>
          </div>
        </div>
      </>
    )
  }

  const pos = Math.min(indiceGuardado, visibles.length - 1)
  const real = visibles[pos]
  const t = tarjetas[real]
  const ir = (d: number) => set({ indiceTarjeta: Math.max(0, Math.min(visibles.length - 1, pos + d)), volteada: false })
  const voltear = () => { setInstantaneo(false); set({ volteada: !volteada }) }

  const calificar = (nivel: NivelTarjeta) => {
    const sale = soloPendientes && nivel !== 'dificil'
    avisarDoku(nivel === 'dificil' ? 'fallo' : 'acierto')
    modificar((c) => ({ ...c, flashcards: c.flashcards.map((x, i) => (i === real ? { ...x, nivel, repasadaEn: new Date().toISOString() } : x)) }))
    // En «Pendientes» la tarjeta calificada sale de la lista: la siguiente ocupa su lugar.
    const ultima = pos >= visibles.length - 1
    if (sale) set({ indiceTarjeta: ultima ? 0 : pos, volteada: false })
    else if (!ultima) set({ indiceTarjeta: pos + 1, volteada: false })
    else {
      set({ volteada: false })
      toast.success('Terminaste la vuelta', { description: `Quedan ${tarjetas.filter((x, i) => (i === real ? nivel === 'dificil' : esPendiente(x))).length} pendientes.` })
    }
  }

  const eliminar = () => {
    const copia = tarjetas
    modificar((c) => ({ ...c, flashcards: c.flashcards.filter((_, i) => i !== real) }))
    set({ indiceTarjeta: Math.max(0, pos - (pos >= visibles.length - 1 ? 1 : 0)), volteada: false })
    toast('Tarjeta eliminada', { action: { label: 'Deshacer', onClick: () => modificar((c) => ({ ...c, flashcards: copia })) } })
  }

  const exportar = async () => {
    try {
      const ruta = valor(await window.documentor.exportar.flashcards(tarjetas.map(({ pregunta, respuesta }) => ({ pregunta, respuesta })), titulo))
      if (ruta) toast.success('Flashcards exportadas', { description: ruta })
    } catch (e) {
      avisarError(e, 'No se pudo exportar')
    }
  }

  return (
    <>
      {filtro}
      {editar ? (
        <EditorEnLinea key={real} pregunta={t.pregunta} respuesta={t.respuesta} onCerrar={() => setEditar(false)}
          onGuardar={(p, r) => {
            modificar((c) => ({ ...c, flashcards: c.flashcards.map((x, i) => (i === real ? { ...x, pregunta: p, respuesta: r } : x)) }))
            setEditar(false)
            toast.success('Tarjeta actualizada')
          }} />
      ) : (
      <div className="card-wrap" data-instant={instantaneo}>
        <div className={`card ${volteada ? 'flipped' : ''} ${instantaneo ? 'instant' : ''}`} role="button" tabIndex={0}
          aria-label={`Tarjeta ${pos + 1} de ${visibles.length}: ${volteada ? 'respuesta' : 'pregunta'}. Clic o Espacio para voltear.`}
          onClick={voltear} onKeyDown={(e) => { if (e.key === 'Enter') voltear() }}>
          <div className="face front">
            <div className="top"><span>Pregunta{t.nivel && <em className={`fc-nivel-chip n-${t.nivel}`}>{ETIQUETA_NIVEL[t.nivel]}</em>}</span><span className="mono">{pos + 1} / {visibles.length}</span></div>
            <div className="q">{t.pregunta}</div>
            <div className="src"><TextQuote size={13} />{titulo}<span className="kb"><kbd>Espacio</kbd> voltear</span></div>
          </div>
          <div className="face back">
            <div className="top"><span>Respuesta</span><span className="mono">{pos + 1} / {visibles.length}</span></div>
            <div className="q respuesta">{t.respuesta}</div>
            <div className="src"><TextQuote size={13} />{titulo}<span className="kb"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> calificar</span></div>
          </div>
        </div>
      </div>
      )}
      <div className="fc-calificar" role="group" aria-label="¿Qué tan bien la sabías?">
        {NIVELES.map((n, k) => (
          <button key={n} className={`btn fc-${n}`} disabled={!volteada || editar} aria-pressed={t.nivel === n}
            title={volteada ? `${ETIQUETA_NIVEL[n]} · tecla ${k + 1}` : 'Voltea la tarjeta para calificarla'}
            onClick={() => calificar(n)}>
            {ETIQUETA_NIVEL[n]}<kbd>{k + 1}</kbd>
          </button>
        ))}
      </div>
      <div className="card-nav">
        <button className="iconbtn" onClick={() => ir(-1)} disabled={pos === 0} aria-label="Tarjeta anterior (←)" title="Anterior · ←"><ChevronLeft size={16} /></button>
        <span className="pos num"><b>{pos + 1}</b> de {visibles.length}</span>
        <button className="iconbtn" onClick={() => ir(1)} disabled={pos === visibles.length - 1} aria-label="Tarjeta siguiente (→)" title="Siguiente · →"><ChevronRight size={16} /></button>
        <span style={{ width: 12 }} />
        <button className="iconbtn" onClick={() => setEditar(true)} aria-label="Editar tarjeta (E)" title="Editar aquí mismo · E" aria-pressed={editar}><Pencil size={15} /></button>
        <button className="iconbtn" onClick={eliminar} aria-label="Eliminar tarjeta" title="Eliminar tarjeta"><Trash2 size={15} /></button>
        <button className="iconbtn" onClick={exportar} aria-label="Exportar flashcards" title="Exportar a TXT o CSV"><Download size={15} /></button>
      </div>
      <div className="atajos-barra" aria-label="Atajos de teclado">
        <span><Tecla>Espacio</Tecla>voltear</span>
        <span><Tecla>1</Tecla><Tecla>2</Tecla><Tecla>3</Tecla>calificar y avanzar</span>
        <span><Tecla>←</Tecla><Tecla>→</Tecla>navegar</span>
        <span><Tecla>E</Tecla>editar</span>
      </div>
      {!editar && <AtajosFlashcards onVoltear={() => { setInstantaneo(true); set({ volteada: !useApp.getState().volteada }) }} onIr={ir}
        onCalificar={(k) => { if (useApp.getState().volteada) calificar(NIVELES[k]) }} onEditar={() => setEditar(true)} />}
    </>
  )
}

/** Espacio y flechas: sin animación (se usan decenas de veces por sesión). E edita la tarjeta ahí mismo. */
function AtajosFlashcards({ onVoltear, onIr, onCalificar, onEditar }: {
  onVoltear: () => void; onIr: (d: number) => void; onCalificar: (k: number) => void; onEditar: () => void
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const s = useApp.getState()
      if (s.paletaAbierta || s.configAbierta || s.progresoAbierto || document.querySelector('dialog[open]')) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"], .k-list')) return
      if (e.key === ' ') { e.preventDefault(); onVoltear() }
      if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); onEditar() }
      if (e.key === 'ArrowRight') onIr(1)
      if (e.key === 'ArrowLeft') onIr(-1)
      if (['1', '2', '3'].includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) onCalificar(Number(e.key) - 1)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onVoltear, onIr, onCalificar, onEditar])
  return null
}

/** Edición en línea (tecla E): Ctrl Enter guarda, Esc cancela. */
function EditorEnLinea({ pregunta, respuesta, onCerrar, onGuardar }: {
  pregunta: string; respuesta: string; onCerrar: () => void; onGuardar: (p: string, r: string) => void
}) {
  const [p, setP] = useState(pregunta)
  const [r, setR] = useState(respuesta)
  const valido = !!p.trim() && !!r.trim()
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCerrar() }
    if (e.key === 'Enter' && e.ctrlKey && valido) { e.preventDefault(); onGuardar(p.trim(), r.trim()) }
  }
  return (
    <div className="fc-editor" role="group" aria-label="Editar tarjeta" onKeyDown={teclas}>
      <label className="campo"><span>Pregunta</span><textarea rows={3} value={p} onChange={(e) => setP(e.target.value)} autoFocus /></label>
      <label className="campo"><span>Respuesta</span><textarea rows={4} value={r} onChange={(e) => setR(e.target.value)} /></label>
      <div className="fc-editor-pie">
        <button className="btn ghost" onClick={onCerrar}>Cancelar<Tecla>Esc</Tecla></button>
        <button className="btn primary" disabled={!valido} onClick={() => onGuardar(p.trim(), r.trim())}>Guardar<Tecla>Ctrl Enter</Tecla></button>
      </div>
    </div>
  )
}
