import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

// configuracion.ts importa electron; para leer y escribir properties basta con un sustituto mínimo.
vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getAppPath: () => tmpdir() }, safeStorage: { isEncryptionAvailable: () => false } }))

const ID = 'abcd1234-1111-2222-3333-444455556666'
const OTRO = 'feed5678-aaaa-bbbb-cccc-ddddeeeeffff'
const carpeta = () => mkdtempSync(join(tmpdir(), 'dm-props-'))

describe('ID de dispositivo compartido con la v1.2', () => {
  it('lee usuario.device.id de documentor.properties y descarta valores inválidos', async () => {
    const { idDeProperties } = await import('../src/main/configuracion')
    const dir = carpeta()
    const ok = join(dir, 'ok.properties')
    writeFileSync(ok, `# DocuMentor\r\nopenrouter.api=sk-or-v1-x\r\nusuario.device.id = ${ID}\r\n`)
    expect(idDeProperties(ok)).toBe(ID)
    const malo = join(dir, 'malo.properties')
    writeFileSync(malo, 'usuario.device.id=no valido; DROP\n')
    expect(idDeProperties(malo)).toBeNull()
    expect(idDeProperties(join(dir, 'no-existe.properties'))).toBeNull()
  })

  it('agrega el ID sin tocar el resto del archivo (CRLF y acentos en ISO-8859-1)', async () => {
    const { guardarIdEnProperties, idDeProperties } = await import('../src/main/configuracion')
    const ruta = join(carpeta(), 'documentor.properties')
    const original = Buffer.from('# configuración\r\nopenrouter.api_key=sk-or-v1-secreta\r\nopenrouter.timeout_segundos=90', 'latin1')
    writeFileSync(ruta, original)
    guardarIdEnProperties(ruta, ID)
    const tras = readFileSync(ruta)
    expect(tras.subarray(0, original.length).equals(original)).toBe(true)
    expect(tras.toString('latin1').endsWith(`\r\nusuario.device.id=${ID}\r\n`)).toBe(true)
    expect(idDeProperties(ruta)).toBe(ID)
  })

  it('reemplaza un ID anterior en su misma línea y crea el archivo si no existe', async () => {
    const { guardarIdEnProperties, idDeProperties } = await import('../src/main/configuracion')
    const ruta = join(carpeta(), 'documentor.properties')
    writeFileSync(ruta, `a=1\nusuario.device.id: ${OTRO}\nb=2\n`, 'latin1')
    guardarIdEnProperties(ruta, ID)
    expect(readFileSync(ruta, 'latin1')).toBe(`a=1\nusuario.device.id=${ID}\nb=2\n`)
    const nueva = join(carpeta(), 'sub', 'documentor.properties')
    guardarIdEnProperties(nueva, ID)
    expect(idDeProperties(nueva)).toBe(ID)
    expect(() => guardarIdEnProperties(nueva, 'x;y')).toThrow()
  })
})
