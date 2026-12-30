-- Álbum de Suzana e Juan. Executar como uma única transação.
-- O cadastro de moderadores existente permanece sob controle do servidor.
-- O bucket de originais deve estar privado ANTES de liberar o envio.
set local lock_timeout = '5s';
lock table public.guests, public.guest_memories in share row exclusive mode;

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'guest-media' and public is false)
     or not exists (select 1 from pg_class where oid = 'storage.objects'::regclass and relrowsecurity) then
    raise exception 'É necessário o bucket privado guest-media e RLS em storage.objects';
  end if;
  if to_regprocedure('public.is_admin()') is null
     or not has_function_privilege('authenticated', to_regprocedure('public.is_admin()'), 'execute') then
    raise exception 'Verifique o cadastro de administradores e a função is_admin() antes de migrar';
  end if;
  if exists (select guest_id from public.guest_memories where status='pending'
             group by guest_id having count(*) > 10) then
    raise exception 'Há perfis com mais de dez pendências. Preserve os registros e revise a fila antes de continuar';
  end if;
end $$;

create schema sj_album_private;
revoke all on schema sj_album_private from public, anon, authenticated;
grant usage on schema sj_album_private to authenticated;

-- O papel authenticated também é usado pelas sessões anônimas.
create function public.sj_album_moderator()
returns boolean language sql stable security invoker set search_path = ''
as $$
  select case when auth.uid() is not null
                   and auth.jwt()->>'is_anonymous' = 'false'
              then coalesce(public.is_admin(), false)
              else false end
$$;
revoke all on function public.sj_album_moderator() from public, anon;
grant execute on function public.sj_album_moderator() to authenticated;

alter table public.guests
  add column album_alias uuid not null default gen_random_uuid();
alter table public.guest_memories
  add column upload_complete boolean not null default true,
  add column returned boolean not null default false,
  add column pending_slot smallint,
  add column publication_path text;
-- As fotos preexistentes continuam acessíveis aos titulares e à moderação.
-- Apenas novas aprovações geram a cópia que será exibida ao público.
alter table public.guest_memories
  alter column upload_complete set default false,
  alter column status set default 'pending',
  alter column featured set default false;

-- Estes dois gatilhos anteriores contam também as aprovações e alteram a
-- data antes do novo validador. As funções ficam preservadas para reversão.
-- Só substituir os vínculos reconhecidos e dentro desta mesma transação.
do $$
declare
  expected record;
  existing record;
begin
  for expected in select * from (values
    ('enforce_guest_memory_limit_trigger', 'public.enforce_guest_memory_limit()', 7),
    ('handle_memory_approval_trigger', 'public.handle_memory_approval()', 19)
  ) as definitions(trigger_name,fn_name,event_type)
  loop
    select tgfoid,tgtype,tgisinternal into existing from pg_catalog.pg_trigger
      where tgrelid='public.guest_memories'::regclass and tgname=expected.trigger_name;
    if found then
      if existing.tgisinternal or existing.tgfoid is distinct from to_regprocedure(expected.fn_name)
         or existing.tgtype<>expected.event_type then
        raise exception 'Revisar o gatilho alterado antes de migrar: %',expected.trigger_name;
      end if;
      execute format('alter table public.guest_memories disable trigger %I',expected.trigger_name);
    end if;
  end loop;
end $$;

with numbered as (
  select id, row_number() over (partition by guest_id order by created_at, id) as slot
  from public.guest_memories where status = 'pending'
)
update public.guest_memories m set pending_slot = n.slot
from numbered n where n.id = m.id;

-- Uma fotografia retirada pelos noivos pode ficar em revisão mesmo quando
-- o convidado já tem dez envios pendentes. Não cria outra vaga para envio.
alter table public.guest_memories add constraint sj_slot_check check (
  case when status = 'pending' and not returned
    then pending_slot is not null and pending_slot between 1 and 10
    else pending_slot is null end
);
create unique index sj_guest_pending_slots
  on public.guest_memories(guest_id,pending_slot) where pending_slot is not null;
