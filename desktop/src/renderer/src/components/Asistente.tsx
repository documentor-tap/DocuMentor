/**
 * Módulo Asistente (v2.1): resumen de las fuentes, título sugerido y chat.
 * Es un módulo propio de la ventana, como Kárdex, Fuentes y Estudio: se mueve con su asa y se pliega a una
 * franja (el estado plegado se recuerda en este equipo).
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Eraser, FileText, PanelRightClose, PanelRightOpen, RefreshCw, Sparkles, Square, Tag, Wand2 } from 'lucide-react'
import type { MensajeChat } from '@shared/tipos'
import { useApp } from '../store'
import { AsaModulo, useModulo } from './ZonaModulos'

const hora = (iso?: string) => {
  const d = new Date(iso ?? '')
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const SIN_MENSAJES: MensajeChat[] = []
const SUGERENCIAS = ['¿Cuáles son las ideas principales?', '¿Qué conceptos debo repasar primero?', 'Explícame el tema con un ejemplo']

export function Asistente() {
  const cuaderno = useApp((s) => s.cuaderno)
  const contextos = useApp((s) => s.contextos)
  const abierto = useApp((s) => s.asistenteAbierto)
  const pestana = useApp((s) => s.pestanaAsistente)
  const consulta = useApp((s) => s.consultaAsistente)
  const sugerido = useApp((s) => s.tituloSugerido)
  const conClave = useApp((s) => !!s.ia?.conClave)
  const { alternarAsistente, setPestanaAsistente, consultarAsistente, cancelarAsistente, aplicarTituloSugerido, set } = useApp.getState()
  const modulo = useModulo('asistente')

  if (!cuaderno) return null
  const fuentes = (cuaderno.documento?.texto.trim() ? 1 : 0) + contextos.filter((c) => c.estado !== 'no_encontrado').length
  const ocupado = consulta?.cuadernoId === cuaderno.id ? consulta.accion : null
  const otroOcupado = !!consulta && !ocupado

  if (!abierto) {
    return (
      <aside className="col asistente plegado" aria-label="Asistente de estudio" data-tour="asistente" {...modulo}>
        <AsaModulo id="asistente" />
        <button className="iconbtn as-rail-abrir" onClick={() => alternarAsistente(true)} aria-label="Mostrar el asistente (Ctrl J)" title="Mostrar el asistente · Ctrl J">
          <PanelRightOpen size={18} />
        </button>
        <button className="plegado-nombre" onClick={() => alternarAsistente(true)} tabIndex={-1} aria-hidden="true" title="Mostrar el asistente · Ctrl J">Asistente</button>
        <button className="iconbtn as-rail-icono" onClick={() => alternarAsistente(true)} aria-label="Abrir el asistente" title="Asistente de estudio">
          {ocupado ? <RefreshCw size={17} className="girando" /> : <Sparkles size={17} />}
        </button>
      </aside>
    )
  }

  return (
    <aside className="col asistente abierto" aria-label="Asistente de estudio" data-tour="asistente" {...modulo}>
      <div className="col-head">
        <AsaModulo id="asistente" />
        <span className="as-icono"><Sparkles size={15} /></span>
        <h2>Asistente</h2>
        <span className="as-meta">{fuentes === 1 ? '1 fuente' : `${fuentes} fuentes`}{conClave ? '' : ' · local'}</span>
        {ocupado && <RefreshCw size={13} className="girando as-girando" aria-label="Trabajando" />}
        <button className="iconbtn" onClick={() => alternarAsistente(false)} aria-label="Ocultar el asistente (Ctrl J)" title="Ocultar el asistente · Ctrl J">
          <PanelRightClose size={18} />
        </button>
      </div>

      <div id="asistente-cuerpo" className="as-cuerpo">
        <div className="as-tabs" role="tablist" aria-label="Modo del asistente">
          <button role="tab" aria-selected={pestana === 'resumen'} onClick={() => setPestanaAsistente('resumen')}>Resumen</button>
          <button role="tab" aria-selected={pestana === 'chat'} onClick={() => setPestanaAsistente('chat')}>
            Preguntar{cuaderno.asistente?.chat.length ? <span className="as-num num">{Math.ceil(cuaderno.asistente.chat.length / 2)}</span> : null}
          </button>
        </div>

        {sugerido?.cuadernoId === cuaderno.id && (
          <div className="as-sugerencia" role="status">
            <Tag size={14} />
            <span className="as-sug-texto"><span className="as-sug-et">Nombre sugerido</span>{sugerido.titulo}</span>
            <span className="as-sug-acciones">
              <button className="btn primary sm" onClick={aplicarTituloSugerido}>Usar</button>
              <button className="btn ghost sm" onClick={() => set({ tituloSugerido: null })}>Descartar</button>
            </span>
          </div>
        )}

        {fuentes === 0 ? (
          <p className="as-vacio">Agrega un documento o un PDF en <strong>Fuentes</strong> y aquí podrás resumirlo y hacerle preguntas.</p>
        ) : pestana === 'resumen' ? (
          <PanelResumen ocupado={ocupado} bloqueado={otroOcupado} />
        ) : (
          <PanelChat ocupado={ocupado === 'pregunta'} bloqueado={!!consulta} onCancelar={cancelarAsistente} onPreguntar={(p) => consultarAsistente('pregunta', p)} />
        )}
      </div>
    </aside>
  )
}

function PanelResumen({ ocupado, bloqueado }: { ocupado: string | null; bloqueado: boolean }) {
  const resumen = useApp((s) => s.cuaderno?.asistente?.resumen ?? null)
  const { consultarAsistente, cancelarAsistente } = useApp.getState()
  const acciones = (
    <div className="as-acciones">
      {ocupado === 'resumen' ? (
        <button className="btn sm" onClick={cancelarAsistente}><Square size={13} />Detener</button>
      ) : (
        <button className="btn primary sm" disabled={!!ocupado || bloqueado} onClick={() => consultarAsistente('resumen')}>
          {resumen ? <RefreshCw size={14} /> : <Wand2 size={14} />}{resumen ? 'Actualizar' : 'Resumir fuentes'}
        </button>
      )}
      {ocupado === 'titulo' ? (
        <button className="btn sm" onClick={cancelarAsistente}><Square size={13} />Detener</button>
      ) : (
        <button className="btn ghost sm" disabled={!!ocupado || bloqueado} onClick={() => consultarAsistente('titulo')} title="Propone un nombre para el cuaderno según sus fuentes">
          <Tag size={14} />Sugerir nombre
        </button>
      )}
    </div>
  )
  if (ocupado === 'resumen') {
    return <div className="as-panel">{acciones}<div className="as-cargando" aria-live="polite"><i /><i /><i /><span>Leyendo tus fuentes…</span></div></div>
  }
  const ideas = Array.isArray(resumen?.ideas) ? resumen.ideas.filter((i) => typeof i === 'string' && i.trim()) : []
  if (!resumen || typeof resumen.texto !== 'string') {
    return (
      <div className="as-panel">
        <p className="as-vacio">Un resumen de tu documento y de los PDF de contexto, basado solo en lo que dicen.</p>
        {acciones}
      </div>
    )
  }
  return (
    <div className="as-panel">
      {acciones}
      <div className="as-resumen" tabIndex={0} aria-label="Resumen de las fuentes">
        {parrafos(resumen.texto).map((p, n) => <p key={n}><TextoRico texto={p} /></p>)}
        {ideas.length > 0 && (
          <>
            <h4>Ideas clave</h4>
            <ul>{ideas.map((i, n) => <li key={n}><TextoRico texto={i} /></li>)}</ul>
          </>
        )}
        <Pie motor={resumen.motor} fecha={resumen.fecha} fuentes={resumen.fuentes} />
      </div>
    </div>
  )
}

function Pie({ motor, fecha, fuentes }: { motor?: string; fecha?: string; fuentes?: string[] }) {
  const lista = Array.isArray(fuentes) ? [...new Set(fuentes.filter((f) => typeof f === 'string'))] : []
  return (
    <div className="as-pie">
      {lista.map((f) => <span key={f} className="as-fuente" title={f}><FileText size={11} />{f}</span>)}
      <span className="as-motor">{motor ? `${motor} · ` : ''}{hora(fecha)}</span>
    </div>
  )
}

/** Separa el texto en párrafos (líneas en blanco). */
const parrafos = (t: string) => t.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)

