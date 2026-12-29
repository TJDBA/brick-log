-- Light kits become a count per set instead of a state. A set with a kit
-- you had (owned or installed) starts at 1; none and wishlist start at 0.
alter table sets add column light_kits integer not null default 0;
update sets set light_kits = 1 where light_kit in ('owned', 'installed');
