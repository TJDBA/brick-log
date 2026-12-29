-- Brick Owl prices for minifigures, kept for a few days so lists load fast and
-- the daily API quota is not spent twice. Prices are in dollars. found = 0
-- means Brick Owl does not list the figure.
create table if not exists fig_prices (
  fig_number text primary key,
  new_usd real,
  used_usd real,
  found integer not null default 1,
  updated_at text not null default (datetime('now'))
);
