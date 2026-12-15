create table if not exists public.recipe_knowledge (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  status text not null check (
    status in ('Thành công', 'Không thể đáp ứng an toàn')
  ),
  source_input jsonb not null,
  recipe jsonb,
  warnings jsonb not null default '[]'::jsonb,
  ingredient_names text[] not null default '{}',
  available_ingredient_names text[] not null default '{}',
  cuisine text,
  vietnam_region text check (
    vietnam_region is null or vietnam_region in ('Bắc', 'Trung', 'Nam')
  ),
  category text,
  servings integer check (servings is null or servings > 0),
  total_time_minutes integer check (
    total_time_minutes is null or total_time_minutes >= 0
  ),
  difficulty text,
  allergens text[] not null default '{}',
  search_text text not null default '',
  created_at timestamptz not null default now(),
  constraint recipe_knowledge_status_recipe_consistency check (
    (status = 'Thành công' and recipe is not null)
    or (status = 'Không thể đáp ứng an toàn' and recipe is null)
  )
);

create index if not exists recipe_knowledge_ingredient_names_idx
  on public.recipe_knowledge using gin (ingredient_names);

create index if not exists recipe_knowledge_success_idx
  on public.recipe_knowledge (status, vietnam_region, cuisine)
  where status = 'Thành công';

alter table public.recipe_knowledge enable row level security;
revoke all on table public.recipe_knowledge from anon, authenticated;
grant all on table public.recipe_knowledge to service_role;

create or replace function public.recipe_knowledge_is_ready()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.recipe_knowledge
    where status = 'Thành công'
  );
$$;

revoke all on function public.recipe_knowledge_is_ready() from public, anon;
grant execute on function public.recipe_knowledge_is_ready() to authenticated;

create or replace function public.search_recipe_knowledge(
  p_ingredient_names text[],
  p_cuisines text[] default '{}',
  p_region text default null,
  p_max_time integer default null,
  p_servings integer default null,
  p_difficulty text default null,
  p_limit integer default 5
)
returns table (
  id text,
  source_input jsonb,
  recipe jsonb,
  matched_ingredients text[],
  relevance integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with requested as (
    select distinct lower(trim(name)) as name
    from unnest(coalesce(p_ingredient_names, '{}'::text[])) as input(name)
    where trim(name) <> ''
  ),
  requested_cuisines as (
    select distinct lower(trim(cuisine)) as cuisine
    from unnest(coalesce(p_cuisines, '{}'::text[])) as input(cuisine)
    where trim(cuisine) <> ''
  ),
  scored as (
    select
      knowledge.id,
      knowledge.source_input,
      knowledge.recipe,
      matched.names as matched_ingredients,
      cardinality(matched.names)
        + case
            when exists (
              select 1
              from requested_cuisines
              where lower(coalesce(knowledge.cuisine, '')) = requested_cuisines.cuisine
            ) then 2
            else 0
          end
        + case
            when p_region is not null
              and knowledge.vietnam_region = p_region then 1
            else 0
          end
        + case
            when p_max_time is not null
              and knowledge.total_time_minutes <= p_max_time then 1
            else 0
          end
        + case
            when p_servings is not null
              and knowledge.servings = p_servings then 1
            else 0
          end
        + case
            when p_difficulty is not null
              and lower(coalesce(knowledge.difficulty, '')) = case lower(p_difficulty)
                when 'easy' then 'dễ'
                when 'medium' then 'trung bình'
                when 'hard' then 'khó'
                else lower(p_difficulty)
              end
              then 1
            else 0
          end as relevance,
      cardinality(matched.names) as ingredient_match_count,
      case
        when p_region is not null
          and knowledge.vietnam_region = p_region then 1
        else 0
      end as region_match
    from public.recipe_knowledge as knowledge
    cross join lateral (
      select coalesce(
        array_agg(requested.name order by requested.name),
        '{}'::text[]
      ) as names
      from requested
      where exists (
        select 1
        from unnest(knowledge.ingredient_names) as stored(name)
        where lower(stored.name) = requested.name
      )
    ) as matched
    where knowledge.status = 'Thành công'
      and knowledge.recipe is not null
      and cardinality(matched.names) > 0
  )
  select
    scored.id,
    scored.source_input,
    scored.recipe,
    scored.matched_ingredients,
    scored.relevance
  from scored
  order by
    scored.ingredient_match_count desc,
    scored.region_match desc,
    scored.relevance desc,
    scored.id
  limit least(greatest(coalesce(p_limit, 5), 1), 5);
$$;

revoke all on function public.search_recipe_knowledge(
  text[], text[], text, integer, integer, text, integer
)
  from public, anon;
grant execute on function public.search_recipe_knowledge(
  text[], text[], text, integer, integer, text, integer
)
  to authenticated;
