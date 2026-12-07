-- BrandFlow Phase 1: expenses + profit report (additive only, no existing table changed)
create table if not exists public.expense_categories (
  id text primary key default gen_random_uuid()::text,
  name text not null unique,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  brand_id text references public.brands(id) on delete restrict,
  category_id text not null references public.expense_categories(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  spent_on date not null,
  note text,
  is_recurring boolean not null default false,
  recurring_until date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint expenses_recurring_until_check check (recurring_until is null or is_recurring)
);
create index if not exists expenses_spent_on_idx on public.expenses (spent_on);
create index if not exists expenses_brand_idx on public.expenses (brand_id);

alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;

drop policy if exists "fin members read categories" on public.expense_categories;
create policy "fin members read categories" on public.expense_categories for select
  using (public.current_user_role() in ('admin','subscriber'));
drop policy if exists "fin members add categories" on public.expense_categories;
create policy "fin members add categories" on public.expense_categories for insert
  with check (public.current_user_role() in ('admin','subscriber'));
drop policy if exists "admin edit categories" on public.expense_categories;
create policy "admin edit categories" on public.expense_categories for update using (public.is_admin());
drop policy if exists "admin delete categories" on public.expense_categories;
create policy "admin delete categories" on public.expense_categories for delete using (public.is_admin());

drop policy if exists "fin read expenses" on public.expenses;
create policy "fin read expenses" on public.expenses for select using (
  public.current_user_role() in ('admin','subscriber')
  and ((brand_id is not null and public.can_access_brand(brand_id)) or (brand_id is null and public.is_admin())));
drop policy if exists "fin insert expenses" on public.expenses;
create policy "fin insert expenses" on public.expenses for insert with check (
  public.current_user_role() in ('admin','subscriber')
  and ((brand_id is not null and public.can_access_brand(brand_id)) or (brand_id is null and public.is_admin())));
drop policy if exists "fin update expenses" on public.expenses;
create policy "fin update expenses" on public.expenses for update using (
  public.current_user_role() in ('admin','subscriber')
  and ((brand_id is not null and public.can_access_brand(brand_id)) or (brand_id is null and public.is_admin())))
  with check (
  public.current_user_role() in ('admin','subscriber')
  and ((brand_id is not null and public.can_access_brand(brand_id)) or (brand_id is null and public.is_admin())));
drop policy if exists "fin delete expenses" on public.expenses;
create policy "fin delete expenses" on public.expenses for delete using (
  public.current_user_role() in ('admin','subscriber')
  and ((brand_id is not null and public.can_access_brand(brand_id)) or (brand_id is null and public.is_admin())));

insert into public.expense_categories (id, name, is_default) values
 ('cat-rent','إيجار',true),('cat-salaries','مرتبات',true),('cat-ads','إعلانات',true),
 ('cat-shipping','شحن',true),('cat-packaging','تغليف',true),('cat-photo','تصوير',true),
 ('cat-admin','مصاريف إدارية',true),('cat-material','خامة',true)
on conflict (id) do nothing;

create or replace function public.profit_report(
  p_from date, p_to date, p_brand text default null, p_delivered_only boolean default false)
returns table (
  brand_id text, brand_name text, orders_count int, revenue numeric,
  raw_cost numeric, manufacturing_cost numeric, gross_profit numeric,
  order_shipping_cost numeric, order_extra_expenses numeric,
  direct_expenses numeric, shared_expenses numeric, operating_expenses numeric, net_profit numeric)
language plpgsql stable security invoker set search_path = public as $$
declare
  t_from timestamptz; t_to timestamptz;
  shared_total numeric := 0; alloc_rev numeric := 0; alloc_n int := 0;
begin
  if coalesce(public.current_user_role(), '') not in ('admin','subscriber') then return; end if;
  if p_to < p_from then raise exception 'invalid date range'; end if;
  t_from := (p_from::timestamp) at time zone 'Africa/Cairo';
  t_to := ((p_to + 1)::timestamp) at time zone 'Africa/Cairo';

  select coalesce(sum(e.amount * c.n), 0) into shared_total
  from public.expenses e
  cross join lateral (
    select count(*)::int n from generate_series(e.spent_on::timestamp,
      case when e.is_recurring then least(coalesce(e.recurring_until, p_to), p_to)::timestamp else e.spent_on::timestamp end,
      interval '1 month') g where g::date between p_from and p_to) c
  where e.brand_id is null;

  select coalesce(sum(o.total_amount), 0), count(distinct b.id) into alloc_rev, alloc_n
  from public.brands b
  left join public.orders o on o.brand_id = b.id and o.created_at >= t_from and o.created_at < t_to
    and o.status not in ('cancelled','returned') and (not p_delivered_only or o.status = 'delivered')
  where not exists (select 1 from public.team_users u where u.role in ('subscriber','affiliate') and b.id = any(u.brands_access));

  return query
  with ord as (
    select o.brand_id, count(*)::int cnt, sum(o.total_amount) rev, sum(o.total_raw_cost) raw,
           sum(o.total_manufacturing_cost) man, sum(o.actual_shipping_cost) ship, sum(o.extra_expenses) extra
    from public.orders o
    where o.created_at >= t_from and o.created_at < t_to
      and o.status not in ('cancelled','returned') and (not p_delivered_only or o.status = 'delivered')
    group by o.brand_id),
  dex as (
    select e.brand_id, sum(e.amount * c.n) amt
    from public.expenses e
    cross join lateral (
      select count(*)::int n from generate_series(e.spent_on::timestamp,
        case when e.is_recurring then least(coalesce(e.recurring_until, p_to), p_to)::timestamp else e.spent_on::timestamp end,
        interval '1 month') g where g::date between p_from and p_to) c
    where e.brand_id is not null group by e.brand_id),
  alloc as (
    select b.id from public.brands b
    where not exists (select 1 from public.team_users u where u.role in ('subscriber','affiliate') and b.id = any(u.brands_access))),
  base as (
    select b.id bid, b.name bname,
      coalesce(ord.cnt,0) cnt, coalesce(ord.rev,0) rev, coalesce(ord.raw,0) raw, coalesce(ord.man,0) man,
      coalesce(ord.ship,0) ship, coalesce(ord.extra,0) extra, coalesce(dex.amt,0) dexp,
      case when exists (select 1 from alloc a where a.id = b.id) and shared_total > 0 then
        case when alloc_rev > 0 then shared_total * coalesce(ord.rev,0) / alloc_rev
             when alloc_n > 0 then shared_total / alloc_n else 0 end
      else 0 end sexp
    from public.brands b
    left join ord on ord.brand_id = b.id
    left join dex on dex.brand_id = b.id
    where p_brand is null or b.id = p_brand)
  select bid, bname, cnt, round(rev,2), round(raw,2), round(man,2), round(rev-raw-man,2),
         round(ship,2), round(extra,2), round(dexp,2), round(sexp,2),
         round(ship+extra+dexp+sexp,2), round(rev-raw-man-ship-extra-dexp-sexp,2)
  from base order by bname;
end $$;

create or replace function public.expense_breakdown(p_from date, p_to date, p_brand text default null)
returns table (category_id text, category_name text, total numeric)
language plpgsql stable security invoker set search_path = public as $$
declare ratio numeric := 1; shared_all numeric; shared_mine numeric;
begin
  if coalesce(public.current_user_role(), '') not in ('admin','subscriber') then return; end if;
  if p_brand is not null then
    select coalesce(sum(r.shared_expenses),0) into shared_mine from public.profit_report(p_from, p_to, p_brand, false) r;
    select coalesce(sum(e.amount * c.n),0) into shared_all
    from public.expenses e
    cross join lateral (
      select count(*)::int n from generate_series(e.spent_on::timestamp,
        case when e.is_recurring then least(coalesce(e.recurring_until, p_to), p_to)::timestamp else e.spent_on::timestamp end,
        interval '1 month') g where g::date between p_from and p_to) c
    where e.brand_id is null;
    ratio := case when shared_all > 0 then shared_mine / shared_all else 0 end;
  end if;
  return query
  select k.id, k.name, round(sum(case when e.brand_id is null then e.amount * c.n * ratio else e.amount * c.n end),2)
  from public.expenses e
  join public.expense_categories k on k.id = e.category_id
  cross join lateral (
    select count(*)::int n from generate_series(e.spent_on::timestamp,
      case when e.is_recurring then least(coalesce(e.recurring_until, p_to), p_to)::timestamp else e.spent_on::timestamp end,
      interval '1 month') g where g::date between p_from and p_to) c
  where (p_brand is null or e.brand_id is null or e.brand_id = p_brand)
  group by k.id, k.name having sum(e.amount * c.n) > 0 order by 3 desc;
end $$;

grant execute on function public.profit_report(date,date,text,boolean) to authenticated;
grant execute on function public.expense_breakdown(date,date,text) to authenticated;

-- Phase 1 follow-up (applied 2026-12-01): بنود المصروفات يديرها المدير فقط
drop policy if exists "fin members add categories" on public.expense_categories;
drop policy if exists "admin add categories" on public.expense_categories;
create policy "admin add categories" on public.expense_categories for insert with check (public.is_admin());
