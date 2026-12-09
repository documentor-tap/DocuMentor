/**
 * Perfil y nube (v2.1).
 * - Sin sesión: pestañas «Iniciar sesión» y «Crear cuenta» (Supabase Auth), con «ver contraseña» y
 *   «¿Olvidaste tu contraseña?» (correo de recuperación + código o enlace pegado). La app funciona igual sin cuenta.
 * - Con sesión: datos del usuario, equipos vinculados, «Sincronizar ahora» y «Cerrar sesión».
 * - Cuadernos de este equipo con su interruptor de respaldo y cuadernos de la cuenta que están en otros
 *   equipos, con «Descargar / Restaurar en este equipo».
 * Los tokens nunca llegan aquí: el proceso principal solo entrega nombre, correo y avatar.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, ChartNoAxesColumn, CloudDownload, Eye, EyeOff, KeyRound, LogIn, LogOut, Mail, MailCheck, Monitor, RefreshCw, Trash2, TriangleAlert, UserPlus, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import type { CuadernoRemoto, DispositivoUsuario, SesionUsuario } from '@shared/tipos'
import { claveCuaderno } from '@shared/material'
import { avisarError, useApp, valor } from '../store'
import { Dialogo, Tile, colorDeId } from './ui'

const api = window.documentor

const fecha = (iso: string) => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
}
const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?'

/** Foto de perfil o, si no hay, las iniciales del nombre. */
function Avatar({ sesion, clase }: { sesion: SesionUsuario; clase: string }) {
  const [rota, setRota] = useState(false)
  useEffect(() => setRota(false), [sesion.avatarUrl])
  return sesion.avatarUrl && !rota
    ? <img className={`${clase} con-foto`} src={sesion.avatarUrl} alt="" aria-hidden="true" onError={() => setRota(true)} />
    : <span className={clase} aria-hidden="true">{iniciales(sesion.nombre)}</span>
}

/** Recorta la imagen al centro, en un cuadrado de 160 px, y la pasa a JPEG (unos 10 KB). */
async function prepararFoto(archivo: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp|gif|bmp)$/.test(archivo.type)) throw new Error('Elige una imagen JPG, PNG o WebP.')
  if (archivo.size > 15 * 1024 * 1024) throw new Error('La imagen pesa más de 15 MB.')
  const img = await createImageBitmap(archivo)
  const lado = Math.min(img.width, img.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 160
  const g = lienzo.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 160, 160)
  img.close()
  return lienzo.toDataURL('image/jpeg', 0.85)
}

/** Avatar del Perfil con «Cambiar foto» y «Quitar foto» (opcional; no se pide al crear la cuenta). */
function FotoPerfil({ sesion }: { sesion: SesionUsuario }) {
  const set = useApp((s) => s.set)
  const entrada = useRef<HTMLInputElement>(null)
  const [ocupado, setOcupado] = useState(false)
  const guardar = async (foto: string | null) => {
    setOcupado(true)
    try {
      const r = valor(await api.auth.cambiarFoto(foto))
      if (r.sesion) set({ sesion: r.sesion })
      toast.success(r.mensaje)
    } catch (e) { avisarError(e) } finally { setOcupado(false) }
  }
  const elegir = async (archivo: File | undefined) => {
    if (!archivo) return
    try { await guardar(await prepararFoto(archivo)) } catch (e) { avisarError(e) }
  }
  return (
    <div className="perfil-foto">
      <button className="perfil-foto-btn" onClick={() => entrada.current?.click()} disabled={ocupado}
        title={sesion.avatarUrl ? 'Cambiar foto de perfil' : 'Agregar foto de perfil'} aria-label={sesion.avatarUrl ? 'Cambiar foto de perfil' : 'Agregar foto de perfil'}>
        <Avatar sesion={sesion} clase="avatar" />
        <span className="perfil-foto-camara" aria-hidden="true"><Camera size={13} /></span>
      </button>
      {sesion.avatarUrl && (
        <button className="perfil-foto-quitar" onClick={() => guardar(null)} disabled={ocupado} title="Quitar foto" aria-label="Quitar foto de perfil">
          <Trash2 size={12} />
        </button>
      )}
      <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void elegir(f) }} />
    </div>
  )
}

