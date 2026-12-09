/**
 * «Agregar fuentes» (v2.1): un solo lugar para sumar material al cuaderno.
 * - Arrastrar archivos desde el Explorador de Windows (ruta real vía webUtils en el preload).
 * - Elegir con el diálogo nativo (showOpenDialog).
 * - Pegar texto.
 * - Destino: fuente principal (.txt, .md, .pdf) o PDF de contexto (máx. 5, 10 MB c/u, 20 MB en total).
 * Cada archivo se valida (extensión y tamaño real) en el proceso principal antes de leerlo.
 * v2.2: si un PDF tiene varias páginas se muestra cuántas son y se puede elegir «desde X hasta Y»
 * antes de usarlo; también se puede importar un cuaderno completo (.documentor.json).
 */
import { useEffect, useState } from 'react'
import { ClipboardPaste, FileJson, FileText, FileType2, FolderOpen, TextQuote, TriangleAlert, Upload } from 'lucide-react'
import { toast } from 'sonner'
import type { DestinoFuente, InfoContexto, RangoPaginas, ReferenciaContexto } from '@shared/tipos'
import { contarPalabras, formatearTamano, MAXIMO_BYTES_TOTAL, MAXIMO_CONTEXTOS } from '@shared/material'
import type { RevisionArchivo } from '@shared/validacion'
import { avisarError, useApp, valor } from '../store'
import { CamposRango, cargarDocumento, leerRango } from './Fuentes'
import { Dialogo } from './ui'

const api = window.documentor

async function asegurarCuaderno(titulo: string): Promise<boolean> {
  const s = useApp.getState()
  if (s.cuaderno) return true
  return !!(await s.nuevoCuaderno(titulo))
}

/** Suma PDF de contexto al cuaderno abierto respetando los límites (5 archivos, 20 MB). */
export async function agregarContextos(nuevos: InfoContexto[]): Promise<number> {
  const s = useApp.getState()
  const c = s.cuaderno
  if (!c || !nuevos.length) return 0
  const aceptados: ReferenciaContexto[] = []
  let bytes = c.contextos.reduce((t, x) => t + x.tamanoBytes, 0)
  for (const n of nuevos) {
    if (c.contextos.length + aceptados.length >= MAXIMO_CONTEXTOS) { toast.warning(`Máximo ${MAXIMO_CONTEXTOS} PDF de contexto`, { description: `«${n.nombre}» no se agregó.` }); continue }
    if (c.contextos.some((a) => a.ruta === n.ruta) || aceptados.some((a) => a.ruta === n.ruta)) continue
    if (bytes + n.tamanoBytes > MAXIMO_BYTES_TOTAL) { toast.warning('Se superan los 20 MB en total', { description: `«${n.nombre}» no se agregó.` }); continue }
    bytes += n.tamanoBytes
    aceptados.push({ nombre: n.nombre, ruta: n.ruta, tamanoBytes: n.tamanoBytes, modificadoEn: n.modificadoEn, ...(n.paginas ? { paginas: n.paginas } : {}) })
  }
  if (!aceptados.length) return 0
  s.modificar((x) => ({ ...x, contextos: [...x.contextos, ...aceptados] }), true)
  await s.refrescarContextos()
  s.calcularCapacidad()
  return aceptados.length
}

type Pestana = 'archivo' | 'texto'

/** PDF elegido que espera su rango de páginas. */
interface PdfPendiente { ruta: string; nombre: string; total: number; desde: string; hasta: string; info?: InfoContexto }
interface Pendiente { destino: DestinoFuente; pdfs: PdfPendiente[] }

