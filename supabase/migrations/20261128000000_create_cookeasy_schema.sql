create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  bio text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  title text not null,
  description text,
  image_url text,
  cooking_time integer check (cooking_time >= 0),
  difficulty text not null default 'Easy',
  servings integer not null default 1 check (servings > 0),
  is_public boolean not null default false,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid references public.ingredients(id),
  quantity text,
  notes text,
  custom_name text
);

create table if not exists public.recipe_steps (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  step_number integer not null check (step_number > 0),
  instruction text not null,
  image_url text,
  duration_minutes integer check (duration_minutes >= 0),
  unique (recipe_id, step_number)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  primary key (user_id, recipe_id)
);

create index if not exists cookeasy_recipes_owner_idx on public.recipes(owner_id);
create index if not exists cookeasy_recipe_ingredients_recipe_idx on public.recipe_ingredients(recipe_id);
create index if not exists cookeasy_comments_recipe_idx on public.comments(recipe_id, created_at desc);

insert into public.categories (name)
select starter.name
from (values ('Breakfast'), ('Lunch'), ('Dinner'), ('Healthy'), ('Desserts'), ('Quick Meals')) as starter(name)
where not exists (select 1 from public.categories c where c.name = starter.name);

grant select on public.categories, public.ingredients, public.recipes,
  public.recipe_ingredients, public.recipe_steps, public.comments to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant insert, update, delete on public.recipes, public.recipe_ingredients, public.recipe_steps to authenticated;
grant insert, delete on public.comments to authenticated;
grant select, insert, delete on public.favorites to authenticated;
