import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { leerDocumento } from '../src/main/documentos'

const carpetaRubrica = join(__dirname, '..', '..', '..', 'contexto', 'rubrica')
const pdf = existsSync(carpetaRubrica) ? readdirSync(carpetaRubrica).find((f) => f.endsWith('.pdf')) : undefined

describe('lectura de documentos', () => {
  it('lee .txt en UTF-8 y en ANSI (Windows-1252)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dm-'))
    writeFileSync(join(dir, 'utf8.txt'), 'Validación\r\n\r\n\r\n\r\nañadir')
    writeFileSync(join(dir, 'ansi.txt'), Buffer.from([0x56, 0x61, 0x6c, 0x69, 0x64, 0x61, 0x63, 0x69, 0xf3, 0x6e]))
    expect((await leerDocumento(join(dir, 'utf8.txt'))).texto).toBe('Validación\n\nañadir')
    expect((await leerDocumento(join(dir, 'ansi.txt'))).texto).toBe('Validación')
  })
  it('rechaza formatos no soportados', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dm-'))
    writeFileSync(join(dir, 'x.docx'), 'x')
    await expect(leerDocumento(join(dir, 'x.docx'))).rejects.toThrow(/no soportado/)
  })
  it.skipIf(!pdf)('extrae texto de un PDF real con pdf.js', async () => {
    const doc = await leerDocumento(join(carpetaRubrica, pdf!))
    expect(doc.texto.length).toBeGreaterThan(200)
  })
})
