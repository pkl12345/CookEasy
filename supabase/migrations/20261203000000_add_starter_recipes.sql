do $$
declare
  recipe_id uuid := '83ce6c5d-994c-4b39-8368-e529a7f34a01';
begin
  -- Seed an empty catalog when the schema supports ownerless starter recipes.
  if not exists (select 1 from public.recipes)
    and exists (
      select 1 from pg_attribute
      where attrelid = 'public.recipes'::regclass
        and attname = 'owner_id'
        and not attnotnull
    )
  then
    insert into public.recipes (id, category_id, title, description, cooking_time, servings, is_public, source)
    values (
      recipe_id, (select id from public.categories where name = 'Quick Meals' limit 1),
      'Trứng chiên hành lá', 'Món trứng chiên mềm thơm, dùng nóng với cơm.', 10, 2, true, 'manual'
    );

    insert into public.recipe_ingredients (recipe_id, custom_name, quantity) values
      (recipe_id, 'Trứng gà', '3 quả'),
      (recipe_id, 'Hành lá', '2 nhánh'),
      (recipe_id, 'Dầu ăn', '1 thìa canh'),
      (recipe_id, 'Nước mắm', '1 thìa cà phê');

    insert into public.recipe_steps (recipe_id, step_number, instruction, duration_minutes) values
      (recipe_id, 1, 'Rửa sạch, thái nhỏ hành lá. Đánh đều trứng với nước mắm và hành lá.', 4),
      (recipe_id, 2, 'Đun nóng dầu ở lửa vừa. Đổ trứng vào chảo, trở mặt và chiên cho trứng chín hoàn toàn.', 6);
  end if;
end;
$$;
