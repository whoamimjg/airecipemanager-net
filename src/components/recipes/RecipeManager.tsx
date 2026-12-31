import { useContentScope } from "@/contexts/ContentScopeContext";
import AddToBlog from "./AddToBlog";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeRecipeCategory, RECIPE_CATEGORIES } from "@/lib/recipe-categories";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Search, Clock, Users, Trash2, Edit, ChefHat, Globe, CalendarDays, Camera, LayoutGrid, List, Sparkles, ImageOff } from "lucide-react";
import PlanRecipeButton from "./PlanRecipeButton";
import { toast } from "sonner";
import RecipeForm from "./RecipeForm";
import ImportRecipe from "./ImportRecipe";
import PhotoRecipeScanner from "./PhotoRecipeScanner";
import RecipeDetailDialog from "./RecipeDetailDialog";
import StarRating from "./StarRating";
import RecipeLimitBanner from "./RecipeLimitBanner";
import { useRecipeLimit } from "@/hooks/useRecipeLimit";

interface Recipe {
  id: string;
  title: string;
  description: string | null;
  ingredients: any;
  instructions: any;
  prep_time: number | null;
  cook_time: number | null;
  servings: number | null;
  category: string | null;
  /** Two-axis taxonomy; null on recipes predating the split (fall back to `category`). */
  meal_type: string | null;
  dish_type: string | null;
  tags: string[] | null;
  source_url: string | null;
  image_url: string | null;
  rating: number | null;
  created_at: string;
}

interface RecipeManagerProps {
  /** Opens the plan picker. Supplied by the Dashboard, which owns the active tab. */
  onUpgrade?: () => void;
}

