create role anon;
create role authenticated;
create schema auth;
create schema storage;
grant usage on schema auth,storage to anon,authenticated;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('app.fixture_actor',true),'')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
 select jsonb_build_object('is_anonymous',coalesce(current_setting('app.fixture_anonymous',true),'true')::boolean)
$$;
create table public.admins(user_id uuid primary key, created_at timestamptz default now());
alter table public.admins enable row level security;
insert into public.admins(user_id) values ('10000000-0000-4000-8000-000000000003');
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from public.admins where user_id=(select auth.uid()))
$$;
create table public.guests (id uuid primary key,name text not null,bio varchar(80),avatar_path text,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.guest_memories (
  id uuid primary key default gen_random_uuid(),guest_id uuid not null references public.guests(id) on delete cascade,
  type text not null check(type in ('image','video')),storage_path text not null,
  file_name text,mime_type text,duration numeric,crop_x numeric default 50,crop_y numeric default 50,crop_zoom numeric default 1,
  status text default 'pending' check (status in ('pending','approved')),featured boolean default false,created_at timestamptz default now(),approved_at timestamptz
);
create table storage.buckets(id text primary key,public boolean);
insert into storage.buckets values ('guest-media',false),('other',false);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner_id text,metadata jsonb,unique(bucket_id,name));
alter table storage.objects enable row level security;
grant select,insert,delete,update on storage.objects to anon,authenticated;
grant all on public.guests,public.guest_memories to anon,authenticated;
create policy existing_objects on storage.objects for all to public using(true) with check (true);
create policy existing_profiles on public.guests for all to public using(true) with check (true);
create policy existing_memories on public.guest_memories for all to public using(true) with check (true);

-- Simulação dos gatilhos anteriores do álbum. Nenhum dado pessoal é usado.
alter table public.guests enable row level security;
alter table public.guest_memories enable row level security;
create function public.update_guest_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger set_guest_updated_at before update on public.guests
  for each row execute function public.update_guest_updated_at();

create function public.enforce_guest_memory_limit() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.guest_memories where guest_id=new.guest_id) >= 10 then
    raise exception 'GUEST_MEMORY_LIMIT_REACHED';
  end if;
  return new;
end $$;
create trigger enforce_guest_memory_limit_trigger before insert on public.guest_memories
  for each row execute function public.enforce_guest_memory_limit();

create function public.handle_memory_approval() returns trigger language plpgsql as $$
begin
  if new.status='approved' and old.status<>'approved' then new.approved_at := now(); end if;
  if new.status<>'approved' then new.approved_at := null; new.featured := false; end if;
  if new.featured and new.status<>'approved' then raise exception 'FEATURED_MEMORY_MUST_BE_APPROVED'; end if;
  if new.featured and new.type<>'image' then raise exception 'ONLY_IMAGES_CAN_BE_FEATURED'; end if;
  return new;
end $$;
create trigger handle_memory_approval_trigger before update on public.guest_memories
  for each row execute function public.handle_memory_approval();
