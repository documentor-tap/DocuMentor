import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { claveCuaderno, NOMBRE_TEMA, TEMAS, temaDe } from '@shared/material'
import { usarDisenoOriginal, useApp } from '../store'
import { abrirDocumento } from './Fuentes'

interface Comando { grupo: string; clave?: string; titulo: string; atajo?: string; ejecutar: () => void }

/** Paleta de comandos: sin animación de apertura (se usa muchas veces al día). */
export function Paleta() {
  const abierta = useApp((s) => s.paletaAbierta)
  const lista = useApp((s) => s.lista)
  const cuaderno = useApp((s) => s.cuaderno)
  const preferencias = useApp((s) => s.preferencias)
  const original = usarDisenoOriginal()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  const s = useApp.getState()

  const comandos = useMemo<Comando[]>(() => [
    ...lista.map((r) => ({ grupo: 'Cuadernos', clave: claveCuaderno(r), titulo: r.titulo, ejecutar: () => s.abrirCuaderno(r.id) })),
    { grupo: 'Acciones', titulo: 'Nuevo cuaderno', atajo: 'Ctrl N', ejecutar: () => s.nuevoCuaderno() },
    { grupo: 'Acciones', titulo: 'Abrir documento', atajo: 'Ctrl O', ejecutar: abrirDocumento },
    { grupo: 'Acciones', titulo: 'Agregar fuentes (archivo, PDF de contexto o texto)', ejecutar: () => s.abrirAgregarFuentes('principal') },
    { grupo: 'Acciones', titulo: 'Importar un cuaderno desde un archivo', ejecutar: () => s.importarCuaderno() },
    ...(cuaderno ? [{ grupo: 'Acciones', titulo: 'Exportar este cuaderno a un archivo', ejecutar: () => s.exportarCuaderno(cuaderno.id) }] : []),
    { grupo: 'Vista', titulo: 'Mi Progreso', ejecutar: () => s.set({ progresoAbierto: true }) },
    ...(cuaderno ? [
      { grupo: 'Acciones', titulo: 'Generar flashcards', ejecutar: () => s.generar('flashcards') },
      { grupo: 'Acciones', titulo: 'Generar examen', ejecutar: () => s.generar('examen') },
      { grupo: 'Acciones', titulo: 'Generar mapa mental', ejecutar: () => s.generar('mapa_mental') },
      { grupo: 'Acciones', titulo: 'Generar infografía', ejecutar: () => s.generar('infografia') }
    ] : []),
    ...TEMAS.filter((t) => t !== temaDe(preferencias)).map((t) => ({
      grupo: 'Vista', titulo: `Tema: ${NOMBRE_TEMA[t]}`, ejecutar: () => s.setPreferencias({ tema: t })
    })),
    { grupo: 'Vista', titulo: 'Mostrar u ocultar cuadernos', atajo: 'Ctrl B', ejecutar: () => s.alternarKardex() },
    { grupo: 'Vista', titulo: 'Mostrar u ocultar el asistente', atajo: 'Ctrl J', ejecutar: () => s.alternarAsistente() },
    ...(cuaderno ? [{ grupo: 'Vista', titulo: 'Mostrar u ocultar fuentes', atajo: 'Ctrl Mayús F', ejecutar: () => s.alternarFuentes() }] : []),
    { grupo: 'Vista', titulo: original ? 'Restaurar diseño original (ya está activo)' : 'Restaurar diseño original', ejecutar: () => s.restaurarLayout() },
    { grupo: 'Ayuda', titulo: 'Tutorial / Guía', ejecutar: () => s.set({ tutorialAbierto: true }) },
    { grupo: 'Ayuda', titulo: 'Atajos de teclado', atajo: 'Ctrl /', ejecutar: () => s.abrirConfig('atajos') },
    { grupo: 'Ayuda', titulo: 'Estado del sistema', ejecutar: () => s.set({ estadoAbierto: true }) },
    { grupo: 'Ajustes', titulo: 'Configuración y API key', atajo: 'Ctrl ,', ejecutar: () => s.abrirConfig() },
    { grupo: 'Ajustes', titulo: 'Sincronizar con la nube', ejecutar: () => s.sincronizar(false) },
    { grupo: 'Ajustes', titulo: 'Perfil y nube (cuenta)', ejecutar: () => s.set({ perfilAbierto: true }) }
  ], [lista, cuaderno, preferencias, s])

  const filtrados = comandos.filter((c) => `${c.titulo} ${c.clave ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))

  useEffect(() => {
    if (abierta) { setQ(''); setSel(0); setTimeout(() => entrada.current?.focus()) }
  }, [abierta])

  if (!abierta) return null
  const cerrar = () => s.set({ paletaAbierta: false })
  const ejecutar = (c: Comando | undefined) => { if (!c) return; cerrar(); c.ejecutar() }
  let grupo = ''
  return (
    <div className="palette-bg open" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar() }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
        <input ref={entrada} value={q} placeholder="Busca un cuaderno o un comando" aria-label="Buscar comando"
          onChange={(e) => { setQ(e.target.value); setSel(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((v) => Math.min(filtrados.length - 1, v + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((v) => Math.max(0, v - 1)) }
            // preventDefault evita que el keypress del mismo Enter active un botón del diálogo que se abre
            if (e.key === 'Enter') { e.preventDefault(); ejecutar(filtrados[sel]) }
            if (e.key === 'Escape') cerrar()
          }} />
        <ul role="listbox">
          {filtrados.map((c, i) => {
            const cab = c.grupo !== grupo ? <li className="grp" role="presentation">{(grupo = c.grupo)}</li> : null
            return (
              <Fragment key={`${c.grupo}-${c.titulo}-${i}`}>
                {cab}
                <li role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => ejecutar(c)}>
                  <span className="mono">{c.clave ?? ''}</span>{c.titulo}{c.atajo && <kbd>{c.atajo}</kbd>}
                </li>
              </Fragment>
            )
          })}
          {!filtrados.length && <li className="grp" role="presentation">Sin resultados</li>}
        </ul>
      </div>
    </div>
  )
}
