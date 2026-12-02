# Plan de pruebas · DocuMentor v1.2 (DM-96, DM-97)

- **Automáticas:** `java -cp "out;out_pruebas" documentor.EjecutarPruebas` (ver README).
- **Manuales:** las ejecuta quien tenga el área asignada y anota el resultado en esta tabla.
  No marcar como «Pasó» algo que no se probó.

## A. Pruebas automáticas (sin Internet)

Ejecutadas el 29/11/2026 por Ángel Ismael con JDK 25 compilando con `--release 8`: **76 verificaciones, 0 fallas**.

| Prueba | Qué verifica | Resultado |
|---|---|---|
| `PruebaPersistencia` (DM-84/85) | Ida y vuelta del cuaderno, índice, búsqueda, cuaderno o índice dañados, id con ruta, versión futura | 32/32 |
| `PruebaNube` (DM-86) | Supabase simulado: upsert, historial, preferencias, recorte de texto, sin reenvíos, eliminación pendiente, restauración, aislamiento por `device_id`, clave inválida, sin conexión | 17/17 |
| `PruebaAgente` (DM-92/93) | Contratos de mapa e infografía, simulador sin conexión, orden del enrutador, respaldo del agente, OpenRouter con cliente falso | 21/21 |
| `PruebaPdfMovidos` (DM-97) | PDF disponible, modificado y movido; el faltante se conserva y «Ubicar» lo reemplaza | 6/6 |

## B. Pruebas manuales sin conexión (DM-96 · Brian)

| # | Pasos | Resultado esperado | Resultado |
|---|---|---|---|
| B1 | Sin API key ni Supabase, abrir la app | Barra de estado: «Simulador local · sin API key» y «Nube desactivada · 100 % local» | Pendiente |
| B2 | Abrir `ejemplo_requisitos.txt` y generar las 4 herramientas | Se generan con el simulador; el cuaderno aparece en la lista | Pendiente |
| B3 | Cerrar y volver a abrir la app | Se abre el último cuaderno con su material | Pendiente |
| B4 | Crear 3 cuadernos, buscar por una palabra del contenido | La lista se filtra mientras se escribe | Pendiente |
| B5 | Renombrar (F2) y eliminar (Supr) un cuaderno | Cambia el nombre; al eliminar pide confirmación | Pendiente |
| B6 | Exportar mapa (PNG) e infografía (PNG y HTML) | Los archivos se abren bien; el HTML se imprime en una hoja | Pendiente |
| B7 | A−/A+ y Cómoda/Compacta; cerrar y abrir | La escala y la densidad se recuerdan | Pendiente |

## C. Pruebas manuales con conexión (DM-96 · Brian)

| # | Pasos | Resultado esperado | Resultado |
|---|---|---|---|
| C1 | Guardar una API key real en ⚙ | Barra: «OpenRouter · …» y «Quedan N de M peticiones hoy» | Pendiente |
| C2 | Generar mapa mental e infografía con un PDF de varias páginas | Contenido coherente; la barra muestra el modelo que respondió | **Parcial** (29/11): con `ejemplo_requisitos.txt` (no PDF) OpenRouter generó mapa (4 ramas), infografía y examen coherentes con el texto. Falta probar con un PDF de varias páginas y revisar la barra |
| C3 | Desconectar Internet y generar | Aviso «se generó con el simulador local» y barra en amarillo | Pendiente |
| C4 | Ejecutar `supabase_esquema.sql` y configurar `supabase.url` / `supabase.anon.key` | Se crea `usuario.device.id`; la barra dice «Supabase al día» | **Pasó** (29/11): el SQL corrió sin errores, se generó `usuario.device.id` y el cuaderno y las preferencias llegaron a sus tablas. La barra no se capturó |
| C5 | Terminar un examen | Aparece una fila en `historial_examenes` | **Pasó** (29/11): llegó la fila del intento (3 preguntas sin responder → 0 %) |
| C6 | Borrar `~/.documentor/cuadernos` y abrir la app (mismo `device_id`) | Los cuadernos se restauran desde la nube | Pendiente |
| C7 | Sin Internet con Supabase configurado | Barra: «Supabase sin conexión · modo local»; no hay ventanas de error | Pendiente |
| C8 | Con la anon key, intentar insertar en `preferencias_usuario` una fila de otro `device_id` | Supabase la rechaza por RLS | **Pasó** (29/11): respuesta 401 «new row violates row-level security policy» |

Las filas C2, C4, C5 y C8 las ejecutó Ángel Ismael el 29/11/2026 con un proyecto real de Supabase y una API key real de OpenRouter; los datos se revisaron por la API REST con el `device_id` de la prueba.

## D. PDF de contexto movidos (DM-97 · Uriel)

| # | Pasos | Resultado esperado | Resultado |
|---|---|---|---|
| D1 | Agregar un PDF de contexto, cerrar la app y mover el PDF a otra carpeta | Al reabrir, tarjeta roja «Se movió o se borró» | Pendiente |
| D2 | Pulsar «Ubicar» y elegir el PDF en la nueva carpeta | La tarjeta vuelve a la normalidad y se guarda la nueva ruta | Pendiente |
| D3 | Editar el PDF (por ejemplo, volver a exportarlo desde Word) y reabrir | Tarjeta amarilla «Cambió en disco desde que se agregó» | Pendiente |
| D4 | Quitar con la ✕ un PDF faltante | Desaparece del cuaderno y no vuelve al reabrir | Pendiente |
