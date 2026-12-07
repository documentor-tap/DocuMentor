import { BookOpenText, FileType2, GraduationCap, Layers, ListChecks, Maximize2, Minimize2, Network, PanelsTopLeft, RefreshCw, TextQuote } from 'lucide-react'
import { calificacionActual, contarPalabras } from '@shared/material'
import type { Dificultad, EstiloPedagogico, TipoMaterial, TipoReactivo } from '@shared/tipos'
import {
  DESCRIPCION_ESTILO, DIFICULTADES, ESTILOS, NOMBRE_DIFICULTAD, NOMBRE_ESTILO, NOMBRE_REACTIVO, REACTIVOS, normalizarPreset, repartirReactivos
} from '@shared/preset'
import { ETIQUETA_TIPO } from '@shared/tipos'
import { useApp } from '../store'
import { Tile, type Color } from './ui'
import { AsaModulo, useModulo } from './ZonaModulos'
import { VistaFlashcards } from './VistaFlashcards'
import { VistaExamen } from './VistaExamen'
import { VistaMapa } from './VistaMapa'
import { VistaInfografia } from './VistaInfografia'

export const COLOR_TIPO: Record<TipoMaterial, Color> = {
  flashcards: 'c-amber', examen: 'c-blue', mapa_mental: 'c-teal', infografia: 'c-violet'
}
const ICONO_TIPO = { flashcards: Layers, examen: ListChecks, mapa_mental: Network, infografia: PanelsTopLeft }
const PESTANAS: TipoMaterial[] = ['flashcards', 'examen', 'mapa_mental', 'infografia']

