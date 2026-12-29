-- Where a set's estimated value came from: 'manual' (typed, never overwritten)
-- or 'brickowl' (looked up, can be refreshed).
alter table sets add column value_source text not null default '';
alter table sets add column value_updated text;
update sets set value_source = 'manual' where estimated_value is not null;
