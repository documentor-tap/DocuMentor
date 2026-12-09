/**
 * Capas de Doku (v2.3). Cada capa es un PNG cuadrado con transparencia, alineado al píxel con los demás.
 * Los PNG del diseño van en src/renderer/src/assets/doku/ con estos nombres exactos; si falta alguno,
 * se usa un dibujo provisional (SVG) con la misma posición de ojos, para que la app funcione mientras tanto.
 */
export type CapaDoku =
  | 'base' | 'cuenca' | 'pupila' | 'contorno'
  | 'parpadeo' | 'feliz' | 'dormido'
  | 'efectoFeliz1' | 'efectoFeliz2' | 'efectoDormido'

export const ARCHIVOS: Record<CapaDoku, string> = {
  base: 'doku_base.png',
  cuenca: 'doku_cuenca_ojo.png',
  pupila: 'doku_pupila_ojo.png',
  contorno: 'doku_ojo_contorno_limite.png',
  parpadeo: 'doku_ojos_parpadeo.png',
  feliz: 'doku_feliz_ojo_boca.png',
  dormido: 'doku_dormido_ojos.png',
  efectoFeliz1: 'efecto_feliz_1.png',
  efectoFeliz2: 'efecto_feliz_2.png',
  efectoDormido: 'dormido_efecto.png'
}

// Vite incluye en el paquete solo los PNG que existan; con la carpeta vacía el objeto queda vacío.
const encontrados = import.meta.glob('../../assets/doku/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const svg = (cuerpo: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${cuerpo}</svg>`)}`

// Dibujo provisional: una hoja de papel con esquina doblada (azul marino, arena y beige de DocuMentor).
const TINTA = '#253754', PAPEL = '#F4EEE6', ARENA = '#D89C6C'
const CONTORNO_OJOS = 'M17 26a6 7 0 1 0 12 0a6 7 0 1 0-12 0ZM35 26a6 7 0 1 0 12 0a6 7 0 1 0-12 0Z'
const PROVISIONAL: Record<CapaDoku, string> = {
  base: svg(`<path d="M12 8h30l12 12v32a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V14a6 6 0 0 1 2-6Z" fill="${PAPEL}" stroke="${TINTA}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M42 8v8a4 4 0 0 0 4 4h8" fill="none" stroke="${TINTA}" stroke-width="2.4" stroke-linejoin="round"/>
    <ellipse cx="16" cy="39" rx="4" ry="2.4" fill="${ARENA}" opacity=".55"/><ellipse cx="48" cy="39" rx="4" ry="2.4" fill="${ARENA}" opacity=".55"/>
    <path d="M28 40q4 3 8 0" fill="none" stroke="${TINTA}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M18 48h28M18 52h18" stroke="${TINTA}" stroke-width="1.6" stroke-linecap="round" opacity=".25"/>`),
  cuenca: svg(`<path d="${CONTORNO_OJOS}" fill="#fff"/>`),
  pupila: svg(`<circle cx="23" cy="27" r="3.4" fill="${TINTA}"/><circle cx="41" cy="27" r="3.4" fill="${TINTA}"/>
    <circle cx="24.2" cy="25.6" r="1.1" fill="#fff"/><circle cx="42.2" cy="25.6" r="1.1" fill="#fff"/>`),
  // Marco: papel alrededor de las cuencas (agujeros) que tapa la pupila si se sale, más el borde del ojo.
  contorno: svg(`<path d="M10 14h44v24H10Z${CONTORNO_OJOS}" fill="${PAPEL}" fill-rule="evenodd"/><path d="${CONTORNO_OJOS}" fill="none" stroke="${TINTA}" stroke-width="2"/>`),
  parpadeo: svg(`<path d="M10 14h44v24H10Z" fill="${PAPEL}"/><path d="M17 27q6 4 12 0M35 27q6 4 12 0" fill="none" stroke="${TINTA}" stroke-width="2.4" stroke-linecap="round"/>`),
  feliz: svg(`<path d="M10 14h44v24H10Z" fill="${PAPEL}"/><path d="M17 29q6-8 12 0M35 29q6-8 12 0" fill="none" stroke="${TINTA}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M26 38q6 8 12 0Z" fill="${TINTA}"/><path d="M29 41.5q3 2 6 0" fill="none" stroke="#E86F6F" stroke-width="2" stroke-linecap="round"/>`),
  dormido: svg(`<path d="M10 14h44v24H10Z" fill="${PAPEL}"/><path d="M17 28q6 3 12 0M35 28q6 3 12 0" fill="none" stroke="${TINTA}" stroke-width="2.2" stroke-linecap="round"/>`),
  efectoFeliz1: svg(`<path d="M7 9l1.6 3.4L12 14l-3.4 1.6L7 19l-1.6-3.4L2 14l3.4-1.6Z" fill="${ARENA}"/><path d="M57 4l1.2 2.6L61 8l-2.8 1.2L57 12l-1.2-2.8L53 8l2.8-1.4Z" fill="#3B82F6"/>`),
  efectoFeliz2: svg(`<path d="M58 20l1.4 3L62 24.4l-2.6 1.2L58 28.6l-1.4-3L54 24.4l2.6-1.4Z" fill="${ARENA}"/><path d="M6 2l1 2.2L9.4 5 7 6 6 8.4 5 6 2.6 5 5 4.2Z" fill="#3B82F6"/>`),
  efectoDormido: svg(`<text x="46" y="16" font-family="Segoe UI, sans-serif" font-size="11" font-weight="700" fill="${TINTA}">z</text>
    <text x="54" y="8" font-family="Segoe UI, sans-serif" font-size="8" font-weight="700" fill="${TINTA}" opacity=".7">z</text>`)
}

/** URL de cada capa: el PNG del diseño si existe, o el dibujo provisional. */
export const CAPAS: Record<CapaDoku, string> = Object.fromEntries(
  (Object.keys(ARCHIVOS) as CapaDoku[]).map((c) => {
    const png = Object.entries(encontrados).find(([ruta]) => ruta.endsWith('/' + ARCHIVOS[c]))?.[1]
    return [c, png ?? PROVISIONAL[c]]
  })
) as Record<CapaDoku, string>

/** Cuántas capas usan el PNG del diseño (10 = arte completo). */
export const CAPAS_CON_ARTE = (Object.keys(ARCHIVOS) as CapaDoku[]).filter((c) => !CAPAS[c].startsWith('data:image/svg')).length

/**
 * Geometría de los ojos, en fracciones del lienzo: altura del centro de los ojos y recorrido máximo de la pupila.
 * Arte del diseño (lienzo 1052 px): ojos a 357 px de alto; la pupila se mueve hasta 28 px y la cuenca la recorta.
 */
export const OJOS = CAPAS_CON_ARTE === 10
  ? { centroY: 357 / 1052, recorrido: 28 / 1052 }
  : { centroY: 27 / 64, recorrido: 3 / 64 }
