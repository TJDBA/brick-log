-- Condition of a loose minifigure: 'used' (priced with Brick Owl's used price)
-- or 'new' (the new price). Figures from sets follow their set instead:
-- Built sets use the used price, Unbuilt sets the new price.
alter table minifigs add column condition text not null default 'used';
