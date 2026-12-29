-- Remembers which set a box barcode belongs to, so repeat scans skip the
-- online barcode lookup. Filled whenever a set is saved with a barcode.
create table if not exists barcodes (
  owner text not null,
  barcode text not null,
  set_number text not null,
  title text not null default '',
  updated_at text not null default (datetime('now')),
  primary key (owner, barcode)
);

insert or ignore into barcodes (owner, barcode, set_number, title)
select owner, barcode, set_number, name from sets where barcode <> '' and set_number <> '';
