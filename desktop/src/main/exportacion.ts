/**
 * Exportación del material (porta ExportadorMaterial de la v1.2): flashcards y examen en TXT/CSV,
 * infografía en HTML imprimible o PDF, y mapa/infografía en PNG (la imagen la dibuja la interfaz).
 */
import { BrowserWindow } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import type { Cuaderno, Flashcard, Infografia, PreguntaExamen } from '@shared/tipos'
import { letraOpcion, tipoDe } from '@shared/material'
import { NOMBRE_REACTIVO } from '@shared/preset'
import { MAXIMO_BYTES_IMPORTACION, empaquetarCuaderno } from '@shared/intercambio'

const fechaHora = () => new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })
const csv = (...campos: string[]) => campos.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',') + '\r\n'
const BOM = '﻿'

function encabezado(titulo: string, documento: string, total: number): string {
  return `DocuMentor · ${titulo}\nDocumento: ${documento}\nElementos: ${total}\nGenerado: ${fechaHora()}\n${'='.repeat(60)}\n\n`
}

export async function exportarFlashcards(lista: Flashcard[], destino: string, documento: string): Promise<void> {
  let salida: string
  if (destino.toLowerCase().endsWith('.csv')) {
    salida = BOM + csv('Numero', 'Pregunta', 'Respuesta') + lista.map((f, i) => csv(String(i + 1), f.pregunta, f.respuesta)).join('')
  } else {
    salida = encabezado('FLASHCARDS', documento, lista.length) +
      lista.map((f, i) => `Tarjeta ${i + 1}\nP: ${f.pregunta}\nR: ${f.respuesta.replace(/\n/g, '\n   ')}\n\n`).join('')
  }
  await writeFile(destino, salida, 'utf8')
}

/** Respuesta correcta en texto, para los tres tipos de reactivo. */
export function respuestaCorrecta(p: PreguntaExamen): string {
  if (tipoDe(p) === 'abierta') return p.respuestaModelo ?? ''
  return p.opciones[p.correcta] ?? ''
}

export async function exportarExamen(lista: PreguntaExamen[], destino: string, documento: string): Promise<void> {
  let salida: string
  if (destino.toLowerCase().endsWith('.csv')) {
    salida = BOM + csv('Numero', 'Tipo', 'Enunciado', 'Opcion A', 'Opcion B', 'Opcion C', 'Opcion D', 'Respuesta correcta', 'Texto de la respuesta correcta', 'Conceptos clave') +
      lista.map((p, i) => {
        const tipo = tipoDe(p)
        const ops = [0, 1, 2, 3].map((k) => p.opciones[k] ?? '')
        const letra = tipo === 'abierta' ? '' : letraOpcion(p.correcta)
        return csv(String(i + 1), NOMBRE_REACTIVO[tipo], p.enunciado, ...ops, letra, respuestaCorrecta(p), (p.conceptosClave ?? []).join('; '))
      }).join('')
  } else {
    salida = encabezado('EXAMEN', documento, lista.length) + 'Las respuestas correctas van marcadas con [X].\n\n' +
      lista.map((p, i) => {
        const tipo = tipoDe(p)
        const cab = `${i + 1}. ${tipo === 'opcion' ? '' : `[${NOMBRE_REACTIVO[tipo]}] `}${p.enunciado}\n`
        if (tipo === 'abierta') {
          return cab + `   Respuesta modelo: ${p.respuestaModelo}\n   Conceptos clave: ${(p.conceptosClave ?? []).join(', ')}\n\n`
        }
        return cab + p.opciones.map((o, k) =>
          `  ${k === p.correcta ? '[X]' : '[ ]'} ${letraOpcion(k)}) ${o}${k === p.correcta ? '   <-- RESPUESTA CORRECTA' : ''}\n`).join('') +
          (p.justificacion ? `   Justificación: ${p.justificacion}\n` : '') + '\n'
      }).join('') +
      'CLAVE DE RESPUESTAS\n' + lista.map((p, i) => tipoDe(p) === 'abierta'
        ? `${i + 1}) (abierta) ${p.respuestaModelo}\n`
        : `${i + 1}) ${letraOpcion(p.correcta)}  ${p.opciones[p.correcta]}\n`).join('')
  }
  await writeFile(destino, salida, 'utf8')
}

