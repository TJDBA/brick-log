-- Original retail price (US dollars) of one copy. 'manual' values are never
-- overwritten by a lookup; 'brickset' values come from Brickset.
alter table sets add column retail_price real;
alter table sets add column retail_source text not null default '';
