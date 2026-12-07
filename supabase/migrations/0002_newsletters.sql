-- Class newsletters (may include next term's fees).
-- Run once in the Supabase SQL editor. Admin uploads; a parent can only read
-- the newsletters of the classes their own children are in.

create table public.newsletters (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  term smallint not null check (term in (1, 2, 3)),
  session text not null check (session ~ '^[0-9]{4}-[0-9]{4}$'),
  file_path text not null,
  created_at timestamptz not null default now(),
  unique (class_id, session, term)
);

create function public.has_child_in_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.students s
    join public.parent_students ps on ps.student_id = s.id
    where s.class_id = cid and ps.parent_id = auth.uid()
  )
$$;

alter table public.newsletters enable row level security;
create policy newsletters_select on public.newsletters for select to authenticated
  using (public.app_role() = 'admin' or public.has_child_in_class(class_id));
create policy newsletters_admin_write on public.newsletters for all to authenticated
  using (public.app_role() = 'admin') with check (public.app_role() = 'admin');

-- Private bucket, PDFs only, 5 MB cap. Object path: {class_id}/{session}-T{term}.pdf
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('newsletters', 'newsletters', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy newsletter_files_admin on storage.objects for all to authenticated
  using (bucket_id = 'newsletters' and public.app_role() = 'admin')
  with check (bucket_id = 'newsletters' and public.app_role() = 'admin');

-- Only files that have a newsletter row this parent may see.
create policy newsletter_files_parent_select on storage.objects for select to authenticated
  using (
    bucket_id = 'newsletters'
    and exists (
      select 1 from public.newsletters n
      where n.file_path = storage.objects.name and public.has_child_in_class(n.class_id)
    )
  );
