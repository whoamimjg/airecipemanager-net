import AddToBlog from "./AddToBlog";
import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Clock, Users, ExternalLink, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useIsMobile } from "@/hooks/use-mobile";
import CookingTimer from "./CookingTimer";
import CookingMode from "./CookingMode";
import StarRating from "./StarRating";
import { Button } from "@/components/ui/button";
import { PlayCircle } from "lucide-react";
import ShareRecipeButton from "./ShareRecipeButton";
import PlanRecipeButton from "./PlanRecipeButton";
import NutritionPanel, { type Nutrition } from "./NutritionPanel";
import { normalizeRecipeCategory } from "@/lib/recipe-categories";
import { safeHttpUrl } from "@/lib/safe-url";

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
  tags: string[] | null;
  source_url: string | null;
  image_url: string | null;
  rating: number | null;
  nutrition?: Nutrition | null;
  created_at: string;
}

interface RecipeDetailDialogProps {
  recipe: Recipe | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  showPlanAction?: boolean;
  onUpgrade?: () => void;
  onImageError?: (id: string, url: string) => void;
}

const RecipeDetailDialog = ({ recipe, open, onOpenChange, onCloseAutoFocus, showPlanAction, onUpgrade, onImageError }: RecipeDetailDialogProps) => {
  const [showCookingMode, setShowCookingMode] = useState(false);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [generatingPhoto, setGeneratingPhoto] = useState(false);
  const [aiImage, setAiImage] = useState<string | null>(null);

  const [failedImage, setFailedImage] = useState<string | null>(null);
  useEffect(() => { setAiImage(null); setFailedImage(null); }, [recipe?.id]);
  if (!recipe) return null;

  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  const instructions = Array.isArray(recipe.instructions) ? recipe.instructions : [];
  const totalTime = (recipe.prep_time || 0) + (recipe.cook_time || 0);
  const imageUrl = (aiImage ?? recipe.image_url)?.trim();
  const imageBroken = !!imageUrl && failedImage === imageUrl;

  const generatePhoto = async () => {
    setGeneratingPhoto(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-recipe-image", { body: { recipe_id: recipe.id } });
      if (error) {
        // The function answers 403 with a code when the plan doesn't include photos.
        let detail: any = null;
        try { detail = await (error as any).context?.json?.(); } catch { /* not JSON */ }
        if (detail?.code === "plan_required") { if (onUpgrade) { onOpenChange(false); onUpgrade(); } else toast.info("AI recipe photos are part of paid plans."); return; }
        throw new Error(detail?.error || error.message);
      }
      if (data?.error) throw new Error(data.error);
      setAiImage(data.image_url);
      queryClient.invalidateQueries({ queryKey: ["recipes"] });
      toast.success("Photo added");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't generate a photo");
    } finally {
      setGeneratingPhoto(false);
    }
  };

  const body = (
    <ScrollArea className={isMobile ? "h-[85vh]" : "max-h-[90vh]"}>
      {imageUrl && !imageBroken && (
        <div className="w-full h-48 sm:h-64 overflow-hidden">
          <img
            src={imageUrl}
            onError={() => { setFailedImage(imageUrl); onImageError?.(recipe.id, imageUrl); }}
            alt={recipe.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}
      <div className="p-6 space-y-5">
        <div className="flex flex-col space-y-1.5 text-left">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground leading-tight">
              {recipe.title}
            </h2>
            <div className="flex items-center gap-1">
              {(!imageUrl || imageBroken) && (
                <Button variant="ghost" size="sm" onClick={generatePhoto} disabled={generatingPhoto} title="Generate an AI photo (paid plans)">
                  <Sparkles className="h-4 w-4 mr-1" />
                  {generatingPhoto ? "Generating…" : "Photo"}
                </Button>
              )}
              <ShareRecipeButton recipeId={recipe.id} recipeTitle={recipe.title} />
            </div>
          </div>
          {recipe.description && (
            <p className="text-sm text-muted-foreground mt-1">{recipe.description}</p>
          )}
        </div>

        {recipe.rating && (
          <StarRating rating={recipe.rating} readonly size="md" />
        )}

        <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
          {normalizeRecipeCategory(recipe.category) && <Badge variant="secondary">{normalizeRecipeCategory(recipe.category)}</Badge>}
          {totalTime > 0 && (
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {totalTime} min
              {recipe.prep_time && recipe.cook_time && (
                <span className="text-xs">({recipe.prep_time} prep + {recipe.cook_time} cook)</span>
              )}
            </span>
          )}
          {recipe.servings && (
            <span className="flex items-center gap-1">
              <Users className="h-3.5 w-3.5" /> {recipe.servings} servings
            </span>
          )}
          {safeHttpUrl(recipe.source_url) && (
            <a
              href={safeHttpUrl(recipe.source_url)!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-primary hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Source
            </a>
          )}
        </div>

        <AddToBlog id={recipe.id} />
        {showPlanAction && (
          <PlanRecipeButton recipeId={recipe.id} recipeTitle={recipe.title} showLabel />
        )}

        {ingredients.length > 0 && (
          <div>
            <h3 className="font-semibold text-foreground mb-2">Ingredients</h3>
            <ul className="space-y-1">
              {ingredients.map((ing: any, i: number) => {
                if (ing && typeof ing === "object" && typeof ing.heading === "string") {
                  return (
                    <li key={i} className="pt-3 first:pt-0 font-semibold text-foreground text-sm">
                      {ing.heading}
                    </li>
                  );
                }
                const text = typeof ing === "string"
                  ? ing
                  : [ing?.quantity || ing?.amount, ing?.unit, ing?.name, ing?.notes ? `(${ing.notes})` : ""]
                      .filter(Boolean)
                      .join(" ");
                return (
                  <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                    {text}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <NutritionPanel
          recipeId={recipe.id}
          ingredients={ingredients}
          servings={recipe.servings}
          nutrition={recipe.nutrition ?? null}
        />

        {instructions.length > 0 && (
          <div>
            <h3 className="font-semibold text-foreground mb-2">Instructions</h3>
            <ol className="space-y-3">
              {(() => {
                let stepNum = 0;
                return instructions.map((step: any, i: number) => {
                  if (step && typeof step === "object" && typeof step.heading === "string") {
                    return (
                      <li key={i} className="pt-3 first:pt-0 list-none">
                        <h4 className="font-semibold text-foreground text-sm">{step.heading}</h4>
                      </li>
                    );
                  }
                  stepNum += 1;
                  const text = typeof step === "string" ? step : step?.text || "";
                  const img = typeof step === "object" ? step?.image_url : "";
                  return (
                    <li key={i} className="flex gap-3 text-sm">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-medium">
                        {stepNum}
                      </span>
                      <div className="flex-1 flex items-start gap-3">
                        <span className="text-muted-foreground pt-0.5 flex-1">{text}</span>
                        {img && (
                          <button
                            type="button"
                            onClick={() => setExpandedImage(img)}
                            className="shrink-0 hover:opacity-80 transition-opacity"
                            aria-label={`View image for step ${stepNum}`}
                          >
                            <img src={img} alt={`Step ${stepNum}`} className="h-14 w-14 object-cover rounded border border-border cursor-pointer" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                });
              })()}
            </ol>
          </div>
        )}

        {instructions.length > 0 && (
          <Button
            onClick={() => setShowCookingMode(true)}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
            size="lg"
          >
            <PlayCircle className="mr-2 h-5 w-5" /> Start Cooking Mode
          </Button>
        )}

        <CookingTimer />
      </div>
    </ScrollArea>
  );

  return (
    <>
      {isMobile ? (
        <Sheet open={open} onOpenChange={onOpenChange}>
          <SheetContent side="bottom" className="p-0 h-[90vh] rounded-t-2xl overflow-hidden">
            <SheetHeader className="sr-only">
              <SheetTitle>{recipe.title}</SheetTitle>
            </SheetHeader>
            {body}
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent className="max-w-2xl max-h-[90vh] p-0 overflow-hidden" onCloseAutoFocus={onCloseAutoFocus}>
            <DialogHeader className="sr-only">
              <DialogTitle>{recipe.title}</DialogTitle>
            </DialogHeader>
            {body}
          </DialogContent>
        </Dialog>
      )}

      <CookingMode
        open={showCookingMode}
        onOpenChange={setShowCookingMode}
        title={recipe.title}
        ingredients={ingredients}
        instructions={instructions}
        prepTime={recipe.prep_time}
        cookTime={recipe.cook_time}
      />

      <Dialog open={!!expandedImage} onOpenChange={(o) => !o && setExpandedImage(null)}>
        <DialogContent className="max-w-3xl p-2 bg-background">
          <DialogHeader className="sr-only">
            <DialogTitle>Step image</DialogTitle>
          </DialogHeader>
          {expandedImage && (
            <img src={expandedImage} alt="Step" className="w-full h-auto max-h-[80vh] object-contain rounded" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default RecipeDetailDialog;