/** Botón de la barra de título: avatar con iniciales si hay sesión. */
export function BotonPerfil() {
  const sesion = useApp((s) => s.sesion)
  const set = useApp((s) => s.set)
  return (
    <button className={`iconbtn perfil-btn ${sesion ? 'con-sesion' : ''}`} onClick={() => set({ perfilAbierto: true })} data-tour="perfil"
      aria-label={sesion ? `Perfil de ${sesion.nombre}` : 'Perfil y nube'} title={sesion ? `${sesion.nombre} · ${sesion.correo}` : 'Perfil y nube'}>
      {sesion ? <Avatar sesion={sesion} clase="avatar-mini" /> : <UserRound size={16} />}
    </button>
  )
}

type Pestana = 'entrar' | 'crear' | 'recuperar' | 'verificar'

/** Campo de contraseña con botón para mostrarla u ocultarla mientras se escribe. */
function CampoContrasena({ etiqueta, valor, onCambio, autoComplete, minimo = 8 }: {
  etiqueta: string
  valor: string
  onCambio: (v: string) => void
  autoComplete: string
  minimo?: number
}) {
  const [visible, setVisible] = useState(false)
  return (
    <label>{etiqueta}
      <span className="campo-contrasena">
        <input className="entrada" type={visible ? 'text' : 'password'} value={valor} onChange={(e) => onCambio(e.target.value)}
          minLength={minimo} maxLength={72} autoComplete={autoComplete} spellCheck={false} autoCapitalize="off" required />
        <button type="button" className="iconbtn ver-contrasena" onClick={() => setVisible((v) => !v)} aria-pressed={visible}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  )
}

