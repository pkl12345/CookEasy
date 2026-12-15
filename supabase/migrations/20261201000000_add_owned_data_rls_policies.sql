alter table public.categories enable row level security;
alter table public.profiles enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;
alter table public.comments enable row level security;

create policy "categories_select_all"
  on public.categories
  for select
  to anon, authenticated
  using (true);

create policy "profiles_select_authenticated"
  on public.profiles
  for select
  to authenticated
  using (true);

create policy "profiles_insert_self"
  on public.profiles
  for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "profiles_update_self"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "recipes_select_public_or_owner"
  on public.recipes
  for select
  to anon, authenticated
  using (
    is_public
    or (
      (select auth.uid()) is not null
      and owner_id = (select auth.uid())
    )
  );

create policy "recipes_insert_owner"
  on public.recipes
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "recipes_update_owner"
  on public.recipes
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "recipes_delete_owner"
  on public.recipes
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "recipe_ingredients_select_visible_recipe"
  on public.recipe_ingredients
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_ingredients.recipe_id
        and (
          recipes.is_public
          or recipes.owner_id = (select auth.uid())
        )
    )
  );

create policy "recipe_ingredients_insert_owned_recipe"
  on public.recipe_ingredients
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_ingredients.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  );

create policy "recipe_ingredients_update_owned_recipe"
  on public.recipe_ingredients
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_ingredients.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_ingredients.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  );

create policy "recipe_ingredients_delete_owned_recipe"
  on public.recipe_ingredients
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_ingredients.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  );

create policy "recipe_steps_select_visible_recipe"
  on public.recipe_steps
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_steps.recipe_id
        and (
          recipes.is_public
          or recipes.owner_id = (select auth.uid())
        )
    )
  );

create policy "recipe_steps_insert_owned_recipe"
  on public.recipe_steps
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_steps.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  );

create policy "recipe_steps_update_owned_recipe"
  on public.recipe_steps
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_steps.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_steps.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  );

create policy "recipe_steps_delete_owned_recipe"
  on public.recipe_steps
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = recipe_steps.recipe_id
        and recipes.owner_id = (select auth.uid())
    )
  );

create policy "comments_select_visible_recipe"
  on public.comments
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.recipes
      where recipes.id = comments.recipe_id
        and (
          recipes.is_public
          or recipes.owner_id = (select auth.uid())
        )
    )
  );

create policy "comments_insert_as_self"
  on public.comments
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.recipes
      where recipes.id = comments.recipe_id
        and (
          recipes.is_public
          or recipes.owner_id = (select auth.uid())
        )
    )
  );

create policy "comments_delete_as_self"
  on public.comments
  for delete
  to authenticated
  using (user_id = (select auth.uid()));
