-- =====================================================================
--  DocuMentor v1.2 · Sprint 5 · DM-86
--  Esquema de Supabase para la sincronización híbrida (local JSON + nube)
--  Pegar completo en: Dashboard de Supabase → SQL Editor → Run
--
--  Seguridad: la app NO tiene login. Cada petición envía el encabezado
--  x-device-id (el UUID de usuario.device.id en documentor.properties) y las
--  políticas RLS solo dejan leer y escribir las filas de ese dispositivo.
--  No es una autenticación fuerte (la anon key viaja dentro de la app), pero
--  evita que un dispositivo lea o borre los cuadernos de otro.
-- =====================================================================

-- 1. Preferencias adaptativas por dispositivo (sin login obligatorio)
create table if not exists public.preferencias_usuario (
    device_id        text primary key,
    tema             text not null default 'oscuro',
    escala_fuente    numeric(3,2) not null default 1.00,
    densidad         text not null default 'comoda',
    modelo_preferido text,
    actualizado_en   timestamptz not null default now()
);

-- 2. Respaldo ligero de cuadernos de estudio
create table if not exists public.cuadernos_respaldo (
    id              text primary key,
    device_id       text not null,
    titulo          text not null,
    resumen_fuentes text,
    contenido_json  jsonb not null,
    actualizado_en  timestamptz not null default now()
);

create index if not exists idx_cuadernos_device on public.cuadernos_respaldo(device_id);

-- 3. Métricas e historial de exámenes completados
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

create index if not exists idx_historial_device on public.historial_examenes(device_id);

-- 4. Función auxiliar: device_id enviado por la app en el encabezado x-device-id
create or replace function public.documentor_device_id()
returns text
language sql
stable
as $$
    select coalesce(current_setting('request.headers', true)::json ->> 'x-device-id', '')
$$;

-- 5. Row Level Security: cada dispositivo solo ve y modifica sus filas
alter table public.preferencias_usuario enable row level security;
alter table public.cuadernos_respaldo   enable row level security;
alter table public.historial_examenes   enable row level security;

drop policy if exists "acceso_preferencias_anon" on public.preferencias_usuario;
drop policy if exists "acceso_cuadernos_anon"    on public.cuadernos_respaldo;
drop policy if exists "acceso_historial_anon"    on public.historial_examenes;

create policy "acceso_preferencias_anon" on public.preferencias_usuario
    for all
    using (device_id = public.documentor_device_id())
    with check (device_id = public.documentor_device_id());

create policy "acceso_cuadernos_anon" on public.cuadernos_respaldo
    for all
    using (device_id = public.documentor_device_id())
    with check (device_id = public.documentor_device_id());

create policy "acceso_historial_anon" on public.historial_examenes
    for all
    using (device_id = public.documentor_device_id())
    with check (device_id = public.documentor_device_id());

-- 6. Permisos de la API para la anon key
grant usage on schema public to anon;
grant select, insert, update, delete on public.preferencias_usuario to anon;
grant select, insert, update, delete on public.cuadernos_respaldo   to anon;
grant select, insert, update, delete on public.historial_examenes   to anon;
grant execute on function public.documentor_device_id() to anon;
