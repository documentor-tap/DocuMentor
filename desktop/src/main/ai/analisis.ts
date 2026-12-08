/**
 * Análisis local del texto (sin Internet ni API key). Lo usan el simulador (flashcards, examen, mapa e
 * infografía) y el asistente local (resumen y respuestas). Reconoce:
 * - listas en bloque («X consta de:» + viñetas), listas bajo un subtítulo y listas en línea («…: a, b y c»);
 * - definiciones («es», «son», «consiste en», «se define como», «ocurre cuando», «permite», «sirve para»,
 *   «X, que …» para términos técnicos) con aposiciones («El interbloqueo, o deadlock, es…»);
 * - causas («… porque …»), cifras y, solo si no hay nada mejor, términos clave para completar.
 * Cada concepto lleva una calidad (0 = mejor) para que el material use primero lo más claro.
 */
import { MAXIMO_ABSOLUTO, contarPalabras } from '@shared/material'

export type TipoConcepto = 'LISTA' | 'ORDEN' | 'CAUSA' | 'DEFINICION' | 'NUMERO' | 'CLAVE'
/** Forma de la definición: sirve para elegir distractores con la misma redacción. */
export type FormaDefinicion = 'es' | 'cuando' | 'permite' | 'para' | 'hace'

export interface Elemento {
  /** Texto completo del elemento, sin viñeta ni punto final. */
  texto: string
  /** Parte corta (antes de «, que…» o «: …»), útil para opciones y ramas. */
  cabeza: string
  /** El resto del elemento, si lo hay. */
  detalle: string
}

export interface Concepto {
  tipo: TipoConcepto
  pregunta: string
  respuesta: string
  /** LISTA y ORDEN: texto de cada elemento. */
  elementos: string[]
  items: Elemento[]
  /** DEFINICION/CAUSA: el término; LISTA: el título de la lista; NUMERO/CLAVE: la oración. */
  tema: string
  /** Oración de la que salió (para justificar y para no repetirla en el resumen). */
  oracion: string
  forma?: FormaDefinicion
  /** DEFINICION: sujeto tal como aparece y el verbo que lo une a la respuesta (para armar afirmaciones V/F). */
  sujeto?: string
  enlace?: string
  /** La lista tiene orden (pasos, etapas, fases o viñetas numeradas). */
  ordenada?: boolean
  /** 0 = definiciones, listas y causas; 1 = cifras; 2 = completar; 3 = posición en una lista. */
  calidad: number
}

export interface Analisis {
  titulo: string | null
  conceptos: Concepto[]
  /** Oraciones de prosa (sin viñetas ni subtítulos), en orden. */
  prosa: string[]
  /** Palabras significativas del texto, de la más a la menos frecuente. */
  vocabulario: string[]
}

// ------------------------------------------------------------------ expresiones

