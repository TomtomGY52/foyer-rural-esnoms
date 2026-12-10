-- ============================================================================
-- Migration Supabase : Planning de réservation de la Salle des Fêtes
-- À exécuter dans Supabase Dashboard -> SQL Editor
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.salle_reservations (
    id text PRIMARY KEY,
    date_debut date NOT NULL,
    date_fin date NOT NULL,
    titre text NOT NULL,
    locataire text,
    telephone text,
    email text,
    type_reservation text DEFAULT 'Particulier',
    statut text DEFAULT 'Confirmée',
    couleur text DEFAULT '#4f46e5',
    heure_debut text,
    heure_fin text,
    tarif numeric DEFAULT 0,
    chauffage numeric DEFAULT 0,
    caution numeric DEFAULT 0,
    commentaire text,
    transaction_id text,
    moyen_payement text DEFAULT 'Virement',
    paye boolean DEFAULT false,
    num_cheque text,
    cheque_encaisse boolean DEFAULT false,
    moyen_payement_info text,
    created_at timestamptz DEFAULT now()
);

ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS transaction_id text;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS moyen_payement text DEFAULT 'Virement';
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS paye boolean DEFAULT false;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS num_cheque text;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS cheque_encaisse boolean DEFAULT false;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS moyen_payement_info text;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS chauffage numeric DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_salle_reservations_dates
    ON public.salle_reservations (date_debut, date_fin);

ALTER TABLE public.salle_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can read salle_reservations"
    ON public.salle_reservations
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can insert salle_reservations"
    ON public.salle_reservations
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can update salle_reservations"
    ON public.salle_reservations
    FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can delete salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can delete salle_reservations"
    ON public.salle_reservations
    FOR DELETE
    TO authenticated
    USING (true);

-- Activer la synchronisation temps réel Supabase Realtime
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'salle_reservations'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.salle_reservations;
    END IF;
END $$;
