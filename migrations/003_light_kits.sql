-- Light My Bricks (or other) lighting kit for a set: none, owned (not yet
-- installed), installed, or wishlist.
alter table sets add column light_kit text not null default 'none';
