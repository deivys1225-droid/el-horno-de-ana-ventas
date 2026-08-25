-- El Horno de Ana — sistema de ventas
-- Pegar en Supabase: SQL Editor → Run
-- Auth: desactivar "Confirm email" en Authentication → Providers → Email

create extension if not exists pgcrypto;

create table if not exists public.sedes (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  nombre text not null
);

create table if not exists public.mesas (
  id uuid primary key default gen_random_uuid(),
  sede_id uuid not null references public.sedes(id) on delete cascade,
  numero int not null,
  token text unique not null default encode(gen_random_bytes(8), 'hex'),
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  unique (sede_id, numero)
);

create table if not exists public.productos (
  id uuid primary key default gen_random_uuid(),
  categoria text not null,
  nombre text not null,
  descripcion text not null default '',
  precio int not null,
  imagen text,
  activo boolean not null default true,
  orden int not null default 0
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null default '',
  role text not null check (role in ('admin', 'mesero', 'cocina')),
  sede_id uuid references public.sedes(id),
  created_at timestamptz not null default now()
);

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas(id),
  sede_id uuid not null references public.sedes(id),
  estado text not null default 'nuevo'
    check (estado in ('nuevo', 'confirmado', 'en_cocina', 'listo', 'entregado', 'cancelado')),
  total int not null default 0,
  notas text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pedido_items (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  producto_id uuid references public.productos(id),
  nombre text not null,
  precio int not null,
  cantidad int not null default 1,
  notas text not null default ''
);

create or replace function public.touch_pedido()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists pedidos_touch on public.pedidos;
create trigger pedidos_touch before update on public.pedidos
for each row execute function public.touch_pedido();

create or replace function public.needs_setup()
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (select 1 from public.profiles where role = 'admin');
$$;

