/**
 * «Estado del Sistema» (v2.1): reemplaza la barra de estado inferior. Se abre desde la píldora de la
 * barra de título y muestra en tarjetas tipo Bento el motor de IA, el almacenamiento local y la nube,
 * con el registro de eventos recientes.
 */
import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, Cloud, CloudOff, Cpu, HardDrive, Info, RefreshCw, ScrollText } from 'lucide-react'
import type { EstadoSistema as Estado, EventoSistema } from '@shared/tipos'
import { formatearTamano } from '@shared/material'
import { useApp } from '../store'
import { Dialogo, Tile } from './ui'

const api = window.documentor

const hora = (t: number) => new Date(t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
function hace(t: number | null): string {
  if (!t) return 'nunca'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'hace un momento'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  return new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
}

const ETIQUETA_AREA: Record<EventoSistema['area'], string> = { ia: 'IA', nube: 'Nube', almacen: 'Disco', cuenta: 'Cuenta' }

/** Píldora de la barra de título: resume IA, guardado y nube en un vistazo. */
export function PildoraEstado() {
  const ia = useApp((s) => s.ia)
  const guardando = useApp((s) => s.guardando)
  const nube = useApp((s) => s.nube)
  const sinc = useApp((s) => s.sincronizacion)
  const set = useApp((s) => s.set)
  const problema = guardando === 'error' || sinc?.estado === 'error' || sinc?.estado === 'sin_conexion'
  const ocupado = guardando === 'guardando' || sinc?.estado === 'sincronizando'
  const resumen = [
    ia?.conClave ? 'IA en línea' : 'Simulador local',
    guardando === 'error' ? 'error al guardar' : guardando === 'guardado' ? 'guardado' : 'guardando',
    !nube?.configurada ? 'sin nube' : sinc?.estado === 'al_dia' ? 'nube al día' : sinc?.estado === 'sincronizando' ? 'sincronizando' : sinc ? 'nube con problemas' : 'nube lista'
  ].join(' · ')
  return (
    <button className={`pildora-estado ${problema ? 'problema' : ''}`} onClick={() => set({ estadoAbierto: true })}
      aria-label={`Estado del sistema: ${resumen}`} title={`Estado del sistema · ${resumen}`} data-tour="estado">
      <span className={`dot ${ia?.conClave ? '' : 'sim'}`} aria-hidden="true" />
      <span className="pe-texto">{ia?.conClave ? 'IA' : 'Local'}</span>
      {ocupado ? <RefreshCw size={14} className="girando" /> : nube?.configurada && !problema ? <Cloud size={14} /> : problema ? <CircleAlert size={14} /> : <CloudOff size={14} />}
    </button>
  )
}

export function EstadoSistema() {
  const abierto = useApp((s) => s.estadoAbierto)
  const cuota = useApp((s) => s.cuota)
  const guardando = useApp((s) => s.guardando)
  const sinc = useApp((s) => s.sincronizacion)
  const ultimoModelo = useApp((s) => s.ultimoModelo)
  const { set, sincronizar } = useApp.getState()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [cargando, setCargando] = useState(false)

  const cargar = useCallback(async () => {
    setCargando(true)
    try { setEstado(await api.sistema.estado()) } finally { setCargando(false) }
  }, [])

  useEffect(() => { if (abierto) cargar() }, [abierto, cargar])
  useEffect(() => { if (abierto && sinc?.estado !== 'sincronizando') cargar() }, [sinc, abierto, cargar])

  const e = estado
  const textoGuardado = { guardado: 'Todo guardado en este equipo', pendiente: 'Cambios sin guardar…', guardando: 'Guardando…', error: 'No se pudo guardar' }[guardando]
  const textoNube = !e?.nube.configurada ? 'Sin configurar'
    : sinc?.estado === 'sincronizando' ? 'Sincronizando…' : sinc?.estado === 'al_dia' ? 'Al día'
      : sinc?.estado === 'sin_conexion' ? 'Sin conexión' : sinc?.estado === 'error' ? 'Con error' : 'Lista'

  return (
    <Dialogo abierto={abierto} titulo="Estado del sistema" onCerrar={() => set({ estadoAbierto: false })} ancho={860}
      pie={<>
        <span className="dialogo-nota">{e ? `Actualizado a las ${hora(Date.now())}` : ''}</span>
        <button className="btn ghost" onClick={cargar} disabled={cargando}><RefreshCw size={15} className={cargando ? 'girando' : ''} />Actualizar</button>
      </>}>
      {!e ? <p className="ajuste-nota">Leyendo el estado…</p> : (
        <div className="bento">
          <article className="bento-card bc-ia">
            <h3><Tile color="c-blue"><Cpu size={15} /></Tile>Inteligencia artificial</h3>
            <p className="bento-grande">{e.ia.proveedor}</p>
            <dl className="bento-datos">
              <div><dt>Modo</dt><dd>{e.ia.modo === 'auto' ? 'Automático (recomendado)' : 'Modelo fijo'}</dd></div>
              <div><dt>Modelo</dt><dd className="mono">{ultimoModelo ?? e.ia.modelo}</dd></div>
              <div><dt>Tiempo de respuesta</dt><dd className="num">{e.ia.latenciaMs !== null ? `${(e.ia.latenciaMs / 1000).toFixed(1)} s · ${hace(e.ia.ultimaPeticion)}` : 'aún no se ha usado'}</dd></div>
              <div><dt>Usos gratis</dt><dd className="num">{cuota && cuota.limiteHoy >= 0 ? `${cuota.usadasHoy} de ${cuota.limiteHoy} hoy` : cuota ? 'sin límite informado' : '—'}</dd></div>
            </dl>
            <button className="btn ghost" onClick={() => { set({ estadoAbierto: false }); useApp.getState().abrirConfig('ia') }}>Configurar IA</button>
          </article>

          <article className="bento-card bc-disco">
            <h3><Tile color="c-teal"><HardDrive size={15} /></Tile>Almacenamiento</h3>
            <p className="bento-grande num">{e.almacen.cuadernos} {e.almacen.cuadernos === 1 ? 'cuaderno' : 'cuadernos'} · {formatearTamano(e.almacen.bytes)}</p>
            <dl className="bento-datos">
              <div><dt>Carpeta</dt><dd className="mono ruta" title={e.almacen.carpeta}>{e.almacen.carpeta}</dd></div>
              <div><dt>Guardado</dt><dd>{textoGuardado}</dd></div>
              <div><dt>Lista de cuadernos</dt><dd className={e.almacen.indiceOk ? 'ok' : 'aviso'}>
                {e.almacen.indiceOk ? <CircleCheck size={14} /> : <CircleAlert size={14} />}{e.almacen.detalleIndice}
              </dd></div>
            </dl>
            {!e.almacen.predeterminada && <p className="bento-nota">Carpeta personalizada: la versión anterior (v1.2) no ve estos cuadernos.</p>}
          </article>

          <article className="bento-card bc-nube">
            <h3><Tile color="c-violet"><Cloud size={15} /></Tile>Nube</h3>
            <p className="bento-grande">{textoNube}</p>
            <dl className="bento-datos">
              <div><dt>Servidor</dt><dd className="mono">{e.nube.host ?? '—'}</dd></div>
              <div><dt>{e.nube.cuenta ? 'Cuenta' : 'Equipo'}</dt><dd className="mono">{e.nube.cuenta ?? (e.nube.idDispositivo ? `${e.nube.idDispositivo.slice(0, 8)}…` : '—')}</dd></div>
              <div><dt>Última sincronización</dt><dd>{hace(e.nube.ultimaSincronizacion)}</dd></div>
              <div><dt>Base de datos</dt><dd>{e.nube.esquemaV21 === null ? 'sin revisar' : e.nube.esquemaV21 ? 'lista para cuentas' : 'versión anterior (solo por equipo)'}</dd></div>
            </dl>
            {sinc && sinc.estado !== 'al_dia' && sinc.estado !== 'sincronizando' && <p className="bento-nota error">{sinc.mensaje}</p>}
            <div className="fila acciones">
              <button className="btn ghost" disabled={!e.nube.configurada || sinc?.estado === 'sincronizando'} onClick={() => sincronizar(false)}>
                <RefreshCw size={15} className={sinc?.estado === 'sincronizando' ? 'girando' : ''} />Sincronizar ahora
              </button>
              <button className="btn ghost" onClick={() => set({ estadoAbierto: false, perfilAbierto: true })}>Perfil y nube</button>
            </div>
          </article>

          <article className="bento-card bc-eventos">
            <h3><Tile color="c-amber"><ScrollText size={15} /></Tile>Eventos recientes</h3>
            {e.eventos.length ? (
              <ol className="eventos">
                {e.eventos.slice(0, 12).map((ev, i) => (
                  <li key={`${ev.fecha}-${i}`} className={`ev-${ev.nivel}`}>
                    {ev.nivel === 'error' ? <CircleAlert size={14} /> : ev.nivel === 'ok' ? <CircleCheck size={14} /> : <Info size={14} />}
                    <span className="num ev-hora">{hora(ev.fecha)}</span>
                    <span className="ev-area">{ETIQUETA_AREA[ev.area]}</span>
                    <span className="ev-msg">{ev.mensaje}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="ajuste-nota">Sin eventos en esta sesión. Aquí aparecen las sincronizaciones, errores y cambios de cuenta.</p>}
          </article>
        </div>
      )}
    </Dialogo>
  )
}
