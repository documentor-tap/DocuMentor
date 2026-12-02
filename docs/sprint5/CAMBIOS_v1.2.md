# DocuMentor v1.2 · Sprint 5 (NotebookLM)

Resumen de lo que entra en la versión 1.2 y en qué Pull Request. Cada PR se fusiona en el orden
de la tabla porque cada rama parte de la anterior.

> **Autoría.** Todo el código de este sprint lo implementó Ángel Ismael Rivera García (Yixma)
> con apoyo de Claude Code. La columna «Área asignada» indica a quién le corresponde cada tarea
> en el tablero; el Javadoc de cada clase lo dice igual («Área asignada: …» y `@author`).

## Orden de integración

| Paso | Rama | Tareas | Área asignada | Qué entrega |
|---|---|---|---|---|
| 1 | `feature/DM-84-cuaderno-estudio` | DM-84, DM-85 | Uriel (UM), Brian (BG) | `CuadernoEstudio`, `AlmacenLocalJson`, `indice.json` y autoguardado |
| 2 | `feature/DM-86-sincronizacion-supabase` | DM-86 | Ángel Ismael (AR) | `ClienteSupabase`, `SincronizadorNube` en `SwingWorker`, SQL con RLS |
| 3 | `feature/DM-92-agente-enrutador` | DM-92, DM-93 | Uriel (UM), Ángel Ismael (AR) | `AgenteEstudio`, `EnrutadorModelos`, contratos de mapa e infografía |
| 4 | `feature/DM-87-interfaz-tres-paneles` | DM-87, DM-88, DM-89, DM-90 | Ricardo (RA), Yolotl (YB), Carlos (CS) | 3 columnas, `PanelCuadernos`, `BarraEstadoView`, Fuentes |
| 5 | `feature/DM-91-mapa-mental-infografia` | DM-91, DM-94, DM-95 | Yolotl (YB), Ricardo (RA), Carlos (CS) | `MapaMentalView`, `InfografiaView`, exportación PNG/HTML |
| 6 | `chore/DM-96-pruebas-documentacion-v1.2` | DM-96, DM-97 | Brian (BG), Uriel (UM) | Pruebas automáticas, plan de pruebas, README y `DocuMentor.jar` |

## 1. Modelo y persistencia local (DM-84, DM-85)

- `CuadernoEstudio`: fuentes (documento y PDF de contexto), flashcards, examen, mapa mental,
  infografía e historial de intentos. `ReferenciaContexto` guarda la ruta, el tamaño y la fecha de
  cada PDF para avisar si se movió o cambió. `IntentoExamen` guarda cada puntaje.
- `AlmacenLocalJson` guarda en `~/.documentor/cuadernos/<id>.json` con escritura atómica
  (archivo temporal + renombrado) y mantiene `indice.json`; si el índice falta o se daña, se reconstruye.
- `JsonSimple.serializar` (escritura JSON sin dependencias) y `ConvertidorCuaderno` (lectura tolerante).
- `GuardadoAutomatico` agrupa cambios y guarda en `SwingWorker` tras abrir documento, generar,
  editar, eliminar, responder y al cerrar la ventana. Al iniciar se abre el último cuaderno.

## 2. Nube híbrida con Supabase (DM-86)

- `ConfiguracionNube` lee `supabase.url`, `supabase.anon.key` y `usuario.device.id` (se genera
  solo la primera vez que hay credenciales). Sin credenciales la app es 100 % local.
- `ClienteSupabase` habla con PostgREST por `HttpURLConnection` y envía `x-device-id`.
- `SincronizadorNube` sube cuadernos cambiados, intentos y preferencias, aplica eliminaciones
  pendientes y restaura los cuadernos del dispositivo que falten localmente.
- `docs/sprint5/supabase_esquema.sql`: tablas del documento del sprint con dos ajustes:
  la línea de `escala_fuente` corregida y **RLS filtrada por `x-device-id`** (las políticas
  `using (true)` dejaban leer y borrar los datos de todos los dispositivos con la anon key).

## 3. Agente y enrutador (DM-92, DM-93)

- `MapaMental` e `Infografia` respetan los contratos JSON del sprint.
- `AgenteEstudio` atiende las cuatro herramientas con respaldo automático en `SimuladorIA`.
- `EnrutadorModelos` ordena los modelos `:free` según la herramienta (los visuales prueban
  primero modelos grandes del catálogo). Nunca usa modelos de pago.
- `SimuladorIA` también genera mapa e infografía sin Internet.

## 4. Interfaz de 3 columnas (DM-87, DM-88, DM-89, DM-90)

- Título fijo «DocuMentor v1.2». Columnas colapsables: Cuadernos | Fuentes | herramientas.
- `PanelCuadernos`: nuevo cuaderno, búsqueda en tiempo real (título, fuentes y contenido),
  renombrar y eliminar (clic derecho, F2, Supr).
- `BarraEstadoView`: motor y modelo, cuota gratuita del día, guardado local y Supabase.
- Fuentes: editor del texto, tarjetas de PDF con alerta (movido/modificado) y botón «Ubicar».
- Pestañas Flashcards | Examen | Mapa mental | Infografía con estado vacío y «Generar».

## 5. Vistas visuales y adaptabilidad (DM-91, DM-94, DM-95)

- `MapaMentalView`: Graphics2D, curvas Bézier, color por rama, zoom, arrastre, colapso y PNG.
- `InfografiaView`: encabezado, KPI, bloques y síntesis; PNG y HTML imprimible.
- Escala tipográfica (A−/A+, 85 %–140 %) y densidad cómoda/compacta, guardadas en preferencias.

## Restricciones respetadas

Java 8 (`--release 8`, sin `var`, `List.of`, `HttpClient`, records), sin JAR obligatorios (sin
Gson, OkHttp ni SDK de Supabase), MVC estricto (el Modelo no importa Swing ni AWT), prefijos
húngaros en componentes, iconos vectoriales sin emojis y colores siempre desde `GestorTema`.