const html = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function infografiaHtml(info: Infografia, documento: string): string {
  const colores = ['#F2687F', '#2FC79A', '#FFB45E', '#5AA2FF', '#BE95FF', '#FF7FB5']
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(info.titulo)} · DocuMentor</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:32px 16px;background:#F4F1F8;color:#1A1430;font-family:'Segoe UI',system-ui,sans-serif}
.lamina{max-width:980px;margin:0 auto}
.encabezado{background:linear-gradient(120deg,#3A2F6E,#B5627F 60%,#F09A66);color:#fff;border-radius:22px;padding:30px 32px}
.encabezado h1{margin:0;font-size:30px;letter-spacing:-.02em}.encabezado p{margin:8px 0 0;opacity:.9;font-size:15px}
.datos{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin:18px 0}
.tarjeta{background:#fff;border:1px solid #E4DDEE;border-radius:18px;padding:18px 20px;break-inside:avoid}
.valor{font-size:30px;font-weight:700;letter-spacing:-.02em}.etiqueta{color:#4D4467;font-size:14px;margin-top:4px}
.secciones{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.seccion h2{margin:0 0 10px;font-size:17px}.seccion ul{margin:0;padding-left:18px;line-height:1.55}
.conclusion{margin-top:16px;background:#1A1430;color:#fff;border-radius:18px;padding:18px 22px;font-size:15px}
.pie{margin-top:18px;color:#6B6386;font-size:12px;text-align:center}
@media print{body{background:#fff;padding:0}.tarjeta,.encabezado,.conclusion{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><main class="lamina">
<header class="encabezado"><h1>${html(info.titulo)}</h1>${info.subtitulo ? `<p>${html(info.subtitulo)}</p>` : ''}</header>
${info.datosClave.length ? `<section class="datos">${info.datosClave.map((d, i) =>
    `<div class="tarjeta" style="border-top:5px solid ${colores[i % colores.length]}"><div class="valor" style="color:${colores[i % colores.length]}">${html(d.valor)}</div><div class="etiqueta">${html(d.etiqueta)}</div></div>`).join('')}</section>` : ''}
<section class="secciones">${info.secciones.map((s, i) =>
    `<div class="tarjeta seccion" style="border-left:5px solid ${colores[(i + 2) % colores.length]}"><h2>${html(s.titulo)}</h2><ul>${s.puntos.map((p) => `<li>${html(p)}</li>`).join('')}</ul></div>`).join('')}</section>
${info.conclusion ? `<div class="conclusion"><strong>En síntesis:</strong> ${html(info.conclusion)}</div>` : ''}
<p class="pie">Generado con DocuMentor · ${html(documento)} · ${html(fechaHora())}</p>
</main></body></html>`
}

export async function exportarInfografiaHtml(info: Infografia, destino: string, documento: string): Promise<void> {
  await writeFile(destino, infografiaHtml(info, documento), 'utf8')
}

export async function exportarInfografiaPdf(info: Infografia, destino: string, documento: string): Promise<void> {
  const ventana = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await ventana.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(infografiaHtml(info, documento))}`)
    const pdf = await ventana.webContents.printToPDF({ printBackground: true, pageSize: 'Letter', margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } })
    await writeFile(destino, pdf)
  } finally {
    ventana.destroy()
  }
}

export async function guardarPng(dataUrl: string, destino: string): Promise<void> {
  const prefijo = 'data:image/png;base64,'
  if (!dataUrl.startsWith(prefijo)) throw new Error('La imagen no es un PNG válido.')
  await writeFile(destino, Buffer.from(dataUrl.slice(prefijo.length), 'base64'))
}

// ------------------------------------------------------------------ v2.2 · cuaderno portable

export async function exportarCuaderno(c: Cuaderno, destino: string, versionApp: string): Promise<void> {
  await writeFile(destino, JSON.stringify(empaquetarCuaderno(c, versionApp), null, 2), 'utf8')
}

/** Lee el JSON de un archivo a importar (con tope de tamaño). La validación la hace prepararImportacion. */
export async function leerArchivoImportacion(ruta: string): Promise<unknown> {
  const info = await stat(ruta).catch(() => null)
  if (!info?.isFile()) throw new Error('No se encontró el archivo.')
  if (info.size > MAXIMO_BYTES_IMPORTACION) throw new Error('El archivo es demasiado grande para ser un cuaderno (máximo 60 MB).')
  const texto = (await readFile(ruta, 'utf8')).replace(/^\uFEFF/, '')
  try {
    return JSON.parse(texto)
  } catch {
    throw new Error('El archivo no es un cuaderno exportado de DocuMentor.')
  }
}
