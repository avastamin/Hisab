-- Hisab web app schema.
-- Run this once in the Supabase SQL editor (Project -> SQL Editor -> New query -> paste -> Run).
-- Mirrors the domain model in src/domain/types.ts, with one addition: every table carries a
-- user_id column and a row-level-security policy so each signed-in user only ever sees their
-- own data, since this database is now reachable from the internet (unlike the offline mobile app).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists crops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists crop_cycles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  crop_id uuid not null references crops (id) on delete cascade,
  label text not null,
  plot_or_area text,
  status text not null check (status in ('planned', 'growing', 'harvested', 'closed')),
  start_date date not null,
  planned_harvest_date date,
  closed_date date,
  expected_yield numeric,
  yield_unit text,
  created_at timestamptz not null default now()
);

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('cost', 'revenue')),
  -- Cost tags sit under one of three spending categories; null for revenue categories.
  category_group text check (category_group is null or category_group in ('agro', 'household', 'other')),
  color text,
  is_built_in boolean not null default false,
  created_at timestamptz not null default now()
);

-- For a database created before category_group existed (create table if not exists above is then a no-op).
alter table categories add column if not exists category_group text;
alter table categories drop constraint if exists categories_category_group_check;
alter table categories add constraint categories_category_group_check
  check (category_group is null or category_group in ('agro', 'household', 'other'));

create table if not exists tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists cost_centers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('crop_cycle', 'vehicle', 'person', 'general', 'farm')),
  crop_cycle_id uuid references crop_cycles (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

-- Widen the type check for a database that already had this table from before
-- "farm" existed (create table if not exists above is a no-op there, since
-- the table already exists, so the old constraint has to be swapped in place).
alter table cost_centers drop constraint if exists cost_centers_type_check;
alter table cost_centers add constraint cost_centers_type_check
  check (type in ('crop_cycle', 'vehicle', 'person', 'general', 'farm'));

create table if not exists workers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  default_daily_rate numeric,
  phone text,
  -- Colour the worker is shown in on calendars (a hex value); null picks one from the id.
  color text,
  created_at timestamptz not null default now()
);

create table if not exists expense_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  cost_center_id uuid not null references cost_centers (id) on delete cascade,
  category_id uuid not null references categories (id) on delete restrict,
  tag_ids uuid[] not null default '{}',
  note text,
  amount numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists labor_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  cost_center_id uuid not null references cost_centers (id) on delete cascade,
  category_id uuid not null references categories (id) on delete restrict,
  tag_ids uuid[] not null default '{}',
  note text,
  -- Empty for a casual worker who isn't saved in workers; worker_label can then name them.
  worker_id uuid references workers (id) on delete restrict,
  worker_label text,
  days_worked numeric not null,
  daily_rate numeric not null,
  -- The days the worker worked, picked on the calendar. Usually days_worked = their count, but half days can differ.
  work_dates date[] not null default '{}',
  amount numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists sale_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  crop_cycle_id uuid not null references crop_cycles (id) on delete cascade,
  category_id uuid not null references categories (id) on delete restrict,
  tag_ids uuid[] not null default '{}',
  buyer text,
  quantity numeric not null,
  unit text not null,
  unit_price numeric not null,
  amount numeric not null,
  note text,
  created_at timestamptz not null default now()
);

-- Singleton-per-user row, same idea as the mobile app's budget_settings table.
create table if not exists budget_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  monthly_amount numeric not null default 0
);

-- ---------------------------------------------------------------------------
-- Helpful indexes for the queries the dashboard/reports run most.
-- ---------------------------------------------------------------------------