create unique index sj_publication_path on public.guest_memories(publication_path)
  where publication_path is not null;
create unique index sj_guest_alias on public.guests(album_alias);
create index sj_original_path on public.guest_memories(storage_path);
create index sj_avatar_path on public.guests(avatar_path);

-- Só a projeção de registros aprovados fica disponível ao visitante.
create table public.album_publications (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null unique references public.guest_memories(id) on delete cascade,
  author_alias uuid not null,
  display_name text not null,
  media_type text not null check (media_type in ('image','video')),
  media_path text not null unique,
  featured boolean not null,
  published_at timestamptz not null default now()
);
create index sj_publish_order on public.album_publications(published_at desc, id);
alter table public.album_publications enable row level security;
revoke all on public.album_publications from public, anon, authenticated;
grant select(id,author_alias,display_name,media_type,media_path,featured,published_at)
  on public.album_publications to anon, authenticated;
create policy sj_read_published on public.album_publications
  for select to anon, authenticated using (true);

create table sj_album_private.moderation_log (
  id bigint generated always as identity primary key,
  decided_at timestamptz not null default now(),
  moderator_id uuid not null,
  memory_id uuid not null,
  decision text not null
);
alter table sj_album_private.moderation_log enable row level security;
revoke all on sj_album_private.moderation_log from public, anon, authenticated;

-- As condições restritivas valem inclusive se já houver políticas permissivas.
-- Não removemos as políticas que a aplicação anterior possa ter criado.
-- Manter o cadastro de administradores sob gerenciamento exclusivo do servidor.
alter table public.admins enable row level security;
revoke insert, update, delete, truncate, references, trigger
  on public.admins from public, anon, authenticated;
alter table public.guests enable row level security;
alter table public.guest_memories enable row level security;
revoke all on public.guests, public.guest_memories from public, anon, authenticated;
grant select, insert(id,name,bio), update(name,bio,avatar_path)
  on public.guests to authenticated;
grant select, delete,
  insert(id,guest_id,type,storage_path,file_name,mime_type,duration,crop_x,crop_y,crop_zoom),
  update(crop_x,crop_y,crop_zoom,status,featured,upload_complete,publication_path)
  on public.guest_memories to authenticated;

create policy sj_profile_access on public.guests for all to authenticated
  using (id=(select auth.uid()) or (select public.sj_album_moderator()))
  with check (id=(select auth.uid()));
create policy sj_profile_read on public.guests as restrictive for select to public
  using (id=(select auth.uid()) or (select public.sj_album_moderator()));
create policy sj_profile_create on public.guests as restrictive for insert to public
  with check (id=(select auth.uid()) and avatar_path is null);
create policy sj_profile_update on public.guests as restrictive for update to public
  using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy sj_profile_keep on public.guests as restrictive for delete to public using (false);

create policy sj_memory_access on public.guest_memories for all to authenticated
  using (guest_id=(select auth.uid()) or (select public.sj_album_moderator()))
  with check (guest_id=(select auth.uid()) or (select public.sj_album_moderator()));
create policy sj_memory_read on public.guest_memories as restrictive for select to public
  using (guest_id=(select auth.uid()) or (select public.sj_album_moderator()));
create policy sj_memory_create on public.guest_memories as restrictive for insert to public
  with check (guest_id=(select auth.uid()) and status='pending' and not featured
              and not upload_complete and not returned and publication_path is null);
create policy sj_memory_update on public.guest_memories as restrictive for update to public
  using ((guest_id=(select auth.uid()) and status='pending' and not returned)
         or (select public.sj_album_moderator()))
  with check ((guest_id=(select auth.uid()) and status='pending' and not featured
               and not returned and publication_path is null)
              or (select public.sj_album_moderator()));
create policy sj_memory_delete on public.guest_memories as restrictive for delete to public
  using ((guest_id=(select auth.uid()) and status='pending')
         or (select public.sj_album_moderator()));

