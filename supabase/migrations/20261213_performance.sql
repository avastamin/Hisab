-- Speed-ups: faster row-level security checks and indexes on the columns entries are looked up by.
--
-- Run once in the Supabase SQL editor (Project -> SQL Editor -> New query -> paste -> Run). Safe to re-run.
-- schema.sql contains the same steps, so re-running the whole of schema.sql works too.
--
-- What it does to existing data: nothing. Access rules stay exactly the same (each user sees only their own rows).
--   * The policies now use (select auth.uid()) instead of auth.uid(). Postgres then works out the signed-in user once
--     per query instead of once per row, which matters as the entry tables grow.
--   * Adds indexes on the foreign keys pages filter by (a crop cycle's entries, its cost center) and that deletes
--     cascade through.

begin;

create index if not exists idx_crop_cycles_crop on crop_cycles (crop_id);
create index if not exists idx_cost_centers_crop_cycle on cost_centers (crop_cycle_id);
create index if not exists idx_expense_entries_cost_center on expense_entries (cost_center_id);
create index if not exists idx_expense_entries_category on expense_entries (category_id);
create index if not exists idx_labor_entries_cost_center on labor_entries (cost_center_id);
create index if not exists idx_labor_entries_category on labor_entries (category_id);
create index if not exists idx_labor_entries_worker on labor_entries (worker_id);
create index if not exists idx_sale_entries_crop_cycle on sale_entries (crop_cycle_id);
create index if not exists idx_sale_entries_category on sale_entries (category_id);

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

-- budget_settings has no delete policy (a user's row is only ever upserted), so it keeps just these three.
drop policy if exists "owner_select_budget_settings" on budget_settings;
create policy "owner_select_budget_settings" on budget_settings for select using ((select auth.uid()) = user_id);
drop policy if exists "owner_insert_budget_settings" on budget_settings;
create policy "owner_insert_budget_settings" on budget_settings for insert with check ((select auth.uid()) = user_id);
drop policy if exists "owner_update_budget_settings" on budget_settings;
create policy "owner_update_budget_settings" on budget_settings for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

commit;
