-- Public profiles are browsable under RLS. A table-wide grant would also
-- authorize SELECT and WHERE on email, even after a column-level revoke.
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE SELECT (email) ON TABLE public.profiles FROM PUBLIC, anon;

-- Login routing reads role by id. The NextAuth adapter uses next_auth_user_id
-- to look up the corresponding public profile. Keep new columns private by default.
GRANT SELECT (
    id, next_auth_user_id, role, created_at, updated_at,
    display_name, bio, image_url, slug, creator_entity_type,
    headline, country, website_url, social_links
) ON TABLE public.profiles TO anon;

-- Abort the migration if any inherited permission still exposes email or if
-- the login and server-side lookup paths would lose required privileges.
DO $$
BEGIN
    IF has_column_privilege('anon', 'public.profiles', 'email', 'SELECT') THEN
        RAISE EXCEPTION 'Anonymous profile email access is still enabled';
    END IF;
    IF NOT (
        has_column_privilege('anon', 'public.profiles', 'id', 'SELECT')
        AND has_column_privilege('anon', 'public.profiles', 'role', 'SELECT')
        AND has_column_privilege('anon', 'public.profiles', 'next_auth_user_id', 'SELECT')
        AND has_column_privilege('service_role', 'public.profiles', 'email', 'SELECT')
    ) THEN
        RAISE EXCEPTION 'Required profile lookup permissions are missing';
    END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
