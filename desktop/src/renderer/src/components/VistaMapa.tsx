import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Scan, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import type { MapaMental } from '@shared/tipos'
import { esTemaClaro, temaDe } from '@shared/material'
import { avisarError, useApp, valor } from '../store'
import { BotonGenerarVisual, Esqueleto, Vacio } from './Estudio'

const PALETA = ['#5AA2FF', '#41E2C8', '#FFC34F', '#FF7FB5', '#BE95FF', '#FF8248', '#7BE0FF', '#B9F27C']
const SUB_H = 38
const RAMA_GAP = 22
const X_RAMA = 190
const X_SUB = 390
const FUENTE = '600 14px Geist, "Segoe UI", sans-serif'
const FUENTE_SUB = '400 13px Geist, "Segoe UI", sans-serif'

let lienzo: CanvasRenderingContext2D | null = null
function medir(texto: string, fuente: string): number {
  lienzo ??= document.createElement('canvas').getContext('2d')
  lienzo!.font = fuente
  return lienzo!.measureText(texto).width
}
function ajustarTexto(texto: string, fuente: string, max: number): string {
  if (medir(texto, fuente) <= max) return texto
  let t = texto
  while (t.length > 4 && medir(t + '…', fuente) > max) t = t.slice(0, -1)
  return t.trimEnd() + '…'
}

interface Nodo { x: number; y: number; w: number; h: number; texto: string; completo: string; detalle?: string; color: string; lado: 1 | -1; rama: number; sub?: number }

function distribuir(mapa: MapaMental, plegadas: Set<number>, unLado = false) {
  const raizTexto = ajustarTexto(mapa.titulo, '600 17px Geist, "Segoe UI", sans-serif', 260)
  const raiz = { w: medir(raizTexto, '600 17px Geist, "Segoe UI", sans-serif') + 44, h: 54, texto: raizTexto }
  const derecha = unLado ? mapa.ramas.length : Math.ceil(mapa.ramas.length / 2)
  const ramas: Nodo[] = []
  const subs: Nodo[] = []
  for (const lado of [1, -1] as const) {
    const indices = mapa.ramas.map((_, i) => i).filter((i) => (lado === 1 ? i < derecha : i >= derecha))
    const alturas = indices.map((i) => Math.max(1, plegadas.has(i) ? 1 : mapa.ramas[i].subramas.length) * SUB_H)
    const total = alturas.reduce((a, b) => a + b, 0) + RAMA_GAP * Math.max(0, indices.length - 1)
    let y = -total / 2
    indices.forEach((i, k) => {
      const r = mapa.ramas[i]
      const color = PALETA[i % PALETA.length]
      const cy = y + alturas[k] / 2
      const texto = ajustarTexto(r.titulo, FUENTE, 170)
      const w = medir(texto, FUENTE) + 34
      ramas.push({ x: lado * X_RAMA, y: cy, w, h: 40, texto, completo: r.titulo, color, lado, rama: i })
      if (!plegadas.has(i)) {
        r.subramas.forEach((s, j) => {
          const t = ajustarTexto(s.titulo, FUENTE_SUB, 190)
          subs.push({ x: lado * X_SUB, y: y + SUB_H * j + SUB_H / 2, w: medir(t, FUENTE_SUB) + 26, h: 30, texto: t, completo: s.titulo, detalle: s.detalle, color, lado, rama: i, sub: j })
        })
      }
      y += alturas[k] + RAMA_GAP
    })
  }
  return { raiz, ramas, subs }
}

/** Borde del nodo hacia el lado de la conexión (las ramas izquierdas crecen hacia la izquierda). */
const borde = (n: Pick<Nodo, 'x' | 'w' | 'lado'>, hacia: 'entrada' | 'salida') =>
  hacia === 'entrada' ? (n.lado === 1 ? n.x : n.x) : n.lado === 1 ? n.x + n.w : n.x - n.w
const curva = (x1: number, y1: number, x2: number, y2: number) => {
  const m = (x1 + x2) / 2
  return `M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`
}

