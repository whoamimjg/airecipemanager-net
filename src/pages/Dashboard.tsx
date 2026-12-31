import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useContentScope } from "@/contexts/ContentScopeContext";
import { useAuth } from "@/contexts/AuthContext";
import { Navigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChefHat, BookOpen, Brain, Package, CalendarDays, ShoppingCart, DollarSign, Settings, LogOut } from "lucide-react";
import RecipeManager from "@/components/recipes/RecipeManager";
import AIRecipeGenerator from "@/components/recipes/AIRecipeGenerator";
import InventoryManager from "@/components/inventory/InventoryManager";
import MealPlanner from "@/components/meal-planner/MealPlanner";
import GroceryList from "@/components/grocery/GroceryList";
import BudgetReport from "@/components/budget/BudgetReport";
import AccountSettings from "@/components/account/AccountSettings";
import BetaAppsCard from "@/components/BetaAppsCard";

const DashboardContent = () => {
  const { user, loading, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState("recipes");

  // Header shows the display name, never the email address. Same query key as
  // AccountSettings so the two share a cache entry and a rename shows up here
  // as soon as it's saved.
  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  // Keep the stored time zone current (first visit, or after travelling) so the
  // calendar feed shows meals at the times set in Account settings.
  useEffect(() => {
    if (!user || !profile) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && (profile as { timezone?: string | null }).timezone !== tz) {
      void supabase.from("profiles").update({ timezone: tz } as never).eq("user_id", user.id);
    }
  }, [user, profile]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <ChefHat className="h-8 w-8 animate-pulse text-primary" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  const postLoginNext = sessionStorage.getItem("postLoginNext");
  if (postLoginNext && postLoginNext.startsWith("/") && !postLoginNext.startsWith("//")) {
    sessionStorage.removeItem("postLoginNext");
    return <Navigate to={postLoginNext} replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Top nav */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="container mx-auto flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <img src="/logo-horizontal.svg" alt="AI Recipe Manager" className="h-8 w-auto" />
          </div>
          <div className="flex items-center gap-2">
            {profile?.display_name && (
              <span className="text-sm text-muted-foreground hidden md:inline">
                {profile.display_name}
              </span>
            )}
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main content with tabs */}
      <div className="container mx-auto px-4 py-6">
        <BetaAppsCard />
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="w-full justify-start overflow-x-auto flex-nowrap mb-6 bg-muted">
            <TabsTrigger value="recipes" className="gap-1.5 text-xs sm:text-sm">
              <BookOpen className="h-4 w-4" /> <span className="hidden sm:inline">Recipes</span>
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-1.5 text-xs sm:text-sm">
              <Brain className="h-4 w-4" /> <span className="hidden sm:inline">AI Chef</span>
            </TabsTrigger>
            <TabsTrigger value="inventory" className="gap-1.5 text-xs sm:text-sm">
              <Package className="h-4 w-4" /> <span className="hidden sm:inline">Inventory</span>
            </TabsTrigger>
            <TabsTrigger value="planner" className="gap-1.5 text-xs sm:text-sm">
              <CalendarDays className="h-4 w-4" /> <span className="hidden sm:inline">Meal Plan</span>
            </TabsTrigger>
            <TabsTrigger value="grocery" className="gap-1.5 text-xs sm:text-sm">
              <ShoppingCart className="h-4 w-4" /> <span className="hidden sm:inline">Grocery</span>
            </TabsTrigger>
            <TabsTrigger value="expenses" className="gap-1.5 text-xs sm:text-sm">
              <DollarSign className="h-4 w-4" /> <span className="hidden sm:inline">Budget</span>
            </TabsTrigger>
            <TabsTrigger value="account" className="gap-1.5 text-xs sm:text-sm">
              <Settings className="h-4 w-4" /> <span className="hidden sm:inline">Account</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="recipes">
            <RecipeManager
              onUpgrade={() => {
                setActiveTab("account");
                // Land on the plans, not the top of Account: wait for the tab to render.
                setTimeout(() => {
                  document.getElementById("subscription")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }, 50);
              }}
            />
          </TabsContent>
          <TabsContent value="ai">
            <AIRecipeGenerator />
          </TabsContent>
          <TabsContent value="inventory">
            <InventoryManager />
          </TabsContent>
          <TabsContent value="planner">
            <MealPlanner />
          </TabsContent>
          <TabsContent value="grocery">
            <GroceryList />
          </TabsContent>
          <TabsContent value="expenses">
            <BudgetReport />
          </TabsContent>
          <TabsContent value="account">
            <AccountSettings />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

const Dashboard = () => {
  const { user, loading, signOut } = useAuth();
  const { ownerId, scopeKey, pending, retry } = useContentScope();
  if (loading || pending) return <div className="flex min-h-screen items-center justify-center bg-background"><ChefHat className="h-8 w-8 animate-pulse text-primary" aria-label="Loading account" /></div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (!ownerId) return <div className="flex min-h-screen items-center justify-center p-4"><div className="space-y-3 text-center"><p role="alert">Household access could not be verified.</p><Button onClick={retry}>Try again</Button><Button variant="ghost" onClick={signOut}>Sign out</Button></div></div>;
  return <DashboardContent key={scopeKey} />;
};

export default Dashboard;