export function ModalAgregarFuentes() {
  const destinoInicial = useApp((s) => s.agregarFuentes)
  const cuaderno = useApp((s) => s.cuaderno)
  const set = useApp((s) => s.set)
  const [destino, setDestino] = useState<DestinoFuente>('principal')
  const [pestana, setPestana] = useState<Pestana>('archivo')
  const [encima, setEncima] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [rechazos, setRechazos] = useState<RevisionArchivo[]>([])
  const [texto, setTexto] = useState('')
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const abierto = destinoInicial !== null
  const contextos = cuaderno?.contextos.length ?? 0
  const lleno = contextos >= MAXIMO_CONTEXTOS
  const palabras = contarPalabras(texto)

  useEffect(() => {
    if (!abierto) return
    setDestino(destinoInicial ?? 'principal')
    setPestana('archivo')
    setRechazos([])
    setEncima(false)
    setPendiente(null)
  }, [abierto, destinoInicial])

  const cerrar = () => { if (!ocupado) { set({ agregarFuentes: null }); setTexto(''); setPendiente(null) } }

  const leerPrincipal = async (ruta: string, rango: RangoPaginas | null) => {
    const doc = valor(await api.documentos.leerArrastrado(ruta, rango))
    if (!(await asegurarCuaderno(doc.nombre.replace(/\.[^.]+$/, '')))) return false
    await cargarDocumento(doc)
    return true
  }

  const usarPrincipal = async (rutaDada: string | null) => {
    const ruta = rutaDada ?? valor(await api.documentos.elegirArchivo())
    if (!ruta) return false
    if (/\.pdf$/i.test(ruta)) {
      const total = valor(await api.documentos.paginas(ruta))
      if (total > 1) {
        setPendiente({ destino: 'principal', pdfs: [{ ruta, nombre: ruta.split(/[\\/]/).pop() ?? ruta, total, desde: '', hasta: '' }] })
        return false
      }
    }
    return leerPrincipal(ruta, null)
  }

  const sumarContextos = async (infos: InfoContexto[]) => {
    if (!(await asegurarCuaderno(infos[0].nombre.replace(/\.[^.]+$/, '')))) return false
    const n = await agregarContextos(infos)
    if (n) toast.success(n === 1 ? 'PDF de contexto agregado' : `${n} PDF de contexto agregados`, { description: infos.slice(0, n).map((i) => i.nombre).join(', ') })
    return n > 0
  }

  const usarContextos = async (rutas: string[] | null) => {
    const infos = rutas
      ? await Promise.all(rutas.map(async (r) => valor(await api.documentos.contextoDesdeRuta(r))))
      : valor(await api.documentos.elegirContextos())
    if (!infos.length) return false
    if (infos.some((i) => (i.totalPaginas ?? 0) > 1)) {
      setPendiente({ destino: 'contexto', pdfs: infos.map((i) => ({ ruta: i.ruta, nombre: i.nombre, total: i.totalPaginas ?? 0, desde: '', hasta: '', info: i })) })
      return false
    }
    return sumarContextos(infos)
  }

  const rangos = pendiente?.pdfs.map((p) => (p.total > 1 ? leerRango(p.desde, p.hasta, p.total) : null)) ?? []
  const rangoInvalido = rangos.includes('invalido')
  const confirmarPaginas = () => {
    if (!pendiente || rangoInvalido) return
    const lista = pendiente.pdfs.map((p, i) => ({ ...p, rango: rangos[i] as RangoPaginas | null }))
    trabajar(async () => {
      const ok = pendiente.destino === 'principal'
        ? await leerPrincipal(lista[0].ruta, lista[0].rango)
        : await sumarContextos(lista.map((p) => (p.rango ? { ...p.info!, paginas: p.rango } : p.info!)))
      if (ok) setPendiente(null)
      return ok
    })
  }
  const cambiarRango = (i: number, desde: string, hasta: string) =>
    setPendiente((x) => (x ? { ...x, pdfs: x.pdfs.map((p, k) => (k === i ? { ...p, desde, hasta } : p)) } : x))

  const importar = async () => {
    set({ agregarFuentes: null })
    await useApp.getState().importarCuaderno()
  }

  const trabajar = async (tarea: () => Promise<boolean>) => {
    setOcupado(true)
    try {
      if (await tarea()) { set({ agregarFuentes: null }); setTexto('') }
    } catch (e) {
      avisarError(e, 'No se pudo agregar la fuente')
    } finally {
      setOcupado(false)
    }
  }

  const soltar = async (e: React.DragEvent) => {
    e.preventDefault()
    setEncima(false)
    const archivos = [...e.dataTransfer.files]
    if (!archivos.length) return
    const rutas = archivos.map((f) => api.documentos.rutaDeArchivo(f)).filter(Boolean)
    if (!rutas.length) { toast.warning('Solo se aceptan archivos del equipo', { description: 'Arrastra archivos desde el Explorador de Windows.' }); return }
    await trabajar(async () => {
      const revision = valor(await api.documentos.validar(rutas, destino, useApp.getState().cuaderno?.contextos ?? []))
      setRechazos(revision.filter((r) => !r.ok))
      const validas = revision.filter((r) => r.ok).map((r) => r.ruta)
      if (!validas.length) return false
      const listo = destino === 'principal' ? await usarPrincipal(validas[0]) : await usarContextos(validas)
      return listo && revision.every((r) => r.ok)   // si hubo rechazos, el modal queda abierto para verlos
    })
  }

  const usarTexto = () => trabajar(async () => {
    const limpio = texto.replace(/\r\n?/g, '\n').trim()
    if (!(await asegurarCuaderno('Cuaderno nuevo'))) return false
    await cargarDocumento({ nombre: 'Texto pegado.txt', ruta: null, texto: limpio })
    return true
  })

  const reemplaza = destino === 'principal' && cuaderno?.documento

  return (
    <Dialogo abierto={abierto} titulo="Agregar fuentes" onCerrar={cerrar} ancho={640}
      pie={pestana === 'texto' && destino === 'principal' ? <>
        <span className="dialogo-nota num">{palabras} palabras</span>
        <button className="btn ghost" onClick={cerrar}>Cancelar</button>
        <button className="btn primary" disabled={palabras < 5 || ocupado} onClick={usarTexto}><TextQuote size={15} />Usar este texto</button>
      </> : undefined}>
      <div className="af-destino" role="radiogroup" aria-label="¿Cómo se usará?">
        <button role="radio" aria-checked={destino === 'principal'} className="af-opcion" onClick={() => { setDestino('principal'); setRechazos([]) }}>
          <FileText size={18} />
          <span><strong>Fuente principal</strong><small>.txt, .md o .pdf · hasta 50 MB · una por cuaderno</small></span>
        </button>
        <button role="radio" aria-checked={destino === 'contexto'} className="af-opcion" disabled={lleno}
          onClick={() => { setDestino('contexto'); setPestana('archivo'); setRechazos([]) }}>
          <FileType2 size={18} />
          <span><strong>PDF de contexto</strong><small>{contextos} de {MAXIMO_CONTEXTOS} · 10 MB c/u · 20 MB en total</small></span>
        </button>
      </div>

      <div className="as-tabs af-tabs" role="tablist" aria-label="Origen">
        <button role="tab" aria-selected={pestana === 'archivo'} onClick={() => setPestana('archivo')}><Upload size={14} />Archivo</button>
        <button role="tab" aria-selected={pestana === 'texto'} disabled={destino === 'contexto'} onClick={() => setPestana('texto')}
          title={destino === 'contexto' ? 'El contexto solo acepta PDF' : undefined}><ClipboardPaste size={14} />Pegar texto</button>
      </div>

      {reemplaza && (
        <p className="af-aviso"><TriangleAlert size={15} />Reemplazará la fuente principal actual, «{cuaderno!.documento!.nombre}».</p>
      )}

      {pendiente ? (
        <div className="af-paginas" role="group" aria-label="Páginas a usar">
          <p className="af-paginas-intro">Elige qué páginas usar. Déjalo vacío para usar el PDF completo; a la IA solo se le envía ese rango.</p>
          <ul>
            {pendiente.pdfs.map((p, i) => (
              <li key={p.ruta}>
                <FileType2 size={16} aria-hidden />
                <span className="af-paginas-nombre"><strong>{p.nombre}</strong><small className="num">{p.total ? `${p.total} ${p.total === 1 ? 'página' : 'páginas'}` : 'sin texto legible'}</small></span>
                {p.total > 1 && <CamposRango id={`af-${i}`} total={p.total} desde={p.desde} hasta={p.hasta} onCambio={(d, h) => cambiarRango(i, d, h)} />}
              </li>
            ))}
          </ul>
          {rangoInvalido && <p className="rango-error" role="alert">Revisa los rangos: «desde» debe ser 1 o más y no mayor que «hasta».</p>}
          <div className="af-paginas-acciones">
            <button className="btn ghost" disabled={ocupado} onClick={() => setPendiente(null)}>Atrás</button>
            <button className="btn primary" disabled={ocupado || rangoInvalido} onClick={confirmarPaginas}>
              {ocupado ? 'Leyendo…' : pendiente.destino === 'principal' ? 'Usar como fuente principal' : 'Agregar como contexto'}
            </button>
          </div>
        </div>
      ) : pestana === 'archivo' ? (
        <div className={`drop af-drop ${encima ? 'over' : ''}`} aria-busy={ocupado}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setEncima(true) } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setEncima(false) }}
          onDrop={soltar}>
          <span className="up"><Upload size={19} /></span>
          <strong>{ocupado ? 'Leyendo…' : destino === 'principal' ? 'Suelta aquí un .txt, .md o .pdf' : 'Suelta aquí tus PDF de contexto'}</strong>
          <span className="sub">{destino === 'principal'
            ? 'Desde el Explorador de Windows. El texto se extrae en tu equipo.'
            : `Puedes soltar varios a la vez (quedan ${MAXIMO_CONTEXTOS - contextos}). La IA en línea los lee completos o solo el rango que elijas.`}</span>
          <div className="acts">
            <button className="btn primary" disabled={ocupado || (destino === 'contexto' && lleno)}
              onClick={() => trabajar(() => (destino === 'principal' ? usarPrincipal(null) : usarContextos(null)))}>
              <FolderOpen size={15} />Elegir en el equipo…
            </button>
          </div>
        </div>
      ) : (
        <textarea className="doc-editor alto" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
          placeholder="Pega aquí tus apuntes, un artículo o el temario…" aria-label="Texto a usar como fuente" />
      )}

      {!pendiente && (
        <p className="af-importar">
          <FileJson size={15} aria-hidden />¿Tienes un cuaderno exportado de DocuMentor?
          <button className="btn enlace" onClick={importar} disabled={ocupado}>Importar cuaderno desde archivo</button>
        </p>
      )}

      {rechazos.length > 0 && (
        <ul className="af-rechazos" role="alert">
          {rechazos.map((r) => <li key={r.nombre}><TriangleAlert size={14} /><span><strong>{r.nombre}</strong> · {r.motivo}</span></li>)}
        </ul>
      )}
      {destino === 'contexto' && cuaderno && cuaderno.contextos.length > 0 && (
        <p className="ajuste-nota num">En este cuaderno: {formatearTamano(cuaderno.contextos.reduce((t, x) => t + x.tamanoBytes, 0))} de 20 MB.</p>
      )}
    </Dialogo>
  )
}
