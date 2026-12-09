/**
 * Tutorial interactivo (v2.1, ampliado en la v2.3): recorrido con «spotlight» sobre la interfaz real.
 * Cada paso ilumina un elemento marcado con data-tour; si ese elemento no está en pantalla (p. ej. aún no
 * hay cuaderno), el paso se muestra centrado. Se abre solo la primera vez que se usa la v2.1 en el equipo
 * y después desde el botón «Tutorial» de la barra de título o desde la paleta (Ctrl K).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, GraduationCap, X } from 'lucide-react'
import { useApp } from '../store'

interface Paso {
  /** Elemento a iluminar (data-tour); vacío = tarjeta centrada (introducción y cierre). */
  ancla: string
  titulo: string
  texto: string
  /** Pasos numerados que se muestran como lista debajo del texto. */
  lista?: string[]
  /** Párrafo después de la lista. */
  despues?: string
  /** Ancho de la tarjeta (px a tamaño de texto normal); por omisión 380. */
  ancho?: number
  /** Qué decir si el elemento no está en pantalla (por omisión: aparece al abrir un cuaderno). */
  sinAncla?: string
  /** Prepara la interfaz antes de mostrar el paso (abrir el kárdex, el asistente…). */
  preparar?: () => void
}

/**
 * v2.3 · Recorrido para quien abre DocuMentor por primera vez: primero el flujo completo (cuaderno → fuentes →
 * material → estudiar), después cada parte de la pantalla y al final dónde están la ayuda, los atajos y Doku.
 */