/**
 * Texto con formato ligero del asistente local: cada línea «• Término: explicación» o «Término: explicación»
 * muestra el término en negritas; «Ideas clave:» queda como subtítulo. No interpreta HTML ni markdown.
 */
function TextoRico({ texto }: { texto: string }) {
  const lineas = String(texto ?? '').split('\n')
  const bloque = lineas.length > 1      // varias líneas: una por renglón; una sola: en línea (dentro de <p> o <li>)
  return (
    <>
      {lineas.map((l, n) => {
        if (!l.trim()) return <span key={n} className="as-linea as-espacio" aria-hidden="true" />
        const vineta = /^\s*•\s*/.test(l)
        const cuerpo = l.replace(/^\s*•\s*/, '')
        const m = /^([^:.!?¿¡]{2,60}):\s+(.+)$/u.exec(cuerpo)
        const termino = m && m[1].trim().split(/\s+/).length <= 10 ? m : null
        const contenido = /^[^:]{2,45}:$/.test(cuerpo.trim())
          ? <strong className="as-subtitulo">{cuerpo.trim().slice(0, -1)}</strong>
          : termino ? <><strong>{termino[1]}:</strong> {termino[2]}</> : cuerpo
        return <span key={n} className={!bloque ? undefined : vineta ? 'as-linea as-vineta' : 'as-linea'}>{contenido}</span>
      })}
    </>
  )
}

