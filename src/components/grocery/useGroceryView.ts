import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { DEFAULT_VIEW, readGroceryView, type GroceryView } from "../../../supabase/functions/_shared/live-grocery";
import type { Json } from "@/integrations/supabase/types";

/** Keep selection and "Need it" overrides in the same account the API reads. */
export function useGroceryView(userId: string | undefined) {
  const queryClient = useQueryClient();
  const key = ["grocery-view", userId];
  const query = useQuery({
    queryKey: key, enabled: !!userId, staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("grocery_view").eq("user_id", userId!).single();
      if (error) throw error;
      return readGroceryView(data.grocery_view);
    },
  });
  const save = useMutation({
    mutationFn: async (view: GroceryView) => {
      const { data, error } = await supabase.from("profiles").update({ grocery_view: view as unknown as Json }).eq("user_id", userId!).select("grocery_view").single();
      if (error) throw error;
      return readGroceryView(data.grocery_view);
    },
    onSuccess: view => queryClient.setQueryData(key, view),
    onError: () => toast({ title: "Couldn't save grocery list settings", description: "Please try again before shopping.", variant: "destructive" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  return { view: query.data ?? DEFAULT_VIEW, ready: query.isSuccess && !save.isPending, saving: save.isPending, error: query.isError, save: save.mutate };
}