const ELEMENTO_LISTA = /^\s*(\d{1,2}\s*[.)\-]|[a-zA-Z][.)]|[-•*·▪●–])\s+(.+)$/u
const VINETA_NUMERADA = /^\s*\d{1,2}\s*[.)\-]/u
const DIVISOR = /(?<=[.!?…])\s+(?=[\p{Lu}¿¡"«(\d])/u
const NUMERO = /(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)(\s*%)?(?![\p{L}\d])/u
const PALABRA = /[\p{L}][\p{L}\d_]{4,}/gu
const ARTICULO = /^(el|la|los|las|un|una|unos|unas|lo)\s+/i
const ANAFORICA = /^(para evitarl[oa]s?|por eso|por ello|por lo tanto|esto|esta|este|estos|estas|ello|eso|así|además|también|sin embargo|de esta (forma|manera)|de este modo|en cambio|en este caso|dicho|dicha|otro|otra)\b/iu
const NUMEROS_PALABRA = /^(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|varios|varias|algunos|algunas|\d+)\s+/i
const LISTA_ORDENADA = /\b(pasos?|etapas?|fases?|orden|secuencia|procedimiento)\b/i

const VACIAS = new Set(('además ahora algunas algunos aquellas aquellos aunque cada cierto como contra cuales cuando debido dentro desde ' +
  'después donde durante embargo entonces entre estas estos existen general hacia hasta importante manera mediante mientras ' +
  'mismo misma mismos mismas muchas muchos nuestra nuestro otras otros parte partir permite permiten porque pueden puede ' +
  'respecto según siempre siguiente siguientes sobre solamente también tienen tiene todas todos través únicamente varias ' +
  'varios veces ejemplo forma formas principal principales primero segundo tercero cuarto quinto cualquier diferentes ' +
  'realizar acerca deben debe hacer hacen sirve sirven usar usan utiliza utilizan llamado llamada cuales cuáles otro otra ' +
  'mayor menor mejor tanto tanta poder están estado estados sido haber habrá serán podrá podrían ellos ellas aquel aquella esto').split(' '))
const SUJETOS_INVALIDOS = new Set(['esto', 'eso', 'esta', 'este', 'ello', 'lo', 'que', 'aquí', 'así', 'también', 'ahora', 'hoy', 'no',
  'se', 'su', 'sus', 'cada', 'todo', 'toda', 'todos', 'todas', 'hay', 'si', 'cuando', 'donde', 'como', 'pero', 'y', 'o'])

// ------------------------------------------------------------------ utilidades de texto

export const quitarPuntuacionFinal = (t: string) => t.trim().replace(/[\s.,;:!?…]+$/u, '')
export const asegurarPunto = (t: string) => { const s = t.trim(); return !s || '.!?…'.includes(s[s.length - 1]) ? s : s + '.' }
export const mayusculaInicial = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)
export const minusculaInicial = (t: string) =>
  t.length < 2 || (t[1] === t[1].toUpperCase() && t[1] !== t[1].toLowerCase()) || esTecnico(t.split(/[\s,.;:]/)[0]) ? t : t[0].toLowerCase() + t.slice(1)
/** Mayúscula inicial salvo en identificadores de código (doInBackground, process, run()). */
export const capitalizar = (t: string, codigo = false) => (codigo || esTecnico(t.split(/[\s,.;:]/)[0]) ? t : mayusculaInicial(t))
const contraer = (t: string) => t.replace(/\bde el\b/g, 'del').replace(/\ba el\b/g, 'al')
const sinArticulo = (t: string) => t.replace(ARTICULO, '')
const palabras = (t: string) => t.trim().split(/\s+/).filter(Boolean)
const raiz = (p: string) => {
  let t = p.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  if (t.length > 5) t = t.replace(/(aciones|acion|amente|mente|idades|idad)$/, '')
  if (t.length > 4) t = t.replace(/(es|s)$/, '')
  return t
}
/** Recorta en un límite de palabra. */
export function recortarFrase(t: string, max: number): string {
  const s = t.trim()
  if (s.length <= max) return s
  const corte = s.slice(0, max - 1)
  const i = corte.lastIndexOf(' ')
  return (i > max * 0.6 ? corte.slice(0, i) : corte).replace(/[\s,;:]+$/u, '') + '…'
}
/** Término técnico: CamelCase, con guion bajo, con paréntesis o con mayúscula interna (doInBackground, EDT, Thread). */
export const esTecnico = (p: string) => /^[a-z]+[A-Z]\w*$|[_()]|^[A-Z]{2,}$|^[A-Z][a-z]+[A-Z]\w*$/.test(p)
/** Línea corta sin puntuación final: título o subtítulo. */
export const esEncabezado = (l: string) => l.length > 0 && l.length <= 70 && palabras(l).length <= 10 && !/[.!?…:;,]$/.test(l)
export const esAnaforica = (o: string) => ANAFORICA.test(o.trim())

export function elementoDesde(t: string): Elemento {
  const texto = quitarPuntuacionFinal(t.replace(/^\s*(?:\d{1,2}\s*[.)\-]|[a-zA-Z][.)]|[-•*·▪●–])\s+/u, ''))
  const m = /^(.{2,60}?)(?:\s*[:—–]\s+|\s*,\s+(?=(?:que|el|la|los|las|donde|cuando|cuyo|cuya|para)\s))(.{4,})$/u.exec(texto)
  if (m && palabras(m[1]).length <= 6) {
    const detalle = m[2].trim().replace(/^que\s+/i, '')
    return { texto, cabeza: m[1].trim(), detalle: asegurarPunto(mayusculaInicial(detalle)) }
  }
  return { texto, cabeza: texto, detalle: '' }
}

