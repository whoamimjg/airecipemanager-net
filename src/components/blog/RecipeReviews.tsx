import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function useReviews(recipe?: string) {
  return useQuery({
    queryKey: ["blog-reviews", recipe],
    queryFn: async () => {
      let q = supabase
        .from("recipe_blog_reviews")
        .select("id,recipe_id,rating,comment,approved")
        .eq("approved", !!recipe);
      if (recipe) q = q.eq("recipe_id", recipe);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}
export function ReviewQueue({
  recipes,
}: {
  recipes: { id: string; title: string }[];
}) {
  const { data } = useReviews();
  const cache = useQueryClient();
  async function moderate(id: string, accept: boolean) {
    const table = supabase.from("recipe_blog_reviews");
    const { error } = await (
      accept ? table.update({ approved: true }) : table.delete()
    )
      .eq("id", id)
      .eq("approved", false);
    if (error) return toast.error("Unable to moderate review");
    cache.invalidateQueries({ queryKey: ["blog-reviews"] });
  }
  if (!data?.length) return null;
  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-bold">Pending reviews</h2>
      {data.map((r) => (
        <div key={r.id} className="border-t py-3 space-y-2">
          <strong>
            {recipes.find((x) => x.id === r.recipe_id)?.title} · {r.rating}/5
          </strong>
          <p className="break-words">{r.comment}</p>
          <Button onClick={() => moderate(r.id, true)}>Approve</Button>{" "}
          <Button
            variant="outline"
            onClick={() => {
              if (confirm("Delete this review?")) moderate(r.id, false);
            }}
          >
            Delete
          </Button>
        </div>
      ))}
    </section>
  );
}
export function RecipeReviews({ id }: { id: string }) {
  const { user } = useAuth();
  const { data } = useReviews(id);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <section id="reviews" className="space-y-4 border-t pt-7 print:hidden">
      <h2 className="text-2xl font-bold">Did you make this recipe?</h2>
      {data
        ?.filter((x) => x.comment)
        .map((x) => (
          <blockquote key={x.id} className="break-words">
            <b className="text-amber-600">{"★".repeat(x.rating)}</b> {x.comment}
          </blockquote>
        ))}
      {!user ? (
        <Link className="underline" to="/auth">
          Sign in to rate or comment
        </Link>
      ) : sent ? (
        <p role="status">Thank you! Your review is waiting for approval.</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            const form = new FormData(e.currentTarget);
            const { error } = await supabase
              .from("recipe_blog_reviews")
              .insert({
                recipe_id: id,
                rating: Number(form.get("rating")),
                comment: String(form.get("comment")).trim(),
              });
            setPending(false);
            if (error)
              toast.error(
                error.code === "23505"
                  ? "You already reviewed this recipe."
                  : "Unable to submit review.",
              );
            else setSent(true);
          }}
        >
          <label>
            Your rating{" "}
            <select
              name="rating"
              required
              defaultValue=""
              className="rounded border p-2 bg-white"
            >
              <option disabled value="">
                Select stars
              </option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </select>
          </label>
          <textarea
            name="comment"
            maxLength={1000}
            aria-label="Comment"
            placeholder="Share a cooking tip (optional)"
            className="w-full rounded-lg border p-3 bg-white"
          />
          <p className="text-sm">
            Approved reviews appear publicly without your name.
          </p>
          <Button disabled={pending}>Submit review</Button>
        </form>
      )}
    </section>
  );
}
