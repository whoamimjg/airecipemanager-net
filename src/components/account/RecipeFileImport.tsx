import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useRecipeLimit } from "@/hooks/useRecipeLimit";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { recipeSaveErrorMessage } from "@/lib/planLimit";
import {
  CSV_TEMPLATE, TEXT_TEMPLATE, MAX_IMPORT_BYTES, parseRecipeCsv, parseRecipeText,
  recipeIssues, recipeTitleKey, toRecipeInsert, type FileRecipe,
} from "@/lib/recipe-file-import";

type Entry = { id: number; recipe: FileRecipe; selected: boolean };

const fields: { key: keyof FileRecipe; label: string; multiline?: boolean }[] = [
  { key: "title", label: "Title" }, { key: "description", label: "Description", multiline: true },
  { key: "ingredients", label: "Ingredients (one per line)", multiline: true },
  { key: "instructions", label: "Instructions (one step per line)", multiline: true },
  { key: "prep_time", label: "Prep time (minutes)" }, { key: "cook_time", label: "Cook time (minutes)" },
  { key: "servings", label: "Servings" }, { key: "category", label: "Category" },
  { key: "source_url", label: "Source URL" }, { key: "image_url", label: "Image URL" },
  { key: "tags", label: "Tags (comma separated)" }, { key: "rating", label: "Rating (1–5)" },
];