function Acceso() {
  const [pestana, setPestana] = useState<Pestana>('entrar')
  const [nombre, setNombre] = useState('')
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [codigo, setCodigo] = useState('')
  const [correoEnviado, setCorreoEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const { set, sincronizar } = useApp.getState()

  const cambiarPestana = (p: Pestana) => {
    setPestana(p)
    setAviso(null)
    setContrasena('')
    setConfirmacion('')
    if (p !== 'recuperar') setCorreoEnviado(false)
    if (p !== 'recuperar' && p !== 'verificar') setCodigo('')
  }

  const reenviar = async () => {
    setEnviando(true)
    try {
      const r = valor(await api.auth.reenviar(correo))
      setAviso(r.mensaje)
      setCodigo('')
    } catch (err) {
      avisarError(err, 'No se pudo reenviar el código')
    } finally {
      setEnviando(false)
    }
  }

  const sesionIniciada = (r: { sesion: SesionUsuario | null; mensaje: string }) => {
    set({ sesion: r.sesion })
    toast.success(r.mensaje, { description: 'Tus cuadernos se respaldan en tu cuenta y los ves desde cualquier equipo.' })
    sincronizar(true)
  }

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setEnviando(true)
    setAviso(null)
    try {
      if (pestana === 'verificar') {
        const r = valor(await api.auth.verificar(correo, codigo))
        setCodigo('')
        if (r.sesion) sesionIniciada(r)
        return
      }
      if (pestana === 'recuperar') {
        if (!correoEnviado) {
          const r = valor(await api.auth.pedirRecuperacion(correo))
          setCorreoEnviado(true)
          setAviso(r.mensaje)
          return
        }
        if (contrasena !== confirmacion) {
          toast.warning('Las contraseñas no coinciden', { description: 'Escribe la misma contraseña nueva en los dos campos.' })
          return
        }
        const r = valor(await api.auth.recuperar(correo, codigo, contrasena))
        setContrasena(''); setConfirmacion(''); setCodigo('')
        if (r.sesion) sesionIniciada(r)
        return
      }
      const r = valor(pestana === 'entrar'
        ? await api.auth.iniciar(correo, contrasena)
        : await api.auth.registrar(nombre, correo, contrasena))
      setContrasena('')
      if (r.sesion) {
        sesionIniciada(r)
      } else {
        // Con confirmación de correo: Supabase envió un código de verificación
        setAviso(r.mensaje)
        setCodigo('')
        setPestana('verificar')
      }
    } catch (err) {
      setAviso(null)
      const texto = err instanceof Error ? err.message : String(err)
      if (pestana === 'entrar' && /confirmas tu correo/i.test(texto)) {
        setContrasena('')
        setPestana('verificar')
        setAviso('Tu correo aún no está verificado. Escribe el código que te enviamos o pide uno nuevo.')
        return
      }
      avisarError(err, pestana === 'entrar' ? 'No se pudo iniciar sesión' : pestana === 'crear' ? 'No se pudo crear la cuenta'
        : pestana === 'verificar' ? 'No se pudo verificar el correo' : 'No se pudo recuperar la cuenta')
    } finally {
      setEnviando(false)
    }
  }

  const textoBoton = pestana === 'entrar' ? 'Iniciar sesión' : pestana === 'crear' ? 'Crear cuenta' : pestana === 'verificar' ? 'Verificar y entrar'
    : correoEnviado ? 'Cambiar contraseña' : 'Enviar correo'
  const iconoBoton = pestana === 'entrar' ? <LogIn size={15} /> : pestana === 'crear' ? <UserPlus size={15} />
    : pestana === 'verificar' ? <MailCheck size={15} /> : correoEnviado ? <KeyRound size={15} /> : <Mail size={15} />
  const enPaso = pestana === 'recuperar' || pestana === 'verificar'
  const campoCodigo = (
    <label>Enlace o código del correo
      <input className="entrada mono codigo-otp" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoComplete="one-time-code"
        spellCheck={false} maxLength={2000} placeholder="https://…supabase.co/auth/v1/verify?token=…" required />
    </label>
  )

  return (
    <section className="ajuste">
      {enPaso ? (
        <div className="recuperar-cab">
          <button className="btn ghost sm" type="button" onClick={() => cambiarPestana('entrar')}><ArrowLeft size={14} />Volver</button>
          <h3>{pestana === 'verificar' ? 'Verifica tu correo' : 'Recuperar tu cuenta'}</h3>
        </div>
      ) : (
        <div className="as-tabs perfil-tabs" role="tablist" aria-label="Cuenta">
          <button role="tab" aria-selected={pestana === 'entrar'} onClick={() => cambiarPestana('entrar')}><LogIn size={14} />Iniciar sesión</button>
          <button role="tab" aria-selected={pestana === 'crear'} onClick={() => cambiarPestana('crear')}><UserPlus size={14} />Crear cuenta</button>
        </div>
      )}
      <p className="ajuste-nota">
        {pestana === 'verificar' ? 'Abre en este equipo el enlace del correo que te enviamos: DocuMentor se abrirá con tu cuenta verificada. Si no se abre, pega aquí el enlace (clic derecho → Copiar dirección del enlace).'
          : pestana !== 'recuperar' ? 'La cuenta es opcional: sin ella tus cuadernos se respaldan solo para este equipo. Con ella los ves en todos tus equipos.'
          : correoEnviado ? 'Abre en este equipo el enlace «Reset password» del correo: DocuMentor se abrirá para que elijas tu nueva contraseña. Si no se abre, pega aquí el enlace (o un código) y escribe la contraseña nueva.'
          : 'Escribe el correo de tu cuenta y te enviaremos un enlace para restablecer la contraseña.'}
      </p>
      {aviso && <p className="perfil-aviso" role="status"><KeyRound size={15} />{aviso}</p>}
      <form className="perfil-form" onSubmit={enviar}>
        {pestana === 'crear' && (
          <label>Nombre<input className="entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={80} required /></label>
        )}
        <label>Correo<input className="entrada" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email"
          readOnly={(pestana === 'recuperar' && correoEnviado) || pestana === 'verificar'} required /></label>
        {(pestana === 'verificar' || (pestana === 'recuperar' && correoEnviado)) && campoCodigo}
        {pestana !== 'verificar' && (pestana !== 'recuperar' || correoEnviado) && (
          <CampoContrasena etiqueta={pestana === 'recuperar' ? 'Contraseña nueva' : 'Contraseña'} valor={contrasena} onCambio={setContrasena}
            autoComplete={pestana === 'entrar' ? 'current-password' : 'new-password'} />
        )}
        {pestana === 'recuperar' && correoEnviado && (
          <CampoContrasena etiqueta="Repite la contraseña nueva" valor={confirmacion} onCambio={setConfirmacion} autoComplete="new-password" />
        )}
        {(pestana === 'crear' || (pestana === 'recuperar' && correoEnviado)) && (
          <span className="ajuste-nota">Mínimo 8 caracteres, con letras y números.{pestana === 'crear' ? ' Te enviaremos un código para verificar tu correo.' : ''}</span>
        )}
        <div className="perfil-form-acciones">
          <button className="btn primary" type="submit" disabled={enviando}>
            {enviando ? <RefreshCw size={15} className="girando" /> : iconoBoton}
            {textoBoton}
          </button>
          {pestana === 'entrar' && (
            <button className="btn ghost sm enlace" type="button" onClick={() => cambiarPestana('recuperar')}>¿Olvidaste tu contraseña?</button>
          )}
          {pestana === 'recuperar' && correoEnviado && (
            <button className="btn ghost sm enlace" type="button" disabled={enviando} onClick={() => { setCorreoEnviado(false); setAviso(null) }}>
              Pedir otro correo
            </button>
          )}
          {pestana === 'verificar' && (
            <button className="btn ghost sm enlace" type="button" disabled={enviando} onClick={reenviar}>Reenviar correo</button>
          )}
        </div>
      </form>
    </section>
  )
}

