-- Checkpoint otomatis sebelum project dihapus.
-- Snapshot harus tetap hidup setelah project hilang, jadi project_id
-- boleh null dan foreign key memakai ON DELETE SET NULL (bukan CASCADE).
alter table public.task_checkpoints
  alter column project_id drop not null;

alter table public.task_checkpoints
  drop constraint if exists task_checkpoints_project_id_fkey;

alter table public.task_checkpoints
  add constraint task_checkpoints_project_id_fkey
  foreign key (project_id) references public.projects (id) on delete set null;

alter table public.task_checkpoints
  add column if not exists project_name text,
  add column if not exists kind text not null default 'manual';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'task_checkpoints_kind_check'
      and conrelid = 'public.task_checkpoints'::regclass
  ) then
    alter table public.task_checkpoints
      add constraint task_checkpoints_kind_check
      check (kind in ('manual', 'pre-delete'));
  end if;
end $$;

create index if not exists checkpoints_owner_created_idx
  on public.task_checkpoints (owner_id, created_at desc);
