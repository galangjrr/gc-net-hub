-- Add optional bundle/tier pricing (e.g. buy 2 for Rp 5.000 instead of 2 x Rp 3.000)
alter table public.inventory
  add column if not exists bundle_qty integer not null default 0 check (bundle_qty = 0 or bundle_qty >= 2),
  add column if not exists bundle_price integer not null default 0 check (bundle_price >= 0);
