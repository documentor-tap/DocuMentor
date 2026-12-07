import { FileDown, Globe, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { avisarError, useApp, valor } from '../store'
import { BotonGenerarVisual, Esqueleto, Vacio } from './Estudio'
import { COLORES_CUADERNO } from './ui'

export function VistaInfografia() {
  const info = useApp((s) => s.cuaderno!.infografia)
  const titulo = useApp((s) => s.cuaderno!.titulo)
  const generando = useApp((s) => s.generando?.tipo === 'infografia')

  if (generando) return <Esqueleto />
  if (!info) {
    return <Vacio tipo="infografia" texto="Datos clave, secciones y una síntesis en una sola página, lista para exportar en HTML o PDF."
      accion={<BotonGenerarVisual tipo="infografia" />} />
  }

  const exportar = async (formato: 'html' | 'pdf') => {
    try {
      const ruta = valor(await window.documentor.exportar.infografia(info, titulo, formato))
      if (ruta) toast.success(`Infografía exportada en ${formato.toUpperCase()}`, { description: ruta })
    } catch (e) {
      avisarError(e, 'No se pudo exportar la infografía')
    }
  }

  return (
    <div className="info">
      <div className="mapa-barra">
        <span className="mapa-ayuda">Infografía del cuaderno</span>
        <span className="spacer" />
        <button className="btn" onClick={() => exportar('html')}><Globe size={15} />HTML</button>
        <button className="btn" onClick={() => exportar('pdf')}><FileDown size={15} />PDF</button>
        <BotonGenerarVisual tipo="infografia" />
      </div>
      <article className="info-hoja">
        <header className="info-cab">
          <h3>{info.titulo}</h3>
          {info.subtitulo && <p>{info.subtitulo}</p>}
        </header>
        {info.datosClave.length > 0 && (
          <div className="info-datos">
            {info.datosClave.map((d, i) => (
              <div key={i} className={`info-dato ${COLORES_CUADERNO[i % COLORES_CUADERNO.length]}`}>
                <b className="num">{d.valor}</b><span>{d.etiqueta}</span>
              </div>
            ))}
          </div>
        )}
        <div className="info-secciones">
          {info.secciones.map((s, i) => (
            <section key={i} className={`info-seccion ${COLORES_CUADERNO[(i + 2) % COLORES_CUADERNO.length]}`}>
              <h4>{s.titulo}</h4>
              <ul>{s.puntos.map((p, j) => <li key={j}>{p}</li>)}</ul>
            </section>
          ))}
        </div>
        {info.conclusion && (
          <footer className="info-conclusion"><Sparkles size={16} /><p><b>En síntesis:</b> {info.conclusion}</p></footer>
        )}
      </article>
    </div>
  )
}
