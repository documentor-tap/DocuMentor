/**
 * Trabajo local sobre las fuentes del cuaderno para el asistente del Kárdex:
 * fragmentar, buscar los fragmentos relevantes a una pregunta (TF-IDF sencillo),
 * resumen extractivo y título sugerido. Sin Electron ni red: se prueba con vitest.
 */

export interface Fuente {
  nombre: string
  texto: string
}

export interface Fragmento {
  fuente: string
  texto: string
  /** Posición dentro de su fuente (para conservar el orden al citar). */
  orden: number
}

const VACIAS = new Set(('a al algo algunas algunos ante antes aquel aquella aquellas aquellos aqui así asi aun aunque cada como con contra cual ' +
  'cuales cuando de del desde donde dos el ella ellas ello ellos en entre era eran es esa esas ese eso esos esta estaba estado estan están ' +
  'estar este esto estos fue fueron ha han hasta hay la las le les lo los mas más me mi mientras muy nada ni no nos o otra otras otro otros ' +
  'para pero poco por porque que qué quien se ser si sí sin sino sobre son su sus tambien también tan tanto te tiene tienen todo todos tu un ' +
  'una uno unos y ya yo cual cuál cómo como dónde explica explicame explícame dime cuales cuáles describe menciona según segun documento texto ' +
  'fuente fuentes hace hacer puede pueden sea sean cosa cosas tipo tipos forma manera parte partes general').split(' '))

const DIVISOR_ORACIONES = /(?<=[.!?…])\s+(?=[A-ZÁÉÍÓÚÑ¿¡"«(0-9])/u

export function normalizarPalabra(p: string): string {
  let t = p.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  // raíz muy simple: plurales y terminaciones comunes
  if (t.length > 5) t = t.replace(/(aciones|acion|amente|mente|idades|idad|ismos|ismo|istas|ista)$/, '')
  if (t.length > 4) t = t.replace(/(es|s)$/, '')
  return t
}

export function terminos(texto: string): string[] {
  const salida: string[] = []
  for (const m of texto.matchAll(/[\p{L}\p{N}]+/gu)) {
    const crudo = m[0].toLowerCase()
    if (crudo.length < 3 || VACIAS.has(crudo)) continue
    salida.push(normalizarPalabra(crudo))
  }
  return salida
}

/** Línea corta sin puntuación final: un título o subtítulo, no el inicio de una oración. */
export const esEncabezado = (l: string) => l.length <= 70 && l.split(/\s+/).length <= 10 && !/[.!?…:;,]$/.test(l)

/** Une las líneas de un párrafo, pero deja los encabezados como oración aparte. */
function unirLineas(bloque: string): string[] {
  const salida: string[] = []
  let actual = ''
  for (const linea of bloque.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (esEncabezado(linea)) {
      if (actual) salida.push(actual)
      salida.push(linea)
      actual = ''
    } else {
      actual = actual ? `${actual} ${linea}` : linea
    }
  }
  if (actual) salida.push(actual)
  return salida
}

export function oraciones(texto: string): string[] {
  return texto
    .replace(/\r/g, '')
    .split(/\n{2,}|\n(?=\s*(?:[-•*·▪●–]|\d{1,2}[.)])\s)/u)
    .flatMap(unirLineas)
    .flatMap((b) => b.split(DIVISOR_ORACIONES))
    .map((o) => o.trim())
    .filter((o) => o.length >= 3)
}

/** Fragmentos de ~maxCaracteres respetando oraciones. */
export function fragmentar(fuentes: Fuente[], maxCaracteres = 700): Fragmento[] {
  const lista: Fragmento[] = []
  for (const f of fuentes) {
    let actual = ''
    let orden = 0
    const cerrar = () => {
      if (actual.trim()) lista.push({ fuente: f.nombre, texto: actual.trim(), orden: orden++ })
      actual = ''
    }
    for (const o of oraciones(f.texto)) {
      if (actual && actual.length + o.length + 1 > maxCaracteres) cerrar()
      actual = actual ? `${actual}\n${o}` : o   // salto de línea: así los encabezados siguen separados al citar
      if (actual.length > maxCaracteres * 1.6) cerrar()
    }
    cerrar()
  }
  return lista
}

export interface FragmentoPuntuado extends Fragmento { puntaje: number }

/** Fragmentos ordenados por relevancia (TF-IDF). Solo devuelve los que comparten algún término. */
export function buscarRelevantes(fragmentos: Fragmento[], consulta: string, limite = 6): FragmentoPuntuado[] {
  const q = [...new Set(terminos(consulta))]
  if (!q.length || !fragmentos.length) return []
  const bolsas = fragmentos.map((f) => {
    const mapa = new Map<string, number>()
    for (const t of terminos(f.texto)) mapa.set(t, (mapa.get(t) ?? 0) + 1)
    return mapa
  })
  const n = fragmentos.length
  const idf = new Map(q.map((t) => [t, Math.log(1 + n / (1 + bolsas.filter((b) => b.has(t)).length))]))
  return fragmentos
    .map((f, i) => {
      const b = bolsas[i]
      let puntaje = 0
      let distintos = 0
      for (const t of q) {
        const tf = b.get(t) ?? 0
        if (!tf) continue
        distintos++
        puntaje += (1 + Math.log(tf)) * (idf.get(t) ?? 0)
      }
      // premia cubrir varios términos de la pregunta
      return { ...f, puntaje: distintos ? puntaje * (1 + distintos / q.length) : 0 }
    })
    .filter((f) => f.puntaje > 0)
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, limite)
}

