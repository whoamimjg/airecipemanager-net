import { portion } from "@/lib/blog-quantity";
import { RecipeReviews, useReviews } from "@/components/blog/RecipeReviews";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";

import { setSeo } from "@/lib/seo";
import { normalizeRecipeCategory } from "@/lib/recipe-categories";
import {
  canonicalRecipeUrl,
  fetchPublishedRecipe,
  ingredientText,
  isHeadingLine,
} from "@/lib/public-recipes";
import { BlogChrome } from "@/components/blog/BlogChrome";
import AddToRecipesButton from "@/components/recipes/AddToRecipesButton";
import NewsletterSignup from "@/components/blog/NewsletterSignup";
import ShareBar from "@/components/share/ShareBar";

const PublicRecipe = () => {
  const { slug } = useParams<{ slug: string }>();
  const {
    data: recipe,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["public-recipe", slug],
    enabled: !!slug,
    queryFn: () => fetchPublishedRecipe(slug!),
  });

  useEffect(() => {
    if (!recipe) return;
    setSeo({
      title: `${recipe.title} | AI Recipe Manager`,
      description: recipe.description || undefined,
      image: recipe.image_url,
      url: canonicalRecipeUrl(recipe.slug),
      type: "article",
    });

    // schema.org Recipe markup, so search engines can show the time, servings and steps.
    const total = (recipe.prep_time || 0) + (recipe.cook_time || 0);
    const schema = {
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: recipe.title,
      description: recipe.description ?? undefined,
      image: recipe.image_url ?? undefined,
      recipeCategory: normalizeRecipeCategory(recipe.category) ?? undefined,
      recipeYield: recipe.servings ? `${recipe.servings} servings` : undefined,
      prepTime: recipe.prep_time ? `PT${recipe.prep_time}M` : undefined,
      cookTime: recipe.cook_time ? `PT${recipe.cook_time}M` : undefined,
      totalTime: total ? `PT${total}M` : undefined,
      recipeIngredient: recipe.ingredients
        .filter((i) => !isHeadingLine(i))
        .map(ingredientText),
      recipeInstructions: recipe.instructions
        .filter((s) => !isHeadingLine(s))
        .map((s) => ({
          "@type": "HowToStep",
          text:
            typeof s === "string" ? s : ((s as { text?: string }).text ?? ""),
        })),
      url: canonicalRecipeUrl(recipe.slug),
    };
    const el = document.createElement("script");
    el.type = "application/ld+json";
    el.textContent = JSON.stringify(schema);
    document.head.appendChild(el);
    return () => {
      el.remove();
      document.title = "AI Recipe Manager";
    };
  }, [recipe]);

  if (isLoading) {
    return (
      <BlogChrome width="max-w-2xl">
        <p className="px-4 py-10 text-muted-foreground">Loading…</p>
      </BlogChrome>
    );
  }

  if (error || !recipe) {
    return (
      <BlogChrome width="max-w-2xl">
        <div className="px-4 py-16 text-center">
          <h1 className="text-xl font-semibold text-foreground">
            Recipe not found
          </h1>
          <p className="mt-2 text-muted-foreground">
            It may have been moved or isn't published yet.
          </p>
          <Link
            to="/recipes"
            className="mt-4 inline-block text-primary hover:underline"
          >
            ← All recipes
          </Link>
        </div>
      </BlogChrome>
    );
  }

  return <RecipePage key={recipe.id} recipe={recipe} />;
};

