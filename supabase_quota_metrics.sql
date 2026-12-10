-- ============================================================================
-- Fonction RPC Supabase : Suivi exact des Quotas (Plan Gratuit)
-- À exécuter une seule fois dans Supabase Dashboard -> SQL Editor
-- Permet à l'onglet Paramètres d'afficher la taille réelle PostgreSQL,
-- le stockage fichiers Storage et les utilisateurs actifs mensuels (MAU).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_supabase_quota_usage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_db_bytes bigint := 0;
    v_public_bytes bigint := 0;
    v_storage_bytes bigint := 0;
    v_storage_files bigint := 0;
    v_total_users bigint := 0;
    v_monthly_active_users bigint := 0;
    v_tables jsonb := '[]'::jsonb;
BEGIN
    -- Sécurité : accessible uniquement aux utilisateurs connectés
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise';
    END IF;

    -- 1. Taille totale réelle de la base PostgreSQL (quota "Database size" / 500 Mo)
    SELECT pg_database_size(current_database()) INTO v_db_bytes;

    -- 2. Détail de l'espace occupé par table du schéma public
    SELECT
        COALESCE(SUM(pg_total_relation_size(c.oid)), 0),
        COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'table', c.relname,
                    'bytes', pg_total_relation_size(c.oid),
                    'rows', COALESCE(s.n_live_tup, 0)
                )
                ORDER BY pg_total_relation_size(c.oid) DESC
            ),
            '[]'::jsonb
        )
    INTO v_public_bytes, v_tables
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r';

    -- 3. Stockage fichiers réel (quota "File storage" / 1 Go)
    BEGIN
        SELECT
            COALESCE(SUM(
                CASE
                    WHEN (metadata->>'size') ~ '^[0-9]+$' THEN (metadata->>'size')::bigint
                    ELSE 0
                END
            ), 0),
            COUNT(*)
        INTO v_storage_bytes, v_storage_files
        FROM storage.objects;
    EXCEPTION WHEN OTHERS THEN
        v_storage_bytes := 0;
        v_storage_files := 0;
    END;

    -- 4. Utilisateurs Auth (Total & Actifs sur le mois en cours / 50 000)
    BEGIN
        SELECT
            COUNT(*),
            COUNT(*) FILTER (WHERE last_sign_in_at >= date_trunc('month', now()))
        INTO v_total_users, v_monthly_active_users
        FROM auth.users;
    EXCEPTION WHEN OTHERS THEN
        v_total_users := 0;
        v_monthly_active_users := 0;
    END;

    RETURN jsonb_build_object(
        'db_bytes', v_db_bytes,
        'public_bytes', v_public_bytes,
        'storage_bytes', v_storage_bytes,
        'storage_files', v_storage_files,
        'total_users', v_total_users,
        'monthly_active_users', v_monthly_active_users,
        'tables', v_tables,
        'measured_at', now()
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_supabase_quota_usage() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_supabase_quota_usage() TO authenticated;

-- Recharger immédiatement le cache API PostgREST de Supabase
NOTIFY pgrst, 'reload schema';
