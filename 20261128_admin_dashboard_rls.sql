-- BAHR CONTROL: authenticated staff access. Run in Supabase SQL Editor.
-- Create the admin user first in Authentication > Users, then run the owner bootstrap
-- statement at the bottom after replacing the email with that exact account email.

-- Staff can read operational data and update statuses.
drop policy if exists "staff read orders" on public.orders;
create policy "staff read orders" on public.orders for select to authenticated using (public.has_staff_access());
drop policy if exists "staff update orders" on public.orders;
create policy "staff update orders" on public.orders for update to authenticated using (public.has_staff_access()) with check (public.has_staff_access());

drop policy if exists "staff read order items" on public.order_items;
create policy "staff read order items" on public.order_items for select to authenticated using (public.has_staff_access());

drop policy if exists "staff read reservations" on public.reservations;
create policy "staff read reservations" on public.reservations for select to authenticated using (public.has_staff_access());
drop policy if exists "staff update reservations" on public.reservations;
create policy "staff update reservations" on public.reservations for update to authenticated using (public.has_staff_access()) with check (public.has_staff_access());

-- Managers and owners manage menu content and settings.
drop policy if exists "management insert products" on public.products;
create policy "management insert products" on public.products for insert to authenticated with check (public.has_management_access());
drop policy if exists "management update products" on public.products;
create policy "management update products" on public.products for update to authenticated using (public.has_management_access()) with check (public.has_management_access());
drop policy if exists "management delete products" on public.products;
create policy "management delete products" on public.products for delete to authenticated using (public.has_management_access());

drop policy if exists "management insert categories" on public.categories;
create policy "management insert categories" on public.categories for insert to authenticated with check (public.has_management_access());
drop policy if exists "management update categories" on public.categories;
create policy "management update categories" on public.categories for update to authenticated using (public.has_management_access()) with check (public.has_management_access());
drop policy if exists "management delete categories" on public.categories;
create policy "management delete categories" on public.categories for delete to authenticated using (public.has_management_access());

drop policy if exists "management insert variants" on public.product_variants;
create policy "management insert variants" on public.product_variants for insert to authenticated with check (public.has_management_access());
drop policy if exists "management update variants" on public.product_variants;
create policy "management update variants" on public.product_variants for update to authenticated using (public.has_management_access()) with check (public.has_management_access());
drop policy if exists "management delete variants" on public.product_variants;
create policy "management delete variants" on public.product_variants for delete to authenticated using (public.has_management_access());

drop policy if exists "management update settings" on public.site_settings;
create policy "management update settings" on public.site_settings for update to authenticated using (public.has_management_access()) with check (public.has_management_access());

-- A user may read their own role; management can view team roles.
drop policy if exists "users read own role" on public.user_roles;
create policy "users read own role" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

-- OWNER BOOTSTRAP (run separately after creating the Auth user):
-- insert into public.user_roles (user_id, role)
-- select id, 'owner' from auth.users where lower(email) = lower('YOUR_ADMIN_EMAIL@example.com')
-- on conflict (user_id) do update set role = 'owner';