/** Frecuencia de términos de todas las fuentes, para el resumen y el título locales. */
function frecuencias(textos: string[]): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const t of textos) for (const p of terminos(t)) mapa.set(p, (mapa.get(p) ?? 0) + 1)
  return mapa
}

export interface ResumenLocal { texto: string; ideas: string[] }

/** Resumen extractivo: las oraciones más representativas, en su orden original. */
export function resumirLocal(fuentes: Fuente[], maxOraciones = 4, maxIdeas = 5): ResumenLocal {
  const todas = fuentes.flatMap((f) => oraciones(f.texto).map((o) => ({ o, fuente: f.nombre }))).map((x, pos) => ({ ...x, pos }))
  const candidatas = todas.filter(({ o }) => o.length >= 40 && o.length <= 320 && !o.endsWith(':'))
  if (!candidatas.length) {
    const base = todas.map((x) => x.o).join(' ').slice(0, 600).trim()
    return { texto: base || 'Las fuentes no tienen texto legible sin Internet.', ideas: [] }
  }
  const freq = frecuencias(candidatas.map((c) => c.o))
  const puntuadas = candidatas.map((c, idx) => {
    const ts = terminos(c.o)
    const base = ts.reduce((s, t) => s + Math.log(1 + (freq.get(t) ?? 0)), 0) / Math.max(4, ts.length)
    const posicion = idx < 3 ? 0.25 : 0      // las primeras oraciones suelen presentar el tema
    return { ...c, puntaje: base + posicion }
  })
  const elegidas = [...puntuadas].sort((a, b) => b.puntaje - a.puntaje)
  const resumen: typeof puntuadas = []
  const vistos: Set<string>[] = []
  for (const c of elegidas) {
    const ts = new Set(terminos(c.o))
    // evita oraciones casi repetidas
    if (vistos.some((v) => [...ts].filter((t) => v.has(t)).length / Math.max(1, ts.size) > 0.6)) continue
    vistos.push(ts)
    resumen.push(c)
    if (resumen.length >= maxOraciones + maxIdeas) break
  }
  const parrafo = resumen.slice(0, maxOraciones).sort((a, b) => a.pos - b.pos)
  const ideas = resumen.slice(maxOraciones, maxOraciones + maxIdeas).map((c) => c.o.replace(/^\s*(?:[-•*·▪●–]|\d{1,2}[.)])\s*/u, ''))
  return { texto: parrafo.map((c) => c.o).join(' '), ideas }
}

const capitalizar = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)