export function Estudio() {
  const pestana = useApp((s) => s.pestana)
  const ampliado = useApp((s) => s.ampliado)
  const escala = useApp((s) => s.preferencias?.escalaFuente ?? 1)
  const generando = useApp((s) => s.generando)
  const fuentesAbiertas = useApp((s) => s.fuentesAbiertas)
  const numFuentes = useApp((s) => (s.cuaderno?.documento ? 1 : 0) + (s.cuaderno?.contextos.length ?? 0))
  const modulo = useModulo('estudio')
  const { setPestana, set, setPreferencias, alternarFuentes } = useApp.getState()

  const cambiarEscala = (d: number) => setPreferencias({ escalaFuente: Math.round((escala + d) * 100) / 100 })

  return (
    <section className="col estudio" aria-label="Estudio" {...modulo}>
      <div className="col-head">
        <AsaModulo id="estudio" />
        <button className={`btn fuentes-btn ${fuentesAbiertas && !ampliado ? 'activo' : ''}`} aria-pressed={fuentesAbiertas && !ampliado}
          onClick={() => alternarFuentes(!(fuentesAbiertas && !ampliado))} title="Mostrar u ocultar las fuentes · Ctrl Mayús F">
          <BookOpenText size={16} />Fuentes<span className="badge num">{numFuentes}</span>
        </button>
        <h2 className="studio-titulo">Estudio</h2>
        <div className="readctl">
          <button className="iconbtn" onClick={() => cambiarEscala(-0.05)} disabled={escala <= 0.85} aria-label="Reducir texto" title="Reducir texto">
            <span className="aa">A−</span>
          </button>
          <span className="val num">{Math.round(escala * 100)} %</span>
          <button className="iconbtn" onClick={() => cambiarEscala(0.05)} disabled={escala >= 1.4} aria-label="Aumentar texto" title="Aumentar texto">
            <span className="aa grande">A+</span>
          </button>
          <button className="iconbtn" onClick={() => set({ ampliado: !ampliado })} aria-label={ampliado ? 'Mostrar paneles' : 'Ampliar resultados'}
            title={ampliado ? 'Mostrar paneles' : 'Ampliar resultados'}>
            {ampliado ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>

      <div className="studio" role="tablist" aria-label="Herramientas de estudio" data-tour="herramientas">
        {PESTANAS.map((t) => {
          const Icono = ICONO_TIPO[t]
          return (
            <button key={t} role="tab" aria-selected={pestana === t} className={`studio-tile ${COLOR_TIPO[t]}`} onClick={() => setPestana(t)}>
              <Icono size={18} />
              <span>{ETIQUETA_TIPO[t]}</span>
              {generando?.tipo === t && <span className="tab-spin spin" aria-label="generando" />}
            </button>
          )
        })}
      </div>

      <FranjaCalificacion />

      <div className="stage">
        <div className="panel" key={pestana}>
          {pestana === 'flashcards' && <VistaFlashcards />}
          {pestana === 'examen' && <VistaExamen />}
          {pestana === 'mapa_mental' && <VistaMapa />}
          {pestana === 'infografia' && <VistaInfografia />}
        </div>
      </div>

      {(pestana === 'flashcards' || pestana === 'examen') && <><SelectorPreset tipo={pestana} /><BarraGenerar tipo={pestana} /></>}
    </section>
  )
}

function FranjaCalificacion() {
  const cuaderno = useApp((s) => s.cuaderno)!
  const cal = calificacionActual(cuaderno)
  // Los repasos de falladas no cuentan como exámenes presentados.
  const completos = cuaderno.intentos.filter((i) => !i.repaso)
  const historial = completos.slice(-4).map((i) => Math.round((i.aciertos * 100) / i.total))
  return (
    <div className="grade">
      <div className="score">
        <div className="big mono" style={cal === null ? { color: 'var(--n6)' } : cal < 70 ? { color: 'var(--n9)' } : undefined}>
          {cal ?? '—'}<small>/100</small>
        </div>
        {cal === null ? (
          <div className="hist">Aún sin exámenes.<br />Haz uno para empezar tu historial.</div>
        ) : (
          <div>
            <span className={`sello ${cal >= 70 ? '' : 'pendiente'}`}>{cal >= 70 ? 'Acreditado' : 'Por acreditar'}</span>
            {historial.length > 1 && <div className="hist mono" title="Calificación de tus últimos exámenes">
              {historial.map((h, i) => <span key={i} className="paso">{i > 0 && <span className="arrow">→</span>}<b>{h}</b></span>)}
            </div>}
          </div>
        )}
      </div>
      <div className="stats">
        <div className="stat" title="Flashcards del cuaderno"><Tile color="c-amber"><Layers size={13} /></Tile><b className="num">{cuaderno.flashcards.length}</b><small>tarjetas</small></div>
        <div className="stat" title="Exámenes presentados"><Tile color="c-blue"><ListChecks size={13} /></Tile><b className="num">{completos.length}</b><small>exámenes</small></div>
        <div className="stat" title="PDF de contexto"><Tile color="c-pink"><FileType2 size={13} /></Tile><b className="num">{cuaderno.contextos.length}</b><small>PDF</small></div>
      </div>
    </div>
  )
}

/** v2.2: estilo pedagógico, dificultad y (en examen) tipos de reactivo; se guardan en el cuaderno. */
function SelectorPreset({ tipo }: { tipo: 'flashcards' | 'examen' }) {
  const presetGuardado = useApp((s) => s.cuaderno?.preset)
  const preset = normalizarPreset(presetGuardado)
  const cantidad = useApp((s) => Math.min(s.cantidad, s.capacidad || s.cantidad))
  const ocupado = useApp((s) => !!s.generando)
  const { setPreset } = useApp.getState()
  const reparto = repartirReactivos(cantidad, preset.reactivos)
  const alternar = (r: TipoReactivo) => {
    const tiene = preset.reactivos.includes(r)
    if (tiene && preset.reactivos.length === 1) return   // al menos un tipo
    setPreset({ reactivos: tiene ? preset.reactivos.filter((x) => x !== r) : [...preset.reactivos, r] })
  }
  return (
    <div className="preset-bar" aria-label="Cómo generar el material">
      <GraduationCap size={15} aria-hidden className="preset-icono" />
      <label className="preset-campo" title={DESCRIPCION_ESTILO[preset.estilo]}>
        <span>Estilo</span>
        <select value={preset.estilo} disabled={ocupado} onChange={(e) => setPreset({ estilo: e.target.value as EstiloPedagogico })} aria-label="Estilo pedagógico">
          {ESTILOS.map((e) => <option key={e} value={e} title={DESCRIPCION_ESTILO[e]}>{NOMBRE_ESTILO[e]}</option>)}
        </select>
      </label>
      <label className="preset-campo">
        <span>Dificultad</span>
        <select value={preset.dificultad} disabled={ocupado} onChange={(e) => setPreset({ dificultad: e.target.value as Dificultad })} aria-label="Dificultad">
          {DIFICULTADES.map((d) => <option key={d} value={d}>{NOMBRE_DIFICULTAD[d]}</option>)}
        </select>
      </label>
      {tipo === 'examen' && (
        <div className="preset-reactivos" role="group" aria-label="Tipos de pregunta">
          {REACTIVOS.map((r) => {
            const activo = preset.reactivos.includes(r)
            return (
              <button key={r} type="button" className={`chip-toggle ${activo ? 'activo' : ''}`} aria-pressed={activo} disabled={ocupado}
                onClick={() => alternar(r)} title={activo && preset.reactivos.length === 1 ? 'Debe quedar al menos un tipo' : undefined}>
                {NOMBRE_REACTIVO[r]}{activo && preset.reactivos.length > 1 && <b className="num">{reparto[r]}</b>}
              </button>
            )
          })}
        </div>
      )}
      {tipo === 'examen' && preset.reactivos.some((r) => r !== 'opcion') && (
        <p className="preset-aviso" role="note">
          La v1.2 (Java) solo muestra preguntas de opción múltiple; si abres ahí este cuaderno, borra las de verdadero/falso y abiertas al guardarlo.
        </p>
      )}
    </div>
  )
}

function BarraGenerar({ tipo }: { tipo: 'flashcards' | 'examen' }) {
  const capacidad = useApp((s) => s.capacidad)
  const cantidad = useApp((s) => s.cantidad)
  const generando = useApp((s) => s.generando)
  const existentes = useApp((s) => (tipo === 'flashcards' ? s.cuaderno!.flashcards.length : s.cuaderno!.examen.length))
  const palabras = useApp((s) => contarPalabras(s.cuaderno?.documento?.texto))
  const { setCantidad, generar } = useApp.getState()
  const hechas = Math.min(existentes, 25)
  const pct = (n: number) => `${(n / 25) * 100}%`
  const nombre = tipo === 'flashcards' ? 'tarjetas' : 'preguntas'
  const ocupado = !!generando
  return (
    <div className="genbar">
      <div>
        <div className="cap-title">
          <span><b className="num">{existentes}</b> {existentes === 1 ? (tipo === 'flashcards' ? 'tarjeta' : 'pregunta') : nombre} · caben <b className="num">{capacidad}</b></span>
          <span className="num" title="1 elemento por cada 20 palabras del texto y los PDF de contexto">máx. 25</span>
        </div>
        <div className="meter" role="img" aria-label={`${existentes} ${nombre} de ${capacidad} posibles; máximo 25`}>
          {hechas > 0 && <i className={`made ${tipo === 'examen' ? 'azul' : ''}`} style={{ flexBasis: pct(Math.min(hechas, capacidad || hechas)) }} />}
          <i className="allow" style={{ flexBasis: pct(Math.max(0, capacidad - hechas)) }} />
          <i className="rest" />
        </div>
        {capacidad === 0 && <div className="cap-foot">{palabras ? 'El texto es muy corto para generar material.' : 'Agrega un documento para calcular cuántas caben.'}</div>}
      </div>
      <div className="gen-actions">
        <div className="qty" aria-label={`Cantidad de ${nombre} a generar`}>
          <button onClick={() => setCantidad(cantidad - 1)} disabled={ocupado || cantidad <= 1} aria-label="Menos">−</button>
          <output className="num">{Math.min(cantidad, capacidad || cantidad)}</output>
          <button onClick={() => setCantidad(cantidad + 1)} disabled={ocupado || cantidad >= capacidad} aria-label="Más">+</button>
        </div>
        <button className="btn primary lg" onClick={() => generar(tipo)} disabled={ocupado || capacidad === 0}>
          {generando?.tipo === tipo ? <><span className="spin" style={{ borderTopColor: 'currentColor' }} />Generando…</>
            : existentes ? <><RefreshCw size={15} />Generar de nuevo</> : `Generar ${tipo === 'flashcards' ? 'flashcards' : 'examen'}`}
        </button>
      </div>
    </div>
  )
}

/** Estado vacío de cada modo. */
export function Vacio({ tipo, texto, accion }: { tipo: TipoMaterial; texto: string; accion?: React.ReactNode }) {
  const Icono = ICONO_TIPO[tipo]
  const titulos: Record<TipoMaterial, string> = {
    flashcards: 'Aún no hay flashcards', examen: 'Haz un examen de este cuaderno',
    mapa_mental: 'Mapa mental del cuaderno', infografia: 'Infografía del cuaderno'
  }
  return (
    <div className="empty">
      <div className={`glyph ${COLOR_TIPO[tipo]}`}><Icono size={22} /></div>
      <h3>{titulos[tipo]}</h3>
      <p>{texto}</p>
      {accion}
    </div>
  )
}

/** Esqueleto mientras OpenRouter (o el simulador) genera el material. */
export function Esqueleto() {
  const g = useApp((s) => s.generando)!
  const ia = useApp((s) => s.ia)
  const ollama = useApp((s) => (s.preferencias?.ollama?.activo ? s.preferencias.ollama.modelo : null))
  const { cancelarGeneracion } = useApp.getState()
  const visual = g.tipo === 'mapa_mental' || g.tipo === 'infografia'
  return (
    <div className="skel" aria-busy="true" aria-label={`Generando ${ETIQUETA_TIPO[g.tipo]}`}>
      <div className={`sk-card ${visual ? 'visual' : ''}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="sk" style={{ width: 64, height: 9 }} /><span className="sk" style={{ width: 38, height: 9 }} /></div>
        <div className="sk-centro">
          <span className="sk" style={{ width: '82%', height: 14 }} /><span className="sk" style={{ width: '58%', height: 14 }} />
          {visual && <><span className="sk" style={{ width: '70%', height: 10 }} /><span className="sk" style={{ width: '46%', height: 10 }} /></>}
        </div>
        <span className="sk" style={{ width: 90, height: 9 }} />
      </div>
      <div className="status"><span className="spin" />
        <span>{visual ? `Generando ${ETIQUETA_TIPO[g.tipo].toLowerCase()}` : `Generando ${g.cantidad} ${g.tipo === 'flashcards' ? 'flashcards' : 'preguntas'}`} con{' '}
          <span className="mono">{ia?.conClave ? 'OpenRouter (gratis)' : ollama ? `Ollama (${ollama})` : 'el simulador local'}</span></span>
      </div>
      <div className="steps">
        <span className="done">{g.contextos ? `Texto y ${g.contextos} PDF listos` : 'Texto listo'}</span>
        <span className="now">{ia?.conClave || ollama ? 'Esperando al modelo' : 'Analizando el texto'}</span>
        <span>Validar resultado</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
        <button className="btn ghost" onClick={cancelarGeneracion}>Cancelar</button>
      </div>
    </div>
  )
}

export function BotonGenerarVisual({ tipo }: { tipo: 'mapa_mental' | 'infografia' }) {
  const generando = useApp((s) => s.generando)
  const tieneFuente = useApp((s) => !!s.cuaderno?.documento?.texto.trim() || !!s.cuaderno?.contextos.length)
  const existe = useApp((s) => !!(tipo === 'mapa_mental' ? s.cuaderno?.mapaMental : s.cuaderno?.infografia))
  return (
    <button className={`btn ${existe ? '' : 'primary lg'}`} disabled={!!generando || !tieneFuente}
      onClick={() => useApp.getState().generar(tipo)}>
      {existe ? <><RefreshCw size={15} />Generar de nuevo</> : <><TextQuote size={15} />Generar {tipo === 'mapa_mental' ? 'mapa mental' : 'infografía'}</>}
    </button>
  )
}
