/** supabase/datos_ejemplo.sql: los cuadernos de ejemplo deben ser cuadernos válidos para la app. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cuadernoDesdeJson, flashcardValida, preguntaValida } from '../src/shared/material'

const sql = readFileSync('supabase/datos_ejemplo.sql', 'utf8')
const bloques = [...sql.matchAll(/\$json\$(.*?)\$json\$/gs)].map((m) => JSON.parse(m[1]))

describe('Datos de ejemplo de Supabase', () => {
  it('trae dos cuadernos completos que la app puede abrir', () => {
    expect(bloques).toHaveLength(2)
    for (const json of bloques) {
      const c = cuadernoDesdeJson(json)
      expect(c.documento?.texto.length).toBeGreaterThan(200)
      expect(c.flashcards.length).toBeGreaterThan(4)
      expect(c.flashcards.every(flashcardValida)).toBe(true)
      expect(c.examen.length).toBeGreaterThan(4)
      expect(c.examen.every(preguntaValida)).toBe(true)
      expect(c.mapaMental?.ramas.length).toBeGreaterThan(0)
      expect(c.infografia).not.toBeNull()
      expect(c.intentos.length).toBeGreaterThan(0)
    }
  })

  it('no contiene claves ni correos reales', () => {
    expect(sql).not.toMatch(/sk-or-v1|service_role|eyJhbGci/)
    expect(sql).toMatch(/correo_demo text := '';/)
  })
})
