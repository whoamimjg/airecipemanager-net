import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { HOUSEHOLD_ENABLED, parseHouseholdState } from "@/lib/household";

export function useHousehold() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["household", user?.id],
    enabled: HOUSEHOLD_ENABLED && !!user,
    staleTime: 0,
    refetchOnWindowFocus: "always",
    refetchInterval: 15_000,
    refetchOnReconnect: "always",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("household_state");
      if (error) throw error;
      return parseHouseholdState(data);
    },
  });
}
