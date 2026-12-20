import { Link } from "react-router-dom";
import { fetchPublishedRecipes } from "@/lib/public-recipes";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { setSeo } from "@/lib/seo";
import { archiveMonths, monthLabel } from "@/lib/blog";
import { BLOG_POSTS_KEY, fetchPublishedPosts } from "@/lib/blog-queries";
import { BlogChrome, PostGrid } from "@/components/blog/BlogChrome";
import MonthArchive from "@/components/blog/MonthArchive";
import NewsletterSignup from "@/components/blog/NewsletterSignup";

const Blog = () => {
  useEffect(() => {
    setSeo({
      title: "Blog | AI Recipe Manager",
      description:
        "Recipes, kitchen tips, and meal-planning ideas from AI Recipe Manager. Browse by month or get new posts by email.",
      url: "https://airecipemanager.com/blog",
    });
  }, []);

  const [query, setQuery] = useState("");
  const { data: posts, isLoading } = useQuery({
    queryKey: BLOG_POSTS_KEY,
    queryFn: fetchPublishedPosts,
  });

  const { data: recipes = [], isError } = useQuery({
    queryKey: ["public-recipes"],
    queryFn: fetchPublishedRecipes,
  });
  const matches = recipes.filter((r) =>
    [r.title, r.description, r.category]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const months = useMemo(() => archiveMonths(posts ?? []), [posts]);
  const latestMonth = months[0]?.key;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return posts ?? [];
    return (posts ?? []).filter((p) =>
      `${p.title} ${p.excerpt ?? ""}`.toLowerCase().includes(q),
    );
  }, [posts, query]);

  return (
    <BlogChrome>
      <main className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="mb-2 text-4xl font-extrabold tracking-tight text-foreground">
          Recipe blog
        </h1>
        <p className="mb-6 text-muted-foreground">
          Recipes, kitchen tips, and meal-planning ideas.
        </p>

        <div className="relative mb-6 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search recipes and posts"
            aria-label="Search recipes and posts"
            className="pl-9"
          />
        </div>

        {isError && <p>Recipes are temporarily unavailable.</p>}
        {!!matches.length && (
          <section className="mb-12">
            <h2 className="text-2xl font-bold mb-5">From the kitchen</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {matches.map((r) => (
                <Link
                  key={r.id}
                  to={"/recipes/" + r.slug}
                  className="group overflow-hidden rounded-2xl bg-[#fcf8f5] text-stone-900"
                >
                  {r.image_url && (
                    <img
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover"
                      src={r.image_url}
                      alt=""
                    />
                  )}
                  <div className="p-5">
                    <p className="text-xs uppercase tracking-widest font-semibold text-[#426879]">
                      {r.category || "Recipe"}
                    </p>
                    <h3 className="my-2 text-2xl font-bold group-hover:underline">
                      {r.title}
                    </h3>
                    <p className="line-clamp-2">{r.description}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
        <h2 className="mb-5 text-2xl font-bold">Kitchen journal</h2>
        <div className="grid gap-10 lg:grid-cols-[1fr_15rem]">
          <section>
            {isLoading ? (
              <p className="text-muted-foreground">Loading…</p>
            ) : filtered.length === 0 ? (
              <p className="text-muted-foreground">
                {posts && posts.length > 0
                  ? "No posts match that search."
                  : "No posts yet. Check back soon."}
              </p>
            ) : (
              <PostGrid posts={filtered} />
            )}
            {!query && latestMonth && (
              <p className="mt-8 text-sm text-muted-foreground">
                Latest: {monthLabel(latestMonth)}. Browse older months in the
                archive.
              </p>
            )}
          </section>

          <aside className="space-y-8">
            <MonthArchive months={months} />
            <NewsletterSignup source="blog-index" />
          </aside>
        </div>
      </main>
    </BlogChrome>
  );
};

export default Blog;