/** Después de abrir el enlace de recuperación: la sesión ya está iniciada y falta la contraseña nueva. */
function NuevaContrasena() {
  const [nueva, setNueva] = useState('')
  const [repetida, setRepetida] = useState('')
  const [enviando, setEnviando] = useState(false)
  const { set, sincronizar } = useApp.getState()
  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (nueva !== repetida) {
      toast.warning('Las contraseñas no coinciden', { description: 'Escribe la misma contraseña nueva en los dos campos.' })
      return
    }
    setEnviando(true)
    try {
      const r = valor(await api.auth.cambiarContrasena(nueva))
      toast.success('Contraseña actualizada', { description: r.mensaje })
      set({ nuevaContrasena: false })
      sincronizar(true)
    } catch (err) {
      avisarError(err, 'No se pudo cambiar la contraseña')
    } finally {
      setEnviando(false)
    }
  }
  return (
    <section className="ajuste nueva-contrasena">
      <h3><KeyRound size={16} />Elige tu nueva contraseña</h3>
      <p className="ajuste-nota">Abriste el enlace de recuperación y ya estás dentro de tu cuenta. Escribe tu nueva contraseña para terminar.</p>
      <form className="perfil-form" onSubmit={guardar}>
        <CampoContrasena etiqueta="Contraseña nueva" valor={nueva} onCambio={setNueva} autoComplete="new-password" />
        <CampoContrasena etiqueta="Repite la contraseña nueva" valor={repetida} onCambio={setRepetida} autoComplete="new-password" />
        <span className="ajuste-nota">Mínimo 8 caracteres, con letras y números.</span>
        <div className="perfil-form-acciones">
          <button className="btn primary" type="submit" disabled={enviando}>
            {enviando ? <RefreshCw size={15} className="girando" /> : <KeyRound size={15} />}Guardar contraseña
          </button>
          <button className="btn ghost sm" type="button" onClick={() => set({ nuevaContrasena: false })}>Ahora no</button>
        </div>
      </form>
    </section>
  )
}

