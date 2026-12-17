-- Add cost_price (harga modal per pcs) and pack_size (isi per pack/box/dus) to inventory
alter table public.inventory
  add column if not exists cost_price integer not null default 0 check (cost_price >= 0),
  add column if not exists pack_size integer not null default 1 check (pack_size >= 1);
