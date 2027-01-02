-- Share the main grocery list's chosen window and explicit inventory overrides.
-- This is only a preference: the shopping API always recalculates current items.
-- The existing profiles owner-only RLS policies apply to this column.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS grocery_view jsonb;
