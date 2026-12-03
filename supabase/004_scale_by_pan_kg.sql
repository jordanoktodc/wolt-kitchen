-- WOLT Kitchen — scale recipes by batches, pans or kilograms.
-- Recipes get "pans per batch" (and what the pan is called) and an optional choice of which
-- ingredient they are weighed by; event dishes remember whether they were entered in
-- batches, pans or kg. Safe to run again.

alter table public.recipes add column if not exists pans_per_batch numeric check (pans_per_batch is null or pans_per_batch > 0);
alter table public.recipes add column if not exists pan_label text not null default 'pan';
alter table public.recipes add column if not exists key_ingredient integer;   -- index into ingredients; null = first one by weight
alter table public.event_dishes add column if not exists qty_mode text not null default 'batch' check (qty_mode in ('batch','pan','kg'));

-- Pan sizes the recipes already state (only fills recipes that have none yet)
update public.recipes r set pans_per_batch = v.pans, pan_label = v.label
from (values
  ('balsamic-fig-chicken', 1, 'steam pan'),
  ('creamy-sweet-potatoes-with-pumpkin-seeds', 1, 'steam pan'),
  ('savory-celery-sage-rice', 1, 'steam pan'),
  ('street-corn', 1, 'steam pan'),
  ('herbed-rice', 1, 'serving pan'),
  ('seven-layer-salad', 1, 'pan'),
  ('the-ultimate-lasagna', 1, 'hotel pan'),
  ('creamy-mashed-potatoes', 0.28, 'steam pan'),      -- 18 lb potatoes per perforated pan, 5 lb per batch
  ('beet-feta-salad', 0.333, 'rectangle bowl'),         -- 3 batches per bowl
  ('cream-of-tomato-soup', 0.0667, 'roaster')           -- 15 batches fill one roaster
) as v(id, pans, label)
where r.id = v.id and r.pans_per_batch is null;
