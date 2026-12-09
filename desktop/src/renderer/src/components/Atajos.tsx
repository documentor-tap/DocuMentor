/**
 * v2.3 · Configuración → Atajos: todos los comandos de teclado y ratón de la app, agrupados por sección.
 * La lista es la única fuente de verdad que ve el usuario; si se agrega un atajo en el código, se agrega aquí.
 */
import { useMemo, useState } from 'react'
import {
  BookOpen, Bot, Brain, Command, FileQuestion, Keyboard, Layers, LayoutPanelLeft, Network, PawPrint, Search, Settings, Type, type LucideIcon
} from 'lucide-react'
import { Tile, type Color } from './ui'

/** Una combinación: cada tecla es un <kbd>; «o» separa alternativas (p. ej. ['1–4', 'o', 'A–D']). */
interface Atajo { teclas: string[]; accion: string }
interface Grupo { titulo: string; donde: string; Icono: LucideIcon; color: Color; atajos: Atajo[] }

export const GRUPOS_ATAJOS: Grupo[] = [
  {
    titulo: 'En toda la app', donde: 'Funcionan en cualquier pantalla', Icono: Command, color: 'c-violet', atajos: [
      { teclas: ['Ctrl', 'K'], accion: 'Buscar o ejecutar un comando (abre el buscador)' },
      { teclas: ['Ctrl', 'N'], accion: 'Crear un cuaderno nuevo' },
      { teclas: ['Ctrl', 'O'], accion: 'Abrir un documento (.txt, .md o .pdf)' },
      { teclas: ['Ctrl', ','], accion: 'Abrir la configuración' },
      { teclas: ['Ctrl', '/'], accion: 'Ver esta lista de atajos' },
      { teclas: ['Esc'], accion: 'Cerrar la ventana o el aviso que esté abierto' }
    ]
  },
  {
    titulo: 'Paneles y diseño', donde: 'Kárdex, Fuentes, Estudio y Asistente', Icono: LayoutPanelLeft, color: 'c-blue', atajos: [
      { teclas: ['Ctrl', 'B'], accion: 'Mostrar u ocultar el Kárdex (tus cuadernos)' },
      { teclas: ['Ctrl', 'Mayús', 'F'], accion: 'Mostrar u ocultar Fuentes' },
      { teclas: ['Ctrl', 'J'], accion: 'Mostrar u ocultar el Asistente' },
      { teclas: ['Arrastrar ⠿'], accion: 'Mover un panel a un lado, arriba o abajo de otro (la vista previa muestra cómo quedará)' },
      { teclas: ['⠿', '←', '→'], accion: 'Con el asa enfocada: pasar el panel a la columna vecina' },
      { teclas: ['⠿', '↑', '↓'], accion: 'Con el asa enfocada: apilar el panel arriba o abajo' },
      { teclas: ['Arrastrar el espacio entre paneles'], accion: 'Cambiar el ancho o el alto de los paneles (tienen un tamaño mínimo)' },
      { teclas: ['Divisor', '← → ↑ ↓'], accion: 'Con el divisor enfocado: ajustar el tamaño; con Mayús, en pasos grandes' },
      { teclas: ['Doble clic', 'o', 'Enter'], accion: 'Sobre un divisor: regresar ese tamaño al normal' }
    ]
  },
  {
    titulo: 'Tamaño del texto', donde: 'Toda la app o un solo panel', Icono: Type, color: 'c-teal', atajos: [
      { teclas: ['Ctrl', '+'], accion: 'Agrandar el texto de toda la app' },
      { teclas: ['Ctrl', '−'], accion: 'Achicar el texto de toda la app' },
      { teclas: ['Ctrl', '0'], accion: 'Regresar el texto de toda la app a 100 %' },
      { teclas: ['A−', 'A+'], accion: 'En Estudio o en Fuentes: cambiar la letra solo de ese panel (clic en el % la regresa a 100 %)' }
    ]
  },
  {
    titulo: 'Kárdex', donde: 'Lista de cuadernos', Icono: BookOpen, color: 'c-amber', atajos: [
      { teclas: ['F2', 'o', 'Doble clic'], accion: 'Cambiar el nombre del cuaderno' },
      { teclas: ['Enter'], accion: 'Guardar el nombre nuevo' },
      { teclas: ['Esc'], accion: 'Cancelar el cambio de nombre' },
      { teclas: ['Supr'], accion: 'Eliminar el cuaderno (pide confirmación)' }
    ]
  },
  {
    titulo: 'Flashcards', donde: 'Estudio → Flashcards', Icono: Layers, color: 'c-pink', atajos: [
      { teclas: ['Espacio', 'o', 'Enter'], accion: 'Voltear la tarjeta' },
      { teclas: ['←', '→'], accion: 'Tarjeta anterior o siguiente' },
      { teclas: ['1', '2', '3'], accion: 'Calificar: Difícil, Bien o Fácil' },
      { teclas: ['E'], accion: 'Editar la tarjeta' },
      { teclas: ['Ctrl', 'Enter'], accion: 'Guardar la tarjeta editada' }
    ]
  },
  {
    titulo: 'Examen', donde: 'Estudio → Examen', Icono: FileQuestion, color: 'c-blue', atajos: [
      { teclas: ['1–4', 'o', 'A–D'], accion: 'Elegir una opción' },
      { teclas: ['V', 'F'], accion: 'Responder verdadero o falso' },
      { teclas: ['Enter'], accion: 'Confirmar la respuesta; otra vez, pasar a la siguiente pregunta' },
      { teclas: ['Ctrl', 'Enter'], accion: 'Calificar una respuesta abierta' }
    ]
  },
  {
    titulo: 'Mapa mental', donde: 'Estudio → Mapa mental', Icono: Network, color: 'c-teal', atajos: [
      { teclas: ['Rueda del ratón'], accion: 'Acercar o alejar donde está el cursor' },
      { teclas: ['Arrastrar'], accion: 'Mover el mapa' }
    ]
  },
  {
    titulo: 'Asistente', donde: 'Panel Asistente → Preguntar', Icono: Bot, color: 'c-violet', atajos: [
      { teclas: ['Enter'], accion: 'Enviar la pregunta' },
      { teclas: ['Mayús', 'Enter'], accion: 'Escribir en una línea nueva' }
    ]
  },
  {
    titulo: 'Buscador de comandos', donde: 'Se abre con Ctrl K', Icono: Search, color: 'c-amber', atajos: [
      { teclas: ['↑', '↓'], accion: 'Elegir un comando o cuaderno' },
      { teclas: ['Enter'], accion: 'Ejecutarlo' },
      { teclas: ['Esc'], accion: 'Cerrar el buscador' }
    ]
  },
  {
    titulo: 'Configuración y tutorial', donde: 'Ventanas de ayuda y ajustes', Icono: Settings, color: 'c-pink', atajos: [
      { teclas: ['↑', '↓'], accion: 'En Configuración: cambiar de pestaña (Inicio y Fin van a la primera y la última)' },
      { teclas: ['←', '→'], accion: 'En el tutorial: paso anterior o siguiente' },
      { teclas: ['Esc'], accion: 'Cerrar el tutorial o la configuración' }
    ]
  },
  {
    titulo: 'Doku, la mascota', donde: 'Flota sobre la app', Icono: PawPrint, color: 'c-violet', atajos: [
      { teclas: ['Arrastrar'], accion: 'Moverlo a donde quieras (recuerda el lugar)' },
      { teclas: ['Clic'], accion: 'Tocarlo: se aplasta y se alegra' },
      { teclas: ['Doble clic'], accion: 'Saltar a la esquina del siguiente panel' },
      { teclas: ['← → ↑ ↓'], accion: 'Con Doku enfocado: moverlo; con Mayús, más rápido' }
    ]
  }
]

