alter table public.ingredients enable row level security;
alter table public.favorites enable row level security;

create policy cookeasy_ingredients_read on public.ingredients
  for select to anon, authenticated using (true);

create policy cookeasy_favorites_read on public.favorites
  for select to authenticated using ((select auth.uid()) = user_id);

create policy cookeasy_favorites_insert on public.favorites
  for insert to authenticated with check (
    (select auth.uid()) = user_id and exists (
      select 1 from public.recipes
      where recipes.id = favorites.recipe_id
        and (recipes.is_public or recipes.owner_id = (select auth.uid()))
    )
  );

create policy cookeasy_favorites_delete on public.favorites
  for delete to authenticated using ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true), ('recipe-images', 'recipe-images', true)
on conflict (id) do nothing;

create policy cookeasy_images_insert on storage.objects
  for insert to authenticated with check (
    bucket_id in ('avatars', 'recipe-images')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create or replace function public.save_cookeasy_recipe(
  recipe_data jsonb,
  ingredients_data jsonb,
  steps_data jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_id uuid;
  recipe_row public.recipes;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  recipe_row := jsonb_populate_record(null::public.recipes, recipe_data);

  insert into public.recipes (
    title, description, image_url, cooking_time, difficulty, servings,
    category_id, owner_id, is_public, source, updated_at
  ) values (
    recipe_row.title, recipe_row.description, recipe_row.image_url,
    recipe_row.cooking_time, recipe_row.difficulty, recipe_row.servings,
    recipe_row.category_id, auth.uid(), recipe_row.is_public, recipe_row.source, now()
  ) returning id into saved_id;

  insert into public.recipe_ingredients (recipe_id, custom_name, quantity)
  select saved_id, ingredient.custom_name, ingredient.quantity
  from jsonb_populate_recordset(null::public.recipe_ingredients, ingredients_data) ingredient;

  insert into public.recipe_steps (recipe_id, step_number, instruction, image_url, duration_minutes)
  select saved_id, step.step_number, step.instruction, step.image_url, step.duration_minutes
  from jsonb_populate_recordset(null::public.recipe_steps, steps_data) step;

  return saved_id;
end;
$$;

revoke all on function public.save_cookeasy_recipe(jsonb, jsonb, jsonb) from public;
grant execute on function public.save_cookeasy_recipe(jsonb, jsonb, jsonb) to authenticated;
