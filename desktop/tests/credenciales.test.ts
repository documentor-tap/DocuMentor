import { describe, expect, it } from 'vitest'
import { analizarClaveAnon, limpiarClave, normalizarUrlSupabase, proyectoDeUrl } from '../src/main/credenciales'

const jwt = (carga: Record<string, unknown>) =>
  ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', Buffer.from(JSON.stringify(carga)).toString('base64url'), 'firma_de_prueba'].join('.')

describe('normalizarUrlSupabase', () => {
  it.each([
    ['https://abcdefghij.supabase.co', 'https://abcdefghij.supabase.co'],
    ['  https://abcdefghij.supabase.co/  ', 'https://abcdefghij.supabase.co'],
    ['https://abcdefghij.supabase.co/rest/v1', 'https://abcdefghij.supabase.co'],
    ['https://abcdefghij.supabase.co/rest/v1/', 'https://abcdefghij.supabase.co'],
    ['https://abcdefghij.supabase.co/rest/v1/cuadernos_respaldo?select=id', 'https://abcdefghij.supabase.co'],
    ['https://ABCDEFGHIJ.supabase.co//', 'https://abcdefghij.supabase.co'],
    ['abcdefghij.supabase.co', 'https://abcdefghij.supabase.co'],
    ['"https://abcdefghij.supabase.co"\n', 'https://abcdefghij.supabase.co'],
    ['https://abcdefghij​.supabase.co', 'https://abcdefghij.supabase.co'],
    ['https://supabase.com/dashboard/project/abcdefghij/settings/api', 'https://abcdefghij.supabase.co'],
    ['http://localhost:54321', 'http://localhost:54321']
  ])('%j → %s', (entrada, esperado) => {
    const r = normalizarUrlSupabase(entrada)
    expect(r.error).toBeNull()
    expect(r.url).toBe(esperado)
  })

  it('rechaza http fuera de localhost, rutas ajenas y texto inválido', () => {
    expect(normalizarUrlSupabase('http://abcdefghij.supabase.co').error).toMatch(/https/)
    expect(normalizarUrlSupabase('https://abcdefghij.supabase.co/auth/v1').error).toMatch(/auth\/v1/)
    expect(normalizarUrlSupabase('https://').error).toBeTruthy()
    expect(normalizarUrlSupabase('').url).toBe('')
    expect(normalizarUrlSupabase('').error).toBeNull()
  })

  it('reconoce el proyecto en la URL', () => {
    expect(proyectoDeUrl('https://abcdefghij.supabase.co')).toBe('abcdefghij')
    expect(proyectoDeUrl('http://localhost:54321')).toBeNull()
  })
})

describe('claves', () => {
  it('limpiarClave quita espacios, saltos, invisibles, comillas y "Bearer"', () => {
    expect(limpiarClave('  sk-or-v1-abc\n')).toBe('sk-or-v1-abc')
    expect(limpiarClave('Bearer sk-or-v1-abc')).toBe('sk-or-v1-abc')
    expect(limpiarClave('"eyJa.b​.c"')).toBe('eyJa.b.c')
    expect(limpiarClave('eyJa.\r\nb.c')).toBe('eyJa.b.c')
  })

  it('acepta la clave anon (JWT) y lee su proyecto', () => {
    const r = analizarClaveAnon(`  ${jwt({ role: 'anon', ref: 'abcdefghij' })}\n`)
    expect(r.error).toBeNull()
    expect(r.proyecto).toBe('abcdefghij')
    expect(r.clave.startsWith('eyJ')).toBe(true)
  })

  it('acepta las claves publishable nuevas', () => {
    expect(analizarClaveAnon('sb_publishable_abc123').error).toBeNull()
  })

  it('rechaza service_role, sb_secret y claves incompletas', () => {
    const sr = analizarClaveAnon(jwt({ role: 'service_role', ref: 'abcdefghij' }))
    expect(sr.error).toMatch(/service_role/)
    expect(sr.clave).toBe('')
    expect(analizarClaveAnon('sb_secret_xyz').error).toMatch(/secreta/)
    expect(analizarClaveAnon('eyJhbGciOiJIUzI1NiJ9.incompleta').error).toMatch(/formato/)
  })
})