function Dibujo({ mapa, plegadas, onRama, onSub, colores, seleccion, unLado }: {
  mapa: MapaMental; plegadas: Set<number>; unLado: boolean; onRama?: (i: number) => void; onSub?: (n: Nodo) => void
  colores: { texto: string; tenue: string; raiz: string; raizTexto: string }; seleccion?: string | null
}) {
  const { raiz, ramas, subs } = useMemo(() => distribuir(mapa, plegadas, unLado), [mapa, plegadas, unLado])
  const xNodo = (n: Nodo) => (n.lado === 1 ? n.x : n.x - n.w)
  return (
    <g>
      {ramas.map((r) => (
        <path key={`c${r.rama}`} d={curva(r.lado * raiz.w / 2, 0, r.x, r.y)} stroke={r.color} strokeWidth={2.6} fill="none" strokeLinecap="round" opacity={0.9} />
      ))}
      {subs.map((s) => {
        const r = ramas.find((x) => x.rama === s.rama)!
        return <path key={`s${s.rama}-${s.sub}`} d={curva(borde(r, 'salida'), r.y, s.x, s.y)} stroke={s.color} strokeWidth={1.6} fill="none" opacity={0.65} />
      })}
      <g>
        <rect x={-raiz.w / 2} y={-raiz.h / 2} width={raiz.w} height={raiz.h} rx={18} fill={colores.raiz} />
        <text x={0} y={6} textAnchor="middle" fontFamily='Geist, "Segoe UI", sans-serif' fontSize={17} fontWeight={600} fill={colores.raizTexto}>{raiz.texto}</text>
        <title>{mapa.titulo}</title>
      </g>
      {ramas.map((r) => (
        <g key={`r${r.rama}`} className="nodo-rama" onClick={() => onRama?.(r.rama)} style={{ cursor: onRama ? 'pointer' : undefined }}>
          <rect x={xNodo(r)} y={r.y - r.h / 2} width={r.w} height={r.h} rx={12} fill={r.color} fillOpacity={0.22} stroke={r.color} strokeWidth={1.4} />
          <text x={xNodo(r) + r.w / 2} y={r.y + 5} textAnchor="middle" fontFamily='Geist, "Segoe UI", sans-serif' fontSize={14} fontWeight={600} fill={colores.texto}>{r.texto}</text>
          {plegadas.has(r.rama) && (
            <text x={r.lado === 1 ? xNodo(r) + r.w + 10 : xNodo(r) - 10} y={r.y + 5} textAnchor={r.lado === 1 ? 'start' : 'end'} fontSize={12} fill={colores.tenue}>
              +{mapa.ramas[r.rama].subramas.length}
            </text>
          )}
          <title>{`${r.completo}${onRama ? ' · clic para ocultar o mostrar sus ideas' : ''}`}</title>
        </g>
      ))}
      {subs.map((s) => {
        const clave = `${s.rama}-${s.sub}`
        return (
          <g key={`n${clave}`} onClick={() => onSub?.(s)} style={{ cursor: onSub ? 'pointer' : undefined }}>
            <rect x={xNodo(s)} y={s.y - s.h / 2} width={s.w} height={s.h} rx={9} fill={s.color} fillOpacity={seleccion === clave ? 0.3 : 0.1}
              stroke={s.color} strokeOpacity={seleccion === clave ? 1 : 0.45} />
            <text x={xNodo(s) + s.w / 2} y={s.y + 4.5} textAnchor="middle" fontFamily='Geist, "Segoe UI", sans-serif' fontSize={13} fill={colores.texto}>{s.texto}</text>
            <title>{s.detalle ? `${s.completo}: ${s.detalle}` : s.completo}</title>
          </g>
        )
      })}
    </g>
  )
}

function limites(mapa: MapaMental, plegadas: Set<number>, unLado: boolean) {
  const { raiz, ramas, subs } = distribuir(mapa, plegadas, unLado)
  const nodos = [...ramas, ...subs]
  let minX = -raiz.w / 2, maxX = raiz.w / 2, minY = -raiz.h / 2, maxY = raiz.h / 2
  for (const n of nodos) {
    const x0 = n.lado === 1 ? n.x : n.x - n.w
    minX = Math.min(minX, x0); maxX = Math.max(maxX, x0 + n.w + 30)
    minY = Math.min(minY, n.y - n.h / 2); maxY = Math.max(maxY, n.y + n.h / 2)
  }
  return { minX: minX - 30, minY: minY - 20, ancho: maxX - minX + 60, alto: maxY - minY + 40 }
}