-- Funções internas de gatilho. Elas precisam consultar o catálogo privado
-- do Storage e manter a projeção pública sem permitir escrita pelo cliente.
create function sj_album_private.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.id is distinct from auth.uid() then
    raise exception 'PROFILE_OWNER_REQUIRED' using errcode='42501';
  end if;
  new.name := btrim(new.name);
  if new.name is null or char_length(new.name) not between 1 and 50
     or char_length(coalesce(new.bio,''))>80 then
    raise exception 'INVALID_PROFILE';
  end if;
  if tg_op='UPDATE' and (new.id is distinct from old.id or new.album_alias is distinct from old.album_alias) then
    raise exception 'PROFILE_ID_IMMUTABLE';
  end if;
  if new.avatar_path is not null and (tg_op='INSERT' or new.avatar_path is distinct from old.avatar_path) then
    if new.avatar_path !~ ('^guests/'||new.id::text||'/avatar/avatar-[a-f0-9-]+[.](jpg|png|webp)$')
       or not exists (select 1 from storage.objects where bucket_id='guest-media'
                      and name=new.avatar_path and owner_id=auth.uid()::text
                      and metadata->>'mimetype'=case split_part(new.avatar_path,'.',2)
                        when 'jpg' then 'image/jpeg' when 'png' then 'image/png' when 'webp' then 'image/webp' end) then
      raise exception 'INVALID_AVATAR';
    end if;
  end if;
  return new;
end $$;
revoke all on function sj_album_private.guard_profile() from public,anon,authenticated;
create trigger sj_guard_profile before insert or update on public.guests
  for each row execute function sj_album_private.guard_profile();

create function sj_album_private.guard_memory() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  is_mod boolean := public.sj_album_moderator();
  ext text;
