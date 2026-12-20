import { useIsAdmin } from "@/hooks/useAdmin";
import { supabase } from "@/integrations/supabase/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Newspaper } from "lucide-react";
import { toast } from "sonner";

export default function AddToBlog({ id }: { id: string }) {
  const admin = useIsAdmin();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const draft = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("create_blog_draft", {
        source_id: id,
      });
      if (error || !data) throw error;
      return data;
    },
    onError: () =>
      toast.error(
        "Couldn't open the blog draft. Check your account and try again.",
      ),
    onSuccess: (key) => {
      cache.invalidateQueries({ queryKey: ["admin-public-recipes"] });
      navigate("/admin/recipes?edit=" + key);
    },
  });
  if (!admin) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="my-2 gap-2"
      disabled={draft.isPending}
      title="Create a private draft or open the existing blog recipe"
      onClick={(e) => {
        e.stopPropagation();
        draft.mutate();
      }}
    >
      <Newspaper size={15} />
      {draft.isPending ? "Opening…" : "Add to Blog"}
    </Button>
  );
}
