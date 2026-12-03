-- WOLT Kitchen — allergy table swaps the recipe docs already spell out.
-- Each ingredient can carry "special": {"mode":"omit"} / {"mode":"swap","item":"…"} / {"mode":"only"}.
-- Matches ingredients by their exact text, so a recipe someone has since edited is simply skipped.
-- Safe to run again.
do $$
declare
  m record;
begin
  for m in select * from (values
    ('taco-burrito-beef', 'garlic powder (omit for garlic-free)', '{"mode":"omit"}'),
    ('taco-burrito-beef', 'minced garlic (omit for garlic-free)', '{"mode":"omit"}'),
    ('creamy-sweet-potatoes-with-pumpkin-seeds', 'garlic, minced', '{"mode":"omit"}'),
    ('creamy-sweet-potatoes-with-pumpkin-seeds', 'milk', '{"mode":"swap","item":"unsweetened oat milk (only if needed)"}'),
    ('creamy-sweet-potatoes-with-pumpkin-seeds', 'butter', '{"mode":"swap","item":"olive oil"}'),
    ('maple-tarragon-roasted-carrots', 'butter, melted', '{"mode":"swap","item":"olive oil"}'),
    ('cilantro-lime-vinaigrette', 'salsa verde (omit for garlic-free)', '{"mode":"omit"}'),
    ('herbed-rice', 'salted butter', '{"mode":"swap","item":"olive oil"}'),
    ('greek-chicken-marinade', 'Greek Seasoning', '{"mode":"omit"}'),
    ('greek-chicken-marinade', 'Garlic Free recipe per 1 pkg', '{"mode":"only"}'),
    ('greek-chicken-marinade', 'oregano', '{"mode":"only"}'),
    ('greek-chicken-marinade', 'salt', '{"mode":"only"}'),
    ('greek-chicken-marinade', 'black pepper', '{"mode":"only"}'),
    ('greek-chicken-marinade', 'paprika', '{"mode":"only"}')
  ) as v(recipe_id, item, special)
  loop
    update public.recipes r
       set ingredients = (
         select jsonb_agg(case when e->>'item' = m.item and e->'special' is null
                               then e || jsonb_build_object('special', m.special::jsonb) else e end
                          order by ord)
         from jsonb_array_elements(r.ingredients) with ordinality as t(e, ord))
     where r.id = m.recipe_id
       and exists (select 1 from jsonb_array_elements(r.ingredients) e where e->>'item' = m.item);
  end loop;

  -- The Greek marinade's garlic-free list repeats olive oil, vinegar and lemon in different amounts:
  -- the first set is regular only (left out on the allergy table), the second set allergy table only.
  update public.recipes r
     set ingredients = (
       select jsonb_agg(case
                when ord <= 5 and e->'special' is null and e->>'item' in ('olive oil','lemon juice','red wine vinegar','sea salt')
                  then e || '{"special":{"mode":"omit"}}'::jsonb
                when ord >= 7 and e->'special' is null and e->>'item' in ('olive oil','lemon juice','red wine vinegar')
                  then e || '{"special":{"mode":"only"}}'::jsonb
                else e end order by ord)
       from jsonb_array_elements(r.ingredients) with ordinality as t(e, ord))
   where r.id = 'greek-chicken-marinade';
end $$;

select id, (select count(*) from jsonb_array_elements(ingredients) e where e ? 'special') as swaps
from public.recipes where ingredients::text like '%"special"%' order by id;