begin
  if actor is null then raise exception 'SESSION_REQUIRED' using errcode='42501'; end if;
  if tg_op='DELETE' then
    if not is_mod and (old.guest_id is distinct from actor or old.status is distinct from 'pending') then
      raise exception 'MEMORY_NOT_OWNED' using errcode='42501';
    end if;
    return old;
  end if;
  if new.status is null or new.status not in ('pending','approved')
     or new.featured is null or new.type not in ('image','video') or new.type is null
     or new.guest_id is null or new.id is null or new.storage_path is null then
    raise exception 'INVALID_MEMORY';
  end if;
  if new.crop_x is null or new.crop_y is null or new.crop_zoom is null
     or new.crop_x not between 0 and 100 or new.crop_y not between 0 and 100
     or new.crop_zoom not between 1 and 3 then raise exception 'INVALID_CROP'; end if;

  if tg_op='INSERT' then
    if new.guest_id<>actor or new.status<>'pending' or new.featured or new.upload_complete
       or new.returned or new.publication_path is not null then
      raise exception 'INVALID_RESERVATION' using errcode='42501';
    end if;
    ext := case new.mime_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
      when 'image/webp' then 'webp' when 'video/webm' then 'webm' when 'video/mp4' then 'mp4' end;
    if ext is null or split_part(new.mime_type,'/',1)<>new.type::text
       or new.storage_path <> 'guests/'||actor::text||'/memories/'||new.id::text||'.'||ext
       or new.file_name is null or char_length(new.file_name) not between 1 and 255
       or (new.type='video' and (new.duration is null or new.duration<=0 or new.duration>10.15)) then
      raise exception 'INVALID_MEDIA';
    end if;
    new.approved_at := null;
    new.created_at := now();
  else
    if row(new.id,new.guest_id,new.storage_path,new.mime_type,new.type,new.created_at,
           new.file_name,new.duration,new.pending_slot,new.returned,new.approved_at)
        is distinct from row(old.id,old.guest_id,old.storage_path,old.mime_type,old.type,old.created_at,
            old.file_name,old.duration,old.pending_slot,old.returned,old.approved_at) then
      raise exception 'MEMORY_ID_IMMUTABLE';
    end if;
    if not is_mod and (actor<>old.guest_id or old.status<>'pending' or old.returned
       or new.status<>'pending' or new.featured or new.publication_path is not null) then
      raise exception 'MODERATOR_REQUIRED' using errcode='42501';
    end if;
    if old.upload_complete and not new.upload_complete then raise exception 'UPLOAD_LOCKED'; end if;
    if new.upload_complete and not old.upload_complete then
      if actor<>new.guest_id or not exists (
          select 1 from storage.objects where bucket_id='guest-media' and name=new.storage_path
            and owner_id=actor::text and metadata->>'mimetype'=new.mime_type) then
        raise exception 'UPLOAD_NOT_FOUND';
      end if;
    end if;
  end if;

  if new.status='approved' then
    if not is_mod or new.upload_complete is not true or (new.featured and new.type<>'image') then
      raise exception 'INVALID_APPROVAL';
    end if;
    if new.publication_path is null or
       new.publication_path !~ (case when new.type='image' then '^published/[0-9a-f-]{36}[.]jpg$'
                                     else '^published/[0-9a-f-]{36}[.](webm|mp4)$' end) then
      raise exception 'PUBLIC_COPY_REQUIRED';
    end if;
    if new.publication_path is distinct from old.publication_path and not exists (
        select 1 from storage.objects where bucket_id='guest-media' and name=new.publication_path
          and owner_id=actor::text and metadata->>'mimetype' =
            (case when new.type='image' then 'image/jpeg' else new.mime_type end)) then
      raise exception 'PUBLIC_COPY_NOT_FOUND';
    end if;
    new.pending_slot := null;
    new.returned := false;
    new.approved_at := coalesce(old.approved_at,now());
  else
    new.approved_at := null;
    new.publication_path := null;
    new.featured := false;
    if tg_op='UPDATE' and old.status='approved' then
      new.pending_slot := null;
      new.returned := true;
    elsif tg_op='INSERT' then
      -- O índice único e o CHECK são a garantia final em envios simultâneos.
      perform 1 from public.guests where id=actor for no key update;
      if not found then raise exception 'PROFILE_REQUIRED'; end if;
      select n into new.pending_slot from generate_series(1,10) n
        where not exists (select 1 from public.guest_memories m
                          where m.guest_id=actor and m.pending_slot=n)
        order by n limit 1;
      if new.pending_slot is null then raise exception 'GUEST_MEMORY_LIMIT_REACHED'; end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function sj_album_private.guard_memory() from public,anon,authenticated;
create trigger sj_guard_memory before insert or update or delete on public.guest_memories
  for each row execute function sj_album_private.guard_memory();

create function sj_album_private.publish_memory() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'SESSION_REQUIRED'; end if;
  if tg_op='DELETE' then
    if public.sj_album_moderator() then
      insert into sj_album_private.moderation_log(moderator_id,memory_id,decision)
        values(actor,old.id,'discard');
    end if;
    return old; -- A referência pública sai junto com a linha (ON DELETE CASCADE).
  end if;
  if new.status='approved' then
    if not public.sj_album_moderator() then raise exception 'MODERATOR_REQUIRED'; end if;
    insert into public.album_publications(memory_id,author_alias,display_name,media_type,media_path,featured)
      select new.id,g.album_alias,g.name,new.type::text,new.publication_path,new.featured
      from public.guests g where g.id=new.guest_id
      on conflict (memory_id) do update set media_path=excluded.media_path, featured=excluded.featured;
    insert into sj_album_private.moderation_log(moderator_id,memory_id,decision)
      values(actor,new.id,case when old.status='approved' then 'edit' else 'approve' end);
  elsif old.status='approved' then
    if not public.sj_album_moderator() then raise exception 'MODERATOR_REQUIRED'; end if;
    delete from public.album_publications where memory_id=old.id;
    insert into sj_album_private.moderation_log(moderator_id,memory_id,decision)
      values(actor,old.id,'withdraw');
  end if;
  return new;