export function VistaMapa() {
  const mapa = useApp((s) => s.cuaderno!.mapaMental)
  const titulo = useApp((s) => s.cuaderno!.titulo)
  const generando = useApp((s) => s.generando?.tipo === 'mapa_mental')
  const claro = useApp((s) => esTemaClaro(temaDe(s.preferencias)))
  const [plegadas, setPlegadas] = useState<Set<number>>(new Set())
  const [vista, setVista] = useState({ x: 0, y: 0, k: 1 })
  const [detalle, setDetalle] = useState<{ clave: string; titulo: string; texto: string } | null>(null)
  const [unLado, setUnLado] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const arrastre = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null)
  const colores = claro
    ? { texto: '#1A1430', tenue: '#5C5276', raiz: '#2A2350', raizTexto: '#FFFFFF' }
    : { texto: '#F3F2FA', tenue: '#B8B2D0', raiz: '#FFFFFF', raizTexto: '#151330' }

  const encuadrar = useCallback(() => {
    if (!mapa || !caja.current) return
    const { clientWidth: w, clientHeight: h } = caja.current
    const angosto = w / Math.max(1, h) < 1.5
    if (angosto !== unLado) setUnLado(angosto)
    const b = limites(mapa, plegadas, angosto)
    const k = Math.min(1.3, Math.max(0.3, Math.min(w / b.ancho, h / b.alto)))
    setVista({ k, x: w / 2 - (b.minX + b.ancho / 2) * k, y: h / 2 - (b.minY + b.alto / 2) * k })
  }, [mapa, plegadas, unLado])

  useEffect(() => { encuadrar() }, [mapa]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ro = new ResizeObserver(() => encuadrar())
    if (caja.current) ro.observe(caja.current)
    return () => ro.disconnect()
  }, [encuadrar])

  if (generando) return <Esqueleto />
  if (!mapa) {
    return <Vacio tipo="mapa_mental" texto="Hasta 8 ramas con 6 ideas cada una, a partir de tus fuentes. Podrás acercarlo, ocultar o mostrar ramas y guardarlo como imagen."
      accion={<BotonGenerarVisual tipo="mapa_mental" />} />
  }

  const zoom = (factor: number, cx?: number, cy?: number) => {
    const r = caja.current!.getBoundingClientRect()
    const px = cx ?? r.width / 2, py = cy ?? r.height / 2
    setVista((v) => {
      const k = Math.min(2.5, Math.max(0.25, v.k * factor))
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k }
    })
  }

  const exportar = async () => {
    try {
      const b = limites(mapa, plegadas, unLado)
      const svgDoc = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      const fondo = claro ? '#FFFFFF' : '#14122B'
      svgDoc.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      svgDoc.setAttribute('width', String(b.ancho))
      svgDoc.setAttribute('height', String(b.alto))
      svgDoc.setAttribute('viewBox', `${b.minX} ${b.minY} ${b.ancho} ${b.alto}`)
      const origen = caja.current!.querySelector('svg > g > g')
      svgDoc.innerHTML = `<rect x="${b.minX}" y="${b.minY}" width="${b.ancho}" height="${b.alto}" fill="${fondo}"/>` + (origen?.innerHTML ?? '')
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svgDoc)], { type: 'image/svg+xml' }))
      const img = new Image()
      await new Promise<void>((ok, mal) => { img.onload = () => ok(); img.onerror = () => mal(new Error('No se pudo dibujar el mapa.')); img.src = url })
      const escala = 2
      const canvas = document.createElement('canvas')
      canvas.width = b.ancho * escala
      canvas.height = b.alto * escala
      const ctx = canvas.getContext('2d')!
      ctx.scale(escala, escala)
      ctx.drawImage(img, 0, 0)
      URL.revokeObjectURL(url)
      const nombre = valor(await window.documentor.exportar.imagen(canvas.toDataURL('image/png'), `${titulo}_mapa_mental`))
      if (nombre) toast.success('Mapa mental exportado', { description: nombre })
    } catch (e) {
      avisarError(e, 'No se pudo exportar el mapa')
    }
  }

  return (
    <div className="mapa">
      <div className="mapa-barra">
        <span className="mapa-ayuda" title="Arrastra para mover · rueda del mouse para acercar · clic en una rama para ocultar o mostrar sus ideas">Clic en una rama para ocultar o mostrar sus ideas</span>
        <span className="spacer" />
        <button className="iconbtn" onClick={() => zoom(1 / 1.2)} aria-label="Alejar" title="Alejar"><ZoomOut size={16} /></button>
        <span className="val num">{Math.round(vista.k * 100)} %</span>
        <button className="iconbtn" onClick={() => zoom(1.2)} aria-label="Acercar" title="Acercar"><ZoomIn size={16} /></button>
        <button className="iconbtn" onClick={encuadrar} aria-label="Encuadrar" title="Encuadrar"><Scan size={16} /></button>
        <button className="btn" onClick={exportar}><Download size={15} />PNG</button>
        <BotonGenerarVisual tipo="mapa_mental" />
      </div>
      <div className="mapa-lienzo" ref={caja}
        onWheel={(e) => { const r = caja.current!.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top) }}
        onPointerDown={(e) => {
          if ((e.target as Element).closest('g[class], g[style]')) return
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          arrastre.current = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y }
        }}
        onPointerMove={(e) => {
          const a = arrastre.current
          if (a) setVista((v) => ({ ...v, x: a.vx + e.clientX - a.x, y: a.vy + e.clientY - a.y }))
        }}
        onPointerUp={() => { arrastre.current = null }}>
        <svg width="100%" height="100%" role="img" aria-label={`Mapa mental: ${mapa.titulo}`}>
          <g transform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}>
            <Dibujo mapa={mapa} plegadas={plegadas} unLado={unLado} colores={colores} seleccion={detalle?.clave}
              onRama={(i) => setPlegadas((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n })}
              onSub={(n) => setDetalle({ clave: `${n.rama}-${n.sub}`, titulo: n.completo, texto: n.detalle || 'Sin detalle.' })} />
          </g>
        </svg>
        {detalle && (
          <div className="mapa-detalle" role="status">
            <b>{detalle.titulo}</b><span>{detalle.texto}</span>
            <button className="iconbtn" onClick={() => setDetalle(null)} aria-label="Cerrar detalle">×</button>
          </div>
        )}
      </div>
    </div>
  )
}