function RecipePage({
  recipe,
}: {
  recipe: import("@/lib/public-recipes").PublicRecipe;
}) {
  const [scale, setScale] = useState(1);
  const [metric, setMetric] = useState(false);
  const { data: reviews } = useReviews(recipe.id);
  const total = (recipe.prep_time || 0) + (recipe.cook_time || 0);
  const url = canonicalRecipeUrl(recipe.slug);
  const pin =
    "https://www.pinterest.com/pin/create/button/?" +
    new URLSearchParams({
      url,
      description: recipe.title,
      media: recipe.image_url || "",
    });
  let num = 0;
  const action =
    "rounded-md bg-[#426879] px-5 py-2.5 font-semibold text-white hover:bg-[#294957]";
  const toggle =
    "border border-[#426879] px-3 py-1.5 text-sm font-semibold text-[#335665] aria-pressed:bg-[#426879] aria-pressed:text-white";
  return (
    <BlogChrome>
      <main className="mx-auto max-w-4xl px-4 py-8 print:p-0">
        <Link
          to="/blog"
          className="flex gap-2 text-sm text-primary print:hidden"
        >
          <ArrowLeft size={18} />
          Recipe blog
        </Link>
        <article className="mt-6 text-[#252626] break-words">
          {recipe.image_url && (
            <img
              className="relative mx-auto -mb-28 h-56 w-56 rounded-full object-cover shadow-sm ring-8 ring-white sm:-mb-36 sm:h-72 sm:w-72 print:hidden"
              src={recipe.image_url}
              alt={recipe.title}
            />
          )}
          <div
            className={
              "rounded-3xl bg-[#fcf8f5] px-5 pb-10 sm:px-14 print:bg-white print:p-0 " +
              (recipe.image_url ? "pt-36 sm:pt-44" : "pt-10")
            }
          >
            <div className="text-center space-y-5">
              <p className="uppercase text-xs tracking-[.18em] font-semibold text-[#426879]">
                {normalizeRecipeCategory(recipe.category) || "Recipe"} · AI
                Recipe Manager
              </p>
              {!!reviews?.length && (
                <a href="#reviews" className="inline-block">
                  <span className="text-amber-600">★</span>{" "}
                  {(
                    reviews.reduce((a, r) => a + r.rating, 0) / reviews.length
                  ).toFixed(1)}{" "}
                  / 5 ({reviews.length} ratings)
                </a>
              )}
              <h1 className="font-extrabold tracking-tight text-4xl sm:text-5xl">
                {recipe.title}
              </h1>
              {recipe.description && (
                <p className="mx-auto max-w-2xl text-lg leading-relaxed">
                  {recipe.description}
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
                {Object.entries({
                  Prep: recipe.prep_time,
                  Cook: recipe.cook_time,
                  Total: total,
                }).map(([k, v]) =>
                  v ? (
                    <span key={k}>
                      {k} <b>{v} min</b>
                    </span>
                  ) : null,
                )}
                {!!recipe.servings && (
                  <span>
                    Servings <b>{recipe.servings * scale}</b>
                  </span>
                )}
              </div>
              <div className="flex justify-center items-start flex-wrap gap-2 print:hidden">
                <button className={action} onClick={() => window.print()}>
                  Print
                </button>
                {recipe.image_url && (
                  <a
                    href={pin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={action}
                  >
                    Pin
                  </a>
                )}
                <a href="#reviews" className={action}>
                  Comment
                </a>
                <AddToRecipesButton recipe={recipe} size="default" />
              </div>
            </div>
            <section className="mt-10 border-t border-stone-200 pt-7">
              <h2 className="text-3xl font-extrabold">Ingredients</h2>
              <div className="my-5 flex flex-wrap gap-3 print:hidden">
                <div className="flex rounded-md overflow-hidden">
                  {["US customary", "Metric"].map((label, i) => (
                    <button
                      key={label}
                      className={toggle}
                      aria-pressed={metric === !!i}
                      onClick={() => setMetric(!!i)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex rounded-md overflow-hidden">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      aria-pressed={scale === n}
                      className={toggle}
                      onClick={() => setScale(n)}
                    >
                      {n}×
                    </button>
                  ))}
                </div>
              </div>
              {metric && (
                <p className="text-sm mb-3">
                  Approximate metric equivalents for US volume and weight
                  measures.
                </p>
              )}
              <ul className="space-y-3 text-lg">
                {recipe.ingredients.map((item, i) => (
                  <li key={i}>
                    {isHeadingLine(item) ? (
                      <h3 className="font-bold mt-5">{item.heading}</h3>
                    ) : (
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          className="peer mt-1.5 h-5 w-5 shrink-0 accent-[#426879]"
                        />
                        <span className="peer-checked:line-through peer-checked:opacity-60 print:no-underline">
                          {portion(ingredientText(item), scale, metric)}
                        </span>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <h2 className="mt-10 mb-5 text-3xl font-extrabold">Instructions</h2>
            <ol className="space-y-5 text-lg">
              {recipe.instructions.map((item, i) => (
                <li key={i} className="flex gap-3 break-inside-avoid">
                  {isHeadingLine(item) ? (
                    <h3 className="font-bold">{item.heading}</h3>
                  ) : (
                    <>
                      <span className="mt-0.5 h-7 w-7 flex-none bg-[#426879] rounded-full text-center text-white font-bold print:text-black">
                        {++num}
                      </span>
                      <span>{typeof item === "string" ? item : item.text}</span>
                    </>
                  )}
                </li>
              ))}
            </ol>
            {recipe.cooking_notes && (
              <>
                <h2 className="mt-9 mb-3 text-2xl font-bold">Notes</h2>
                <p className="whitespace-pre-line">{recipe.cooking_notes}</p>
              </>
            )}
            {recipe.nutrition_text && (
              <>
                <h2 className="mt-9 mb-3 text-2xl font-bold">
                  Nutrition per serving
                </h2>
                <p>{recipe.nutrition_text}</p>
              </>
            )}
          </div>
        </article>
        <div className="mt-8 space-y-8 print:hidden">
          <ShareBar url={url} title={recipe.title} />
          <RecipeReviews id={recipe.id} />
          <NewsletterSignup source="recipe-page" />
        </div>
      </main>
    </BlogChrome>
  );
}
export default PublicRecipe;