create index if not exists idx_crop_cycles_user on crop_cycles (user_id);
create index if not exists idx_cost_centers_user on cost_centers (user_id);
create index if not exists idx_expense_entries_user_date on expense_entries (user_id, date);
create index if not exists idx_labor_entries_user_date on labor_entries (user_id, date);
create index if not exists idx_sale_entries_user_date on sale_entries (user_id, date);
-- Foreign keys pages filter by (a crop cycle's entries, its cost center) and deletes cascade through.
create index if not exists idx_crop_cycles_crop on crop_cycles (crop_id);
create index if not exists idx_cost_centers_crop_cycle on cost_centers (crop_cycle_id);
create index if not exists idx_expense_entries_cost_center on expense_entries (cost_center_id);
create index if not exists idx_expense_entries_category on expense_entries (category_id);
create index if not exists idx_labor_entries_cost_center on labor_entries (cost_center_id);
create index if not exists idx_labor_entries_category on labor_entries (category_id);
create index if not exists idx_labor_entries_worker on labor_entries (worker_id);
create index if not exists idx_sale_entries_crop_cycle on sale_entries (crop_cycle_id);
create index if not exists idx_sale_entries_category on sale_entries (category_id);

-- ---------------------------------------------------------------------------
-- Row Level Security: every table is only readable/writable by its owner.
-- ---------------------------------------------------------------------------

alter table crops enable row level security;
alter table crop_cycles enable row level security;
alter table categories enable row level security;
alter table tags enable row level security;
alter table cost_centers enable row level security;
alter table workers enable row level security;
alter table expense_entries enable row level security;
alter table labor_entries enable row level security;
alter table sale_entries enable row level security;
alter table budget_settings enable row level security;

-- Each policy is dropped first so this whole script can be re-run on a
-- database that already has it applied (e.g. to pick up a schema update)
-- without erroring on "policy already exists".
do $$
declare
  t text;
begin
  for t in select unnest(array[
    'crops', 'crop_cycles', 'categories', 'tags', 'cost_centers', 'workers',
    'expense_entries', 'labor_entries', 'sale_entries'
  ])
  loop
    execute format('drop policy if exists "owner_select_%1$s" on %1$s;', t);
    execute format(
      'create policy "owner_select_%1$s" on %1$s for select using ((select auth.uid()) = user_id);', t
    );
    execute format('drop policy if exists "owner_insert_%1$s" on %1$s;', t);
    execute format(
      'create policy "owner_insert_%1$s" on %1$s for insert with check ((select auth.uid()) = user_id);', t
    );
    execute format('drop policy if exists "owner_update_%1$s" on %1$s;', t);
    execute format(
      'create policy "owner_update_%1$s" on %1$s for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);', t
    );
    execute format('drop policy if exists "owner_delete_%1$s" on %1$s;', t);
    execute format(
      'create policy "owner_delete_%1$s" on %1$s for delete using ((select auth.uid()) = user_id);', t
    );
  end loop;
end $$;

drop policy if exists "owner_select_budget_settings" on budget_settings;
create policy "owner_select_budget_settings" on budget_settings for select using ((select auth.uid()) = user_id);
drop policy if exists "owner_insert_budget_settings" on budget_settings;
create policy "owner_insert_budget_settings" on budget_settings for insert with check ((select auth.uid()) = user_id);
drop policy if exists "owner_update_budget_settings" on budget_settings;
create policy "owner_update_budget_settings" on budget_settings for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Seed sensible defaults for a brand-new user (built-in categories and tags),
-- covering both farm/Agro and household/Family use, so the screens aren't
-- empty on day one.
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into categories (user_id, name, kind, category_group, is_built_in) values
    (new.id, 'Labour', 'cost', 'agro', true),
    (new.id, 'Seeds', 'cost', 'agro', true),
    (new.id, 'Nursery / Saplings', 'cost', 'agro', true),
    (new.id, 'Chemical Fertilizer', 'cost', 'agro', true),
    (new.id, 'Organic Fertilizer', 'cost', 'agro', true),
    (new.id, 'Cowdung', 'cost', 'agro', true),
    (new.id, 'Pesticide', 'cost', 'agro', true),
    (new.id, 'Herbicide', 'cost', 'agro', true),
    (new.id, 'Fungicide', 'cost', 'agro', true),
    (new.id, 'Irrigation', 'cost', 'agro', true),
    (new.id, 'Equipment / Tools', 'cost', 'agro', true),
    (new.id, 'Land Rent', 'cost', 'agro', true),
    (new.id, 'Transport', 'cost', 'agro', true),
    (new.id, 'Other (Agro)', 'cost', 'agro', true),
    (new.id, 'Groceries', 'cost', 'household', true),
    (new.id, 'Fish', 'cost', 'household', true),
    (new.id, 'Meat', 'cost', 'household', true),
    (new.id, 'Vegetables', 'cost', 'household', true),
    (new.id, 'Dairy & Eggs', 'cost', 'household', true),
    (new.id, 'Processed Foods', 'cost', 'household', true),
    (new.id, 'Medicine', 'cost', 'household', true),
    (new.id, 'Education', 'cost', 'household', true),
    (new.id, 'Utilities', 'cost', 'household', true),
    (new.id, 'House Rent', 'cost', 'household', true),
    (new.id, 'Clothing', 'cost', 'household', true),
    (new.id, 'Fuel', 'cost', 'household', true),
    (new.id, 'Mobile / Internet', 'cost', 'household', true),
    (new.id, 'Other (Household)', 'cost', 'household', true),
    (new.id, 'Loan Repayment', 'cost', 'other', true),
    (new.id, 'Zakat / Donation', 'cost', 'other', true),
    (new.id, 'Gifts', 'cost', 'other', true),
    (new.id, 'Travel', 'cost', 'other', true),
    (new.id, 'Other', 'cost', 'other', true),
    (new.id, 'Harvest Sale', 'revenue', null, true),
    (new.id, 'Other Income', 'revenue', null, true);

  insert into tags (user_id, name) values
    (new.id, 'Organic'),
    (new.id, 'Chemical / Synthetic'),
    (new.id, 'Wholesale'),
    (new.id, 'Bulk Purchase'),
    (new.id, 'Emergency / Urgent'),
    (new.id, 'Discount / Sale'),
    (new.id, 'Festival / Eid'),
    (new.id, 'Online Order');

  insert into cost_centers (user_id, type, name) values
    (new.id, 'general', 'General household'),
    (new.id, 'farm', 'General farm');

  insert into budget_settings (user_id, enabled, monthly_amount) values (new.id, false, 0);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Backfill: the trigger above only fires for NEW signups (it listens for
-- INSERTs on auth.users), so an account created before this seed list existed
-- - or before schema.sql was first run at all - never got any categories,
-- tags, cost center, or budget row. This section is safe to re-run any
-- number of times: it only inserts a given default for a user who doesn't
-- already have one with that exact name (or, for budget_settings, one at
-- all), so it will never duplicate rows or touch anything you've already
-- added or renamed yourself.
-- ---------------------------------------------------------------------------

-- Spelling fix: the built-in "Labor" category is now "Labour". Renamed in place, so existing entries keep pointing at it.
update categories c
set name = 'Labour'
where c.name = 'Labor' and c.is_built_in
  and not exists (select 1 from categories other where other.user_id = c.user_id and other.name = 'Labour');

-- Merge self-made near-duplicates of a built-in one (e.g. "Pesticides" next to built-in "Pesticide"): move their
-- entries over, then remove the duplicate. Only merges into built-ins, so two of your own are never merged.
drop table if exists category_merge;
create temp table category_merge as
select distinct on (dup.id) dup.id as dup_id, keep.id as keep_id
from categories dup
join categories keep
  on keep.user_id = dup.user_id and keep.kind = dup.kind and keep.is_built_in and not dup.is_built_in
 and regexp_replace(lower(trim(dup.name)), 's$', '') = regexp_replace(lower(trim(keep.name)), 's$', '');

update expense_entries e set category_id = m.keep_id from category_merge m where e.category_id = m.dup_id;
update labor_entries e set category_id = m.keep_id from category_merge m where e.category_id = m.dup_id;
update sale_entries e set category_id = m.keep_id from category_merge m where e.category_id = m.dup_id;
delete from categories c using category_merge m where c.id = m.dup_id;
drop table category_merge;

-- Put every existing cost tag under Agro, Household or Other. Must stay in step with inferCategoryGroup() in
-- src/domain/categoryGroups.ts. Anything unrecognised goes to Other; move it in Settings -> Categories.
update categories
set category_group = case
  when lower(trim(name)) in ('labour', 'labor', 'seeds', 'seed', 'nursery / saplings', 'saplings', 'fertilizer', 'chemical fertilizer', 'organic fertilizer', 'cowdung', 'pesticide', 'pesticides', 'herbicide', 'fungicide', 'irrigation', 'equipment', 'equipment / tools', 'land rent', 'transport') then 'agro'
  when lower(trim(name)) in ('groceries', 'fish', 'meat', 'vegetables', 'dairy & eggs', 'processed foods', 'medicine', 'education', 'fuel', 'utilities', 'house rent', 'clothing', 'mobile / internet') then 'household'
  else 'other'
end
where kind = 'cost' and category_group is null;

-- The old catch-all "Other" belongs to the Other category; "Equipment" is now "Equipment / Tools".
update categories c set name = 'Equipment / Tools'
where c.name = 'Equipment' and c.is_built_in
  and not exists (select 1 from categories other where other.user_id = c.user_id and other.name = 'Equipment / Tools');

-- Add any default tags a user doesn't have yet (matched by name, ignoring case), without touching their own.
insert into categories (user_id, name, kind, category_group, is_built_in)
select u.id, d.name, d.kind, d.category_group, true
from auth.users u
cross join (values
  ('Labour', 'cost', 'agro'),
  ('Seeds', 'cost', 'agro'),
  ('Nursery / Saplings', 'cost', 'agro'),
  ('Chemical Fertilizer', 'cost', 'agro'),
  ('Organic Fertilizer', 'cost', 'agro'),
  ('Cowdung', 'cost', 'agro'),
  ('Pesticide', 'cost', 'agro'),
  ('Herbicide', 'cost', 'agro'),
  ('Fungicide', 'cost', 'agro'),
  ('Irrigation', 'cost', 'agro'),
  ('Equipment / Tools', 'cost', 'agro'),
  ('Land Rent', 'cost', 'agro'),
  ('Transport', 'cost', 'agro'),
  ('Other (Agro)', 'cost', 'agro'),
  ('Groceries', 'cost', 'household'),
  ('Fish', 'cost', 'household'),
  ('Meat', 'cost', 'household'),
  ('Vegetables', 'cost', 'household'),
  ('Dairy & Eggs', 'cost', 'household'),
  ('Processed Foods', 'cost', 'household'),
  ('Medicine', 'cost', 'household'),
  ('Education', 'cost', 'household'),
  ('Utilities', 'cost', 'household'),
  ('House Rent', 'cost', 'household'),
  ('Clothing', 'cost', 'household'),
  ('Fuel', 'cost', 'household'),
  ('Mobile / Internet', 'cost', 'household'),
  ('Other (Household)', 'cost', 'household'),
  ('Loan Repayment', 'cost', 'other'),
  ('Zakat / Donation', 'cost', 'other'),
  ('Gifts', 'cost', 'other'),
  ('Travel', 'cost', 'other'),
  ('Other', 'cost', 'other'),
  ('Harvest Sale', 'revenue', null),
  ('Other Income', 'revenue', null)
) as d(name, kind, category_group)
where not exists (
  select 1 from categories existing
  where existing.user_id = u.id and lower(existing.name) = lower(d.name) and existing.kind = d.kind
);

insert into tags (user_id, name)
select u.id, d.name
from auth.users u
cross join (values
  ('Organic'),
  ('Chemical / Synthetic'),
  ('Wholesale'),
  ('Bulk Purchase'),
  ('Emergency / Urgent'),
  ('Discount / Sale'),
  ('Festival / Eid'),
  ('Online Order')
) as d(name)
where not exists (
  select 1 from tags existing
  where existing.user_id = u.id and existing.name = d.name
);

insert into cost_centers (user_id, type, name)
select u.id, 'general', 'General household'
from auth.users u
where not exists (
  select 1 from cost_centers existing
  where existing.user_id = u.id and existing.type = 'general'
);

insert into cost_centers (user_id, type, name)
select u.id, 'farm', 'General farm'
from auth.users u
where not exists (
  select 1 from cost_centers existing
  where existing.user_id = u.id and existing.type = 'farm'
);

insert into budget_settings (user_id, enabled, monthly_amount)
select u.id, false, 0
from auth.users u
on conflict (user_id) do nothing;

-- Labour work dates and worker colours (same as migrations/20261027_labour_work_dates.sql), for databases
-- created before these columns were added to the tables above.
alter table labor_entries add column if not exists work_dates date[] not null default '{}';
alter table workers add column if not exists color text;

-- Casual workers (same as migrations/20261109_casual_labour.sql): labour entries without a saved worker.
alter table labor_entries alter column worker_id drop not null;
alter table labor_entries add column if not exists worker_label text;
