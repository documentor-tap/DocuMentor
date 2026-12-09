/**
 * Eventos de estudio para Doku (v2.3). Los módulos avisan lo que pasó y Doku decide cómo reaccionar;
 * así ninguna vista depende de la mascota (si está oculta, el aviso simplemente no tiene oyente).
 */
export type EventoDoku =
  | 'acierto'      // flashcard «Bien/Fácil» o pregunta de examen correcta
  | 'fallo'        // flashcard «Difícil» o pregunta incorrecta (reinicia la racha)
  | 'listo'        // el Asistente respondió o terminó una generación
  | 'error'        // algo falló (se mostró un aviso de error)
  | 'base'         // se restauró el diseño original: Doku vuelve a su lugar inicial (esquina del Kárdex)

const NOMBRE = 'documentor:doku'

export function avisarDoku(evento: EventoDoku): void {
  window.dispatchEvent(new CustomEvent<EventoDoku>(NOMBRE, { detail: evento }))
}

export function escucharDoku(cb: (evento: EventoDoku) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<EventoDoku>).detail)
  window.addEventListener(NOMBRE, h)
  return () => window.removeEventListener(NOMBRE, h)
}