export function Perfil() {
  const abierto = useApp((s) => s.perfilAbierto)
  const sesion = useApp((s) => s.sesion)
  const nuevaContrasena = useApp((s) => s.nuevaContrasena)
  const nube = useApp((s) => s.nube)
  const lista = useApp((s) => s.lista)
  const sinc = useApp((s) => s.sincronizacion)
  const { set, sincronizar, alternarRespaldo, refrescarLista, abrirCuaderno } = useApp.getState()
  const [dispositivos, setDispositivos] = useState<DispositivoUsuario[]>([])
  const [esquemaV21, setEsquemaV21] = useState<boolean | null>(null)
  const [remotos, setRemotos] = useState<CuadernoRemoto[] | null>(null)
  const [errorRemotos, setErrorRemotos] = useState<string | null>(null)
  const [restaurando, setRestaurando] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState<CuadernoRemoto | null>(null)

  const cargarCuenta = useCallback(async () => {
    const c = await api.auth.estado()
    set({ sesion: c.sesion })
    setDispositivos(c.dispositivos)
    setEsquemaV21(c.esquemaV21)
    if (!c.sesion) { setRemotos(null); return }
    const r = await api.nube.remotos()
    if (r.ok) { setRemotos(r.valor); setErrorRemotos(null) } else { setRemotos([]); setErrorRemotos(r.error) }
  }, [set])

  useEffect(() => { if (abierto) cargarCuenta().catch(() => undefined) }, [abierto, sesion?.id, cargarCuenta])
  // Tras sincronizar, la lista de la nube puede cambiar
  useEffect(() => { if (abierto && sesion && sinc?.estado === 'al_dia') cargarCuenta().catch(() => undefined) }, [sinc, abierto, sesion, cargarCuenta])

  const salir = async () => {
    try {
      valor(await api.auth.cerrar())
      set({ sesion: null })
      setDispositivos([])
      setRemotos(null)
      toast.success('Sesión cerrada', { description: 'Tus cuadernos siguen en este equipo y se respaldan solo para él.' })
    } catch (e) {
      avisarError(e, 'No se pudo cerrar la sesión')
    }
  }

  const restaurar = async (r: CuadernoRemoto) => {
    setConfirmar(null)
    setRestaurando(r.id)
    try {
      const c = valor(await api.nube.restaurar(r.id))
      toast.success('Cuaderno en este equipo', { description: `«${c.titulo}»${r.nombreEquipo ? ` desde ${r.nombreEquipo}` : ''}.` })
      await refrescarLista()
      setRemotos((xs) => xs?.filter((x) => x.id !== r.id) ?? null)
      if (useApp.getState().cuaderno?.id === c.id) {
        useApp.setState({ cuaderno: null })
      }
      await abrirCuaderno(c.id)
    } catch (e) {
      avisarError(e, 'No se pudo restaurar el cuaderno')
    } finally {
      setRestaurando(null)
    }
  }

  return (
    <Dialogo abierto={abierto} titulo="Perfil y nube" onCerrar={() => { setConfirmar(null); set({ perfilAbierto: false }) }} ancho={720}>
      <button className="perfil-progreso" onClick={() => { setConfirmar(null); set({ perfilAbierto: false, progresoAbierto: true }) }}>
        <ChartNoAxesColumn size={18} aria-hidden />
        <span><strong>Mi Progreso</strong><small>Racha de días, promedio por materia y flashcards dominadas</small></span>
      </button>
      {!nube?.configurada ? (
        <section className="ajuste">
          <p className="ajuste-nota">Esta versión no incluye Supabase: las cuentas y el respaldo en la nube no están disponibles. Tus cuadernos se guardan en este equipo.</p>
        </section>
      ) : sesion && nuevaContrasena ? (
        <NuevaContrasena />
      ) : sesion ? (
        <section className="ajuste perfil-cuenta">
          <div className="perfil-cab">
            <FotoPerfil sesion={sesion} />
            <div>
              <h3>{sesion.nombre}</h3>
              <p className="mono">{sesion.correo}</p>
              {sesion.creadoEn && <p className="ajuste-nota">Cuenta creada el {fecha(sesion.creadoEn)}</p>}
              {!sesion.avatarUrl && <p className="ajuste-nota">Opcional: toca el círculo para agregar una foto de perfil.</p>}
            </div>
            <span className="spacer" />
            <button className="btn" onClick={() => sincronizar(false)} disabled={sinc?.estado === 'sincronizando'}>
              <RefreshCw size={15} className={sinc?.estado === 'sincronizando' ? 'girando' : ''} />Sincronizar ahora
            </button>
            <button className="btn ghost" onClick={salir}><LogOut size={15} />Cerrar sesión</button>
          </div>
          {esquemaV21 === false && (
            <p className="perfil-aviso error"><TriangleAlert size={15} />Tu cuenta todavía no puede usarse porque la base de datos de la nube no está actualizada. Mientras tanto,
              tus cuadernos se respaldan solo para este equipo. Avisa a quien administra DocuMentor (debe ejecutar
              <span className="mono"> supabase/schema_v2.1.sql</span>).</p>
          )}
          <h4>Tus equipos</h4>
          {dispositivos.length ? (
            <ul className="perfil-equipos">
              {dispositivos.map((d) => (
                <li key={d.deviceId}>
                  <Monitor size={15} />
                  <span><strong>{d.nombreEquipo || 'Equipo sin nombre'}</strong>{d.esEste && <span className="chip">este equipo</span>}</span>
                  <span className="ajuste-nota num">{fecha(d.ultimaConexion)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="ajuste-nota">Los equipos aparecen aquí después de su primera sincronización con la cuenta.</p>}
        </section>
      ) : <Acceso />}

      {nube?.configurada && (
        <section className="ajuste">
          <h4>Cuadernos en este equipo</h4>
          <p className="ajuste-nota">Apaga el respaldo de un cuaderno para que no salga de tu equipo (si ya estaba en la nube, se quita de ahí).</p>
          {lista.length ? (
            <ul className="perfil-cuadernos">
              {lista.map((r) => (
                <li key={r.id}>
                  <span className={`k-av mono ${colorDeId(r.id)}`} aria-hidden="true">{claveCuaderno(r).slice(0, 3)}</span>
                  <span className="pc-texto"><strong>{r.titulo}</strong><span className="ajuste-nota">{r.resumenFuentes}</span></span>
                  <label className="interruptor" title={r.respaldarEnNube ? 'Se respalda en la nube' : 'Solo en este equipo'}>
                    <input type="checkbox" role="switch" checked={r.respaldarEnNube} onChange={(e) => alternarRespaldo(r.id, e.target.checked)}
                      aria-label={`Respaldar «${r.titulo}» en la nube`} />
                    <span aria-hidden="true" />
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="ajuste-nota">Todavía no hay cuadernos.</p>}
        </section>
      )}

      {nube?.configurada && sesion && (
        <section className="ajuste">
          <h4>En tu cuenta, de otros equipos</h4>
          {remotos === null ? <p className="ajuste-nota">Buscando en la nube…</p>
            : errorRemotos ? <p className="perfil-aviso error"><TriangleAlert size={15} />{errorRemotos}</p>
              : remotos.length ? (
                <ul className="perfil-cuadernos">
                  {remotos.map((r) => (
                    <li key={r.id}>
                      <Tile color={colorDeId(r.id)}><CloudDownload size={15} /></Tile>
                      <span className="pc-texto">
                        <strong>{r.titulo}</strong>
                        <span className="ajuste-nota">{r.claveMateria ?? ''}{r.claveMateria ? ' · ' : ''}{r.nombreEquipo ?? 'otro equipo'} · {fecha(r.actualizadoEn)}
                          {r.flashcards || r.preguntas ? ` · ${r.flashcards} flashcards, ${r.preguntas} preguntas` : ''}{r.existeLocal ? ' · más nuevo que el de aquí' : ''}</span>
                      </span>
                      {confirmar?.id === r.id ? (
                        <span className="pc-confirmar">
                          <button className="btn warn" onClick={() => restaurar(r)}>Reemplazar el de aquí</button>
                          <button className="btn ghost" onClick={() => setConfirmar(null)}>Cancelar</button>
                        </span>
                      ) : (
                        <button className="btn" disabled={restaurando !== null} onClick={() => (r.existeLocal ? setConfirmar(r) : restaurar(r))}>
                          {restaurando === r.id ? <RefreshCw size={15} className="girando" /> : <CloudDownload size={15} />}
                          {r.existeLocal ? 'Restaurar en este equipo' : 'Descargar'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <p className="ajuste-nota">No hay cuadernos de otros equipos pendientes: todo lo de tu cuenta ya está aquí.</p>}
        </section>
      )}
    </Dialogo>
  )
}
