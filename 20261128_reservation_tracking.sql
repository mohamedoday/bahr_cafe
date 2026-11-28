create extension if not exists pgcrypto;

alter table public.reservations
  add column if not exists reference_code text,
  add column if not exists rescheduled_date date,
  add column if not exists rescheduled_time time,
  add column if not exists admin_note text;

update public.reservations
set reference_code = upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 10))
where reference_code is null;

alter table public.reservations
  alter column reference_code set default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 10)),
  alter column reference_code set not null;

create unique index if not exists reservations_reference_code_uidx
  on public.reservations(reference_code);

alter table public.reservations drop constraint if exists reservations_status_check;
alter table public.reservations add constraint reservations_status_check
  check (status = any (array['pending','confirmed','rejected','postponed','completed','cancelled']));

create index if not exists reservations_phone_reference_idx
  on public.reservations(reference_code, customer_phone);
