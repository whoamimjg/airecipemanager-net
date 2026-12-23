import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ContentScopeProvider } from "@/contexts/ContentScopeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";
import AdminLayout from "./pages/admin/AdminLayout";
import AdminOverview from "./pages/admin/AdminOverview";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminPayments from "./pages/admin/AdminPayments";
import AdminFeedback from "./pages/admin/AdminFeedback";
import AdminBlog from "./pages/admin/AdminBlog";
import AdminAnalytics from "./pages/admin/AdminAnalytics";
import Beta from "./pages/Beta";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";
import BlogMonth from "./pages/BlogMonth";
import Recipes from "./pages/Recipes";
import PublicRecipe from "./pages/PublicRecipe";
import NewsletterConfirm from "./pages/NewsletterConfirm";
import NewsletterUnsubscribe from "./pages/NewsletterUnsubscribe";
import AdminRecipes from "./pages/admin/AdminRecipes";
import SharedRecipe from "./pages/SharedRecipe";
import Terms from "./pages/Terms";
import Privacy from "./pages/Privacy";
import DeleteAccount from "./pages/DeleteAccount";
import OAuthConsent from "./pages/OAuthConsent";
import HumanCheck from "./pages/HumanCheck";
import HouseholdJoin from "./pages/HouseholdJoin";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <ContentScopeProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminOverview />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="payments" element={<AdminPayments />} />
              <Route path="feedback" element={<AdminFeedback />} />
              <Route path="blog" element={<AdminBlog />} />
              <Route path="recipes" element={<AdminRecipes />} />
              <Route path="analytics" element={<AdminAnalytics />} />
            </Route>
            <Route path="/beta" element={<Beta />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/month/:month" element={<BlogMonth />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/recipes" element={<Recipes />} />
            <Route path="/recipes/:slug" element={<PublicRecipe />} />
            <Route path="/newsletter/confirm" element={<NewsletterConfirm />} />
            <Route path="/newsletter/unsubscribe" element={<NewsletterUnsubscribe />} />
            <Route path="/recipe/:id" element={<SharedRecipe />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/delete-account" element={<DeleteAccount />} />
            <Route path="/oauth/consent" element={<OAuthConsent />} />
            <Route path="/human-check" element={<HumanCheck />} />
            <Route path="/household/join" element={<HouseholdJoin />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </ContentScopeProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
