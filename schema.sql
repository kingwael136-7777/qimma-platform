-- منصة القمة التعليمية — مخطط قاعدة البيانات
-- شغّل الملف ده مرة واحدة في SQL Editor على مشروع Supabase.

create extension if not exists pgcrypto;

-- 1) الصفوف
create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  sort_order int not null default 0
);

insert into public.grades (slug, name, sort_order) values
  ('g4', 'الصف الرابع الابتدائي', 1),
  ('g5', 'الصف الخامس الابتدائي', 2),
  ('g6', 'الصف السادس الابتدائي', 3),
  ('p1', 'الصف الأول الإعدادي', 4),
  ('p2', 'الصف الثاني الإعدادي', 5),
  ('p3', 'الصف الثالث الإعدادي', 6)
on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order;

-- 2) حسابات الطلبة والمستر
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  grade_id uuid references public.grades(id) on delete set null,
  role text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now()
);

-- 3) الدروس
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  grade_id uuid not null references public.grades(id) on delete cascade,
  title text not null,
  description text,
  video_url text,
  video_path text,
  sort_order int not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lessons_grade_idx on public.lessons (grade_id, sort_order);

-- 4) ملفات الدروس (PDF / مذكرات / فيديو مرفوع)
create table if not exists public.lesson_files (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  name text not null,
  storage_path text not null,
  mime_type text,
  byte_size bigint,
  created_at timestamptz not null default now()
);
create index if not exists lesson_files_lesson_idx on public.lesson_files (lesson_id);

-- 5) أسرار المنصة (كود المدرس)
create table if not exists public.app_secrets (
  key text primary key,
  value text not null
);

insert into public.app_secrets (key, value) values ('admin_code', 'qimma-e5f30ac1')
on conflict (key) do update set value = excluded.value;

-- 6) هل المستخدم الحالي مدرس؟
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

-- 7) تحويل الحساب لمدرس بكود المدرس
create or replace function public.claim_admin(code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare ok boolean;
begin
  select (value = code) into ok from public.app_secrets where key = 'admin_code';
  if coalesce(ok, false) then
    update public.profiles set role = 'admin' where id = auth.uid();
    return true;
  end if;
  return false;
end
$$;

-- 8) منع أي طالب من ترقية نفسه
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    new.role := old.role;
  end if;
  return new;
end
$$;
drop trigger if exists guard_profile_role on public.profiles;
create trigger guard_profile_role before update on public.profiles
for each row execute function public.guard_profile_role();

-- 9) تأمين الجداول
alter table public.grades enable row level security;
alter table public.profiles enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_files enable row level security;
alter table public.app_secrets enable row level security;

drop policy if exists grades_read on public.grades;
create policy grades_read on public.grades for select using (true);
drop policy if exists grades_admin_write on public.grades;
create policy grades_admin_write on public.grades for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (auth.uid() = id or public.is_admin());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert with check (auth.uid() = id);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (auth.uid() = id or public.is_admin()) with check (auth.uid() = id or public.is_admin());

drop policy if exists lessons_read on public.lessons;
create policy lessons_read on public.lessons for select using (is_published or public.is_admin());
drop policy if exists lessons_write on public.lessons;
create policy lessons_write on public.lessons for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists lesson_files_read on public.lesson_files;
create policy lesson_files_read on public.lesson_files for select using (
  exists (select 1 from public.lessons l where l.id = lesson_id and (l.is_published or public.is_admin()))
);
drop policy if exists lesson_files_write on public.lesson_files;
create policy lesson_files_write on public.lesson_files for all using (public.is_admin()) with check (public.is_admin());

-- 10) مخزن الملفات
insert into storage.buckets (id, name, public) values ('lesson-files', 'lesson-files', true)
on conflict (id) do update set public = true;

drop policy if exists lesson_files_public_read on storage.objects;
create policy lesson_files_public_read on storage.objects for select using (bucket_id = 'lesson-files');
drop policy if exists lesson_files_admin_insert on storage.objects;
create policy lesson_files_admin_insert on storage.objects for insert with check (bucket_id = 'lesson-files' and public.is_admin());
drop policy if exists lesson_files_admin_update on storage.objects;
create policy lesson_files_admin_update on storage.objects for update using (bucket_id = 'lesson-files' and public.is_admin());
drop policy if exists lesson_files_admin_delete on storage.objects;
create policy lesson_files_admin_delete on storage.objects for delete using (bucket_id = 'lesson-files' and public.is_admin());
