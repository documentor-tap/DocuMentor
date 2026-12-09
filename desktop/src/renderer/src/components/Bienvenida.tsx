import { useState } from 'react'
import { ClipboardPaste, Cpu, KeyRound, Layers, ListChecks, Upload, GraduationCap, Keyboard } from 'lucide-react'
import { avisarError, useApp, valor } from '../store'
import { cargarDocumento, DialogoPegar } from './Fuentes'
import { Tile } from './ui'

export function Bienvenida() {
  const ia = useApp((s) => s.ia)
  const [pegar, setPegar] = useState(false)
  const [encima, setEncima] = useState(false)

  const soltar = async (e: React.DragEvent) => {
    e.preventDefault()
    setEncima(false)
    const archivo = e.dataTransfer.files[0]
    if (!archivo) return
    try {
      const doc = valor(await window.documentor.documentos.leerArrastrado(window.documentor.documentos.rutaDeArchivo(archivo)))
      await useApp.getState().nuevoCuaderno(doc.nombre.replace(/\.[^.]+$/, ''))
      await cargarDocumento(doc)
    } catch (err) {
      avisarError(err, 'No se pudo leer el archivo')
    }
  }

  return (
    <section className="welcome" aria-label="Bienvenida">
      <div className="w-inner">
        <h1>Empieza tu <em>primer cuaderno</em></h1>
        <p className="lead">Carga tus apuntes y DocuMentor arma flashcards, un examen con calificación, un mapa mental y una infografía. Todo se guarda en tu equipo.</p>
        <div className={`drop ${encima ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setEncima(true) }}
          onDragLeave={() => setEncima(false)} onDrop={soltar}>
          <span className="up"><Upload size={19} /></span>
          <strong>Suelta aquí un .txt, .md o PDF</strong>
          <span className="sub">Hasta 50 MB. Después puedes sumar 5 PDF de contexto.</span>
          <div className="acts">
            <button className="btn primary lg" onClick={() => useApp.getState().abrirAgregarFuentes('principal')}>Agregar fuentes</button>
            <button className="btn lg" onClick={() => setPegar(true)}><ClipboardPaste size={15} />Pegar texto</button>
          </div>
        </div>
        <dl className="how">
          <div><dt><Tile color="c-teal"><Upload size={15} /></Tile>Cargar</dt><dd>Un documento por cuaderno; los PDF de contexto amplían lo que la IA puede leer.</dd></div>
          <div><dt><Tile color="c-amber"><Layers size={15} /></Tile>Generar</dt><dd>1 elemento por cada 20 palabras, hasta 25. Puedes generar desde una selección.</dd></div>
          <div><dt><Tile color="c-violet"><ListChecks size={15} /></Tile>Estudiar</dt><dd>Repasa con flashcards y sube la calificación del cuaderno con cada examen.</dd></div>
        </dl>
        {!ia?.conClave && (
          <div className="engine">
            <Cpu size={16} />
            <span><b>Sin API key</b> se usa el simulador local, sin Internet.</span>
            <button className="btn ghost" onClick={() => useApp.getState().abrirConfig('ia')}><KeyRound size={15} />Configurar OpenRouter</button>
          </div>
        )}
        <div className="w-ayuda">
          <span>¿Primera vez?</span>
          <button className="btn ghost" onClick={() => useApp.getState().set({ tutorialAbierto: true })}><GraduationCap size={15} />Ver el tutorial (1 min)</button>
          <button className="btn ghost" onClick={() => useApp.getState().abrirConfig('atajos')}><Keyboard size={15} />Atajos de teclado</button>
        </div>
      </div>
      <DialogoPegar abierto={pegar} onCerrar={() => setPegar(false)} />
    </section>
  )
}
