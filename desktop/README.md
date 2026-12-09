# DocuMentor v2.3.0 · App de escritorio (Electron)

Versión final (2.3.0) de DocuMentor: app de escritorio para Windows que convierte documentos TXT y PDF en
flashcards, exámenes (opción múltiple, verdadero/falso y respuesta abierta), mapa mental e infografía con IA
gratuita (OpenRouter `:free`), IA local opcional (Ollama) o un simulador local sin Internet.
La v1.2 en Java Swing (raíz del repositorio) no se modificó; ambas leen y escriben los mismos cuadernos
(`~/.documentor/cuadernos/<id>.json`), así que un cuaderno creado en una se abre en la otra.

Stack: Electron 45 · electron-vite · React 19 · TypeScript · Tailwind CSS 4 · electron-builder ·
Supabase (PostgreSQL + Auth, opcional).

## Instalación rápida (usuario final)

1. Ejecuta `DocuMentor-Setup-2.3.0.exe` (Windows 10/11 de 64 bits). Si SmartScreen avisa, elige
   «Más información → Ejecutar de todas formas» (el instalador no está firmado).
2. Abre DocuMentor. Sin configurar nada ya funciona con el **simulador local**.
3. Opcional: **Configuración → OpenRouter** para pegar una API key gratuita (<https://openrouter.ai/keys>) o
   **Configuración → Ollama** si tienes Ollama instalado.

## Preparar el proyecto desde el código (otro desarrollador)

Requisitos: Windows 10/11, **Node.js 20 o superior** (probado con Node 24 y npm 11) y Git. La base de datos es
opcional.

| Paso | Qué hacer |
|---|---|
| 1. Dependencias | `cd desktop` y `npm install` (descarga Electron; ver nota abajo si no lo hace). |
| 2. Configuración | Copia `.env.example` como `.env.local`. Déjalo sin valores para trabajar solo en local. |
| 3. Base de datos (opcional) | Sigue [`supabase/README.md`](supabase/README.md): crea el proyecto en Supabase, ejecuta `supabase/schema_v2.1.sql`, configura los correos y pega `SUPABASE_URL` y `SUPABASE_ANON_KEY` en `.env.local`. |
| 4. Ejecutar | `npm run dev` abre la app con recarga en caliente. |
| 5. Datos de ejemplo (opcional) | Crea una cuenta en la app (Perfil → Iniciar sesión → Crear cuenta) y ejecuta `supabase/datos_ejemplo.sql` en el SQL Editor: aparecen 2 cuadernos de ejemplo en Perfil → «En tu cuenta, de otros equipos». Sin Supabase, usa **Pegar texto** con `tests/e2e/ejemplo_requisitos.txt` o `tests/datos/hilos.txt`. |
| 6. Comprobar | `npm run typecheck` y `npm test` (deben pasar todas las pruebas). |
| 7. Instalador | `npm run dist` genera `dist/DocuMentor-Setup-2.3.0.exe`. |

Archivos de configuración de ejemplo: `desktop/.env.example` (v2) y `documentor.properties.example` (v1.2, en la
raíz). Los archivos reales (`.env.local`, `documentor.properties`) están en `.gitignore` y **no** se entregan.

## Ejecutar

```powershell
cd desktop
npm install
npm run dev        # app con recarga en caliente
npm test           # pruebas de la lógica (vitest)
npm run build      # compila main, preload y renderer en out/
npm run dist       # instalador .exe (NSIS) en dist/
```

> Si `npm install` no descarga Electron (npm 11 bloquea scripts de instalación), ejecuta
> `node node_modules/electron/install.js`. El `package.json` ya aprueba el script de `electron`.

Prueba de humo de la app real (abre la ventana, genera los 4 modos con el simulador y toma capturas en una
carpeta temporal, sin tocar tus cuadernos):

```powershell
npm run build
node tests/e2e/recorrido.mjs "$env:TEMP\documentor-capturas" tests/e2e/ejemplo_requisitos.txt
node tests/e2e/v21.mjs "$env:TEMP\documentor-v21"     # perfil, layout, estado, tutorial, fuentes, carpeta, modelo
node tests/e2e/cuenta.mjs "$env:TEMP\documentor-cuenta" # asistente movible, ver contraseña, recuperación y foto de perfil (Supabase simulado en 127.0.0.1)
node tests/e2e/doku.mjs "$env:TEMP\documentor-doku" tests/e2e/ejemplo_requisitos.txt # mascota Doku: arrastre, doble clic, ojos, racha, AFK, ocultar
node tests/e2e/v22.mjs "$env:TEMP\documentor-v22" tests/e2e/ejemplo_requisitos.txt # preset, V/F y abierta, atajos, Mi Progreso, temas
node tests/e2e/intercambio.mjs "$env:TEMP\documentor-intercambio" # exportar e importar cuaderno (diálogos simulados)
node tests/e2e/asistente.mjs "$env:TEMP\documentor-asistente" tests/datos/hilos.txt # resumen y preguntas con el simulador local, interruptor de Ollama (DM_MATERIAL=1 genera material antes)
```

## Novedades de la v2.3

- **Doku, la mascota** (`src/renderer/src/components/doku/`): pequeña (56 px por omisión), flota sobre la app y se arrastra a cualquier lugar
  (la posición se recuerda en este equipo); doble clic la lleva con rebote a la esquina del siguiente panel y las
  flechas del teclado la mueven. Respira, se aplasta al tocarla (con un «pop» de Web Audio, sin archivos de sonido),
  sigue el cursor con los ojos, parpadea, rebota mientras la IA trabaja, se alegra con 3 aciertos seguidos o cuando
  el Asistente responde, y se duerme tras 2 minutos sin actividad. Se pone triste con una respuesta incorrecta, se asusta (gotas de sudor) al arrastrarlo o si hay un error, y muestra «?» mientras la IA piensa y «!» al terminar. Empieza en la esquina del Kárdex. Se oculta, silencia o cambia de tamaño (barra de 40 a 96 px) en Configuración → Diseño.
  Los 10 PNG del diseño van en `src/renderer/src/assets/doku/` con los nombres de `doku/sprites.ts`; mientras falten,
  se dibuja una versión provisional en SVG con las mismas capas.
- **Foto de perfil opcional**: no se pide al crear la cuenta; en Perfil, el círculo del avatar permite agregarla,
  cambiarla o quitarla. Se recorta a 160×160 px (JPEG de unos 10 KB), se guarda en este equipo y en
  `public.perfiles.avatar_url` (RLS: cada quien solo edita su fila), no en los metadatos de Auth para no inflar los tokens.

- **Configuración por partes**: un menú de pestañas a la izquierda separa Diseño (tema, lectura y Doku),
  Inteligencia artificial (OpenRouter, modelo y Ollama), Nube, Almacenamiento y Privacidad. Se recorre con ↑ ↓ y
  se abre en la última parte usada; «Configurar IA» (Bienvenida y Estado del sistema) abre directo la de IA.
- **Paneles apilables** (`src/shared/layout.ts`, `ZonaModulos.tsx`): los paneles se sueltan a un lado, arriba o
  abajo de otro, así que una columna puede tener varios apilados (p. ej. Fuentes debajo del Kárdex). Al arrastrar se
  marca la mitad del panel donde caerá («Fuentes irá abajo») y una vista previa en miniatura muestra cómo quedará la
  ventana. La ventana es una cuadrícula CSS; la distribución se guarda como columnas (`[['kardex','fuentes'], …]`)
  y en la nube viaja también la lista plana `orden` para que la v2.1/2.2 la sigan leyendo. Teclado: ← → cambian de
  columna, ↑ ↓ apilan.
- **Diseño base nuevo**: al abrir un cuaderno, Kárdex con el Asistente debajo, Estudio al centro y Fuentes a la derecha.
- **Tamaño de los paneles**: el espacio entre dos paneles se arrastra para cambiar el ancho de una columna o, en una
  pila, la altura de la división (también con flechas; doble clic regresa al tamaño normal). Topes: Kárdex 220 px,
  Fuentes 260 px, Asistente 240 px de ancho, 160 px de alto por panel y Estudio nunca baja de 400 px. Un panel plegado
  dentro de una pila se vuelve una franja horizontal. Los tamaños se recuerdan en este equipo.
- **Letra por panel**: A− / A+ de Estudio y de Fuentes cambian solo su panel (también en Configuración → Diseño);
  Ctrl + / Ctrl − / Ctrl 0 cambian el texto de toda la app. «Restaurar diseño original» regresa acomodo, tamaños y
  letra de los paneles; también regresa a Doku a la esquina del Kárdex.
- **Atajos de teclado** (`components/Atajos.tsx`): nueva pestaña en Configuración (también con Ctrl / o desde Ctrl K)
  con todos los comandos de teclado y ratón agrupados por sección (toda la app, paneles, texto, Kárdex, Flashcards,
  Examen, Mapa mental, Asistente, buscador, ayuda y Doku), con un buscador.
- **Tutorial para quien empieza**: 13 pasos; abre con el flujo completo (cuaderno → fuentes → material → estudiar) y
  recorre Fuentes, Estudio, Asistente, el estado de la IA, Mi Progreso, el buscador, Configuración, la cuenta y Doku.
  La Bienvenida tiene accesos directos al tutorial y a los atajos.
- **Correcciones**: los ojos de Doku ya no se salen de la cuenca (la pupila se centró en cada ojo y su recorrido se
  limita por dirección según la forma real del ojo); Doku ya no salta a la esquina al terminar de generar (la animación
  del «!» movía a todo Doku); el divisor entre paneles sigue al mouse y no se queda marcado al soltarlo.

## Correcciones de la v2.2.1

- **Resumen del Asistente sin pantalla en blanco**: cada módulo (Kárdex, Fuentes, Estudio y Asistente) tiene un límite de
  errores (`components/LimiteError.tsx`). Si algo falla al dibujarlo, ese módulo muestra «No se pudo mostrar…» con
  **Reintentar** y el resto de la ventana sigue funcionando; antes se desmontaba toda la app y quedaba solo el color del
  tema. El panel de resumen y el chat validan los datos guardados antes de dibujarlos.
- **Interruptor de Ollama**: ahora es una fila de ajustes (texto a la izquierda, interruptor a la derecha); el modelo y
  «Detectar» van debajo y el estado se muestra dentro de la sección (los avisos flotantes quedaban detrás de la ventana
  de Configuración).
- **Simulador local mejorado** (`main/ai/analisis.ts`, usado por `simulador.ts` y `fuentes.ts`):
  - reconoce definiciones con «es», «consiste en», «ocurre cuando», «permite», «sirve para», aposiciones
    («El interbloqueo, o deadlock, es…»), verbos de acción («La mitocondria produce…») y términos técnicos
    («doInBackground, que…»); listas en bloque, bajo un subtítulo y en línea («cinco estados: nuevo, ejecutable…»);
  - preguntas redactadas como preguntas reales («¿De qué cuatro actividades principales consta…?») y menos
    «Completa: ____» (solo con palabras que valen la pena, nunca el título ni verbos);
  - distractores con la misma forma que la respuesta, tomados del propio texto; «Todas/Ninguna de las anteriores»
    solo como último recurso; en listas largas pregunta cuál elemento forma parte de la lista;
  - mapa mental sin «Elemento 1 de 3»; infografía con cifras con unidad («100 ms»), etiquetas completas y conclusión
    tomada del texto («Por eso…»);
  - resumen local con un párrafo de prosa (sin viñetas ni oraciones sueltas) e ideas «Término: explicación»; en el
    chat, la respuesta directa va primero y el término se muestra en negritas; título sugerido a partir del tema.
- **Pruebas**: `tests/simulador.test.ts` (texto de hilos en `tests/datos/hilos.txt`) y e2e `tests/e2e/asistente.mjs`.

## Novedades de la v2.2

- **Estrategias de estudio**: selector de estilo (Equilibrado, Memorización, Casos prácticos, Feynman) y dificultad
  (Introductorio, Intermedio, Avanzado) en Estudio. Cada combinación es una estrategia (`main/ai/estrategias.ts`,
  patrón *Strategy*) que arma los prompts de flashcards, examen, mapa y evaluación; el simulador también los respeta.
  El preset se guarda en el cuaderno.
- **Tipos de reactivo**: opción múltiple (predeterminado), verdadero/falso y respuesta abierta; se activan con
  chips y la cantidad se reparte entre los tipos. La respuesta abierta la califica la IA (0–100 con
  retroalimentación) y, sin IA, una evaluación local por conceptos clave. Filtro «Pendientes o falladas».
  ⚠️ La v1.2 (Java) solo entiende opción múltiple: si abre un cuaderno con V/F o abiertas, las omite y, al
  guardarlo (basta con cambiar de cuaderno), las borra del archivo junto con el preset. La app lo avisa al activar esos tipos.
- **Rango de páginas**: al agregar un PDF (principal o de contexto) se eligen las páginas. Un PDF de contexto con
  rango envía a la IA solo el texto de esas páginas; si es escaneado (sin texto) se envía completo con aviso.
- **Teclado**: flashcards (Espacio voltear, ← → navegar, 1–3 calificar, E editar en línea) y examen
  (1–4 / A–D, V/F, Enter); insignias de atajos en los botones.
- **Exportar e importar cuadernos** (`.documentor.json`, máx. 60 MB) desde el Kárdex, el modal de fuentes o la
  paleta. Un id repetido se importa como copia «(importado)».
- **Mi Progreso**: racha de días, promedio de exámenes, mapa de actividad de 5 semanas, evolución por cuaderno y
  flashcards dominadas contra pendientes (barra de título, Perfil o Ctrl K).
- **Ollama local (opcional)**: Configuración → Ollama. Apagado por defecto; si está activo se usa después de
  OpenRouter y antes del simulador. Solo se conecta a `127.0.0.1:11434`.
- **Estilos reorganizados** en `src/renderer/src/estilos/` (index, tokens, base, app, cuaderno, modulos, estudio);
  se quitaron reglas muertas y los colores de error ahora siguen el tema.
- **Pruebas**: `tests/v22.test.ts` (estrategias, rango de páginas, importar/exportar, evaluación de respuestas abiertas).

## Novedades de la v2.1

- **Perfil con cuenta (Supabase Auth)**: registro e inicio de sesión con correo, dispositivos vinculados,
  sincronización, cuadernos de la nube (descargar/restaurar) y cierre de sesión. Los tokens se cifran con
  `safeStorage` y nunca llegan a la interfaz. Cada cuaderno tiene su interruptor «Respaldar en la nube».
  Sin cuenta, la app sigue funcionando como en la v1.2 (respaldo por `x-device-id`).
  El campo de contraseña tiene el botón **ver/ocultar**.
- **¿Olvidaste tu contraseña?**: la app pide a Supabase el correo de recuperación; el usuario pega en la app el
  enlace del correo (clic derecho → copiar dirección, sin abrirlo) o el código, y elige su nueva contraseña.
  No hace falta configurar *Redirect URLs*. Para mandar un código en lugar del enlace, agrega `{{ .Token }}` a la
  plantilla *Reset Password* (Authentication → Emails).
- **Diseño modular**: Kárdex, Fuentes, Estudio y **Asistente** (ahora módulo propio, se pliega con Ctrl J) se
  reordenan arrastrando su asa (o con ← → sobre ella); el orden se guarda. «Restaurar diseño original» en la barra de título y en la paleta (Ctrl K).
- **Estado del sistema**: la barra de estado se cambió por una píldora en la barra de título que abre un panel
  (IA, almacenamiento, nube y eventos recientes).
- **Tutorial interactivo**: aparece la primera vez; se repite desde la barra de título o la paleta.
- **Agregar fuentes**: arrastrar desde el Explorador (con validación de tipo y tamaño), elegir en el equipo o
  pegar texto; como fuente principal (.txt, .md, .pdf, 50 MB) o PDF de contexto (máx. 5, 10 MB c/u, 20 MB total).
- **Configuración → Almacenamiento**: cambiar la carpeta de cuadernos copiando los actuales o empezando vacía.
  ⚠️ Una carpeta distinta de `~/.documentor/cuadernos` deja de compartirse con la v1.2.
- **Configuración → Modelo de IA**: Automático o un modelo fijo del catálogo gratuito de OpenRouter (solo `:free`
  con precio 0, caché de 24 h); si falla, se usan los automáticos y al final el simulador local.

### Base de datos (una sola vez, la ejecuta un Owner)

Guía completa para recrearla desde cero, objetos, datos de ejemplo y respaldo: [`supabase/README.md`](supabase/README.md).
Para actualizar un proyecto que ya tenía la v1.2:

1. Respalda el proyecto en Supabase (Database → Backups) o exporta las tablas.
2. Abre **SQL Editor** y ejecuta `supabase/schema_v2.1.sql` completo. Es aditivo e idempotente: no borra ni
   renombra nada de la v1.2, así que la versión Java sigue funcionando.
3. En **Authentication → Providers** deja activo *Email* con «Confirm email». En **URL Configuration** revisa
   el *Site URL*. Las instrucciones completas y la reversión están en los comentarios del propio SQL.

Si la base aún no tiene el esquema v2.1, la app lo detecta y respalda con el formato de la v1.2.

## Credenciales (nunca en el código)

| Qué | Cómo se configura | Dónde queda |
|---|---|---|
| API key de OpenRouter | Configuración → OpenRouter, o variable `OPENROUTER_API_KEY` | Cifrada con `safeStorage` (DPAPI de Windows) en `%APPDATA%\DocuMentor\config.json` |
| Supabase | **Integrado al compilar**: `electron.vite.config.ts` toma `SUPABASE_URL` y `SUPABASE_ANON_KEY` (variables o `.env.local`) o, si no existen, `supabase.url` y `supabase.anon.key` del `documentor.properties` de la carpeta del proyecto Java | Dentro de la app compilada; el usuario no configura nada. `DOCUMENTOR_SIN_NUBE=1` lo apaga en las pruebas |

La clave guardada desde la app tiene prioridad sobre la variable de entorno (igual que en la v1.2).
La interfaz nunca recibe una clave completa: solo una versión enmascarada.

## Estructura

```
src/
├── main/                 proceso principal (Node): todo lo que toca archivos, red y credenciales
│   ├── index.ts          ventana (titleBarOverlay, sandbox, contextIsolation)
│   ├── ipc.ts            canales IPC con validación de entradas
│   ├── configuracion.ts  preferencias y secretos
│   ├── cuadernos.ts      almacén JSON compatible con la v1.2 (escritura atómica)
│   ├── documentos.ts     lectura TXT/PDF (pdf.js vía unpdf) y PDF de contexto
│   ├── exportacion.ts    TXT/CSV, HTML/PDF de infografía, PNG del mapa
│   ├── ai/               OpenRouter (solo :free), catálogo de modelos, enrutador, simulador, agente
│   ├── almacen.ts        carpeta de cuadernos y migración
│   ├── sistema.ts        registro de eventos y latencia para «Estado del sistema»
│   └── nube/             Supabase: auth.ts (cuentas) y sincronizador.ts (PostgREST + RLS)
├── preload/              puente seguro (contextBridge → window.documentor)
├── shared/               tipos y reglas del dominio (límites, formato de cuaderno, mapa, infografía)
└── renderer/             interfaz React (sin acceso a Node)
```

## Qué se migró de la v1.2

| v1.2 (Java) | v2 (TypeScript) |
|---|---|
| `CuadernoEstudio`, `ConvertidorCuaderno`, `AlmacenLocalJson` | `shared/material.ts`, `main/cuadernos.ts` (mismo formato) |
| `LectorDocumentos`, `ExtractorPdfBasico`, `ArchivoContexto` | `main/documentos.ts` (pdf.js también lee PDF con fuentes CID) |
| `LimitesGeneracion` | `shared/material.ts` (1 por cada 20 palabras, máx. 25) |
| `ClienteOpenRouter`, `GeneradorOpenRouter`, `EnrutadorModelos`, `AgenteEstudio` | `main/ai/*` (mismos prompts; plugin `file-parser` con motor `cloudflare-ai`) |
| `SimuladorIA` | `main/ai/simulador.ts` (mismas reglas) |
| `ClienteSupabase`, `SincronizadorNube` | `main/nube/sincronizador.ts` (mismas tablas y RLS) |
| `ExportadorMaterial` | `main/exportacion.ts` (+ PDF de la infografía) |
| `SwingWorker` | Promesas asíncronas en el proceso principal: la interfaz nunca se bloquea |

## Interfaz (diseño tipo NotebookLM)

- **Kárdex** (cuadernos): barra lateral que se pliega a una franja de iconos con el botón superior o **Ctrl B**.
- **Fuentes**: panel a la izquierda del estudio que se abre y se cierra con el botón **Fuentes** del estudio o **Ctrl Mayús F**.
- **Estudio**: Flashcards, Examen, Mapa mental e Infografía como mosaicos de color.
- Apariencia **Claro / Oscuro** en Configuración (o el botón de sol y luna).

> Sin las claves de Supabase al compilar, la app funciona igual y guarda los cuadernos solo en el equipo.
> La clave anónima de Supabase es pública por diseño: la protección de los datos depende de las reglas RLS.

## Seguridad

- `contextIsolation`, `sandbox` y sin `nodeIntegration` en la interfaz; CSP estricta en producción.
- La interfaz solo puede leer archivos que el usuario eligió en un diálogo, arrastró a la ventana o que ya estaban
  en un cuaderno guardado.
- Solo se llama a modelos gratuitos: cualquier otro se bloquea en `main/ai/openrouter.ts`.
- La sesión de Supabase (access/refresh token) se guarda cifrada; la interfaz solo recibe nombre y correo.
- Enlaces externos se abren en el navegador del sistema; la ventana no navega a otras páginas.
