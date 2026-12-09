import { useEffect, useState, type KeyboardEvent } from 'react'
import {
  Bot, Cpu, PawPrint, Sparkles, CircleCheck, CircleX, Cloud, ExternalLink, FolderInput, HardDrive, KeyRound, Link2, Palette, PlugZap, RefreshCw, ShieldCheck, Trash2,
  TriangleAlert, Type, Keyboard
} from 'lucide-react'
import type { CatalogoModelos, DiagnosticoNube, EstadoOllama, InfoAlmacen, ModoCambioCarpeta } from '@shared/tipos'
import { formatearTamano, NOMBRE_TEMA, TEMAS, temaDe } from '@shared/material'
import { toast } from 'sonner'
import { avisarError, DOKU_INICIAL, DOKU_MAX, DOKU_MIN, ESCALA_PANEL_MAX, ESCALA_PANEL_MIN, useApp, valor, type PanelConLetra, type PestanaConfig } from '../store'
import { Dialogo, Tile, type Color } from './ui'
import { SeccionAtajos } from './Atajos'

const api = window.documentor

/** v2.3 · Configuración dividida en partes. */
const PESTANAS: { id: PestanaConfig; nombre: string; Icono: typeof Palette; color: Color }[] = [
  { id: 'diseno', nombre: 'Diseño', Icono: Palette, color: 'c-violet' },
  { id: 'ia', nombre: 'Inteligencia artificial', Icono: Sparkles, color: 'c-blue' },
  { id: 'nube', nombre: 'Nube', Icono: Cloud, color: 'c-teal' },
  { id: 'almacen', nombre: 'Almacenamiento', Icono: HardDrive, color: 'c-amber' },
  { id: 'privacidad', nombre: 'Privacidad', Icono: ShieldCheck, color: 'c-pink' },
  { id: 'atajos', nombre: 'Atajos de teclado', Icono: Keyboard, color: 'c-blue' }
]

