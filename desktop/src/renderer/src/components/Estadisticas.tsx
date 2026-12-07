/**
 * v2.2 · «Mi Progreso»: racha de días de estudio, promedio y evolución por cuaderno (materia)
 * y flashcards dominadas contra pendientes. Se calcula en el proceso principal con los cuadernos
 * de este equipo (cuadernos:estadisticas), sin Internet.
 * Colores: una sola tinta por tema (sequential/single-series) y gris neutro para «pendientes».
 */
import { useEffect, useState } from 'react'
import { Award, Flame, Layers, ListChecks, TrendingUp } from 'lucide-react'
import type { EstadisticasEstudio, ProgresoCuaderno } from '@shared/tipos'
import { avisarError, useApp, valor } from '../store'
import { Dialogo } from './ui'

const api = window.documentor
const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

export function Estadisticas() {
  const abierto = useApp((s) => s.progresoAbierto)
  const set = useApp((s) => s.set)
  const [datos, setDatos] = useState<EstadisticasEstudio | null>(null)
  const [cargando, setCargando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    let vivo = true
    setCargando(true)
    // Se guarda primero lo pendiente para que el examen o la tarjeta recién calificada ya cuenten
    useApp.getState().guardarAhora()
      .then(() => api.cuadernos.estadisticas())
      .then((r) => { if (vivo) setDatos(valor(r)) })
      .catch((e) => avisarError(e, 'No se pudo calcular tu progreso'))
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [abierto])

  const cerrar = () => set({ progresoAbierto: false })
  const abrir = (id: string) => { cerrar(); useApp.getState().abrirCuaderno(id) }

  return (
    <Dialogo abierto={abierto} titulo="Mi Progreso" onCerrar={cerrar} ancho={820}>
      {!datos ? (
        <p className="ajuste-nota" aria-busy={cargando}>{cargando ? 'Calculando tu progreso…' : 'Sin datos todavía.'}</p>
      ) : (
        <div className="progreso">
          <div className="progreso-kpis">
            <Kpi icono={<Flame size={16} />} valor={datos.rachaDias} unidad={datos.rachaDias === 1 ? 'día' : 'días'} titulo="Racha actual"
              nota={datos.mejorRacha > datos.rachaDias ? `Tu mejor racha: ${datos.mejorRacha} días` : datos.rachaDias ? '¡Es tu mejor racha!' : 'Estudia hoy para empezarla'} />
            <Kpi icono={<TrendingUp size={16} />} valor={datos.promedioGeneral === null ? '—' : Math.round(datos.promedioGeneral)} unidad={datos.promedioGeneral === null ? '' : '/100'}
              titulo="Promedio de exámenes" nota={`${datos.totalIntentos} ${datos.totalIntentos === 1 ? 'examen presentado' : 'exámenes presentados'}`} />
            <Kpi icono={<Award size={16} />} valor={datos.flashcardsDominadas} unidad={`de ${datos.flashcardsDominadas + datos.flashcardsPendientes}`}
              titulo="Flashcards dominadas" nota="Calificadas como «Bien» o «Fácil»" />
            <Kpi icono={<Layers size={16} />} valor={datos.diasActivos} unidad={datos.diasActivos === 1 ? 'día' : 'días'} titulo="Días con estudio" nota="Exámenes o tarjetas calificadas" />
          </div>

          <div className="progreso-fila">
            <section className="progreso-bloque">
              <h3>Últimas 5 semanas</h3>
              <MapaActividad actividad={datos.actividad} />
            </section>
            <section className="progreso-bloque">
              <h3>Flashcards</h3>
              <BarraDominio dominadas={datos.flashcardsDominadas} pendientes={datos.flashcardsPendientes} />
            </section>
          </div>

          <section className="progreso-bloque">
            <h3>Por materia</h3>
            {datos.porCuaderno.length ? (
              <table className="progreso-tabla">
                <thead>
                  <tr><th scope="col">Cuaderno</th><th scope="col">Evolución</th><th scope="col" className="num">Promedio</th>
                    <th scope="col" className="num">Último</th><th scope="col">Flashcards</th></tr>
                </thead>
                <tbody>
                  {datos.porCuaderno.map((c) => <FilaCuaderno key={c.id} c={c} onAbrir={() => abrir(c.id)} />)}
                </tbody>
              </table>
            ) : (
              <p className="ajuste-nota"><ListChecks size={14} /> Aún no hay exámenes ni flashcards. Genera material en un cuaderno y empieza a estudiar.</p>
            )}
          </section>
        </div>
      )}
    </Dialogo>
  )
}

function Kpi({ icono, valor, unidad, titulo, nota }: { icono: React.ReactNode; valor: number | string; unidad: string; titulo: string; nota: string }) {
  return (
    <div className="kpi">
      <span className="kpi-titulo">{icono}{titulo}</span>
      <span className="kpi-valor num">{valor}<small>{unidad}</small></span>
      <span className="kpi-nota">{nota}</span>
    </div>
  )
}

