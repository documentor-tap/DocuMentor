/** Reglas puras de la sincronización v2.1: conflictos, filas y compatibilidad con la v1.2. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { crearCuaderno } from '../src/shared/material'

vi.mock('electron', () => ({ app: { getPath: () => '.', getAppPath: () => '.', isReady: () => false }, safeStorage: { isEncryptionAvailable: () => false }, net: {} }))

const ID = 'abcd1234-1111-2222-3333-444455556666'
const USER = '11111111-2222-4333-8444-555555555555'

describe('Resolución de conflictos por actualizado_en', () => {
  it('gana el más reciente y respeta lo ya respaldado', async () => {
    const { decidirCuaderno } = await import('../src/main/nube/sincronizador')
    const t = (h: number) => new Date(Date.UTC(2026, 11, 1, h)).toISOString()
    expect(decidirCuaderno(t(10), null, undefined)).toBe('subir')
    expect(decidirCuaderno(t(10), null, t(10))).toBe('nada')
    expect(decidirCuaderno(t(10), null, t(9))).toBe('subir')
    expect(decidirCuaderno(t(10), { actualizadoEn: t(12), eliminado: false }, t(10))).toBe('bajar')
    expect(decidirCuaderno(t(12), { actualizadoEn: t(10), eliminado: false }, t(10))).toBe('subir')
    expect(decidirCuaderno(t(10), { actualizadoEn: t(10), eliminado: false }, undefined)).toBe('nada')
    // Borrado en otro equipo: no se resucita salvo que aquí se editara después
    expect(decidirCuaderno(t(10), { actualizadoEn: t(11), eliminado: true }, t(10))).toBe('nada')
    expect(decidirCuaderno(t(12), { actualizadoEn: t(11), eliminado: true }, t(10))).toBe('subir')
  })
})

describe('Filas de cuadernos_respaldo', () => {
  const c = { ...crearCuaderno('Requisitos de software', ID), flashcards: [{ pregunta: '¿Qué es?', respuesta: 'Algo' }] }

  it('formato v1.2: mismas columnas que la versión Java (sin columnas nuevas)', async () => {
    const { filaCuaderno } = await import('../src/main/nube/sincronizador')
    const f = filaCuaderno(c, 'dev-12345678', USER, false)
    expect(Object.keys(f).sort()).toEqual(['actualizado_en', 'contenido_json', 'device_id', 'id', 'resumen_fuentes', 'titulo'])
  })

  it('formato v2.1: agrega user_id con sesión, clave, resumen y eliminado=false', async () => {
    const { filaCuaderno } = await import('../src/main/nube/sincronizador')
    const f = filaCuaderno(c, 'dev-12345678', USER, true)
    expect(f).toMatchObject({ user_id: USER, eliminado: false, device_id: 'dev-12345678' })
    expect(f.clave_materia).toMatch(/^[A-Z]{3}-\d{3}$/)
    expect(f.resumen_meta).toMatchObject({ version: '2.1', flashcards: 1, preguntas: 0 })
  })

  it('sin sesión no manda user_id (no le quita el dueño a un cuaderno reclamado)', async () => {
    const { filaCuaderno } = await import('../src/main/nube/sincronizador')
    expect('user_id' in filaCuaderno(c, 'dev-12345678', null, true)).toBe(false)
  })

  it('recorta el texto del documento a 50 000 caracteres', async () => {
    const { filaCuaderno } = await import('../src/main/nube/sincronizador')
    const largo = { ...c, documento: { nombre: 'a.txt', ruta: null, texto: 'x'.repeat(60_000) } }
    const doc = (filaCuaderno(largo, 'dev-12345678', null, false).contenido_json as any).documento
    expect(doc.texto.length).toBe(50_000)
    expect(doc.textoRecortado).toBe(true)
  })
})

describe('Preferencias y esquema', () => {
  it('lee preferencias remotas v2.1 (tema completo y layout) y de la v1.2 (claro/oscuro)', async () => {
    const { preferenciasDesdeFila } = await import('../src/main/nube/sincronizador')
    expect(preferenciasDesdeFila({ tema: 'claro', escala_fuente: 1.1, densidad: 'compacta', modelo_preferido: null,
      escala_texto: 1.2, layout_modulos: { orden: ['estudio', 'kardex'], tema: 'terracota' } }))
      .toEqual({ escalaFuente: 1.2, densidad: 'compacta', modeloPreferido: null, layoutModulos: [['estudio'], ['kardex'], ['fuentes'], ['asistente']], tema: 'terracota', escena: 'amanecer' })
    expect(preferenciasDesdeFila({ tema: 'oscuro', escala_fuente: 1, layout_modulos: {} })).toMatchObject({ tema: 'pizarra', escena: 'noche' })
    // Un modelo de pago que llegara de la nube se ignora
    expect('modeloPreferido' in preferenciasDesdeFila({ modelo_preferido: 'openai/gpt-5' })).toBe(false)
  })

  it('reconoce el error de columna inexistente (base sin el esquema v2.1)', async () => {
    const { esErrorDeColumna } = await import('../src/main/nube/sincronizador')
    expect(esErrorDeColumna('42703', 'column cuadernos_respaldo.user_id does not exist')).toBe(true)
    expect(esErrorDeColumna('PGRST204', "Could not find the 'eliminado' column of 'cuadernos_respaldo'")).toBe(true)
    expect(esErrorDeColumna('42501', 'new row violates row-level security policy')).toBe(false)
  })
})

describe('supabase/schema_v2.1.sql', () => {
  const sql = readFileSync(join(__dirname, '..', 'supabase', 'schema_v2.1.sql'), 'utf8').toLowerCase()
  // Quita los comentarios para revisar solo las sentencias
  const sentencias = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')

  it('es aditivo: no borra ni renombra columnas o tablas de la v1.2', () => {
    expect(sentencias).not.toMatch(/drop\s+column|drop\s+table|rename\s+(column|to)|truncate|delete\s+from/)
    for (const col of ['device_id', 'titulo', 'resumen_fuentes', 'contenido_json', 'escala_fuente', 'porcentaje', 'fecha_intento']) {
      expect(sentencias).toContain(col)
    }
  })

  it('crea tablas, columnas, trigger y políticas de la v2.1', () => {
    for (const s of [
      'create table if not exists public.perfiles', 'create table if not exists public.dispositivos_usuario',
      'add column if not exists user_id', 'add column if not exists clave_materia', 'add column if not exists resumen_meta',
      'add column if not exists eliminado', 'add column if not exists layout_modulos', 'add column if not exists escala_texto',
      'add column if not exists calificacion', 'create trigger on_auth_user_created', 'auth.uid()', 'documentor_device_id()',
      'enable row level security', 'create policy "acceso_cuadernos_v21"'
    ]) expect(sentencias).toContain(s)
  })

  it('nunca da permisos a la service_role ni a public', () => {
    expect(sentencias).not.toMatch(/grant .* to (public|service_role)/)
  })
})