// ------------------------------------------------------------------ análisis

export function analizarTexto(texto: string): Analisis {
  const vacio: Analisis = { titulo: null, conceptos: [], prosa: [], vocabulario: [] }
  if (!texto?.trim()) return vacio
  const lineas = texto.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^#+\s*/, '').trim())
  const conceptos: Concepto[] = []
  const prosa: string[] = []
  const pendientesClave: string[] = []
  let titulo: string | null = null
  let parrafo = ''

  const cerrarParrafo = () => {
    for (const o of parrafo.split(DIVISOR).map((x) => x.trim()).filter(Boolean)) {
      prosa.push(o)
      if (!conceptosDeOracion(o, conceptos)) pendientesClave.push(o)
    }
    parrafo = ''
  }
  const elementosDesde = (i: number) => {
    const items: string[] = []
    let j = i
    while (j < lineas.length && lineas[j] && ELEMENTO_LISTA.test(lineas[j])) items.push(lineas[j++])
    return { items, fin: j }
  }

  /** Un subtítulo empieza con mayúscula, no continúa una oración abierta y lo sigue una línea nueva (no un renglón cortado de PDF). */
  const esSubtitulo = (k: number) => {
    const l = lineas[k]
    const sig = lineas[k + 1] ?? ''
    return esEncabezado(l) && /^[\p{Lu}\d¿¡]/u.test(l) && (!parrafo.trim() || /[.!?…:]\s*$/u.test(parrafo)) &&
      (!sig || /^[\p{Lu}\d¿¡"«(•*·▪●–-]/u.test(sig))
  }
  let i = 0
  while (i < lineas.length) {
    const l = lineas[i]
    if (!l) { cerrarParrafo(); i++; continue }
    if (titulo === null && !prosa.length && !conceptos.length && !parrafo && esSubtitulo(i)) {
      titulo = l
      i++
      continue
    }
    const siguiente = elementosDesde(i + 1)
    if ((l.endsWith(':') || esSubtitulo(i)) && !ELEMENTO_LISTA.test(l) && siguiente.items.length >= 2) {
      cerrarParrafo()
      const ordenada = siguiente.items.every((x) => VINETA_NUMERADA.test(x))
      conceptosDeLista(quitarPuntuacionFinal(l), siguiente.items.map(elementoDesde), ordenada, conceptos)
      i = siguiente.fin
      continue
    }
    if (esSubtitulo(i) && !ELEMENTO_LISTA.test(l)) { cerrarParrafo(); i++; continue }   // subtítulo suelto
    const v = ELEMENTO_LISTA.exec(l)
    parrafo += (v ? asegurarPunto(v[2].trim()) : l) + ' '
    i++
  }
  cerrarParrafo()

  // Frecuencias para elegir términos clave y distractores
  const frecuencia = new Map<string, { forma: string; n: number }>()
  for (const p of texto.match(PALABRA) ?? []) {
    if (VACIAS.has(p.toLowerCase())) continue
    const r = raiz(p)
    const actual = frecuencia.get(r)
    frecuencia.set(r, { forma: actual?.forma ?? p, n: (actual?.n ?? 0) + 1 })
  }
  const temas = new Set(conceptos.flatMap((c) => (c.tipo === 'DEFINICION' || c.tipo === 'LISTA' ? palabras(c.tema).map(raiz) : [])))
  const tituloRaices = new Set(palabras(titulo ?? '').map(raiz))
  const usadas = new Set<string>()
  for (const o of pendientesClave) {
    const c = conceptoClave(o, frecuencia, temas, tituloRaices, usadas)
    if (c) { usadas.add(raiz(c.respuesta)); conceptos.push(c) }
  }

  // Quita preguntas repetidas y deja primero lo de mejor calidad (sin perder el orden del texto entre iguales)
  const vistas = new Set<string>()
  const unicos = conceptos
    .map((c, k) => ({ c, k }))
    .filter(({ c }) => { const q = c.pregunta.toLowerCase(); if (vistas.has(q)) return false; vistas.add(q); return true })
  const elegidos = [...unicos].sort((a, b) => a.c.calidad - b.c.calidad || a.k - b.k).slice(0, MAXIMO_ABSOLUTO)
  const orden = new Set(elegidos.map((x) => x.k))
  const vocabulario = [...frecuencia.values()].sort((a, b) => b.n - a.n).map((x) => x.forma)
  return { titulo, conceptos: unicos.filter((x) => orden.has(x.k)).map((x) => x.c), prosa, vocabulario }
}

// ------------------------------------------------------------------ listas

const INTRO_LISTA = /^(.+?)\s+(consta de|constan de|se compone de|se componen de|está formad[oa] por|están formad[oa]s por|incluye|incluyen|comprende|comprenden|tiene|tienen|cuenta con|cuentan con|se divide en|se dividen en|abarca|son)(?:\s+(.*?))?$/iu

function conceptosDeLista(intro: string, items: Elemento[], numerada: boolean, conceptos: Concepto[]): void {
  const m = INTRO_LISTA.exec(intro)
  let pregunta: string
  let tema: string
  if (m && palabras(m[1]).length <= 12) {
    const sujeto = minusculaInicial(m[1].trim())
    const verbo = m[2].toLowerCase()
    const objeto = (m[3] ?? '').trim()
    const de = (o: string) => (o ? `${o} ` : '')
    if (/^const/.test(verbo)) pregunta = `¿De qué ${de(objeto)}${verbo.replace(' de', '')} ${sujeto}?`
    else if (/^se compon/.test(verbo)) pregunta = `¿De qué ${de(objeto)}${verbo.replace(' de', '')} ${sujeto}?`
    else if (/^se divid/.test(verbo)) pregunta = `¿En qué ${de(objeto)}${verbo.replace(' en', '')} ${sujeto}?`
    else if (/formad/.test(verbo)) pregunta = `¿Qué ${objeto || 'elementos'} ${verbo.startsWith('están') ? 'forman' : 'forman'} ${sujeto}?`
    else if (verbo === 'son') pregunta = `¿Cuáles son ${sujeto}${objeto ? ` ${objeto}` : ''}?`
    else pregunta = objeto ? `¿Qué ${objeto} ${verbo} ${sujeto}?` : `¿Qué ${verbo} ${sujeto}?`
    const objetoSinNumero = objeto.replace(NUMEROS_PALABRA, '')
    tema = objetoSinNumero && verbo !== 'son' ? contraer(`${mayusculaInicial(objetoSinNumero)} de ${sujeto}`) : mayusculaInicial(sinArticulo(m[1].trim()))
  } else {
    pregunta = `¿Qué ${minusculaInicial(intro)} menciona el texto?`
    tema = mayusculaInicial(intro)
  }
  const ordenada = LISTA_ORDENADA.test(intro) && items.length <= 8
  const respuesta = items.map((e, k) => `${ordenada || numerada ? `${k + 1}.` : '•'} ${asegurarPunto(capitalizar(e.texto, !!e.detalle && !e.cabeza.includes(' ')))}`).join('\n')
  const elementos = items.map((e) => e.texto)
  const sujetoLista = m && palabras(m[1]).length <= 12 ? mayusculaInicial(m[1].trim()) : undefined
  conceptos.push({ tipo: 'LISTA', pregunta: contraer(pregunta), respuesta, elementos, items, tema, oracion: intro, ordenada, calidad: 0, sujeto: sujetoLista })
  if (ordenada) {
    items.forEach((e, k) => conceptos.push({
      tipo: 'ORDEN', pregunta: `En «${recortarFrase(tema, 60)}», ¿qué va en el paso ${k + 1}?`, respuesta: e.cabeza,
      elementos: items.map((x) => x.cabeza), items, tema, oracion: intro, calidad: 3
    }))
  }
}

/** «El ciclo de vida de un hilo tiene cinco estados: nuevo, ejecutable, bloqueado, en espera y terminado.» */
function listaEnLinea(o: string, conceptos: Concepto[]): boolean {
  const m = /^(.{6,110}?):\s+(.+)$/u.exec(quitarPuntuacionFinal(o))
  if (!m) return false
  const partes = m[2].split(/\s*,\s*|\s+y\s+|\s+e\s+/u).map((x) => x.trim()).filter(Boolean)
  if (partes.length < 3 || partes.length > 10 || partes.some((p) => palabras(p).length > 6)) return false
  conceptosDeLista(m[1], partes.map((p) => ({ texto: p, cabeza: p, detalle: '' })), false, conceptos)
  return true
}

// ------------------------------------------------------------------ oraciones

const SUJETO = '(.{3,70}?)(?:,\\s*(?:o|también llamad[oa]s?|conocid[oa]s? como|es decir)\\s+([^,]{2,40}),)?'
const DEFINICIONES: { re: RegExp; forma: FormaDefinicion }[] = [
  { re: new RegExp(`^${SUJETO}\\s+(se define como|se definen como|consiste en|consisten en|se refiere a|se refieren a|significa|es|son)\\s+(.{8,})$`, 'iu'), forma: 'es' },
  { re: new RegExp(`^${SUJETO}\\s+(ocurre|ocurren|sucede|suceden|se produce|se producen|aparece|aparecen)\\s+cuando\\s+(.{6,})$`, 'iu'), forma: 'cuando' },
  { re: new RegExp(`^${SUJETO}\\s+(permite|permiten)\\s+(.{6,})$`, 'iu'), forma: 'permite' },
  { re: new RegExp(`^${SUJETO}\\s+(sirve|sirven|se usa|se usan|se utiliza|se utilizan|se emplea|se emplean)\\s+para\\s+(.{6,})$`, 'iu'), forma: 'para' }
]
const VERBOS_ACCION = 'produce|producen|genera|generan|regula|regulan|controla|controlan|contiene|contienen|almacena|almacenan|transporta|transportan|' +
  'realiza|realizan|protege|protegen|describe|describen|representa|representan|indica|indican|determina|determinan|establece|establecen|' +
  'garantiza|garantizan|evita|evitan|gestiona|gestionan|administra|administran|procesa|procesan|convierte|convierten|transforma|transforman|' +
  'requiere|requieren|necesita|necesitan|mide|miden|calcula|calculan|crea|crean|elimina|eliminan|recibe|reciben|envía|envían|sintetiza|' +
  'sintetizan|libera|liberan|absorbe|absorben|coordina|coordinan|ejecuta|ejecutan|define|definen|analiza|analizan|estudia|estudian|' +
  'mejora|mejoran|reduce|reducen|aumenta|aumentan|facilita|facilitan|organiza|organizan|separa|separan|une|unen|conecta|conectan'
const ACCION = new RegExp(`^((?:el|la|los|las|un|una)\\s+[^,;:]{3,50}?)\\s+(${VERBOS_ACCION})\\s+(.{10,})$`, 'iu')

/** «… la palabra clave synchronized, que garantiza que…» / «doInBackground, que se ejecuta en…» */
const RELATIVA_TECNICA = /(?:^|\s)(?:(?:la |el )?(?:palabra clave|método|clase|interfaz|comando|función|etiqueta|instrucción|propiedad|atributo)\s+)?([\p{L}_][\w.()]*)\s*,\s+que\s+(.{8,})$/u

function sujetoValido(s: string): boolean {
  const w = palabras(s)
  return w.length >= 1 && w.length <= 8 && !SUJETOS_INVALIDOS.has(w[0].toLowerCase()) && !esAnaforica(s) && !/[;:()]/.test(s) &&
    !/\b(que|cual|cuando|donde)\b/i.test(s)
}

function preguntaDefinicion(forma: FormaDefinicion, verbo: string, s: string): string {
  if (forma === 'cuando') return `¿Cuándo ${verbo} ${s}?`
  if (forma === 'permite') return `¿Qué ${verbo} ${s}?`
  if (forma === 'para') return `¿Para qué ${verbo} ${s}?`
  return verbo.startsWith('consiste') ? `¿En qué ${verbo} ${s}?`
    : verbo.startsWith('se define') ? `¿Cómo ${verbo.replace(' como', '')} ${s}?`
      : verbo.startsWith('se refiere') ? `¿A qué ${verbo.replace(' a', '')} ${s}?`
        : verbo === 'significa' ? `¿Qué significa ${s}?`
          : verbo === 'son' ? `¿Qué son ${s}?` : `¿Qué es ${s}?`
}

function respuestaDefinicion(forma: FormaDefinicion, verbo: string, p: string): string {
  if (forma === 'cuando') return asegurarPunto(`Cuando ${p}`)
  if (forma === 'permite') return asegurarPunto(`${mayusculaInicial(verbo)} ${p}`)
  if (forma === 'para') return asegurarPunto(`Para ${p}`)
  return asegurarPunto(mayusculaInicial(p))
}

/** Devuelve true si la oración produjo al menos un concepto (si no, queda como candidata a término clave). */
function conceptosDeOracion(oracion: string, conceptos: Concepto[]): boolean {
  if (oracion.length < 20 || oracion.length > 420) return false
  if (listaEnLinea(oracion, conceptos)) return true
  const limpia = quitarPuntuacionFinal(oracion)
  let generada = false

  // Definiciones (antes que las causas: «El interbloqueo es… porque…» es una definición)
  {
    for (const { re, forma } of DEFINICIONES) {
      const m = re.exec(limpia)
      if (!m) continue
      const sujeto = m[1].trim()
      const alias = m[2]?.trim()
      const verbo = m[3].toLowerCase()
      const predicado = m[4].trim()
      if (!sujetoValido(sujeto) || contarPalabras(predicado) < 3) continue
      if (forma === 'es' && /^(muy|más|menos|crucial|importante|necesari[oa]|fundamental|clave|posible|útil|común)\b/i.test(predicado)) continue
      const s = minusculaInicial(alias ? `${sujeto} (${alias})` : sujeto)
      conceptos.push({
        tipo: 'DEFINICION', pregunta: preguntaDefinicion(forma, verbo, s), respuesta: respuestaDefinicion(forma, verbo, predicado),
        elementos: [], items: [], tema: mayusculaInicial(sinArticulo(alias ? `${sujeto} (${alias})` : sujeto)), oracion, forma, calidad: 0,
        sujeto: mayusculaInicial(alias ? `${sujeto} (${alias})` : sujeto), enlace: forma === 'permite' ? '' : verbo
      })
      generada = true
      break
    }
  }
  if (!generada) {
    // «La mitocondria produce la energía…» → ¿Qué produce la mitocondria?
    const v = ACCION.exec(limpia)
    if (v && sujetoValido(v[1]) && contarPalabras(v[1]) <= 5 && contarPalabras(v[3]) >= 3 && !/^(que|si|no|se)/i.test(v[3])) {
      const sujeto = v[1].trim()
      const verbo = v[2].toLowerCase()
      conceptos.push({
        tipo: 'DEFINICION', pregunta: `¿Qué ${verbo} ${minusculaInicial(sujeto)}?`, respuesta: asegurarPunto(mayusculaInicial(v[3].trim())),
        elementos: [], items: [], tema: mayusculaInicial(sinArticulo(sujeto)), oracion, forma: 'hace', calidad: 0, sujeto: mayusculaInicial(sujeto), enlace: verbo
      })
      generada = true
    }
  }
  if (!generada) {
    const r = RELATIVA_TECNICA.exec(limpia)
    if (r && esTecnico(r[1]) && contarPalabras(r[2]) >= 3) {
      const verbo = palabras(r[2])[0]
      const pregunta = /^(se|lo|la|le)$/i.test(verbo) || !/[ae]n?$/i.test(verbo) ? `¿Qué hace ${r[1]}?` : `¿Qué ${verbo.toLowerCase()} ${r[1]}?`
      conceptos.push({
        tipo: 'DEFINICION', pregunta, respuesta: asegurarPunto(mayusculaInicial(r[2])),
        elementos: [], items: [], tema: r[1], oracion, forma: 'hace', calidad: 0, sujeto: r[1], enlace: ''
      })
      generada = true
    }
  }

  // Causa: «X porque Y»
  const iPorque = limpia.toLowerCase().indexOf(' porque ')
  if (!generada && iPorque > 8) {
    let sujeto = limpia.slice(0, iPorque).replace(/,\s*como\s+[^,]+,/iu, '').replace(/,\s*[^,]+,\s*(?=\p{Ll})/u, ' ').trim()
    sujeto = quitarPuntuacionFinal(sujeto.replace(ANAFORICA, '').replace(/^\s*,?\s*/, ''))
    const razon = limpia.slice(iPorque + 8).trim()
    if (sujeto && contarPalabras(sujeto) <= 16 && contarPalabras(sujeto) >= 2 && razon.length > 5 && !esAnaforica(limpia)) {
      conceptos.push({
        tipo: 'CAUSA', pregunta: `¿Por qué ${minusculaInicial(sujeto)}?`, respuesta: `Porque ${asegurarPunto(razon)}`,
        elementos: [], items: [], tema: mayusculaInicial(sujeto), oracion, calidad: 0
      })
      generada = true
    }
  }

  // Cifras (en oraciones que se entienden solas)
  const n = NUMERO.exec(oracion)
  if (n && !esAnaforica(oracion) && contarPalabras(oracion) >= 6) {
    const valor = n[1] + (n[2] ? '%' : '')
    const huecos = oracion.slice(0, n.index) + '____' + oracion.slice(n.index + n[0].length)
    conceptos.push({ tipo: 'NUMERO', pregunta: `Completa: ${huecos}`, respuesta: valor, elementos: [], items: [], tema: oracion, oracion, calidad: 1 })
    generada = true
  }
  return generada
}

/** Completar: solo con una palabra que valga la pena (técnica, repetida en el texto o tema de otro concepto). */
function conceptoClave(oracion: string, frecuencia: Map<string, { forma: string; n: number }>, temas: Set<string>, titulo: Set<string>, usadas: Set<string>): Concepto | null {
  if (oracion.length < 30 || oracion.length > 320 || esAnaforica(oracion) || contarPalabras(oracion) < 7) return null
  const candidatas = [...oracion.matchAll(PALABRA)].filter((m) => (m.index ?? 0) > 0)
  let mejor: { p: string; puntaje: number } | null = null
  for (const m of candidatas) {
    const p = m[0]
    if (VACIAS.has(p.toLowerCase())) continue
    const r = raiz(p)
    if (usadas.has(r)) continue
    const veces = frecuencia.get(r)?.n ?? 1
    const previa = oracion.slice(Math.max(0, (m.index ?? 0) - 4), m.index).toLowerCase()
    const verbo = /\b(se|lo|le|les|no)\s$/.test(previa) || /(ndo|ar|er|ir|aba|ía)$/.test(p)
    const puntaje = Math.min(veces - 1, 4) * 1.2 + (esTecnico(p) ? 3 : 0) + (temas.has(r) ? 3 : 0) - (titulo.has(r) ? 6 : 0) - (verbo ? 4 : 0) + p.length / 4
    if (puntaje >= 2 && (!mejor || puntaje > mejor.puntaje)) mejor = { p, puntaje }
  }
  if (!mejor) return null
  const re = new RegExp(`(?<![\\p{L}\\d])${mejor.p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u')
  return { tipo: 'CLAVE', pregunta: `Completa: ${oracion.replace(re, '____')}`, respuesta: mejor.p, elementos: [], items: [], tema: oracion, oracion, calidad: 2 }
}

// ------------------------------------------------------------------ ayudas para resumen y respuestas

/** «a, b y c» */
export const enumerar = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

/** Una línea «Término: explicación» para el resumen y el chat locales. */
export function ideaDe(c: Concepto): string | null {
  if (c.tipo === 'DEFINICION') {
    const r = c.forma === 'hace' && c.enlace ? `${c.enlace} ${minusculaInicial(c.respuesta)}` : minusculaInicial(c.respuesta)
    return `${recortarFrase(c.tema, 50)}: ${recortarFrase(r, 200)}`
  }
  if (c.tipo === 'LISTA') return `${recortarFrase(c.tema, 60)}: ${recortarFrase(enumerar(c.items.map((e) => minusculaInicial(e.cabeza))), 220)}.`
  if (c.tipo === 'CAUSA') return recortarFrase(`${c.tema} ${minusculaInicial(c.respuesta)}`, 260)
  return null
}