/** Mapa de calor de 5 semanas (una sola tinta, más intensa con más actividad). */
function MapaActividad({ actividad }: { actividad: EstadisticasEstudio['actividad'] }) {
  const max = Math.max(1, ...actividad.map((a) => a.cantidad))
  const nivel = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)))
  // Se alinea la primera columna al lunes
  const primero = actividad.length ? new Date(actividad[0].dia + 'T12:00:00') : new Date()
  const desfase = (primero.getDay() + 6) % 7
  const celdas: (typeof actividad[number] | null)[] = [...Array(desfase).fill(null), ...actividad]
  return (
    <div className="mapa-actividad">
      <div className="mapa-dias" aria-hidden="true">{DIAS.map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="mapa-celdas" role="img" aria-label={`Días con estudio en las últimas 5 semanas: ${actividad.filter((a) => a.cantidad).length}`}>
        {celdas.map((c, i) => c
          ? <i key={i} className={`n${nivel(c.cantidad)}`} title={`${fechaCorta(c.dia + 'T12:00:00')}: ${c.cantidad ? `${c.cantidad} ${c.cantidad === 1 ? 'actividad' : 'actividades'}` : 'sin estudio'}`} />
          : <i key={i} className="vacia" />)}
      </div>
      <div className="mapa-leyenda" aria-hidden="true">Menos <i className="n0" /><i className="n1" /><i className="n2" /><i className="n3" /><i className="n4" /> Más</div>
    </div>
  )
}

/** Barra de dos segmentos con leyenda y etiquetas (la identidad no depende solo del color). */
function BarraDominio({ dominadas, pendientes, compacta = false }: { dominadas: number; pendientes: number; compacta?: boolean }) {
  const total = dominadas + pendientes
  if (!total) return <p className="ajuste-nota">{compacta ? '—' : 'Sin flashcards todavía.'}</p>
  const pct = Math.round((dominadas * 100) / total)
  return (
    <div className={`dominio ${compacta ? 'compacta' : ''}`}>
      <div className="dominio-barra" role="img" aria-label={`${dominadas} dominadas y ${pendientes} pendientes (${pct}% dominadas)`}>
        {dominadas > 0 && <i className="dom" style={{ flexGrow: dominadas }} title={`${dominadas} dominadas`} />}
        {pendientes > 0 && <i className="pen" style={{ flexGrow: pendientes }} title={`${pendientes} pendientes`} />}
      </div>
      {compacta
        ? <span className="dominio-texto num">{dominadas}/{total}</span>
        : <div className="dominio-leyenda num"><span><i className="dom" />Dominadas {dominadas} ({pct}%)</span><span><i className="pen" />Pendientes {pendientes}</span></div>}
    </div>
  )
}

/** Línea de evolución de un cuaderno (0–100) con puntos y la línea de acreditación (70). */
function Evolucion({ puntos }: { puntos: ProgresoCuaderno['evolucion'] }) {
  if (!puntos.length) return <span className="ajuste-nota">Sin exámenes</span>
  const ancho = 150
  const alto = 40
  const x = (i: number) => (puntos.length === 1 ? ancho / 2 : 6 + (i * (ancho - 12)) / (puntos.length - 1))
  const y = (v: number) => alto - 5 - (v / 100) * (alto - 10)
  const linea = puntos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.porcentaje).toFixed(1)}`).join(' ')
  return (
    <svg className="evolucion" width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} role="img"
      aria-label={`Evolución: ${puntos.map((p) => p.porcentaje).join(', ')}`}>
      <line x1={0} x2={ancho} y1={y(70)} y2={y(70)} className="ev-meta" />
      {puntos.length > 1 && <path d={linea} className="ev-linea" />}
      {puntos.map((p, i) => (
        <g key={i} className="ev-punto">
          <circle cx={x(i)} cy={y(p.porcentaje)} r={9} className="ev-hit"><title>{`${fechaCorta(p.fecha)}: ${p.porcentaje}/100`}</title></circle>
          <circle cx={x(i)} cy={y(p.porcentaje)} r={3.5} />
        </g>
      ))}
    </svg>
  )
}

function FilaCuaderno({ c, onAbrir }: { c: ProgresoCuaderno; onAbrir: () => void }) {
  return (
    <tr>
      <th scope="row"><button className="btn enlace" onClick={onAbrir} title="Abrir este cuaderno">{c.titulo}</button>
        <small className="num">{c.intentos} {c.intentos === 1 ? 'examen' : 'exámenes'}</small></th>
      <td><Evolucion puntos={c.evolucion} /></td>
      <td className="num">{c.promedio === null ? '—' : Math.round(c.promedio)}</td>
      <td className={`num ${c.ultimo !== null && c.ultimo < 70 ? 'bajo' : ''}`}>{c.ultimo ?? '—'}</td>
      <td><BarraDominio dominadas={c.dominadas} pendientes={c.pendientes} compacta /></td>
    </tr>
  )
}