function PanelChat({ ocupado, bloqueado, onPreguntar, onCancelar }: {
  ocupado: boolean
  bloqueado: boolean
  onPreguntar: (p: string) => void
  onCancelar: () => void
}) {
  const chat = useApp((s) => s.cuaderno?.asistente?.chat ?? SIN_MENSAJES)
  const limpiarChat = useApp((s) => s.limpiarChat)
  const [texto, setTexto] = useState('')
  const lista = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const l = lista.current
    if (l) l.scrollTop = l.scrollHeight
  }, [chat.length, ocupado])

  const enviar = (p = texto) => {
    if (!p.trim() || bloqueado) return
    onPreguntar(p.trim())
    setTexto('')
  }

  return (
    <div className="as-panel as-chat">
      <ol ref={lista} className="as-mensajes" aria-live="polite" aria-label="Conversación con el asistente">
        {chat.length === 0 && !ocupado && (
          <li className="as-inicio">
            <p>Pregunta lo que quieras sobre tus fuentes. Respondo solo con lo que dicen.</p>
            <div className="as-chips">
              {SUGERENCIAS.map((s) => <button key={s} className="as-chip" disabled={bloqueado} onClick={() => enviar(s)}>{s}</button>)}
            </div>
          </li>
        )}
        {chat.map((m, i) => <Mensaje key={i} m={m} />)}
        {ocupado && <li className="as-msg asistente"><div className="as-cargando"><i /><i /><i /></div></li>}
      </ol>
      <form className="as-entrada" onSubmit={(e) => { e.preventDefault(); enviar() }}>
        {chat.length > 0 && (
          <button type="button" className="iconbtn" onClick={limpiarChat} disabled={ocupado} aria-label="Borrar la conversación" title="Borrar la conversación">
            <Eraser size={15} />
          </button>
        )}
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000}
          placeholder="Pregunta sobre tus fuentes…" aria-label="Pregunta para el asistente"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }} />
        {ocupado ? (
          <button type="button" className="iconbtn enviar" onClick={onCancelar} aria-label="Detener respuesta" title="Detener"><Square size={14} /></button>
        ) : (
          <button type="submit" className="iconbtn enviar" disabled={!texto.trim() || bloqueado} aria-label="Enviar pregunta (Enter)" title="Enviar · Enter">
            <ArrowUp size={16} />
          </button>
        )}
      </form>
    </div>
  )
}

function Mensaje({ m }: { m: MensajeChat }) {
  return (
    <li className={`as-msg ${m.rol}`}>
      <div className="as-burbuja">{m.rol === 'asistente' ? <TextoRico texto={m.texto} /> : m.texto}</div>
      {m.rol === 'asistente' && <Pie motor={m.motor} fecha={m.fecha} fuentes={m.fuentes} />}
    </li>
  )
}