end $$;
revoke all on function sj_album_private.publish_memory() from public,anon,authenticated;
create trigger sj_publish_memory after update or delete on public.guest_memories
  for each row execute function sj_album_private.publish_memory();

-- O álbum só usa operações de Storage via SDK, sem gravação SQL em storage.objects.
-- Permitir leitura pública unicamente das cópias aprovadas. Restringir também
-- políticas antigas sem afetar nenhum outro bucket.
create function sj_album_private.can_read(file_path text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.album_publications a where a.media_path=file_path)
    or (auth.uid() is not null and
         (split_part(file_path,'/',1)='guests' and split_part(file_path,'/',2)=auth.uid()::text
          or public.sj_album_moderator()))
$$;
revoke all on function sj_album_private.can_read(text) from public;
grant execute on function sj_album_private.can_read(text) to authenticated;

create function sj_album_private.can_upload(file_path text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null and (
    (file_path ~ ('^guests/'||auth.uid()::text||'/avatar/avatar-[a-f0-9-]{36}[.](jpg|png|webp)$')
      and exists (select 1 from public.guests g where g.id=auth.uid()))
    or exists (select 1 from public.guest_memories m
       where m.guest_id=auth.uid() and m.storage_path=file_path
       and m.status='pending' and not m.upload_complete and m.pending_slot is not null)
    or (public.sj_album_moderator() and file_path ~ '^published/[0-9a-f-]{36}[.](jpg|webm|mp4)$')
  )
$$;
revoke all on function sj_album_private.can_upload(text) from public;
grant execute on function sj_album_private.can_upload(text) to authenticated;

create function sj_album_private.can_remove(file_path text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null and
    ((split_part(file_path,'/',1)='guests' and split_part(file_path,'/',2)=auth.uid()::text)
      or public.sj_album_moderator())
    and not exists (select 1 from public.guest_memories m where m.storage_path=file_path)
    and not exists (select 1 from public.guests g where g.avatar_path=file_path)
    and not exists (select 1 from public.album_publications a where a.media_path=file_path)
$$;
revoke all on function sj_album_private.can_remove(text) from public;
grant execute on function sj_album_private.can_remove(text) to authenticated;

-- Visitantes usam a projeção diretamente e não têm acesso ao esquema interno.
create policy sj_storage_public_read on storage.objects for select to anon
  using (bucket_id='guest-media' and exists (
    select 1 from public.album_publications a where a.media_path=objects.name));
create policy sj_storage_public_guard on storage.objects as restrictive for select to anon
  using (bucket_id<>'guest-media' or exists (
    select 1 from public.album_publications a where a.media_path=objects.name));
create policy sj_storage_public_no_create on storage.objects as restrictive for insert to anon
  with check (bucket_id<>'guest-media');
create policy sj_storage_public_no_remove on storage.objects as restrictive for delete to anon
  using (bucket_id<>'guest-media');

create policy sj_storage_read on storage.objects for select to authenticated
  using (bucket_id='guest-media' and sj_album_private.can_read(name));
create policy sj_storage_read_guard on storage.objects as restrictive for select to authenticated
  using (bucket_id<>'guest-media' or sj_album_private.can_read(name));
create policy sj_storage_create on storage.objects for insert to authenticated
  with check (bucket_id='guest-media' and sj_album_private.can_upload(name));
create policy sj_storage_create_guard on storage.objects as restrictive for insert to authenticated
  with check (bucket_id<>'guest-media' or
              (owner_id=(select auth.uid())::text and sj_album_private.can_upload(name)));
create policy sj_storage_immutable on storage.objects as restrictive for update to authenticated,anon
  using (bucket_id<>'guest-media') with check (bucket_id<>'guest-media');
create policy sj_storage_remove on storage.objects for delete to authenticated
  using (bucket_id='guest-media' and sj_album_private.can_remove(name));
create policy sj_storage_remove_guard on storage.objects as restrictive for delete to authenticated
  using (bucket_id<>'guest-media' or sj_album_private.can_remove(name));
