alter table public.public_recipes add column cooking_notes text, add column nutrition_text text;

-- Keep the private recipe ID out of public pages. Reopening never overwrites edits.
create function public.create_blog_draft(source_id uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  dest uuid := substr(encode(sha256(convert_to('blog:' || source_id::text,'UTF8')), 'hex'),1,32)::uuid;
  r public.recipes%rowtype;
  n jsonb;
begin
  if (auth.jwt()->>'email') is distinct from 'whoamimjg50@gmail.com' then
    raise exception 'Admin required';
  end if;
  select * into strict r from public.recipes where id=source_id and user_id=auth.uid();
  n := r.nutrition->'per_serving';
  insert into public.public_recipes(id, slug, title, description, image_url, category, prep_time, cook_time, servings, ingredients, instructions, status, nutrition_text)
  values(dest, coalesce(nullif(trim(both '-' from left(regexp_replace(lower(r.title),'[^a-z0-9]+','-','g'),100)),''),'recipe') || '-' || left(dest::text,8),
    r.title,r.description,r.image_url,r.category,r.prep_time,r.cook_time,r.servings,r.ingredients,r.instructions,'draft',
    nullif(concat_ws(' · ',(n->>'calories') || ' kcal',(n->>'protein_g') || ' g protein',(n->>'carbs_g') || ' g carbs',(n->>'fat_g') || ' g fat'),''))
  on conflict(id) do nothing;
  return dest;
end $$;
revoke all on function public.create_blog_draft(uuid) from public,anon;
grant execute on function public.create_blog_draft(uuid) to authenticated;

create table public.recipe_blog_reviews(
 id uuid primary key default gen_random_uuid(),
 recipe_id uuid not null references public.public_recipes(id) on delete cascade,
 author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 rating int not null check(rating between 1 and 5),
 comment text not null check(length(comment)<=1000),
 approved boolean not null default false,
 unique(recipe_id,author_id)
);
alter table public.recipe_blog_reviews enable row level security;
revoke all on public.recipe_blog_reviews from public, anon, authenticated;
grant select(id,recipe_id,rating,comment,approved) on public.recipe_blog_reviews to anon,authenticated;
grant insert(recipe_id,rating,comment),update(approved),delete on public.recipe_blog_reviews to authenticated;
create policy visible on public.recipe_blog_reviews for select using
 ((approved and exists(select 1 from public.public_recipes p where p.id=recipe_id and p.status='published')) or auth.jwt()->>'email'='whoamimjg50@gmail.com');
create policy submit on public.recipe_blog_reviews for insert to authenticated with check
 (author_id=auth.uid() and not approved and exists(select 1 from public.public_recipes p where p.id=recipe_id and p.status='published'));
create policy moderate on public.recipe_blog_reviews for update to authenticated using (auth.jwt()->>'email'='whoamimjg50@gmail.com');
create policy reject on public.recipe_blog_reviews for delete to authenticated using (auth.jwt()->>'email'='whoamimjg50@gmail.com');
