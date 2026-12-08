-- =====================================================================
--  DocuMentor v2.1 · Esquema de Supabase (cuentas + respaldo multi-equipo)
--  Pegar completo en: Dashboard de Supabase → SQL Editor → Run
--
--  MIGRACIÓN ADITIVA E IDEMPOTENTE
--  - Parte del esquema de la v1.2 (docs/sprint5/supabase_esquema.sql) y solo AGREGA tablas,
--    columnas, índices, funciones, triggers y políticas. No renombra ni borra columnas: la v1.2
--    (Java) sigue funcionando sin cambios con su encabezado x-device-id.
--  - Se puede ejecutar varias veces sin error (if not exists / or replace / drop policy if exists).
--  - Antes de ejecutarlo en producción: Database → Backups, o exporta las 3 tablas a CSV.
--
--  MODELO DE ACCESO (RLS)
--  1) Con sesión (Supabase Auth): la fila es del usuario si user_id = auth.uid().
--  2) Sin sesión (v1.2 o v2.1 sin cuenta): la fila es del dispositivo si device_id coincide con
--     el encabezado x-device-id y la fila no tiene dueño (user_id is null), o si ese dispositivo
--     está vinculado a la cuenta dueña (tabla dispositivos_usuario). Así la v1.2 del mismo equipo
--     sigue respaldando aunque la v2.1 ya haya reclamado sus cuadernos para la cuenta.
--  3) Reclamar: al iniciar sesión, la app actualiza user_id en las filas anónimas de su device_id.
--     La política lo permite porque la fila anterior era del dispositivo y la nueva es del usuario.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 0. Tablas de la v1.2 (por si el proyecto es nuevo). Si ya existen, no se tocan.
-- ---------------------------------------------------------------------
create table if not exists public.preferencias_usuario (
    device_id        text primary key,
    tema             text not null default 'oscuro',
    escala_fuente    numeric(3,2) not null default 1.00,
    densidad         text not null default 'comoda',
    modelo_preferido text,
    actualizado_en   timestamptz not null default now()
);

create table if not exists public.cuadernos_respaldo (
    id              text primary key,
    device_id       text not null,
    titulo          text not null,
    resumen_fuentes text,
    contenido_json  jsonb not null,
    actualizado_en  timestamptz not null default now()
);

create table if not exists public.historial_examenes (
    id              uuid primary key default gen_random_uuid(),
    device_id       text not null,
    cuaderno_id     text not null,
    titulo_cuaderno text not null,
    aciertos        integer not null,
    total_preguntas integer not null,
    porcentaje      numeric(5,2) not null,
    fecha_intento   timestamptz not null default now()
);

create or replace function public.documentor_device_id()
returns text
language sql
stable
as $$
    select coalesce(current_setting('request.headers', true)::json ->> 'x-device-id', '')
$$;

-- ---------------------------------------------------------------------
-- 1. Tablas nuevas de la v2.1
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
    id             uuid primary key references auth.users(id) on delete cascade,
    nombre         text not null default '',
    correo         text not null default '',
    avatar_url     text,
    creado_en      timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

create table if not exists public.dispositivos_usuario (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null references auth.users(id) on delete cascade,
    device_id       text not null check (device_id ~ '^[A-Za-z0-9-]{8,64}$'),
    nombre_equipo   text not null default '',
    ultima_conexion timestamptz not null default now()
);

create unique index if not exists ux_dispositivos_usuario on public.dispositivos_usuario(user_id, device_id);
create index if not exists idx_dispositivos_device on public.dispositivos_usuario(device_id);

-- ---------------------------------------------------------------------
-- 2. Columnas nuevas en las tablas de la v1.2 (aditivas, todas opcionales)
-- ---------------------------------------------------------------------
alter table public.cuadernos_respaldo
    add column if not exists user_id       uuid references auth.users(id) on delete cascade,
    add column if not exists clave_materia text,
    add column if not exists resumen_meta  jsonb not null default '{}'::jsonb,
    add column if not exists eliminado     boolean not null default false;
-- actualizado_en ya existe (v1.2); la app lo usa para resolver conflictos (gana el más reciente).

alter table public.preferencias_usuario
    add column if not exists id             uuid not null default gen_random_uuid(),
    add column if not exists user_id        uuid references auth.users(id) on delete cascade,
    add column if not exists escala_texto   numeric(3,2),
    add column if not exists layout_modulos jsonb not null default '{}'::jsonb;
-- La clave primaria sigue siendo device_id: el upsert de la v1.2 usa on_conflict=device_id.