const PASOS: Paso[] = [
  {
    ancla: '', titulo: 'Bienvenido a DocuMentor',
    texto: 'Convierte tus apuntes en material de estudio en tres pasos:',
    lista: [
      'Crea un cuaderno para tu tema.',
      'Agrégale tus apuntes: un archivo .txt, .md o PDF, o texto pegado.',
      'Genera flashcards, un examen, un mapa mental o una infografía, y estudia.'
    ],
    despues: 'Todo se guarda solo en tu equipo. Este recorrido toma un minuto: avanza con «Siguiente» o con las flechas ← →.',
    ancho: 480
  },
  {
    ancla: 'kardex', titulo: 'Kárdex: tus cuadernos',
    texto: 'Cada tema va en su propio cuaderno. Aquí los ves todos con la calificación de tu último examen, los buscas y los abres. Crea uno con «Nuevo cuaderno» o Ctrl N; F2 le cambia el nombre. Ctrl B oculta o muestra esta lista.',
    preparar: () => useApp.getState().alternarKardex(true)
  },
  {
    ancla: 'agregar-fuentes', titulo: 'Agregar fuentes',
    texto: 'Las fuentes son tus apuntes. Arrastra archivos .txt, .md o PDF a la ventana, elígelos en tu equipo o pega texto. Al agregar decides si es la fuente principal o uno de hasta 5 PDF de contexto que la IA también lee.'
  },
  {
    ancla: 'fuentes', titulo: 'Fuentes: lee tu documento',
    texto: 'Aquí se muestra el texto de tu fuente principal y, abajo, los PDF de contexto. Con A− / A+ cambias la letra solo de este panel. Ctrl Mayús F lo oculta o lo muestra.'
  },
  {
    ancla: 'herramientas', titulo: 'Estudio: genera y practica',
    texto: 'Elige qué crear: Flashcards, Examen, Mapa mental o Infografía. Abajo eliges el estilo, la dificultad y cuántos elementos quieres (la barra indica cuántos caben según lo largo de tu texto) y pulsas «Generar». En las flashcards, Espacio voltea la tarjeta y 1, 2 o 3 la califican; el examen explica cada respuesta y te da una calificación sobre 100.'
  },
  {
    ancla: 'asistente', titulo: 'Asistente de estudio',
    texto: 'Resume tus fuentes, sugiere un título y responde preguntas sobre ellas diciendo de qué parte sacó la respuesta. Escribe tu pregunta y pulsa Enter. Ctrl J lo oculta o lo muestra.',
    preparar: () => { useApp.getState().alternarAsistente(true) }
  },
  {
    ancla: 'layout', titulo: 'Acomoda tu espacio',
    texto: 'Para acomodar los paneles (Kárdex, Fuentes, Estudio o Asistente), arrastra los seis puntitos ⠿ que están junto a su título y suéltalos a un lado, arriba o abajo de otro panel: verás marcado dónde caerá y una vista previa de cómo quedará. Con el teclado: selecciona esos puntitos con Tab; las flechas ← → lo cambian de columna y ↑ ↓ lo apilan. Para cambiar su tamaño, arrastra el espacio entre dos paneles. «Restaurar diseño original» los regresa a su lugar y tamaño.'
  },
  {
    ancla: 'estado', titulo: 'La IA y el estado de la app',
    texto: 'Sin configurar nada, DocuMentor genera con un simulador local que funciona sin Internet. Para usar IA real (con modelos gratuitos), agrega tu API key de OpenRouter en Configuración → Inteligencia artificial. Este botón con un punto de color te avisa si la IA, el guardado y la nube funcionan bien; haz clic para ver el detalle.'
  },
  {
    ancla: 'progreso', titulo: 'Mi Progreso',
    texto: 'Revisa tu racha de días de estudio, tus promedios de examen y cuántas tarjetas ya dominas en cada cuaderno.'
  },
  {
    ancla: 'buscar', titulo: 'Buscador y atajos',
    texto: 'Ctrl K abre el buscador: escribe el nombre de un cuaderno o de una acción («generar examen», «tema»…) y pulsa Enter. Ctrl / muestra la lista de todos los atajos de teclado.'
  },
  {
    ancla: 'config', titulo: 'Configuración',
    texto: 'Con este botón o Ctrl , ajustas todo por partes: Diseño (apariencia, tamaño del texto, densidad y Doku), Inteligencia artificial, Nube, Almacenamiento, Privacidad y Atajos de teclado. Ctrl + y Ctrl − cambian el tamaño del texto de toda la app.'
  },
  {
    ancla: 'perfil', titulo: 'Perfil y nube',
    texto: 'Opcional: crea una cuenta para ver tus cuadernos en todos tus equipos y elige cuáles se respaldan. Sin cuenta, todo sigue funcionando en este equipo.'
  },
  {
    ancla: 'doku', titulo: 'Doku, tu compañero',
    texto: 'Doku reacciona mientras estudias: se alegra con tus aciertos, se pone triste si fallas y piensa mientras la IA trabaja. Arrástralo a donde quieras o dale doble clic para pasarlo a otro panel. Puedes cambiar su tamaño u ocultarlo en Configuración → Diseño. ¡Listo! Vuelve a ver esta guía cuando quieras con el botón del birrete (arriba) o con Ctrl K → «Tutorial».',
    sinAncla: 'Doku está oculto: actívalo en Configuración → Diseño. Vuelve a ver esta guía con el botón del birrete (arriba) o con Ctrl K → «Tutorial».'
  }
]

const MARGEN = 8

