# Base de datos de DocuMentor (Supabase · PostgreSQL)

La base de datos es **opcional**: guarda cuentas, respaldo de cuadernos entre equipos, preferencias e historial
de exámenes. Sin ella la app funciona completa en modo local (los cuadernos viven en `~/.documentor/cuadernos/`).

## Archivos

| Archivo | Qué contiene |
|---|---|
| `schema_v2.1.sql` | Esquema completo: 5 tablas, índices, 5 funciones, 3 triggers, la vista `vista_progreso_cuadernos`, RLS con 7 políticas y permisos de la API. Idempotente: se puede ejecutar varias veces. |
| `datos_ejemplo.sql` | Datos de ejemplo: perfil, equipo vinculado, 2 cuadernos completos (flashcards, examen, mapa e infografía), 3 intentos de examen y preferencias. También idempotente. |
| `plantillas/` | Correos de Supabase Auth en español con código de 6 dígitos (registro y restablecer contraseña). |

## Objetos de la base

| Tipo | Nombre | Uso en la app |
|---|---|---|
| Tabla | `cuadernos_respaldo` | Respaldo de cada cuaderno (`contenido_json`) con su clave de materia y resumen (`resumen_meta`). |
| Tabla | `historial_examenes` | Un registro por intento de examen (aciertos, total, calificación, fecha). |
| Tabla | `preferencias_usuario` | Tema, tamaño de letra, densidad, modelo preferido y orden de módulos. |
| Tabla | `perfiles` | Nombre, correo y avatar de cada cuenta (se crea sola al registrarse). |
| Tabla | `dispositivos_usuario` | Equipos vinculados a la cuenta (Perfil → equipos). |
| Vista | `vista_progreso_cuadernos` | Progreso por cuaderno: intentos, promedio, mejor calificación (respeta RLS con `security_invoker`). |
| Función | `documentor_device_id()` | Lee el encabezado `x-device-id` que manda la app. |
| Función | `documentor_puede(dueño, dispositivo)` | Regla de acceso común de las políticas RLS. |
| Función | `documentor_dispositivo_vinculado(dueño)` | ¿El equipo está vinculado a la cuenta dueña? |
| Función + trigger | `documentor_crear_perfil` / `on_auth_user_created` | Crea el perfil al registrarse en Supabase Auth. |
| Función + trigger | `documentor_tocar_actualizado` / `trg_perfiles_actualizado` | Fecha de actualización del perfil. |
| Función + trigger | `documentor_completar_historial` / `trg_historial_completar` | Mantiene iguales las columnas de la v1.2 y la v2. |
| Políticas RLS | `acceso_*_v21`, `perfil_propio_*`, `dispositivos_propios` | Cada cuenta (o equipo sin cuenta) solo ve sus filas. |

## Recrear la base desde cero (≈10 minutos)

1. Crea un proyecto gratuito en <https://supabase.com> (New project). Espera a que termine de aprovisionarse.
2. **SQL Editor → New query**: pega `schema_v2.1.sql` completo y pulsa **Run**. Debe terminar sin errores.
3. Comprueba los objetos (en el mismo SQL Editor):
   ```sql
   select tablename, policyname from pg_policies where schemaname = 'public' order by 1;   -- 7 políticas
   select table_name from information_schema.views where table_schema = 'public';         -- vista_progreso_cuadernos
   ```
4. **Authentication → Sign In / Providers → Email**: activado, con «Confirm email».
   **Authentication → Emails**: copia `plantillas/confirmar_registro.html` en *Confirm signup* y
   `plantillas/restablecer_contrasena.html` en *Reset Password* (detalle en `plantillas/README.md`).
5. **Project Settings → API**: copia *Project URL* y la clave pública **anon**. En `desktop/` copia
   `.env.example` como `.env.local` y pega ambos valores. **Nunca** uses la clave `service_role`.
6. Compila o ejecuta la app (`npm run dev`). En **Perfil → Iniciar sesión → Crear cuenta** registra una cuenta
   de prueba y escribe el código de 6 dígitos que llega al correo.
7. Carga los datos de ejemplo: abre `datos_ejemplo.sql`, escribe el correo de esa cuenta en `correo_demo`
   (o déjalo vacío para usar la cuenta más reciente) y pulsa **Run**. Las consultas del final deben mostrar
   2 cuadernos, 3 intentos y el progreso de la vista.
8. En la app, **Perfil → En tu cuenta, de otros equipos** muestra los 2 cuadernos de ejemplo; **Descargar** los
   trae al Kárdex con su material listo para estudiar.

## Respaldo y restauración

- **Respaldo**: Supabase → Database → Backups (planes de pago) o, en cualquier plan,
  `pg_dump --data-only --schema=public "<cadena de conexión>" > respaldo.sql`
  (la cadena está en Project Settings → Database → Connection string).
- **Restaurar en un proyecto nuevo**: ejecuta `schema_v2.1.sql` (paso 2) y después
  `psql "<cadena de conexión>" -f respaldo.sql`. Los usuarios de Auth no viajan en ese respaldo: se vuelven a
  registrar desde la app, o se restauran con `--schema=auth` si el proyecto lo permite.
- **Quitar solo los datos de ejemplo**: descomenta la sección «Limpieza» al final de `datos_ejemplo.sql`.

## Cómo se probaron estos scripts

`schema_v2.1.sql` y `datos_ejemplo.sql` se ejecutaron dos veces seguidas (idempotencia) en PostgreSQL embebido
(PGlite) con un esquema `auth` mínimo como el de Supabase: se crean todos los objetos, la vista devuelve el
progreso y otra cuenta no ve filas ajenas (RLS). La prueba `tests/datos_ejemplo.test.ts` comprueba que los
cuadernos de ejemplo son cuadernos válidos para la app.
