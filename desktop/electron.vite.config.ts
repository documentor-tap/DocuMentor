import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'

/** En producción el renderer solo puede cargar código propio (sin eval ni scripts remotos). */
function politicaSeguridad(): Plugin {
  return {
    name: 'documentor-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'"
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    }
  }
}

/**
 * Supabase integrado en la compilación: la app instalada ya trae la conexión y el usuario no configura nada.
 * Los valores se leen al compilar (nunca se escriben en el código fuente), en este orden:
 *   1. Variables SUPABASE_URL y SUPABASE_ANON_KEY (o un archivo .env / .env.local, que están en .gitignore).
 *   2. supabase.url y supabase.anon.key del documentor.properties de la carpeta del proyecto Java (también en .gitignore).
 * La clave anónima de Supabase es pública por diseño; la protección de los datos la dan las reglas RLS.
 */
function supabaseIntegrado(mode: string): { url: string; clave: string } {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  let url = (env.SUPABASE_URL ?? '').trim()
  let clave = (env.SUPABASE_ANON_KEY ?? '').trim()
  const props = resolve('..', 'documentor.properties')
  if ((!url || !clave) && existsSync(props)) {
    for (const linea of readFileSync(props, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(supabase\.url|supabase\.anon\.key)\s*[=:]\s*(.*?)\s*$/.exec(linea)
      if (!m) continue
      const v = m[2].replace(/\\(.)/g, '$1')   // escapes de .properties (https\://…)
      if (m[1] === 'supabase.url' && !url) url = v
      if (m[1] === 'supabase.anon.key' && !clave) clave = v
    }
  }
  return { url: url.replace(/\/+$/, ''), clave }
}

export default defineConfig(({ mode }) => {
  const nube = supabaseIntegrado(mode)
  return {
  main: {
    resolve: { alias: { '@shared': resolve('src/shared') } },
    define: {
      __SUPABASE_URL__: JSON.stringify(nube.url),
      __SUPABASE_ANON_KEY__: JSON.stringify(nube.clave)
    }
  },
  preload: {
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    resolve: { alias: { '@shared': resolve('src/shared'), '@': resolve('src/renderer/src') } },
    plugins: [react(), tailwindcss(), politicaSeguridad()]
  }
  }
})