create or replace function public.complete_setup(p_nombre text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.profiles;
begin
  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'Ya existe un administrador';
  end if;
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  insert into public.profiles (id, nombre, role)
  values (auth.uid(), coalesce(nullif(p_nombre, ''), 'Administrador'), 'admin')
  returning * into rec;
  return rec;
end;
$$;

create or replace function public.my_profile()
returns public.profiles
language sql
security definer
set search_path = public
as $$
  select * from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.has_role(r text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = r);
$$;

create or replace function public.crear_pedido(p_token text, p_items jsonb, p_notas text default '')
returns public.pedidos
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.mesas;
  rec public.pedidos;
  it jsonb;
  tot int := 0;
  pname text;
  pprice int;
  pqty int;
  pid uuid;
begin
  select * into m from public.mesas where token = p_token and activa = true;
  if m.id is null then
    raise exception 'Mesa no válida';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido está vacío';
  end if;

  insert into public.pedidos (mesa_id, sede_id, notas)
  values (m.id, m.sede_id, coalesce(p_notas, ''))
  returning * into rec;

  for it in select * from jsonb_array_elements(p_items)
  loop
    pid := nullif(it->>'producto_id', '')::uuid;
    pqty := greatest(1, coalesce((it->>'cantidad')::int, 1));
    select nombre, precio into pname, pprice from public.productos where id = pid and activo = true;
    if pname is null then
      pname := coalesce(it->>'nombre', 'Ítem');
      pprice := coalesce((it->>'precio')::int, 0);
    end if;
    tot := tot + (pprice * pqty);
    insert into public.pedido_items (pedido_id, producto_id, nombre, precio, cantidad, notas)
    values (rec.id, pid, pname, pprice, pqty, coalesce(it->>'notas', ''));
  end loop;

  update public.pedidos set total = tot where id = rec.id returning * into rec;
  return rec;
end;
$$;

alter table public.sedes enable row level security;
alter table public.mesas enable row level security;
alter table public.productos enable row level security;
alter table public.profiles enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_items enable row level security;

create policy sedes_read on public.sedes for select using (true);
create policy mesas_read on public.mesas for select using (activa = true);
create policy productos_read on public.productos for select using (activo = true);

create policy profiles_self on public.profiles for select
  using (id = auth.uid() or public.is_admin());

create policy pedidos_staff_select on public.pedidos for select
  using (public.is_staff());

create policy pedidos_staff_update on public.pedidos for update
  using (public.is_staff());

create policy items_staff_select on public.pedido_items for select
  using (public.is_staff());

create policy items_mesero_write on public.pedido_items for all
  using (public.is_admin() or public.has_role('mesero'))
  with check (public.is_admin() or public.has_role('mesero'));

create policy mesas_admin on public.mesas for all
  using (public.is_admin())
  with check (public.is_admin());

create policy sedes_admin on public.sedes for all
  using (public.is_admin())
  with check (public.is_admin());

create policy productos_admin on public.productos for all
  using (public.is_admin())
  with check (public.is_admin());

grant execute on function public.needs_setup() to anon, authenticated;
grant execute on function public.complete_setup(text) to authenticated;
grant execute on function public.my_profile() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.has_role(text) to authenticated;
grant execute on function public.crear_pedido(text, jsonb, text) to anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.pedidos;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.pedido_items;
  exception when duplicate_object then null;
  end;
end $$;

insert into public.sedes (slug, nombre) values
  ('centro', 'Centro'),
  ('norte', 'Norte'),
  ('sur', 'Sur')
on conflict (slug) do nothing;

insert into public.productos (categoria, nombre, descripcion, precio, imagen, orden) values
  ('desayunos', 'Calentado paisa', 'Arroz, frijol, huevo, arepa y chicharrón.', 14500, 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80', 1),
  ('desayunos', 'Huevos pericos con arepa', 'Con tomate, cebolla y café incluido.', 10900, 'https://images.unsplash.com/photo-1482049016688-2d3e1b311543?auto=format&fit=crop&w=800&q=80', 2),
  ('desayunos', 'Croissant + jugo natural', 'Croissant de mantequilla, jugo del día.', 9800, 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80', 3),
  ('almuerzos', 'Menú ejecutivo', 'Sopa, principio, proteína y jugo.', 16900, 'https://images.unsplash.com/photo-1476224203421-9ac39bcb3327?auto=format&fit=crop&w=800&q=80', 4),
  ('almuerzos', 'Bandeja de pollo a la plancha', 'Con ensalada y arroz integral.', 18500, 'https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=800&q=80', 5),
  ('almuerzos', 'Sándwich del horno', 'Pan artesanal, jamón, queso y rúgula.', 13200, 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=800&q=80', 6),
  ('panaderia', 'Pan de masa madre', 'Fermentación de 24 horas.', 12000, 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80', 7),
  ('panaderia', 'Pan campesino', 'Ideal para acompañar el almuerzo.', 7500, 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?auto=format&fit=crop&w=800&q=80', 8),
  ('panaderia', 'Croissant relleno', 'Jamón y queso, horneado al momento.', 8200, 'https://images.unsplash.com/photo-1623334044303-241021148842?auto=format&fit=crop&w=800&q=80', 9),
  ('panaderia', 'Croissant de mantequilla', 'Hojaldre laminado a mano.', 6500, 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80', 10),
  ('pasteleria', 'Torta de zanahoria', 'Porción individual, frosting de queso crema.', 8900, 'https://images.unsplash.com/photo-1676300186098-9b5ae9916e3c?auto=format&fit=crop&w=800&q=80', 11),
  ('pasteleria', 'Tarta de fresa', 'Base de mantequilla, crema pastelera.', 9500, 'https://images.unsplash.com/photo-1565958011703-44f9829ba187?auto=format&fit=crop&w=800&q=80', 12),
  ('pasteleria', 'Brownie de chocolate', '70% cacao, con nuez opcional.', 6800, 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80', 13),
  ('pasteleria', 'Rollo de canela', 'Masa suave, glaseado y canela de Ceilán.', 5900, 'https://images.unsplash.com/photo-1509365465985-25d11c17e812?auto=format&fit=crop&w=800&q=80', 14);