function rectDe(ancla: string): DOMRect | null {
  if (!ancla) return null
  const el = document.querySelector<HTMLElement>(`[data-tour="${ancla}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? r : null
}

export function TutorialInteractivo() {
  const abierto = useApp((s) => s.tutorialAbierto)
  const cerrarTutorial = useApp((s) => s.cerrarTutorial)
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [altoTarjeta, setAltoTarjeta] = useState(220)
  const tarjeta = useRef<HTMLDivElement>(null)
  const siguienteRef = useRef<HTMLButtonElement>(null)
  const paso = PASOS[i]

  useEffect(() => { if (abierto) setI(0) }, [abierto])

  // Prepara la interfaz y mide el elemento; vuelve a medir si la ventana cambia de tamaño
  useLayoutEffect(() => {
    if (!abierto) return
    paso.preparar?.()
    let cuadro = requestAnimationFrame(() => {
      cuadro = requestAnimationFrame(() => setRect(rectDe(paso.ancla)))
    })
    const medir = () => setRect(rectDe(paso.ancla))
    window.addEventListener('resize', medir)
    const t = setTimeout(medir, 260)   // tras las transiciones de los paneles
    return () => { cancelAnimationFrame(cuadro); clearTimeout(t); window.removeEventListener('resize', medir) }
  }, [abierto, i, paso])

  useEffect(() => { if (abierto) siguienteRef.current?.focus() }, [abierto, i])

  useEffect(() => {
    if (!abierto) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarTutorial() }
      if (e.key === 'ArrowRight') { e.preventDefault(); setI((v) => Math.min(PASOS.length - 1, v + 1)) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); setI((v) => Math.max(0, v - 1)) }
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [abierto, cerrarTutorial])

  // Alto real de la tarjeta (para que nunca se salga por abajo); se mide después de dibujarla
  useLayoutEffect(() => {
    const h = tarjeta.current?.offsetHeight
    if (h && Math.abs(h - altoTarjeta) > 1) setAltoTarjeta(h)
  })

  if (!abierto) return null
  const ultimo = i === PASOS.length - 1

  // Posición de la tarjeta: debajo del elemento si cabe; si no, arriba o a un lado; centrada si no hay ancla.
  // El ancho crece con el tamaño del texto, pero nunca más que la ventana; la tarjeta siempre queda dentro de ella.
  const escala = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1
  const ancho = Math.round(Math.min((paso.ancho ?? 380) * Math.max(1, escala), window.innerWidth - 24))
  const alto = Math.min(altoTarjeta, window.innerHeight - 24)
  const dentro = (left: number, top: number): React.CSSProperties => ({
    left: Math.min(Math.max(12, left), window.innerWidth - ancho - 12),
    top: Math.min(Math.max(12, top), window.innerHeight - alto - 12)
  })
  let estilo = dentro((window.innerWidth - ancho) / 2, (window.innerHeight - alto) / 2)
  if (rect) {
    const izq = rect.left + rect.width / 2 - ancho / 2
    if (rect.bottom + MARGEN + alto + 16 < window.innerHeight) estilo = dentro(izq, rect.bottom + MARGEN + 10)
    else if (rect.top - MARGEN - alto - 16 > 0) estilo = dentro(izq, rect.top - MARGEN - alto - 10)
    else if (rect.right + ancho + 24 < window.innerWidth) estilo = dentro(rect.right + 16, rect.top)
    else estilo = dentro(rect.left - ancho - 16, rect.top)
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-titulo" aria-describedby="tour-texto">
      {rect ? (
        <div className="tour-foco" aria-hidden="true" style={{
          left: rect.left - MARGEN, top: rect.top - MARGEN, width: rect.width + MARGEN * 2, height: rect.height + MARGEN * 2
        }} />
      ) : <div className="tour-velo" aria-hidden="true" />}
      <div className="tour-tarjeta" ref={tarjeta} style={{ ...estilo, width: ancho, maxHeight: window.innerHeight - 24 }}>
        <header>
          <span className="tour-icono"><GraduationCap size={16} /></span>
          <span className="num tour-n">Paso {i + 1} de {PASOS.length}</span>
          <button className="iconbtn" onClick={cerrarTutorial} aria-label="Cerrar el tutorial"><X size={15} /></button>
        </header>
        <h2 id="tour-titulo">{paso.titulo}</h2>
        <div id="tour-texto" className="tour-texto">
          <p>{paso.texto}</p>
          {paso.lista && <ol className="tour-lista">{paso.lista.map((t) => <li key={t}>{t}</li>)}</ol>}
          {paso.despues && <p>{paso.despues}</p>}
        </div>
        {!rect && paso.ancla && <p className="ajuste-nota">{paso.sinAncla ?? 'Este elemento aparece cuando abres un cuaderno.'}</p>}
        <footer>
          <span className="tour-puntos" aria-hidden="true">{PASOS.map((_, k) => <i key={k} className={k === i ? 'activo' : ''} />)}</span>
          <span className="spacer" />
          {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}><ArrowLeft size={15} />Anterior</button>}
          <button className="btn primary" ref={siguienteRef} onClick={() => (ultimo ? cerrarTutorial() : setI(i + 1))}>
            {ultimo ? 'Terminar' : <>Siguiente<ArrowRight size={15} /></>}
          </button>
        </footer>
      </div>
    </div>
  )
}