const SEPARADORES = new Set(['o'])

function Teclas({ teclas }: { teclas: string[] }) {
  return (
    <span className="atajo-teclas">
      {teclas.map((t, i) => SEPARADORES.has(t)
        ? <span key={i} className="atajo-o">o</span>
        : <kbd key={i}>{t}</kbd>)}
    </span>
  )
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function SeccionAtajos() {
  const [filtro, setFiltro] = useState('')
  const grupos = useMemo(() => {
    const q = normalizar(filtro.trim())
    if (!q) return GRUPOS_ATAJOS
    return GRUPOS_ATAJOS
      .map((g) => ({ ...g, atajos: normalizar(g.titulo).includes(q) ? g.atajos : g.atajos.filter((a) => normalizar(`${a.accion} ${a.teclas.join(' ')}`).includes(q)) }))
      .filter((g) => g.atajos.length)
  }, [filtro])

  return (
    <>
      <section className="ajuste">
        <h3><Tile color="c-violet"><Keyboard size={15} /></Tile>Atajos de teclado <small>todos los comandos de la app</small></h3>
        <p className="ajuste-nota">
          Para trabajar más rápido sin el ratón. Las teclas que dicen <kbd>⠿</kbd> o <kbd>Divisor</kbd> funcionan después de enfocar
          esa parte (con clic o con <kbd>Tab</kbd>). Abre esta lista cuando quieras con <kbd>Ctrl</kbd> <kbd>/</kbd>.
        </p>
        <label className="atajos-buscar">
          <Search size={14} aria-hidden="true" />
          <input type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar un atajo (p. ej. «examen» o «Ctrl»)"
            aria-label="Buscar un atajo" />
        </label>
      </section>
      {grupos.map((g) => (
        <section key={g.titulo} className="ajuste atajos-grupo" aria-label={g.titulo}>
          <h3><Tile color={g.color}><g.Icono size={15} /></Tile>{g.titulo} <small>{g.donde}</small></h3>
          <dl className="atajos-lista">
            {g.atajos.map((a) => (
              <div key={a.accion} className="atajo">
                <dt><Teclas teclas={a.teclas} /></dt>
                <dd>{a.accion}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {!grupos.length && <p className="ajuste-nota atajos-vacio"><Brain size={14} aria-hidden="true" /> No hay atajos con «{filtro}».</p>}
    </>
  )
}