const RecipeManager = ({ onUpgrade }: RecipeManagerProps = {}) => {
  const { ownerId, scopeKey, requireOwner } = useContentScope();
  const queryClient = useQueryClient();
  const [failedImages, setFailedImages] = useState<Record<string, string>>({});
  const [checkedImages, setCheckedImages] = useState<Record<string, string>>({});
  const [imageFilter, setImageFilter] = useState<"all" | "missing" | "broken">("all");
  const [generating, setGenerating] = useState(false);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState("newest");
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showPhotoScan, setShowPhotoScan] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [viewingRecipe, setViewingRecipe] = useState<Recipe | null>(null);
  const { atLimit, nearLimit, recipeCount, limit, plan, isUnlimited, canUpgrade, ready } = useRecipeLimit();

  // The old handler looked for an element with value="account" and clicked it.
  // Radix tab triggers don't render a value attribute, so it found nothing and
  // the Upgrade button silently did nothing. The Dashboard now passes the action.
  const handleUpgrade = () => {
    if (!canUpgrade) { toast.info("Only the household owner can manage the plan."); return; }
    onUpgrade?.();
  };

  const tryAddRecipe = (action: () => void) => {
    if (!ready) { toast.info("Checking your recipe allowance. Please try again."); return; }
    if (atLimit) {
      toast.error(`Recipe limit reached (${limit}). ${canUpgrade ? "Upgrade your plan to add more." : "Ask the household owner to manage the plan or remove a recipe."}`);
      return;
    }
    action();
  };

  const { data: recipes = [], isLoading } = useQuery({
    queryKey: ["recipes", scopeKey],
    staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipes")
        .select("*").eq("user_id", requireOwner())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Recipe[];
    },
    enabled: !!ownerId,
  });

  const imageSignature = JSON.stringify(recipes.map(r => [r.id, r.image_url?.trim() || ""]));
  useEffect(() => {
    let cancelled = false;
    const entries = JSON.parse(imageSignature) as [string, string][];
    let index = 0;
    const workers = Array.from({ length: Math.min(6, entries.length) }, async () => {
      while (!cancelled && index < entries.length) {
        const [id, url] = entries[index++];
        if (!url) continue;
        const ok = await new Promise<boolean>(resolve => {
          const img = new Image();
          const timer = window.setTimeout(() => { img.onload = img.onerror = null; resolve(false); }, 15000);
          img.onload = () => { clearTimeout(timer); resolve(true); };
          img.onerror = () => { clearTimeout(timer); resolve(false); };
          img.src = url;
        });
        if (cancelled) return;
        setCheckedImages(prev => ({ ...prev, [id]: url }));
        setFailedImages(prev => {
          const next = { ...prev };
          if (ok) delete next[id]; else next[id] = url;
          return next;
        });
      }
    });
    void Promise.all(workers);
    return () => { cancelled = true; };
  }, [imageSignature]);
  const isBroken = (r: Recipe) => !!r.image_url?.trim() && failedImages[r.id] === r.image_url.trim();
  const missing = recipes.filter(r => !r.image_url?.trim());
  const broken = recipes.filter(isBroken);
  const checking = recipes.some(r => !!r.image_url?.trim() && checkedImages[r.id] !== r.image_url.trim());
  const markBroken = (id: string, url: string) => setFailedImages(prev => ({ ...prev, [id]: url }));
  const generatePhotos = async () => {
    if (plan === "free") { handleUpgrade(); return; }
    const targets = [...missing, ...broken];
    if (!targets.length || generating) return;
    if (!window.confirm(`Generate AI photos for ${targets.length} recipes?`)) return;
    setGenerating(true);
    let completed = 0;
    try {
      for (const recipe of targets) {
        const { data, error } = await supabase.functions.invoke("generate-recipe-image", { body: { recipe_id: recipe.id } });
        if (error) {
          let detail: any = null;
          try { detail = await (error as any).context?.json?.(); } catch { /* not JSON */ }
          if (detail?.code === "plan_required") { handleUpgrade(); break; }
          continue;
        }
        if (data?.image_url && !data?.error) completed++;
      }
    } catch { toast.error("Photo generation interrupted"); }
    finally {
      await queryClient.invalidateQueries({ queryKey: ["recipes"] });
      setGenerating(false);
      toast.info(`Generated ${completed} of ${targets.length} photos.`);
    }
  };

  const { data: lastPlannedMap = {} } = useQuery({
    queryKey: ["recipe-last-planned", scopeKey],
    staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("meal_plans")
        .select("recipe_id, date").eq("user_id", requireOwner())
        .not("recipe_id", "is", null)
        .order("date", { ascending: false });
      if (error) throw error;
      const map: Record<string, string> = {};
      data?.forEach((mp) => {
        if (mp.recipe_id && !map[mp.recipe_id]) {
          map[mp.recipe_id] = mp.date;
        }
      });
      return map;
    },
    enabled: !!ownerId,
  });

  const ratingMutation = useMutation({
    mutationFn: async ({ id, rating }: { id: string; rating: number }) => {
      const { error } = await supabase.from("recipes").update({ rating }).eq("user_id", requireOwner()).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recipes"] });
    },
    onError: () => toast.error("Failed to update rating"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("recipes").delete().eq("user_id", requireOwner()).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recipes"] });
      toast.success("Recipe deleted");
    },
    onError: () => toast.error("Failed to delete recipe"),
  });

  const isList = view === "list";
  const searchTerm = search.trim().toLowerCase();
  const filtered = recipes
    .filter(recipe => imageFilter === "all" || (imageFilter === "missing" ? !recipe.image_url?.trim() : isBroken(recipe)))
    .map((recipe) => ({ recipe, category: normalizeRecipeCategory(recipe.category) }))
    .filter(({ recipe, category }) =>
      recipe.title.toLowerCase().includes(searchTerm) || category?.toLowerCase().includes(searchTerm)
    );

  // The query already returns newest first. Sort the filtered copy for other views.
  if (sortBy !== "newest") {
    filtered.sort((a, b) => {
      if (sortBy === "type") {
        const aType = a.category ? RECIPE_CATEGORIES.indexOf(a.category) : RECIPE_CATEGORIES.length;
        const bType = b.category ? RECIPE_CATEGORIES.indexOf(b.category) : RECIPE_CATEGORIES.length;
        if (aType !== bType) return aType - bType;
      }
      return a.recipe.title.localeCompare(b.recipe.title, undefined, { sensitivity: "base" });
    });
  }

  if (showImport) {
    return <ImportRecipe onClose={() => setShowImport(false)} />;
  }

  if (showPhotoScan) {
    return <PhotoRecipeScanner onClose={() => setShowPhotoScan(false)} />;
  }

  if (showForm || editingRecipe) {
    return (
      <RecipeForm
        recipe={editingRecipe}
        onClose={() => {
          setShowForm(false);
          setEditingRecipe(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-foreground">My Recipes</h2>
          <p className="text-sm text-muted-foreground">
            {recipes.length}{!isUnlimited ? ` / ${limit}` : ""} recipes in your collection
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {broken.length > 0 && <button type="button" className="underline" aria-pressed={imageFilter === "broken"} onClick={() => setImageFilter(imageFilter === "broken" ? "all" : "broken")}>{broken.length} broken images</button>}
            {missing.length > 0 && <button type="button" className="underline" aria-pressed={imageFilter === "missing"} onClick={() => setImageFilter(imageFilter === "missing" ? "all" : "missing")}>{missing.length} missing images</button>}
            {checking && <span>Checking photos…</span>}
            {imageFilter !== "all" && <button type="button" onClick={() => setImageFilter("all")}>Show all</button>}
          </div>
          {(missing.length + broken.length > 0 || generating) && <Button size="sm" variant="outline" className="mt-2" disabled={generating || checking} onClick={generatePhotos}><Sparkles className="mr-2 h-4 w-4" />{generating ? "Generating photos…" : "Generate Photos"}</Button>}
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={() => tryAddRecipe(() => setShowPhotoScan(true))} disabled={atLimit}>
            <Camera className="mr-2 h-4 w-4" /> Scan Photo
          </Button>
          <Button variant="outline" onClick={() => tryAddRecipe(() => setShowImport(true))} disabled={atLimit}>
            <Globe className="mr-2 h-4 w-4" /> Import URL
          </Button>
          <Button onClick={() => tryAddRecipe(() => setShowForm(true))} disabled={atLimit} className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="mr-2 h-4 w-4" /> Add Recipe
          </Button>
        </div>
      </div>

      {atLimit && (
        <RecipeLimitBanner recipeCount={recipeCount} limit={limit} plan={plan} type="blocked" onUpgrade={handleUpgrade} canUpgrade={canUpgrade} />
      )}
      {nearLimit && (
        <RecipeLimitBanner recipeCount={recipeCount} limit={limit} plan={plan} type="warning" onUpgrade={handleUpgrade} canUpgrade={canUpgrade} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search recipes"
            placeholder="Search recipes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
          <label htmlFor="recipe-sort" className="shrink-0 text-sm text-muted-foreground">Sort by</label>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger id="recipe-sort" className="min-w-0 sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest to oldest</SelectItem>
              <SelectItem value="title">Name A–Z</SelectItem>
              <SelectItem value="type">Recipe type</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div role="group" aria-label="Recipe view" className="flex shrink-0 items-center gap-0.5 rounded-md border p-0.5">
          <Button type="button" size="icon" variant={isList ? "ghost" : "secondary"} className="h-8 w-8" aria-label="Grid view" aria-pressed={!isList} onClick={() => setView("grid")}>
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button type="button" size="icon" variant={isList ? "secondary" : "ghost"} className="h-8 w-8" aria-label="List view" aria-pressed={isList} onClick={() => setView("list")}>
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <ChefHat className="h-8 w-8 animate-pulse text-primary" />
        </div>
      ) : recipes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <ChefHat className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-semibold text-foreground">No recipes yet</h3>
          <p className="text-muted-foreground mt-1">Add your first recipe to get started!</p>
          <Button onClick={() => tryAddRecipe(() => setShowForm(true))} disabled={atLimit} className="mt-4 bg-primary text-primary-foreground">
            <Plus className="mr-2 h-4 w-4" /> Add Recipe
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">No recipes match your search.</p>
      ) : (
        <div className={cn("grid", isList ? "gap-2" : "gap-4 sm:grid-cols-2 lg:grid-cols-3")}>
          {filtered.map(({ recipe, category }) => (
            <Card key={recipe.id} className={cn("group cursor-pointer overflow-hidden border-border bg-card transition-shadow hover:shadow-md", isList && "flex items-start gap-3 p-3")} onClick={() => setViewingRecipe(recipe)}>
              {(recipe.image_url || isList) && (
                <div className={cn("overflow-hidden", isList ? "flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-muted sm:h-20 sm:w-20" : "aspect-video w-full")}>
                  {recipe.image_url?.trim() && !isBroken(recipe) ? <img
                    src={recipe.image_url}
                    alt=""
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={() => markBroken(recipe.id, recipe.image_url!.trim())}
                    loading="lazy"
                  /> : <ImageOff className="h-5 w-5 text-muted-foreground" />}
                </div>
              )}
              <div className={isList ? "min-w-0 flex-1" : undefined}>
                <CardHeader className={cn("pb-2", isList && "p-0 pb-1")}>
                  <div className="flex items-start justify-between">
                    <CardTitle className="min-w-0 break-words text-base text-card-foreground">
                      <button type="button" aria-haspopup="dialog" className="line-clamp-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {recipe.title}
                      </button>
                    </CardTitle>
                    <div className={cn("flex shrink-0 gap-1", !isList && "transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100")}>
                      <PlanRecipeButton recipeId={recipe.id} recipeTitle={recipe.title} />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Edit ${recipe.title}`}
                        onClick={(e) => { e.stopPropagation(); setEditingRecipe(recipe); }}
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        aria-label={`Delete ${recipe.title}`}
                        onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(recipe.id); }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {category && (
                    <Badge variant="secondary" className="w-fit text-xs">
                      {category}
                    </Badge>
                  )}
                </CardHeader>
                <CardContent className={isList ? "p-0" : undefined}>
                  <AddToBlog id={recipe.id} />
                  {!isList && recipe.description && (
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-3">{recipe.description}</p>
                  )}
                  <div className="mb-2" onClick={(e) => e.stopPropagation()}>
                    <StarRating
                      rating={recipe.rating}
                      onChange={(rating) => ratingMutation.mutate({ id: recipe.id, rating })}
                      size="sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    {recipe.prep_time && (
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {recipe.prep_time + (recipe.cook_time || 0)} min
                      </span>
                    )}
                    {recipe.servings && (
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" /> {recipe.servings} servings
                      </span>
                    )}
                    {lastPlannedMap[recipe.id] && (
                      <span className="flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" /> Last planned: {new Date(lastPlannedMap[recipe.id]).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </CardContent>
              </div>
            </Card>
          ))}
        </div>
      )}

      <RecipeDetailDialog
        key={viewingRecipe?.id}
        recipe={viewingRecipe}
        open={!!viewingRecipe}
        onOpenChange={(open) => { if (!open) setViewingRecipe(null); }}
        showPlanAction
        onUpgrade={handleUpgrade}
        onImageError={markBroken}
      />
    </div>
  );
};

export default RecipeManager;