export function Configuracion() {
  const abierta = useApp((s) => s.configAbierta)
  const prefs = useApp((s) => s.preferencias)
  const ia = useApp((s) => s.ia)
  const cuota = useApp((s) => s.cuota)
  const nube = useApp((s) => s.nube)
  const pestana = useApp((s) => s.configPestana)
  const { set, setPreferencias, actualizarIA, sincronizar } = useApp.getState()
  const [clave, setClave] = useState('')
  const [verificando, setVerificando] = useState(false)
  const [probando, setProbando] = useState(false)
  const [diagnostico, setDiagnostico] = useState<DiagnosticoNube | null>(null)


  /** Flechas ↑/↓ (o Inicio/Fin) recorren las pestañas, como en cualquier lista de pestañas vertical. */
  const moverPestana = (e: KeyboardEvent<HTMLElement>) => {
    const i = PESTANAS.findIndex((p) => p.id === pestana)
    const siguiente = e.key === 'ArrowDown' ? (i + 1) % PESTANAS.length : e.key === 'ArrowUp' ? (i - 1 + PESTANAS.length) % PESTANAS.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? PESTANAS.length - 1 : -1
    if (siguiente < 0) return
    e.preventDefault()
    const id = PESTANAS[siguiente]!.id
    set({ configPestana: id })
    document.getElementById(`config-tab-${id}`)?.focus()
  }

  const cerrar = () => { setClave(''); setDiagnostico(null); set({ configAbierta: false }) }

  const probarNube = async () => {
    setProbando(true)
    setDiagnostico(null)
    try {
      const d = await api.nube.probar()
      setDiagnostico(d)
      if (d.ok) sincronizar(true)
    } catch (e) {
      avisarError(e, 'No se pudo probar la conexión')
    } finally {
      setProbando(false)
    }
  }

  const vincularV12 = async () => {
    try {
      const estado = valor(await api.nube.vincularV12())
      if (!estado) return
      set({ nube: estado })
      toast.success('Unido con DocuMentor v1.2', { description: 'Las dos versiones respaldan ahora como el mismo equipo en la nube.' })
      sincronizar(false)
    } catch (e) {
      avisarError(e, 'No se pudo vincular')
    }
  }

  const guardarClave = async (nueva: string | null) => {
    try {
      valor(await api.ia.guardarClave(nueva))
      setClave('')
      await actualizarIA()
      toast.success(nueva ? 'API key guardada' : 'API key eliminada', {
        description: nueva ? 'Se guardó cifrada en este equipo.' : 'DocuMentor usará la variable de entorno o el simulador local.'
      })
    } catch (e) {
      avisarError(e, 'No se pudo guardar la clave')
    }
  }

  const verificar = async () => {
    setVerificando(true)
    try {
      const info = valor(await api.ia.verificarClave())
      set({ cuota: info })
      toast.success('Clave válida', { description: info.limiteHoy >= 0 ? `Peticiones gratis hoy: ${info.usadasHoy} de ${info.limiteHoy}.` : info.nombre || 'OpenRouter respondió correctamente.' })
    } catch (e) {
      avisarError(e, 'La clave no funcionó')
    } finally {
      setVerificando(false)
    }
  }

  if (!prefs) return null
  return (
    <Dialogo abierto={abierta} titulo="Configuración" onCerrar={cerrar} ancho={780}>
      <div className="config">
        <nav className="config-nav" role="tablist" aria-label="Partes de la configuración" aria-orientation="vertical" onKeyDown={moverPestana}>
          {PESTANAS.map(({ id, nombre, Icono, color }) => (
            <button key={id} id={`config-tab-${id}`} role="tab" aria-selected={pestana === id} aria-controls="config-panel"
              tabIndex={pestana === id ? 0 : -1} className="config-tab" onClick={() => set({ configPestana: id })}>
              <Tile color={color}><Icono size={15} /></Tile>{nombre}
            </button>
          ))}
        </nav>
        <div className="config-panel" id="config-panel" role="tabpanel" aria-labelledby={`config-tab-${pestana}`}>
          {pestana === 'diseno' && <>
            <section className="ajuste">
              <h3><Tile color="c-violet"><Palette size={15} /></Tile>Apariencia</h3>
              <div className="temas" role="radiogroup" aria-label="Apariencia">
                {TEMAS.map((t) => (
                  <button key={t} role="radio" aria-checked={temaDe(prefs) === t} className={`tema ${t}`} onClick={() => setPreferencias({ tema: t })}>
                    <span className="tema-muestra" aria-hidden="true"><i /><i /><i /><b /><b /><b /></span>
                    <span className="tema-nombre">{NOMBRE_TEMA[t]}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="ajuste">
              <h3><Tile color="c-amber"><Type size={15} /></Tile>Lectura</h3>
              <div className="fila">
                <span>Texto de toda la app</span>
                <input type="range" min={0.85} max={1.4} step={0.05} value={prefs.escalaFuente} aria-label="Tamaño del texto de toda la app"
                  onChange={(e) => setPreferencias({ escalaFuente: Number(e.target.value) })} />
                <span className="num valor">{Math.round(prefs.escalaFuente * 100)} %</span>
              </div>
              <FilaLetraPanel panel="estudio" nombre="Texto de Estudio" />
              <FilaLetraPanel panel="fuentes" nombre="Texto de Fuentes" />
              <p className="ajuste-nota ajuste-nota-fila">
                Atajos: <kbd>Ctrl</kbd> <kbd>+</kbd> y <kbd>Ctrl</kbd> <kbd>−</kbd> cambian el texto de toda la app; <kbd>Ctrl</kbd> <kbd>0</kbd> lo regresa
                a 100 %. Estudio y Fuentes también tienen A− / A+ en su barra. «Restaurar diseño original» regresa los dos a 100 %.
              </p>
              <div className="fila">
                <span>Densidad</span>
                <div className="segmentado" role="radiogroup" aria-label="Densidad">
                  <button role="radio" aria-checked={prefs.densidad === 'comoda'} onClick={() => setPreferencias({ densidad: 'comoda' })}>Cómoda</button>
                  <button role="radio" aria-checked={prefs.densidad === 'compacta'} onClick={() => setPreferencias({ densidad: 'compacta' })}>Compacta</button>
                </div>
              </div>
            </section>

            <SeccionDoku />
          </>}
          {pestana === 'ia' && <>
            <section className="ajuste">
              <h3><Tile color="c-blue"><KeyRound size={15} /></Tile>OpenRouter</h3>
              <p className="ajuste-nota">
                Solo se usan modelos gratuitos. {ia?.conClave
                  ? <>Clave activa <span className="mono">{ia.claveEnmascarada}</span> ({ia.origenClave === 'app' ? 'guardada cifrada en este equipo' : 'variable de entorno OPENROUTER_API_KEY'}).</>
                  : <>Sin clave, DocuMentor genera con el simulador local.</>}
                {cuota && cuota.limiteHoy >= 0 && <> Hoy llevas {cuota.usadasHoy} de {cuota.limiteHoy} peticiones gratis.</>}
              </p>
              <div className="fila">
                <input type="password" className="entrada" placeholder="sk-or-v1-…" value={clave} onChange={(e) => setClave(e.target.value)}
                  aria-label="API key de OpenRouter" autoComplete="off" spellCheck={false} />
                <button className="btn primary" disabled={!clave.trim()} onClick={() => guardarClave(clave)}>Guardar clave</button>
              </div>
              <div className="fila acciones">
                <button className="btn" disabled={!ia?.conClave || verificando} onClick={verificar}>
                  {verificando ? <RefreshCw size={15} className="girando" /> : <CircleCheck size={15} />}Verificar clave
                </button>
                {ia?.origenClave === 'app' && <button className="btn ghost" onClick={() => guardarClave(null)}><Trash2 size={15} />Quitar clave guardada</button>}
                <span className="spacer" />
                <button className="btn ghost" onClick={() => api.app.abrirEnlace('openrouter-keys')}><ExternalLink size={15} />Obtener una clave</button>
              </div>
            </section>

            <SeccionModelo />
            <SeccionOllama />
          </>}
          {pestana === 'nube' && <>
            <section className="ajuste">
              <h3><Tile color="c-teal"><Cloud size={15} /></Tile>Respaldo en la nube</h3>
              <p className="ajuste-nota">
                {nube?.configurada
                  ? <>Tus cuadernos se respaldan automáticamente en la nube. No necesitas configurar nada.</>
                  : nube?.problema
                    ? <>La conexión incluida en esta versión tiene un problema: <strong>{nube.problema}</strong></>
                    : 'Esta versión de DocuMentor no incluye el respaldo en la nube: tus cuadernos se guardan solo en este equipo.'}
              </p>
              {(nube?.configurada || nube?.problema) && (
                <div className="fila acciones">
                  <button className="btn" onClick={probarNube} disabled={probando}>
                    {probando ? <RefreshCw size={15} className="girando" /> : <PlugZap size={15} />}{probando ? 'Probando…' : 'Probar conexión'}
                  </button>
                  {nube?.configurada && <button className="btn ghost" onClick={() => sincronizar(false)}><RefreshCw size={15} />Sincronizar ahora</button>}
                  {nube?.configurada && !nube.vinculadoV12 && (
                    <button className="btn ghost" onClick={vincularV12} title="Usa el mismo código de equipo que la versión anterior de DocuMentor (v1.2) en esta computadora">
                      <Link2 size={15} />Unir con la versión anterior (v1.2)
                    </button>
                  )}
                  <span className="spacer" />
                  <span className="ajuste-nota mono" title={nube?.vinculadoV12 ? 'Es el mismo equipo que usa la versión anterior (v1.2)' : 'Código con el que este equipo se identifica en la nube'}>
                    Equipo {nube?.idDispositivo?.slice(0, 8)}{nube?.vinculadoV12 ? ' · v1.2' : ''}
                  </span>
                </div>
              )}
              {diagnostico && (
                <div className={`diag-nube ${diagnostico.ok ? 'ok' : 'falla'}`} role="status" aria-live="polite">
                  <p className="diag-titulo">
                    {diagnostico.ok ? <CircleCheck size={16} /> : <CircleX size={16} />}
                    <span>{diagnostico.mensaje}</span>
                    <span className="mono diag-ms">{(diagnostico.milisegundos / 1000).toFixed(1)} s</span>
                  </p>
                  <ol className="diag-pasos">
                    {diagnostico.pasos.map((p) => (
                      <li key={p.nombre} className={p.ok ? 'ok' : 'falla'}>
                        {p.ok ? <CircleCheck size={14} aria-label="Correcto" /> : <CircleX size={14} aria-label="Falló" />}
                        <span><strong>{p.nombre}.</strong> {p.detalle}</span>
                      </li>
                    ))}
                  </ol>
                  {diagnostico.sugerencia && <p className="diag-sugerencia"><strong>Qué hacer:</strong> {diagnostico.sugerencia}</p>}
                </div>
              )}
            </section>
          </>}
          {pestana === 'almacen' && <SeccionAlmacenamiento />}
          {pestana === 'atajos' && <SeccionAtajos />}
          {pestana === 'privacidad' && <>
            <section className="ajuste">
              <h3><Tile color="c-pink"><ShieldCheck size={15} /></Tile>Privacidad</h3>
              <p className="ajuste-nota">
                Las claves y la sesión de tu cuenta se cifran con el almacén seguro de Windows y nunca se muestran completas. En Perfil y nube eliges qué
                cuadernos se respaldan.
              </p>
            </section>
          </>}
        </div>
      </div>
    </Dialogo>
  )
}

/** v2.3 · Letra propia de un panel (Estudio o Fuentes), relativa al tamaño general. */
function FilaLetraPanel({ panel, nombre }: { panel: PanelConLetra; nombre: string }) {
  const escala = useApp((s) => s.escalaPanel[panel])
  return (
    <div className="fila">
      <span>{nombre}</span>
      <input type="range" min={ESCALA_PANEL_MIN} max={ESCALA_PANEL_MAX} step={0.05} value={escala} aria-label={`Tamaño del ${nombre.toLowerCase()}`}
        onChange={(e) => useApp.getState().setEscalaPanel(panel, Number(e.target.value))} />
      <span className="num valor">{Math.round(escala * 100)} %</span>
    </div>
  )
}

/** v2.3 · Doku, la mascota: mostrarla u ocultarla, su tamaño y su sonido al tocarla. */
function SeccionDoku() {
  const visible = useApp((s) => s.dokuVisible)
  const sonido = useApp((s) => s.dokuSonido)
  const tamano = useApp((s) => s.dokuTamano)
  const { alternarDoku: alternar, setDokuTamano } = useApp.getState()
  return (
    <section className="ajuste">
      <h3><Tile color="c-amber"><PawPrint size={15} /></Tile>Doku, la mascota</h3>
      <div className="fila-interruptor doku-ajuste">
        <div className="ollama-texto">
          <strong id="doku-titulo">Mostrar a Doku</strong>
          <small id="doku-desc">Arrástralo a donde quieras; doble clic lo cambia de panel</small>
        </div>
        <label className="interruptor" title={visible ? 'Ocultar a Doku' : 'Mostrar a Doku'}>
          <input type="checkbox" role="switch" checked={visible} onChange={(e) => alternar('dokuVisible', e.target.checked)} aria-labelledby="doku-titulo" aria-describedby="doku-desc" />
          <span aria-hidden="true" />
        </label>
      </div>
      {visible && <>
        <div className="fila">
          <span>Tamaño</span>
          <input type="range" min={DOKU_MIN} max={DOKU_MAX} step={4} value={tamano} aria-label="Tamaño de Doku" aria-valuetext={`${tamano} píxeles`}
            onChange={(e) => setDokuTamano(Number(e.target.value))} />
          <span className="num valor">{tamano} px</span>
          {tamano !== DOKU_INICIAL && <button className="btn ghost sm" onClick={() => setDokuTamano(DOKU_INICIAL)} title="Volver al tamaño normal (56 px)">Normal</button>}
        </div>
        <div className="fila-interruptor doku-ajuste">
          <div className="ollama-texto">
            <strong id="doku-sonido">Sonido al tocar a Doku</strong>
            <small>Un «pop» suave</small>
          </div>
          <label className="interruptor" title={sonido ? 'Silenciar' : 'Activar sonido'}>
            <input type="checkbox" role="switch" checked={sonido} onChange={(e) => alternar('dokuSonido', e.target.checked)} aria-labelledby="doku-sonido" />
            <span aria-hidden="true" />
          </label>
        </div>
      </>}
    </section>
  )
}

/**
 * v2.2 · Ollama (opcional): modelos locales en http://localhost:11434.
 * Orden de uso: OpenRouter (si hay API key) → Ollama (si está activo) → simulador local.
 */
function SeccionOllama() {
  const prefs = useApp((s) => s.preferencias)
  const { setPreferencias, calcularCapacidad } = useApp.getState()
  const [estado, setEstado] = useState<EstadoOllama | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [aviso, setAviso] = useState('')
  const activo = prefs?.ollama?.activo === true
  const modelo = prefs?.ollama?.modelo ?? ''

  const revisar = async () => {
    setBuscando(true)
    try { setEstado(await api.ia.ollama()) } finally { setBuscando(false) }
  }
  useEffect(() => { if (activo && !estado) revisar() }, [activo, estado])

  const guardar = async (cambio: { activo?: boolean; modelo?: string | null }) => {
    const nuevo = { activo, modelo: modelo || null, ...cambio }
    await setPreferencias({ ollama: nuevo })
    calcularCapacidad()
    // El aviso va dentro de la sección (los toasts quedaban detrás de la ventana de configuración).
    setAviso(nuevo.activo && !nuevo.modelo ? 'Elige un modelo local: Ollama se usará cuando haya uno seleccionado.'
      : nuevo.activo ? `Ollama activo con ${nuevo.modelo}. Se usará si OpenRouter no está disponible, antes del simulador local.`
        : 'Ollama desactivado. Sin OpenRouter se usará el simulador local.')
  }
  const alternar = async () => {
    const siguiente = !activo
    if (siguiente) {
      const e = await api.ia.ollama()
      setEstado(e)
      const elegido = modelo && e.modelos.includes(modelo) ? modelo : e.modelos[0] ?? null
      await guardar({ activo: true, modelo: elegido })
    } else await guardar({ activo: false })
  }

  return (
    <section className="ajuste">
      <h3><Tile color="c-teal"><Cpu size={15} /></Tile>Modelos locales (Ollama)</h3>
      <div className="ollama-fila">
        <div className="ollama-texto">
          <strong id="ollama-titulo">Usar Ollama en este equipo</strong>
          <small id="ollama-desc">Opcional · funciona sin Internet</small>
        </div>
        <label className="interruptor" title={activo ? 'Desactivar Ollama' : 'Activar Ollama'}>
          <input type="checkbox" role="switch" checked={activo} onChange={alternar} aria-labelledby="ollama-titulo" aria-describedby="ollama-desc" />
          <span aria-hidden="true" />
        </label>
      </div>
      {activo && (
        <div className="ollama-modelo">
          <select className="entrada" value={modelo} aria-label="Modelo local de Ollama" disabled={!estado?.modelos.length}
            onChange={(e) => guardar({ modelo: e.target.value || null })}>
            <option value="">{buscando ? 'Buscando modelos…' : estado?.modelos.length ? 'Elige un modelo local…' : 'Sin modelos'}</option>
            {modelo && !estado?.modelos.includes(modelo) && <option value={modelo}>{modelo} (no encontrado)</option>}
            {estado?.modelos.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button className="btn ghost" onClick={revisar} disabled={buscando} title="Volver a buscar Ollama en este equipo">
            <RefreshCw size={15} className={buscando ? 'girando' : ''} />Detectar
          </button>
        </div>
      )}
      {activo && estado && (
        <p className={`perfil-aviso ollama-estado ${estado.disponible ? '' : 'error'}`} role="status">
          {estado.disponible ? <Cpu size={15} /> : <TriangleAlert size={15} />}<span>{estado.mensaje}</span>
        </p>
      )}
      {aviso && <p className="ajuste-nota ollama-aviso" aria-live="polite">{aviso}</p>}
      <p className="ajuste-nota">
        Ollama corre modelos de IA en tu computadora (https://ollama.com). DocuMentor lo usa si no hay API key de OpenRouter o si OpenRouter
        falla, y antes del simulador local. Ollama no lee PDF: recibe el texto legible de tus fuentes.
      </p>
    </section>
  )
}

/** Configuración > IA (v2.1): automático (recomendado) o un modelo gratuito fijo del catálogo de OpenRouter. */
function SeccionModelo() {
  const prefs = useApp((s) => s.preferencias)
  const ia = useApp((s) => s.ia)
  const { setPreferencias, actualizarIA } = useApp.getState()
  const [catalogo, setCatalogo] = useState<CatalogoModelos | null>(null)
  const [cargando, setCargando] = useState(false)
  const [modoFijo, setModoFijo] = useState(!!prefs?.modeloPreferido)

  const cargar = async (forzar = false) => {
    setCargando(true)
    try { setCatalogo(await api.ia.catalogo(forzar)) } finally { setCargando(false) }
  }
  useEffect(() => { setModoFijo(!!prefs?.modeloPreferido) }, [prefs?.modeloPreferido])
  useEffect(() => { if (modoFijo && !catalogo) cargar() }, [modoFijo, catalogo])

  const elegir = async (id: string | null) => {
    await setPreferencias({ modeloPreferido: id })
    await actualizarIA()
    toast.success(id ? 'Modelo fijo guardado' : 'Modo automático', {
      description: id ? `Se usará ${id}; si falla, DocuMentor prueba otros gratuitos y al final el simulador local.` : 'DocuMentor elige el mejor modelo gratuito disponible para cada herramienta.'
    })
  }

  const actual = prefs?.modeloPreferido ?? ''
  const opciones = catalogo?.modelos ?? []
  const enLista = !actual || opciones.some((m) => m.id === actual)
  return (
    <section className="ajuste">
      <h3><Tile color="c-violet"><Bot size={15} /></Tile>Modelo de IA</h3>
      <div className="segmentado" role="radiogroup" aria-label="Elección del modelo">
        <button role="radio" aria-checked={!modoFijo} onClick={() => { setModoFijo(false); if (actual) elegir(null) }}>Automático (recomendado)</button>
        <button role="radio" aria-checked={modoFijo} onClick={() => setModoFijo(true)}>Modelo fijo</button>
      </div>
      {!modoFijo ? (
        <p className="ajuste-nota">DocuMentor elige entre los modelos gratuitos según la herramienta y, si ninguno responde, usa el simulador local.</p>
      ) : (
        <>
          <div className="fila">
            <select className="entrada" value={actual} aria-label="Modelo gratuito preferido" disabled={cargando && !opciones.length}
              onChange={(e) => elegir(e.target.value || null)}>
              <option value="">{cargando && !opciones.length ? 'Cargando catálogo…' : 'Elige un modelo gratuito…'}</option>
              {!enLista && <option value={actual}>{actual}</option>}
              {opciones.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}{m.contexto ? ` · ${Math.round(m.contexto / 1000)}k` : ''}</option>
              ))}
            </select>
            <button className="btn ghost" onClick={() => cargar(true)} disabled={cargando} title="Volver a descargar el catálogo">
              <RefreshCw size={15} className={cargando ? 'girando' : ''} />Actualizar
            </button>
          </div>
          <p className="ajuste-nota">
            Solo aparecen modelos «:free» con precio 0.{catalogo?.fecha ? ` Catálogo del ${new Date(catalogo.fecha).toLocaleDateString('es-MX')} (${opciones.length} modelos).` : ''}
            {' '}Si el modelo elegido falla, se prueban los automáticos y al final el simulador local.
            {!ia?.conClave && ' Sin API key se usa siempre el simulador local.'}
          </p>
          {catalogo?.aviso && <p className="perfil-aviso"><TriangleAlert size={15} />{catalogo.aviso}</p>}
        </>
      )}
    </section>
  )
}

/** Configuración > Almacenamiento (v2.1): carpeta de cuadernos y cambio con migración o en limpio. */
function SeccionAlmacenamiento() {
  const abierta = useApp((s) => s.configAbierta)
  const { recargarCuadernos } = useApp.getState()
  const [info, setInfo] = useState<InfoAlmacen | null>(null)
  const [propuesta, setPropuesta] = useState<string | null | undefined>(undefined)   // undefined = sin cambio en curso; null = predeterminada
  const [modo, setModo] = useState<ModoCambioCarpeta>('migrar')
  const [cambiando, setCambiando] = useState(false)

  useEffect(() => {
    if (abierta) api.almacen.info().then((r) => r.ok && setInfo(r.valor))
    else setPropuesta(undefined)
  }, [abierta])

  const elegir = async () => {
    try {
      const ruta = valor(await api.almacen.elegirCarpeta())
      if (ruta) { setPropuesta(ruta); setModo('migrar') }
    } catch (e) {
      avisarError(e, 'No se pudo elegir la carpeta')
    }
  }

  const aplicar = async () => {
    if (propuesta === undefined) return
    setCambiando(true)
    try {
      const r = valor(await api.almacen.cambiarCarpeta(propuesta, modo))
      setInfo(r.info)
      setPropuesta(undefined)
      await recargarCuadernos()
      toast.success('Carpeta de cuadernos cambiada', {
        description: modo === 'migrar'
          ? `${r.copiados} cuaderno${r.copiados === 1 ? '' : 's'} copiado${r.copiados === 1 ? '' : 's'}${r.omitidos ? `, ${r.omitidos} omitido${r.omitidos === 1 ? '' : 's'}` : ''}. La carpeta anterior no se borró.`
          : 'Empiezas con la carpeta nueva; la anterior queda intacta.'
      })
    } catch (e) {
      avisarError(e, 'No se pudo cambiar la carpeta')
    } finally {
      setCambiando(false)
    }
  }

  const destinoEsPredeterminado = propuesta === null
  return (
    <section className="ajuste">
      <h3><Tile color="c-teal"><HardDrive size={15} /></Tile>Almacenamiento</h3>
      {info && (
        <>
          <p className="ajuste-nota">
            Tus cuadernos están en <span className="mono">{info.carpeta}</span> · {info.cuadernos} {info.cuadernos === 1 ? 'cuaderno' : 'cuadernos'}, {formatearTamano(info.bytes)}.
            {info.predeterminada ? ' Es la misma carpeta que usa DocuMentor v1.2 (Java).' : ''}
          </p>
          <div className="fila acciones">
            <button className="btn" onClick={elegir} disabled={cambiando}><FolderInput size={15} />Cambiar carpeta…</button>
            {!info.predeterminada && (
              <button className="btn ghost" onClick={() => { setPropuesta(null); setModo('migrar') }} disabled={cambiando}>Volver a la carpeta original</button>
            )}
          </div>
        </>
      )}
      {propuesta !== undefined && (
        <div className="cambio-carpeta" role="group" aria-label="Confirmar cambio de carpeta">
          <p><strong>Nueva carpeta:</strong> <span className="mono">{propuesta ?? info?.carpetaPredeterminada}</span></p>
          <div className="segmentado" role="radiogroup" aria-label="Qué hacer con los cuadernos actuales">
            <button role="radio" aria-checked={modo === 'migrar'} onClick={() => setModo('migrar')}>Copiar mis cuadernos</button>
            <button role="radio" aria-checked={modo === 'limpio'} onClick={() => setModo('limpio')}>Empezar en limpio</button>
          </div>
          <p className="ajuste-nota">
            {modo === 'migrar'
              ? 'Se copian y se verifican uno por uno; la carpeta actual no se borra. Si un cuaderno ya existe en la nueva, se queda el más reciente.'
              : 'La app mostrará solo lo que haya en la carpeta nueva. Tus cuadernos actuales se quedan donde están.'}
          </p>
          {!destinoEsPredeterminado && (
            <p className="perfil-aviso"><TriangleAlert size={15} />DocuMentor v1.2 (Java) siempre usa ~/.documentor/cuadernos: no verá los cuadernos de la carpeta nueva.</p>
          )}
          <div className="fila acciones">
            <span className="spacer" />
            <button className="btn ghost" onClick={() => setPropuesta(undefined)} disabled={cambiando}>Cancelar</button>
            <button className="btn primary" onClick={aplicar} disabled={cambiando}>
              {cambiando ? <RefreshCw size={15} className="girando" /> : <FolderInput size={15} />}Cambiar carpeta
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