alter table public.historial_examenes
    add column if not exists user_id      uuid references auth.users(id) on delete cascade,
    add column if not exists calificacion numeric(5,2),
    add column if not exists fecha        timestamptz;

-- ---------------------------------------------------------------------
-- 3. Índices
-- ---------------------------------------------------------------------
create index if not exists idx_cuadernos_device       on public.cuadernos_respaldo(device_id);
create index if not exists idx_cuadernos_user         on public.cuadernos_respaldo(user_id, actualizado_en desc);
create index if not exists idx_historial_device       on public.historial_examenes(device_id);
create index if not exists idx_historial_user         on public.historial_examenes(user_id, fecha desc);
create index if not exists idx_preferencias_user      on public.preferencias_usuario(user_id, actualizado_en desc);
create unique index if not exists ux_preferencias_id  on public.preferencias_usuario(id);

-- ---------------------------------------------------------------------
-- 4. Funciones y triggers
-- ---------------------------------------------------------------------

-- 4.1 Perfil automático al registrarse (Supabase Auth → public.perfiles)
create or replace function public.documentor_crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.perfiles (id, nombre, correo, avatar_url)
    values (
        new.id,
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), split_part(coalesce(new.email, ''), '@', 1)),
        coalesce(new.email, ''),
        nullif(new.raw_user_meta_data ->> 'avatar_url', '')
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.documentor_crear_perfil();

-- 4.2 actualizado_en automático en perfiles (en cuadernos NO: ahí manda la fecha del cuaderno local)
create or replace function public.documentor_tocar_actualizado()
returns trigger
language plpgsql
as $$
begin
    new.actualizado_en := now();
    return new;
end;
$$;

drop trigger if exists trg_perfiles_actualizado on public.perfiles;
create trigger trg_perfiles_actualizado
    before update on public.perfiles
    for each row execute function public.documentor_tocar_actualizado();

-- 4.3 Historial: mantiene sincronizadas las columnas nuevas y las de la v1.2
create or replace function public.documentor_completar_historial()
returns trigger
language plpgsql
as $$
begin
    new.calificacion := coalesce(new.calificacion, new.porcentaje);
    new.porcentaje   := coalesce(new.porcentaje, new.calificacion);
    new.fecha        := coalesce(new.fecha, new.fecha_intento, now());
    new.fecha_intento := coalesce(new.fecha_intento, new.fecha);
    return new;
end;
$$;

drop trigger if exists trg_historial_completar on public.historial_examenes;
create trigger trg_historial_completar
    before insert or update on public.historial_examenes
    for each row execute function public.documentor_completar_historial();

-- 4.4 ¿El dispositivo del encabezado x-device-id está vinculado a esa cuenta?
--     security definer: la consulta no depende de las políticas de dispositivos_usuario.
create or replace function public.documentor_dispositivo_vinculado(dueno uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.dispositivos_usuario d
        where d.user_id = dueno and d.device_id = public.documentor_device_id()
    )
$$;

-- 4.5 Regla de acceso común a las tablas de datos
create or replace function public.documentor_puede(dueno uuid, dispositivo text)
returns boolean
language sql
stable
as $$
    select
        (dueno is not null and dueno = auth.uid())
        or (
            public.documentor_device_id() <> ''
            and dispositivo = public.documentor_device_id()
            and (dueno is null or public.documentor_dispositivo_vinculado(dueno))
        )
$$;

-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------
alter table public.preferencias_usuario  enable row level security;
alter table public.cuadernos_respaldo    enable row level security;
alter table public.historial_examenes    enable row level security;
alter table public.perfiles              enable row level security;
alter table public.dispositivos_usuario  enable row level security;

-- Las políticas de la v1.2 se reemplazan por las de la v2.1 (mismo acceso para la v1.2 + cuentas)
drop policy if exists "acceso_preferencias_anon" on public.preferencias_usuario;
drop policy if exists "acceso_cuadernos_anon"    on public.cuadernos_respaldo;
drop policy if exists "acceso_historial_anon"    on public.historial_examenes;
drop policy if exists "acceso_preferencias_v21"  on public.preferencias_usuario;
drop policy if exists "acceso_cuadernos_v21"     on public.cuadernos_respaldo;
drop policy if exists "acceso_historial_v21"     on public.historial_examenes;

create policy "acceso_preferencias_v21" on public.preferencias_usuario
    for all to anon, authenticated
    using (public.documentor_puede(user_id, device_id))
    with check (public.documentor_puede(user_id, device_id));