function downloadTemplate(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function RecipeFileImport() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { remaining, isUnlimited } = useRecipeLimit();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [paste, setPaste] = useState("");
  const [format, setFormat] = useState<"csv" | "text">("text");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [imported, setImported] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);

  // Fetch all existing titles separately, in pages, so large accounts aren't
  // silently truncated by PostgREST's default row limit.
  const existing = useQuery({
    queryKey: ["recipe-import-titles", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const titles: string[] = [];
      const page = 500;
      for (let from = 0; ; from += page) {
        const { data, error: queryError } = await supabase.from("recipes")
          .select("title").order("id").range(from, from + page - 1);
        if (queryError) throw queryError;
        titles.push(...(data ?? []).map(row => recipeTitleKey(row.title)));
        if (!data || data.length < page) return titles;
      }
    },
  });

  const known = new Set(existing.data ?? []);
  const titleCounts = new Map<string, number>();
  for (const entry of entries) {
    const key = recipeTitleKey(entry.recipe.title);
    titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
  }
  const selected = entries.filter(entry => entry.selected);
  const hasInvalid = selected.some(entry => recipeIssues(entry.recipe).length > 0);
  const tooMany = selected.length > remaining;
  const ready = !!user && existing.isSuccess && !existing.isFetching;

  function preview(content: string, kind: "csv" | "text") {
    setEntries([]);
    setExpanded(new Set());
    setWarnings([]);
    setError("");
    setImported(0);
    try {
      if (new TextEncoder().encode(content).length > MAX_IMPORT_BYTES) throw new Error("The file must be 5 MB or smaller.");
      const result = kind === "csv" ? parseRecipeCsv(content) : parseRecipeText(content);
      const seen = new Set(known);
      setEntries(result.recipes.map((recipe, id) => {
        const key = recipeTitleKey(recipe.title);
        const selected = !seen.has(key) && !recipeIssues(recipe).length;
        if (selected) seen.add(key);
        return { id, recipe, selected };
      }));
      setWarnings(result.warnings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the recipes.");
    }
  }

  async function upload(file: File) {
    setReading(true);
    setError("");
    setEntries([]);
    setExpanded(new Set());
    setWarnings([]);
    setImported(0);
    try {
      const kind = /\.(csv|tsv)$/i.test(file.name) ? "csv" : /\.txt$/i.test(file.name) ? "text" : null;
      if (!kind) throw new Error("Choose a CSV, TSV, or TXT file.");
      if (file.size > MAX_IMPORT_BYTES) throw new Error("The file must be 5 MB or smaller.");
      const text = await file.text();
      if (text.includes("\u0000")) throw new Error("Use a UTF-8 CSV, TSV, or text export.");
      preview(text, kind);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the file.");
    } finally {
      setReading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function selectReady() {
    const seen = new Set(known);
    let count = 0;
    setEntries(entries.map(entry => {
      const key = recipeTitleKey(entry.recipe.title);
      const selected = !seen.has(key) && !recipeIssues(entry.recipe).length && count < remaining;
      if (selected) { seen.add(key); count++; }
      return { ...entry, selected };
    }));
  }

  async function save() {
    if (busy.current || !ready || !selected.length || hasInvalid || tooMany || !user) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      // One INSERT request: either all selected recipes save or none do.
      // RLS and the existing database plan limit still apply to every row.
      const payload = selected.map(entry => toRecipeInsert(entry.recipe, user.id));
      const { error: saveError } = await supabase.from("recipes").insert(payload);
      if (saveError) throw saveError;
      setImported(count => count + selected.length);
      setEntries(entries.filter(entry => !entry.selected));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recipes"] }),
        queryClient.invalidateQueries({ queryKey: ["recipe-count"] }),
        queryClient.invalidateQueries({ queryKey: ["recipe-import-titles"] }),
      ]);
      toast.success(`Imported ${selected.length} recipe${selected.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setError(recipeSaveErrorMessage(err, "Import failed. Check your connection and existing recipes before retrying."));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FileUp className="h-5 w-5" /> Import Recipes</CardTitle>
        <CardDescription>Moving from another recipe manager? Upload a CSV, tab-separated, or text export (including Plan to Eat), or paste recipes, then review before saving.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!ready && <p role="status" className="text-sm text-muted-foreground">
          {existing.isError ? "Couldn't load existing recipe titles. Retry before importing." : "Checking your existing recipes…"}
          {existing.isError && <Button variant="outline" size="sm" className="ml-2" onClick={() => existing.refetch()}>Retry</Button>}
        </p>}
        <p className="text-sm text-muted-foreground">{isUnlimited ? "Your plan allows unlimited recipes." : `${remaining} recipe slots remaining on your plan.`}</p>
        <div className="space-y-2">
          <Label htmlFor="recipe-import-file">Upload a CSV, TSV, or TXT file</Label>
          <Input id="recipe-import-file" ref={fileInput} type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" disabled={!ready || reading || saving} onChange={event => {
            const file = event.target.files?.[0]; if (file) void upload(file);
          }} />
          <p className="text-xs text-muted-foreground">UTF-8, up to 5 MB and 1,000 recipes per file.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => downloadTemplate("recipe-import-template.csv", CSV_TEMPLATE, "text/csv;charset=utf-8")}>
              <Download className="h-4 w-4 mr-1" /> CSV template
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadTemplate("recipe-import-template.txt", TEXT_TEMPLATE, "text/plain;charset=utf-8")}>
              <Download className="h-4 w-4 mr-1" /> Text template
            </Button>
          </div>
        </div>
        <div className="space-y-2 border-t pt-4">
          <Label htmlFor="recipe-import-paste">Or paste recipes</Label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Paste format">
            <Button type="button" size="sm" variant={format === "text" ? "secondary" : "outline"} aria-pressed={format === "text"} disabled={saving || reading} onClick={() => setFormat("text")}>Text</Button>
            <Button type="button" size="sm" variant={format === "csv" ? "secondary" : "outline"} aria-pressed={format === "csv"} disabled={saving || reading} onClick={() => setFormat("csv")}>CSV / TSV</Button>
          </div>
          <Textarea id="recipe-import-paste" rows={6} value={paste} disabled={saving || reading} onChange={event => setPaste(event.target.value)} placeholder={format === "text" ? TEXT_TEMPLATE : CSV_TEMPLATE} />
          <p className="text-xs text-muted-foreground">{format === "text" ? "Use Ingredients and Instructions headings. Separate recipes with ---. Pasted spreadsheet or Plan to Eat tables are detected automatically." : "Include Title, Ingredients and Instructions columns. Quoted multiline fields are supported."}</p>
          <Button disabled={!ready || !paste.trim() || saving || reading} onClick={() => preview(paste, format)}>Preview recipes</Button>
        </div>
        {reading && <p role="status">Reading file…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {imported > 0 && <p role="status" className="flex gap-2 text-sm"><CheckCircle2 className="h-5 w-5 text-primary" /> {imported} recipe{imported === 1 ? "" : "s"} imported into your collection.</p>}
        {entries.length > 0 && (
          <section className="space-y-3 border-t pt-4" aria-label="Review recipes">
            <h3 className="font-semibold">Review {entries.length} recipes</h3>
            {warnings.map(warning => <p key={warning} className="text-sm text-muted-foreground">{warning}</p>)}
            <p className="text-sm text-muted-foreground">Open a recipe to edit its details. Possible duplicates and incomplete recipes are not selected automatically.</p>
            <div className="flex flex-wrap gap-2 items-center">
              <Button size="sm" variant="outline" disabled={saving || !ready} onClick={selectReady}>Select valid recipes</Button>
              <Button size="sm" variant="ghost" disabled={saving} onClick={() => setEntries(entries.map(entry => ({ ...entry, selected: false })))}>Clear selection</Button>
              <span className="text-sm">{selected.length} selected</span>
            </div>
            <div className="space-y-2 max-h-[65vh] overflow-y-auto p-1">
              {entries.map(entry => {
                const issues = recipeIssues(entry.recipe);
                const key = recipeTitleKey(entry.recipe.title);
                const duplicate = known.has(key) || (titleCounts.get(key) ?? 0) > 1;
                return (
                  <div key={entry.id} className="rounded-lg border p-3">
                    <div className="flex items-start gap-3">
                      <Checkbox aria-label={`Import ${entry.recipe.title || "untitled recipe"} (${entry.id + 1})`} checked={entry.selected} disabled={saving || !!issues.length}
                        onCheckedChange={checked => setEntries(entries.map(other => other.id === entry.id ? { ...other, selected: checked === true } : other))} />
                      <details className="min-w-0 flex-1" onToggle={event => {
                        const open = event.currentTarget.open;
                        setExpanded(previous => {
                          const next = new Set(previous);
                          if (open) next.add(entry.id); else next.delete(entry.id);
                          return next;
                        });
                      }}>
                        <summary className="cursor-pointer break-words font-medium">{entry.recipe.title || "Untitled recipe"}</summary>
                        {expanded.has(entry.id) && <div className="space-y-2 mt-3">
                          {fields.map(field => {
                            const id = `recipe-import-${entry.id}-${field.key}`;
                            const props = { id, disabled: saving, value: entry.recipe[field.key],
                              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                                const recipe = { ...entry.recipe, [field.key]: event.target.value };
                                setEntries(entries.map(other => other.id === entry.id ? { ...other, recipe, selected: other.selected && !recipeIssues(recipe).length } : other));
                              } };
                            return <div key={field.key} className="space-y-1"><Label htmlFor={id}>{field.label}</Label>{field.multiline ? <Textarea rows={3} {...props} /> : <Input {...props} />}</div>;
                          })}
                        </div>}
                      </details>
                    </div>
                    {duplicate && <p className="text-xs text-muted-foreground mt-1">Possible duplicate — select only if you want another copy.</p>}
                    {issues.length > 0 && <p className="text-xs text-destructive mt-1">{issues.join(" · ")}</p>}
                  </div>
                );
              })}
            </div>
            {tooMany && <p role="alert" className="text-sm text-destructive">Your selection exceeds the available recipe slots. Select fewer recipes or upgrade your plan in Settings.</p>}
            <Button disabled={!ready || saving || hasInvalid || tooMany || !selected.length} onClick={save}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Import {selected.length} selected recipe{selected.length === 1 ? "" : "s"}
            </Button>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
