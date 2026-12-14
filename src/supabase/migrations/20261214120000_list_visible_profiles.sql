-- Public listing of visible (approved) profiles.
--
-- The profiles_select_visible RLS policy (20261113160000_profile_directory)
-- already gates SELECT on profiles so non-admin, non-owner viewers only see
-- approved rows. This function is a server-side fallback for environments
-- where that policy is not applied: it returns profiles where the target is
-- approved, using the existing private.is_approved helper. Admins and the
-- profile owner can still see their own/rejected rows via RLS on the table
-- directly; this RPC is for public listing pages that must never expose
-- rejected accounts regardless of RLS state.
--
-- No tables or columns are added; it re-uses private.is_approved which is
-- already SECURITY DEFINER and executable by authenticated.

CREATE OR REPLACE FUNCTION public.list_visible_profiles()
RETURNS TABLE (
  id uuid,
  username text,
  full_name text,
  nickname text,
  "position" text,
  jersey_number integer,
  profile_image text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p.id,
    p.username,
    p.full_name,
    p.nickname,
    p.position::text,
    p.jersey_number,
    p.profile_image
  FROM public.profiles p
  WHERE private.is_approved(p.id)
  ORDER BY p.full_name;
$$;

REVOKE ALL ON FUNCTION public.list_visible_profiles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_visible_profiles() TO authenticated;

-- Single-profile visibility check: used by player detail pages to reject
-- access to non-approved profiles when RLS is not enforced on the table.
CREATE OR REPLACE FUNCTION public.is_profile_visible(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT private.is_approved(_user_id);
$$;

REVOKE ALL ON FUNCTION public.is_profile_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_profile_visible(uuid) TO authenticated;