/** Título local: el encabezado del documento si lo tiene; si no, los términos más frecuentes. */
export function tituloLocal(fuentes: Fuente[]): string {
  for (const f of fuentes) {
    for (const linea of f.texto.replace(/\r/g, '').split('\n')) {
      const l = linea.trim().replace(/^#+\s*/, '')
      if (!l) continue
      const palabras = l.split(/\s+/).length
      if (l.length <= 70 && palabras >= 2 && palabras <= 10 && !/[.:;,]$/.test(l)) return capitalizar(l)
      break
    }
  }
  // palabra original más frecuente por raíz
  const originales = new Map<string, Map<string, number>>()
  for (const f of fuentes) {
    for (const m of f.texto.matchAll(/\p{L}{4,}/gu)) {
      const w = m[0]
      if (VACIAS.has(w.toLowerCase())) continue
      const raiz = normalizarPalabra(w)
      const formas = originales.get(raiz) ?? new Map<string, number>()
      formas.set(w.toLowerCase(), (formas.get(w.toLowerCase()) ?? 0) + 1)
      originales.set(raiz, formas)
    }
  }
  const top = [...originales.values()]
    .map((formas) => {
      const total = [...formas.values()].reduce((a, b) => a + b, 0)
      const forma = [...formas.entries()].sort((a, b) => b[1] - a[1])[0][0]
      return { forma, total }
    })
    .filter((x) => x.forma.length >= 5)
    .sort((a, b) => b.total - a.total)
    .slice(0, 3)
    .map((x) => x.forma)
  if (!top.length) return 'Cuaderno de estudio'
  if (top.length === 1) return capitalizar(top[0])
  return capitalizar(`${top.slice(0, -1).join(', ')} y ${top[top.length - 1]}`)
}

/** Respuesta local a una pregunta: los fragmentos más relevantes, citados. */
/** Preguntas de panorama general («ideas principales», «de qué trata», «qué repasar»…). */
export const esPreguntaGeneral = (p: string): boolean =>
  /(?<![\p{L}])(ideas?|principal(es)?|resum\p{L}*|tema|temas|de qu[eé] trata|repas\p{L}*|importante\p{L}*|clave|conceptos?|expl[ií]ca\p{L}*|ejemplo)(?![\p{L}])/iu.test(p)

export function responderLocal(fragmentos: Fragmento[], pregunta: string): { texto: string; fuentes: string[] } {
  const variasFuentes = new Set(fragmentos.map((f) => f.fuente)).size > 1
  const vineta = (texto: string, fuente: string) => `• ${texto}${variasFuentes ? ` (${fuente})` : ''}`
  // «¿Cuáles son las ideas principales?»: sin un tema concreto, se responde con el panorama general
  const especificos = pregunta.replace(/(?<![\p{L}])(ideas?|principal(es)?|resum\p{L}*|tema|temas|trata|repas\p{L}*|importante\p{L}*|clave|conceptos?|expl[ií]ca\p{L}*|ejemplo|primero|debo|cu[aá]les?|qu[eé])(?![\p{L}])/giu, ' ')
  const soloGeneral = esPreguntaGeneral(pregunta) && !terminos(especificos).length
  const relevantes = soloGeneral ? [] : buscarRelevantes(fragmentos, pregunta, 3)
  if (!relevantes.length) {
    if (esPreguntaGeneral(pregunta) && fragmentos.length) {
      // Sin coincidencias pero es una pregunta general: se responde con el resumen local de las fuentes
      const porFuente = new Map<string, string[]>()
      for (const f of fragmentos) porFuente.set(f.fuente, [...(porFuente.get(f.fuente) ?? []), f.texto])
      const fuentes = [...porFuente.entries()].map(([nombre, partes]) => ({ nombre, texto: partes.join('\n') }))
      const r = resumirLocal(fuentes, 3, 3)
      const puntos = [...oraciones(r.texto), ...r.ideas].filter((o) => !esEncabezado(o)).slice(0, 5)
      return {
        texto: `En general, tus fuentes tratan esto:\n${puntos.map((p) => `• ${p}`).join('\n')}`,
        fuentes: fuentes.map((f) => f.nombre)
      }
    }
    return {
      texto: 'No encontré nada sobre eso en tus fuentes. Prueba con otras palabras o con un término que aparezca en el documento.',
      fuentes: []
    }
  }
  const q = new Set(terminos(pregunta))
  const citas = relevantes.map((f) => {
    // la oración del fragmento que más términos de la pregunta contiene;
    // los encabezados sueltos no responden nada: se prefieren oraciones completas
    const todas = oraciones(f.texto)
    const completas = todas.filter((o) => !esEncabezado(o))
    const mejor = (completas.length ? completas : todas)
      .map((o) => ({ o, n: terminos(o).filter((t) => q.has(t)).length }))
      .sort((a, b) => b.n - a.n)[0]?.o ?? f.texto
    return { fuente: f.fuente, texto: mejor.length > 420 ? mejor.slice(0, 419).trimEnd() + '…' : mejor }
  })
  const unicas = citas.filter((c, i) => citas.findIndex((x) => x.texto === c.texto) === i)
  return {
    texto: `Esto es lo que dicen tus fuentes:\n${unicas.map((c) => vineta(c.texto, c.fuente)).join('\n')}`,
    fuentes: [...new Set(unicas.map((c) => c.fuente))]
  }
}

/**
 * Justificación tomada del propio documento: la oración (no un subtítulo) que contiene la
 * respuesta correcta y comparte más palabras con el enunciado. Se descarta la oración de la
 * que salió el enunciado (preguntas «Completa: …»), porque solo repetiría la pregunta.
 */
export function justificacionDesdeTexto(fuente: string, p: { enunciado: string; opciones: string[]; correcta: number }): string {
  const correcta = (p.opciones[p.correcta] ?? '').toLowerCase().trim()
  if (!fuente.trim() || correcta.length < 2) return ''
  const claves = correcta.split(/,\s*|\s+y\s+/).map((x) => x.trim()).filter((x) => x.length > 1)
  const palabrasEnunciado = new Set(terminos(p.enunciado))
  let mejor = ''
  let puntaje = 0
  for (const o of oraciones(fuente)) {
    if (o.length < 25 || o.length > 400 || esEncabezado(o)) continue
    const baja = o.toLowerCase()
    const contiene = baja.includes(correcta) ? 3 : (claves.filter((k) => baja.includes(k)).length / Math.max(1, claves.length)) * 2
    if (contiene < 1) continue
    const propias = terminos(o)
    const comunes = propias.filter((w) => palabrasEnunciado.has(w)).length
    if (propias.length && comunes / propias.length >= 0.8) continue
    const total = contiene + comunes
    if (total > puntaje) { puntaje = total; mejor = o }
  }
  return mejor
}
