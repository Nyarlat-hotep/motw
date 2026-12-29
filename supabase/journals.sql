-- Hunter's Journal: one saved journal per signed-in player.
-- Paste all of this into Supabase's SQL Editor and press Run. It is safe to run more than once: it never removes a journal.

create table if not exists public.journals (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null,
  rev        bigint not null default 1,
  updated_at timestamptz not null default now(),
  constraint journals_is_object check (jsonb_typeof(data) = 'object'),
  constraint journals_size check (octet_length(data::text) <= 8000000)
);

-- The database counts the versions, not the page. The page says which version it is replacing,
-- so a phone holding an old copy cannot quietly write over newer work from a laptop.
create or replace function public.journals_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.rev := old.rev + 1;
  else
    new.rev := 1;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists journals_stamp on public.journals;
create trigger journals_stamp before insert or update on public.journals
  for each row execute function public.journals_stamp();

-- Each player can reach their own row and nobody else's. Someone who is not signed in can reach nothing.
alter table public.journals enable row level security;
revoke all on public.journals from anon, authenticated;
grant select, insert, update on public.journals to authenticated;

drop policy if exists "read own journal" on public.journals;
create policy "read own journal" on public.journals for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "create own journal" on public.journals;
create policy "create own journal" on public.journals for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "change own journal" on public.journals;
create policy "change own journal" on public.journals for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
