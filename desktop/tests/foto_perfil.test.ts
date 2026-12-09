// Foto de perfil (v2.3): validación del data URL y copia local por usuario.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const carpeta = mkdtempSync(join(tmpdir(), 'dm-foto-'))
vi.mock('electron', () => ({ app: { getPath: () => carpeta } }))
const { validarFoto, fotoMostrable, fotoLocal, guardarFotoLocal, _reiniciarFotos, MAXIMO_FOTO } = await import('../src/main/nube/fotoPerfil')

const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=='

describe('foto de perfil', () => {
  beforeEach(() => _reiniciarFotos())

  it('acepta JPEG, PNG y WebP pequeños, y null para quitarla', () => {
    expect(validarFoto(JPG)).toBe(JPG)
    expect(validarFoto('data:image/png;base64,iVBORw0KGgo=')).toMatch(/^data:image\/png/)
    expect(validarFoto(null)).toBeNull()
  })

  it('rechaza otros formatos, SVG, texto y fotos demasiado grandes', () => {
    expect(() => validarFoto('data:image/svg+xml;base64,PHN2Zz4=')).toThrow()
    expect(() => validarFoto('https://ejemplo.mx/foto.jpg')).toThrow()
    expect(() => validarFoto('<img src=x onerror=alert(1)>')).toThrow()
    expect(() => validarFoto(123)).toThrow()
    expect(() => validarFoto('data:image/jpeg;base64,' + 'A'.repeat(MAXIMO_FOTO))).toThrow(/grande/)
  })

  it('solo muestra data URL válidos o https', () => {
    expect(fotoMostrable(JPG)).toBe(JPG)
    expect(fotoMostrable('https://cdn.ejemplo.mx/a.png')).toBe('https://cdn.ejemplo.mx/a.png')
    expect(fotoMostrable('http://inseguro.mx/a.png')).toBeNull()
    expect(fotoMostrable('javascript:alert(1)')).toBeNull()
    expect(fotoMostrable(null)).toBeNull()
  })

  it('guarda la foto por usuario y distingue «quitada» de «desconocida»', () => {
    expect(fotoLocal('u1')).toBeUndefined()
    guardarFotoLocal('u1', JPG)
    guardarFotoLocal('u2', null)
    _reiniciarFotos()  // se vuelve a leer del disco
    expect(fotoLocal('u1')).toBe(JPG)
    expect(fotoLocal('u2')).toBeNull()
    expect(fotoLocal('u3')).toBeUndefined()
  })
})
