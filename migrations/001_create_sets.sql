create table if not exists sets (
  id text primary key,
  owner text not null,
  set_number text not null,
  name text not null,
  theme text not null default '',
  year integer,
  pieces integer,
  quantity integer not null default 1,
  status text not null default 'unbuilt',
  condition text not null default 'complete_box',
  purchase_price real,
  purchase_date text,
  location text not null default '',
  notes text not null default '',
  image_url text not null default '',
  barcode text not null default '',
  photo_mime text,
  photo_data blob,
  is_sample integer not null default 0,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now'))
);

create index if not exists sets_owner_idx on sets (owner);
create index if not exists sets_owner_created_idx on sets (owner, created_at desc);
create index if not exists sets_owner_barcode_idx on sets (owner, barcode);
