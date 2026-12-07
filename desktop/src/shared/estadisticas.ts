/**
 * v2.2 · «Mi Progreso»: estadísticas calculadas con lo que ya guardan los cuadernos
 * (intentos de examen y calificación de las flashcards). No necesita la nube ni la IA.
 */
import type { Cuaderno, EstadisticasEstudio, ProgresoCuaderno } from './tipos'
import { esPendiente, porcentaje } from './material'

const DIAS_MAPA = 35
const MAXIMO_EVOLUCION = 12

/** AAAA-MM-DD en la zona horaria local. */
export function claveDia(fecha: Date): string {
  const d = (n: number) => String(n).padStart(2, '0')
  return `${fecha.getFullYear()}-${d(fecha.getMonth() + 1)}-${d(fecha.getDate())}`
}

function diaAnterior(clave: string): string {
  const [a, m, d] = clave.split('-').map(Number)
  return claveDia(new Date(a, m - 1, d - 1))
}

/** Racha actual: días seguidos con actividad terminando hoy (o ayer, si hoy aún no se estudia). */
export function rachaActual(dias: Set<string>, hoy: Date): number {
  let dia = claveDia(hoy)
  if (!dias.has(dia)) dia = diaAnterior(dia)
  let n = 0
  while (dias.has(dia)) { n++; dia = diaAnterior(dia) }
  return n
}

export function mejorRacha(dias: Set<string>): number {
  let mejor = 0
  let actual = 0
  let previo: string | null = null
  for (const d of [...dias].sort()) {
    actual = previo !== null && diaAnterior(d) === previo ? actual + 1 : 1
    mejor = Math.max(mejor, actual)
    previo = d
  }
  return mejor
}

const redondear = (n: number) => Math.round(n * 10) / 10

export function calcularEstadisticas(cuadernos: Cuaderno[], hoy = new Date()): EstadisticasEstudio {
  const actividad = new Map<string, number>()
  const sumar = (iso: string | undefined) => {
    if (!iso) return
    const f = new Date(iso)
    if (Number.isNaN(f.getTime())) return
    const k = claveDia(f)
    actividad.set(k, (actividad.get(k) ?? 0) + 1)
  }
  let dominadas = 0
  let pendientes = 0
  const porcentajes: number[] = []
  const porCuaderno: (ProgresoCuaderno & { ultimaActividad: number })[] = []
  for (const c of cuadernos) {
    c.intentos.forEach((i) => sumar(i.fecha))
    c.flashcards.forEach((f) => sumar(f.repasadaEn))
    const dom = c.flashcards.filter((f) => !esPendiente(f)).length
    dominadas += dom
    pendientes += c.flashcards.length - dom
    const completos = c.intentos.filter((i) => !i.repaso).sort((a, b) => a.fecha.localeCompare(b.fecha))
    const valores = completos.map(porcentaje)
    porcentajes.push(...valores)
    const fechas = [...c.intentos.map((i) => i.fecha), ...c.flashcards.map((f) => f.repasadaEn ?? '')].filter(Boolean)
    if (!completos.length && !c.flashcards.length) continue
    porCuaderno.push({
      id: c.id,
      titulo: c.titulo,
      intentos: completos.length,
      promedio: valores.length ? redondear(valores.reduce((s, v) => s + v, 0) / valores.length) : null,
      ultimo: valores.length ? Math.round(valores[valores.length - 1]) : null,
      evolucion: completos.slice(-MAXIMO_EVOLUCION).map((i) => ({ fecha: i.fecha, porcentaje: Math.round(porcentaje(i)) })),
      dominadas: dom,
      pendientes: c.flashcards.length - dom,
      ultimaActividad: Math.max(0, ...fechas.map((f) => Date.parse(f) || 0), Date.parse(c.actualizadoEn) || 0)
    })
  }
  const dias = new Set(actividad.keys())
  const mapa: { dia: string; cantidad: number }[] = []
  for (let k = DIAS_MAPA - 1; k >= 0; k--) {
    const dia = claveDia(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - k))
    mapa.push({ dia, cantidad: actividad.get(dia) ?? 0 })
  }
  return {
    rachaDias: rachaActual(dias, hoy),
    mejorRacha: mejorRacha(dias),
    diasActivos: dias.size,
    promedioGeneral: porcentajes.length ? redondear(porcentajes.reduce((s, v) => s + v, 0) / porcentajes.length) : null,
    totalIntentos: porcentajes.length,
    flashcardsDominadas: dominadas,
    flashcardsPendientes: pendientes,
    actividad: mapa,
    porCuaderno: porCuaderno.sort((a, b) => b.ultimaActividad - a.ultimaActividad).map(({ ultimaActividad: _u, ...resto }) => resto)
  }
}
