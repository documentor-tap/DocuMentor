import { useEffect, useState } from 'react'
import { ArrowRight, Check, Download, Lightbulb, PenLine, Repeat, RotateCcw, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import type { PreguntaExamen } from '@shared/tipos'
import { APROBATORIO_ABIERTA, esAcierto, estaRespondida, letraOpcion, rondaDe, sinResponder, tipoDe } from '@shared/material'
import { NOMBRE_REACTIVO, normalizarPreset } from '@shared/preset'
import { avisarError, useApp, valor } from '../store'
import { Esqueleto, Vacio } from './Estudio'
import { Tecla } from './ui'
import { avisarDoku } from './doku/eventos'

const api = window.documentor

export function VistaExamen() {
  const preguntas = useApp((s) => s.cuaderno!.examen)
  const rondaGuardada = useApp((s) => s.cuaderno!.rondaExamen)
  const titulo = useApp((s) => s.cuaderno!.titulo)
  const intentos = useApp((s) => s.cuaderno!.intentos)
  const indiceGuardado = useApp((s) => s.indicePregunta)
  const soloFalladas = useApp((s) => s.soloFalladasExamen)
  const generando = useApp((s) => s.generando?.tipo === 'examen')
  const capacidad = useApp((s) => s.capacidad)
  const { set, modificar } = useApp.getState()
  const [elegida, setElegida] = useState<number | null>(null)
  const [borrador, setBorrador] = useState('')
  const [calificando, setCalificando] = useState(false)

  useEffect(() => { setElegida(null); setBorrador('') }, [indiceGuardado, preguntas.length])

  if (generando) return <Esqueleto />
  if (!preguntas.length) {
    return <Vacio tipo="examen" texto={capacidad
      ? `Opción múltiple, verdadero/falso o respuesta abierta, con calificación. Caben hasta ${capacidad} con tus fuentes; cada intento queda en tu historial.`
      : 'Agrega un documento en Fuentes para crear un examen.'} />
  }

  // Ronda actual: el examen completo o solo las preguntas falladas que se están repitiendo.
  const ronda = rondaDe({ examen: preguntas, rondaExamen: rondaGuardada })
  // Es repaso si hay una ronda guardada, aunque incluya todas las preguntas (se fallaron todas)
  const repaso = (rondaGuardada ?? []).some((i) => i >= 0 && i < preguntas.length)
  const enRonda = ronda.map((i) => preguntas[i])
  const respondidas = enRonda.filter(estaRespondida).length
  const aciertos = enRonda.filter(esAcierto).length
  const terminado = respondidas === enRonda.length
  // Filtro «Pendientes o falladas»: la pregunta actual se queda visible aunque se acierte, para ver su retroalimentación.
  const visibles = soloFalladas ? ronda.filter((i) => i === indiceGuardado || !esAcierto(preguntas[i])) : ronda
  const indice = visibles.includes(indiceGuardado) ? indiceGuardado : visibles[0] ?? ronda[0]
  const posicion = visibles.indexOf(indice)

  const exportar = async () => {
    try {
      const ruta = valor(await window.documentor.exportar.examen(preguntas, titulo))
      if (ruta) toast.success('Examen exportado', { description: ruta })
    } catch (e) {
      avisarError(e, 'No se pudo exportar')
    }
  }

  const repetir = () => {
    modificar((c) => ({ ...c, examen: c.examen.map(sinResponder), rondaExamen: undefined }))
    set({ indicePregunta: 0, soloFalladasExamen: false })
  }

  const falladas = ronda.filter((i) => !esAcierto(preguntas[i]))
  const repetirFalladas = () => {
    const lista = falladas
    modificar((c) => ({ ...c, examen: c.examen.map((p, i) => (lista.includes(i) ? sinResponder(p) : p)), rondaExamen: lista }))
    set({ indicePregunta: lista[0], soloFalladasExamen: false })
  }

  const filtro = (
    <div className="as-tabs fc-filtro ex-filtro" role="tablist" aria-label="Qué preguntas ver">
      <button role="tab" aria-selected={!soloFalladas} onClick={() => set({ soloFalladasExamen: false })}>Todas</button>
      <button role="tab" aria-selected={soloFalladas} onClick={() => set({ soloFalladasExamen: true })}>
        Pendientes o falladas<span className="badge num">{ronda.filter((i) => !esAcierto(preguntas[i])).length}</span>
      </button>
    </div>
  )

  if (terminado) {
    const pct = Math.round((aciertos * 100) / enRonda.length)
    // Se compara contra el intento anterior del mismo tipo (examen completo con examen completo).
    const mismos = intentos.filter((x) => !!x.repaso === repaso)
    const anterior = mismos.length > 1 ? mismos[mismos.length - 2] : null
    const previo = anterior && !repaso ? Math.round((anterior.aciertos * 100) / anterior.total) : null
    return (
      <div className="resultado">
        <div className={`resultado-cifra mono ${pct >= 70 ? 'ok' : ''}`}>{pct}<small>/100</small></div>
        <h3>{repaso ? (falladas.length ? 'Repaso terminado' : '¡Corregiste todas las falladas!') : pct >= 70 ? 'Examen acreditado' : 'Aún no se acredita'}</h3>
        <p className="num">
          {aciertos} de {enRonda.length} correctas{repaso && ' en el repaso de falladas'}
          {previo !== null && <> · {pct > previo ? `subiste ${pct - previo} puntos` : pct < previo ? `bajaste ${previo - pct} puntos` : 'igual que la vez pasada'}</>}
        </p>
        <ol className="resultado-lista">
          {enRonda.map((p, i) => <ItemResultado key={ronda[i]} p={p} />)}
        </ol>
        <div className="acts">
          {falladas.length > 0 && (
            <button className="btn primary" onClick={repetirFalladas}><Repeat size={15} />Repetir solo las falladas ({falladas.length})</button>
          )}
          <button className={`btn ${falladas.length ? '' : 'primary'}`} onClick={repetir}><RotateCcw size={15} />{repaso ? 'Repetir examen completo' : 'Repetir examen'}</button>
          <button className="btn" onClick={exportar}><Download size={15} />Exportar</button>
        </div>
      </div>
    )
  }

  if (!visibles.length) {
    return (
      <div className="examen">
        {filtro}
        <div className="empty"><h3>No hay preguntas pendientes ni falladas</h3><p>Todas las de esta ronda están bien respondidas.</p>
          <button className="btn" onClick={() => set({ soloFalladasExamen: false })}>Ver todas</button></div>
      </div>
    )
  }

  const p = preguntas[indice]
  const tipo = tipoDe(p)
  const confirmada = estaRespondida(p)
  const seleccion = confirmada ? p.seleccionada : elegida

  /** Guarda la respuesta; si es la última de la ronda, registra el intento. */
  const responder = (cambio: (x: PreguntaExamen) => PreguntaExamen) => {
    const ultima = respondidas + 1 === enRonda.length
    const nueva = cambio(p)
    if (estaRespondida(nueva)) avisarDoku(esAcierto(nueva) ? 'acierto' : 'fallo')
    modificar((c) => {
      const examen = c.examen.map((x, i) => (i === indice ? cambio(x) : x))
      if (!ultima) return { ...c, examen }
      // El intento cuenta solo las preguntas de la ronda (todas, o solo las falladas en un repaso).
      const delIntento = ronda.map((i) => examen[i])
      const ok = delIntento.filter(esAcierto).length
      const intento = { fecha: new Date().toISOString(), aciertos: ok, total: delIntento.length, sincronizado: false, ...(repaso ? { repaso: true } : {}) }
      return { ...c, examen, intentos: [...c.intentos, intento] }
    }, ultima)
  }

  const confirmar = () => {
    if (elegida === null) return
    responder((x) => ({ ...x, seleccionada: elegida }))
  }

  const calificar = async () => {
    const texto = borrador.trim()
    if (!texto || calificando) return
    setCalificando(true)
    try {
      const preset = normalizarPreset(useApp.getState().cuaderno?.preset)
      const evaluacion = valor(await api.ia.evaluar({
        enunciado: p.enunciado, respuestaModelo: p.respuestaModelo ?? '', conceptosClave: p.conceptosClave ?? [], respuestaAlumno: texto
      }, preset))
      // Si mientras tanto se cambió de pregunta o se regeneró el examen, no se guarda en otra.
      const actual = useApp.getState().cuaderno?.examen[indice]
      if (actual?.enunciado !== p.enunciado) return
      responder((x) => ({ ...x, respuestaAlumno: texto, evaluacion, seleccionada: 0 }))
    } catch (e) {
      avisarError(e, 'No se pudo calificar la respuesta')
    } finally {
      setCalificando(false)
    }
  }

  const siguiente = () => {
    const pendiente = visibles.find((i, k) => k > posicion && !estaRespondida(preguntas[i]))
    const otra = pendiente ?? visibles.find((i) => i !== indice && !estaRespondida(preguntas[i])) ?? ronda.find((i) => !estaRespondida(preguntas[i]))
    set({ indicePregunta: otra ?? indice })
  }

  return (
    <div className="examen">
      <AtajosExamen tipo={tipo} confirmada={confirmada} elegida={elegida} n={p.opciones.length}
        onElegir={setElegida} onConfirmar={confirmar} onSiguiente={siguiente} />
      {filtro}
      <div className="examen-cab">
        <span className="mono">{repaso && <em className="examen-repaso">Repaso de falladas</em>}
          {tipo !== 'opcion' && <em className={`examen-tipo t-${tipo}`}>{NOMBRE_REACTIVO[tipo]}</em>}
          Pregunta {posicion + 1} de {visibles.length}</span>
        <span className="num">{aciertos} correctas · {enRonda.length - respondidas} sin responder</span>
      </div>
      <div className="examen-progreso" aria-hidden="true">
        {visibles.map((i) => {
          const x = preguntas[i]
          return <i key={i} className={`${!estaRespondida(x) ? '' : esAcierto(x) ? 'bien' : 'mal'} ${i === indice ? 'actual' : ''}`} />
        })}
      </div>
      <h3 className="enunciado">{p.enunciado}</h3>

      {tipo === 'abierta' ? (
        <RespuestaAbierta p={p} borrador={borrador} setBorrador={setBorrador} calificando={calificando} onCalificar={calificar} />
      ) : (
        <div className={`opciones ${tipo === 'vf' ? 'vf' : ''}`} role="radiogroup" aria-label="Opciones">
          {p.opciones.map((o, i) => {
            const estado = confirmada ? (i === p.correcta ? 'correcta' : i === p.seleccionada ? 'incorrecta' : 'apagada') : seleccion === i ? 'elegida' : ''
            return (
              <button key={i} role="radio" aria-checked={seleccion === i} className={`opcion ${estado}`} disabled={confirmada}
                onClick={() => setElegida(i)}>
                <span className="letra mono">{tipo === 'vf' ? (i === 0 ? 'V' : 'F') : letraOpcion(i)}</span><span className="texto">{o}</span>
                {confirmada && i === p.correcta && <Check size={16} className="icono" />}
                {confirmada && i === p.seleccionada && i !== p.correcta && <X size={16} className="icono" />}
              </button>
            )
          })}
        </div>
      )}

      {confirmada && tipo !== 'abierta' && p.justificacion && (
        <p className="justificacion" role="note"><Lightbulb size={15} aria-hidden /><span><b>{tipo === 'vf' ? 'Justificación:' : 'Por qué:'}</b> {p.justificacion}</span></p>
      )}
      <div className="examen-pie">
        {confirmada ? (
          <>
            <span className={`veredicto ${esAcierto(p) ? 'ok' : 'no'}`}>
              {tipo === 'abierta'
                ? (esAcierto(p) ? `¡Bien! ${p.evaluacion!.puntaje} de 100.` : `${p.evaluacion!.puntaje} de 100 · se acredita con ${APROBATORIO_ABIERTA}.`)
                : esAcierto(p) ? '¡Correcto!' : tipo === 'vf' ? `Era ${p.correcta === 0 ? 'verdadera' : 'falsa'}.` : `La respuesta era la ${letraOpcion(p.correcta)}.`}
            </span>
            <button className="btn primary" onClick={siguiente} autoFocus>Siguiente pregunta<ArrowRight size={15} /><Tecla>Enter</Tecla></button>
          </>
        ) : tipo === 'abierta' ? (
          <>
            <span className="pista">Escribe tu respuesta con tus palabras.</span>
            <button className="btn primary" onClick={calificar} disabled={!borrador.trim() || calificando}>
              {calificando ? <><span className="spin" style={{ borderTopColor: 'currentColor' }} />Calificando…</> : <><Sparkles size={15} />Calificar respuesta<Tecla>Ctrl Enter</Tecla></>}
            </button>
          </>
        ) : (
          <>
            <span className="pista">{tipo === 'vf' ? <>Elige <Tecla>V</Tecla> o <Tecla>F</Tecla> y confirma.</> : <>Elige con <Tecla>1</Tecla>–<Tecla>4</Tecla> y confirma.</>}</span>
            <button className="btn primary" onClick={confirmar} disabled={elegida === null}>Confirmar respuesta<Tecla>Enter</Tecla></button>
          </>
        )}
      </div>
    </div>
  )
}

/** Respuesta abierta: área de texto y, ya calificada, el puntaje, la retroalimentación y los conceptos clave. */
function RespuestaAbierta({ p, borrador, setBorrador, calificando, onCalificar }: {
  p: PreguntaExamen; borrador: string; setBorrador: (t: string) => void; calificando: boolean; onCalificar: () => void
}) {
  if (!p.evaluacion) {
    return (
      <div className="abierta">
        <label className="abierta-etiqueta" htmlFor="respuesta-abierta"><PenLine size={14} />Tu respuesta</label>
        <textarea id="respuesta-abierta" className="doc-editor abierta-texto" value={borrador} disabled={calificando} autoFocus
          onChange={(e) => setBorrador(e.target.value)} placeholder="Explica en 1 a 3 oraciones…"
          onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); onCalificar() } }} />
      </div>
    )
  }
  const ev = p.evaluacion
  const enc = ev.encontrados ?? []
  return (
    <div className="abierta evaluada">
      <div className="abierta-puntaje">
        <div className={`medidor ${ev.puntaje >= APROBATORIO_ABIERTA ? 'ok' : 'no'}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={ev.puntaje}
          aria-label={`Calificación ${ev.puntaje} de 100`}><i style={{ width: `${ev.puntaje}%` }} /></div>
        <b className="num">{ev.puntaje}%</b>
      </div>
      <p className="abierta-retro"><Sparkles size={14} aria-hidden /><span>{ev.retroalimentacion}<small> · {ev.motor}</small></span></p>
      <div className="abierta-comparar">
        <div><h4>Tu respuesta</h4><p>{p.respuestaAlumno}</p></div>
        <div><h4>Respuesta modelo</h4><p>{p.respuestaModelo}</p></div>
      </div>
      <div className="abierta-conceptos" aria-label="Conceptos clave">
        {(p.conceptosClave ?? []).map((c) => {
          const si = enc.some((e) => e.toLowerCase() === c.toLowerCase())
          return <span key={c} className={`chip ${si ? 'si' : 'no'}`}>{si ? <Check size={12} /> : <X size={12} />}{c}</span>
        })}
      </div>
    </div>
  )
}

/** Teclado del examen: 1–4 o A–D eligen, V/F en verdadero o falso, Enter confirma o pasa a la siguiente. */
function AtajosExamen({ tipo, confirmada, elegida, n, onElegir, onConfirmar, onSiguiente }: {
  tipo: string; confirmada: boolean; elegida: number | null; n: number
  onElegir: (i: number) => void; onConfirmar: () => void; onSiguiente: () => void
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const s = useApp.getState()
      if (s.paletaAbierta || s.configAbierta || s.progresoAbierto || document.querySelector('dialog[open]')) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"], .k-list')) return
      if (e.ctrlKey || e.altKey || e.metaKey) return
      const k = e.key.toLowerCase()
      if (k === 'enter') {
        if (confirmada) onSiguiente()
        else if (elegida !== null) onConfirmar()
        return
      }
      if (confirmada || tipo === 'abierta') return
      if (tipo === 'vf' && (k === 'v' || k === 'f')) onElegir(k === 'v' ? 0 : 1)
      const num = '1234'.indexOf(k)
      const letra = 'abcd'.indexOf(k)
      const i = num >= 0 ? num : tipo === 'opcion' ? letra : -1
      if (i >= 0 && i < n) onElegir(i)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [tipo, confirmada, elegida, n, onElegir, onConfirmar, onSiguiente])
  return null
}

/** Una línea de la lista de resultados, según el tipo de reactivo. */
function ItemResultado({ p }: { p: PreguntaExamen }) {
  const tipo = tipoDe(p)
  const ok = esAcierto(p)
  const just = p.justificacion ?? ''
  return (
    <li className={ok ? 'bien' : 'mal'}>
      <span className="marca">{ok ? <Check size={13} /> : <X size={13} />}</span>
      <span className="enun">{p.enunciado}</span>
      {tipo === 'abierta' && p.evaluacion && <span className="corr num">{p.evaluacion.puntaje}/100 · {p.evaluacion.retroalimentacion}</span>}
      {tipo === 'vf' && !ok && <span className="corr">Era {p.correcta === 0 ? 'verdadera' : 'falsa'}.</span>}
      {tipo === 'opcion' && !ok && <span className="corr">Correcta: {letraOpcion(p.correcta)}) {p.opciones[p.correcta]}</span>}
      {/* En la lista se omite la justificación que solo repite la respuesta correcta. */}
      {!ok && tipo !== 'abierta' && just && !repiteRespuesta(just, p.opciones[p.correcta]) && <span className="just">{just}</span>}
    </li>
  )
}

/** true si la justificación es casi la misma opción correcta (no aporta nada en la lista de resultados). */
function repiteRespuesta(justificacion: string, correcta: string): boolean {
  const j = justificacion.toLowerCase()
  const c = correcta.toLowerCase().replace(/[.\s]+$/, '')
  return !j || (j.includes(c) && j.length < c.length + 30)
}