create policy "acceso_cuadernos_v21" on public.cuadernos_respaldo
    for all to anon, authenticated
    using (public.documentor_puede(user_id, device_id))
    with check (public.documentor_puede(user_id, device_id));

create policy "acceso_historial_v21" on public.historial_examenes
    for all to anon, authenticated
    using (public.documentor_puede(user_id, device_id))
    with check (public.documentor_puede(user_id, device_id));

drop policy if exists "perfil_propio_select" on public.perfiles;
drop policy if exists "perfil_propio_insert" on public.perfiles;
drop policy if exists "perfil_propio_update" on public.perfiles;
create policy "perfil_propio_select" on public.perfiles for select to authenticated using (id = auth.uid());
create policy "perfil_propio_insert" on public.perfiles for insert to authenticated with check (id = auth.uid());
create policy "perfil_propio_update" on public.perfiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "dispositivos_propios" on public.dispositivos_usuario;
create policy "dispositivos_propios" on public.dispositivos_usuario
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 6. Permisos de la API
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.preferencias_usuario to anon, authenticated;
grant select, insert, update, delete on public.cuadernos_respaldo   to anon, authenticated;
grant select, insert, update, delete on public.historial_examenes   to anon, authenticated;
grant select, insert, update         on public.perfiles             to authenticated;
grant select, insert, update, delete on public.dispositivos_usuario to authenticated;
grant execute on function public.documentor_device_id()                  to anon, authenticated;
grant execute on function public.documentor_dispositivo_vinculado(uuid)  to anon, authenticated;
grant execute on function public.documentor_puede(uuid, text)            to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Vista de consulta (v2.2.1): progreso por cuaderno respaldado
--    security_invoker = on → la vista respeta las políticas RLS de quien consulta,
--    así cada cuenta (o equipo) solo ve sus propios cuadernos.
-- ---------------------------------------------------------------------
create or replace view public.vista_progreso_cuadernos
with (security_invoker = on) as
select c.id                                   as cuaderno_id,
       c.titulo,
       c.clave_materia,
       c.user_id,
       c.device_id,
       coalesce((c.resumen_meta ->> 'flashcards')::int, 0) as flashcards,
       coalesce((c.resumen_meta ->> 'preguntas')::int, 0)  as preguntas,
       count(h.id)                            as intentos,
       round(avg(coalesce(h.calificacion, h.porcentaje)), 2) as promedio,
       max(coalesce(h.calificacion, h.porcentaje))           as mejor_calificacion,
       max(coalesce(h.fecha, h.fecha_intento))               as ultimo_intento,
       c.actualizado_en
from public.cuadernos_respaldo c
left join public.historial_examenes h on h.cuaderno_id = c.id
where not c.eliminado
group by c.id;

grant select on public.vista_progreso_cuadernos to anon, authenticated;

-- =====================================================================
--  GUÍA DE CONFIGURACIÓN DE SUPABASE AUTH (una sola vez, en el Dashboard)
-- =====================================================================
--  1. Authentication → Sign In / Providers → Email: activado.
--     - «Confirm email» ACTIVADO (recomendado). La app muestra «Revisa tu correo» después de
--       «Crear cuenta» y deja iniciar sesión cuando el usuario confirma.
--     - Para una demo en clase se puede desactivar temporalmente; vuelve a activarlo después.
--  2. Authentication → URL Configuration → Site URL: cualquier página propia del proyecto
--     (p. ej. la del repositorio). La app de escritorio no necesita Redirect URLs: el enlace de
--     confirmación solo valida el correo y el usuario vuelve a la app a iniciar sesión.
--  3. Authentication → Emails: el plan gratuito envía pocos correos por hora con el SMTP de
--     Supabase. Si se agota, la app muestra el aviso «Demasiados intentos»; espera o configura SMTP.
--  4. Project Settings → API: la app usa SOLO la clave anon/publishable. Nunca la service_role.
--  5. Comprobación rápida después de ejecutar este archivo:
--       select tablename, policyname from pg_policies where schemaname = 'public' order by 1;
--       → 7 políticas: acceso_*_v21 (3), perfil_propio_* (3) y dispositivos_propios.
--       select column_name from information_schema.columns
--        where table_name = 'cuadernos_respaldo' and column_name in ('user_id','eliminado');
--  6. Reversión (solo si hiciera falta volver a la v1.2 pura): restaura las políticas
--     acceso_*_anon de docs/sprint5/supabase_esquema.sql. Las columnas nuevas pueden quedarse:
--     la v1.2 las ignora.
-- =====================================================================
