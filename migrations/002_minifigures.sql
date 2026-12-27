create table if not exists minifigs (
  id text primary key,
  owner text not null,
  fig_number text not null default '',
  name text not null,
  series text not null default '',
  quantity integer not null default 1,
  status text not null default 'owned',
  image_url text not null default '',
  is_sample integer not null default 0,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now'))
);

create index if not exists minifigs_owner_idx on minifigs (owner);
create index if not exists minifigs_owner_created_idx on minifigs (owner, created_at desc);

create table if not exists set_minifigs (
  id text primary key,
  owner text not null,
  set_id text not null,
  fig_number text not null default '',
  name text not null,
  quantity integer not null default 1,
  image_url text not null default '',
  created_at text not null default (datetime('now'))
);

create index if not exists set_minifigs_owner_set_idx on set_minifigs (owner, set_id);
