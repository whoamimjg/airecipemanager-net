-- Stop signed-in users from granting themselves a paid plan, forging invoices,
-- reading the admin TOTP secret from the browser, or calling the admin-notify RPC.
--
-- The website and apps only SELECT subscriptions. Plan changes are written by
-- the RevenueCat webhook and admin-data, both using the service role.

DROP POLICY IF EXISTS "Users can insert own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "Users can update own subscription" ON public.subscriptions;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.subscriptions TO authenticated;

DROP POLICY IF EXISTS "Users can insert own billing history" ON public.billing_history;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.billing_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.billing_history TO authenticated;

DROP POLICY IF EXISTS "Users can view own totp" ON public.admin_totp;
DROP POLICY IF EXISTS "Users can insert own totp" ON public.admin_totp;
DROP POLICY IF EXISTS "Users can update own totp" ON public.admin_totp;
REVOKE ALL ON TABLE public.admin_totp FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.enqueue_admin_notification(text, text, text, uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_admin_notification(text, text, text, uuid, text, jsonb)
  TO service_role;
