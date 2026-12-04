-- Admin-only archived consultation chats, batched once per visit.
--
-- Lifecycle:
--   1. When a prescription is sent, the visit chat is snapshotted into a batch.
--   2. When the appointment is completed, the batch is refreshed, finalized,
--      and the live appointment_messages rows for that visit are purged.
--   3. Patient/doctor APIs refuse archived visits. Only /admin can read them.
--
-- Apply ONCE against the shared patient/doctor database:
--   psql "$DATABASE_URL" -f migrations/20261130_chat_history_archives.sql
--
-- This migration is idempotent. It also backfills existing completed visits and
-- sent prescriptions, then purges live messages for already-completed visits.

BEGIN;

-- ---------------------------------------------------------------------------
-- Stable conversation identity for a patient + doctor pair
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.patient_doctor_chats (
    chat_id uuid DEFAULT gen_random_uuid() NOT NULL,
    pid uuid NOT NULL,
    did uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT patient_doctor_chats_pkey PRIMARY KEY (chat_id),
    CONSTRAINT patient_doctor_chats_pair_uniq UNIQUE (pid, did)
);

CREATE INDEX IF NOT EXISTS patient_doctor_chats_pid_idx
    ON public.patient_doctor_chats (pid);

CREATE INDEX IF NOT EXISTS patient_doctor_chats_did_idx
    ON public.patient_doctor_chats (did);

-- ---------------------------------------------------------------------------
-- One immutable archive batch per visit
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.chat_history_archives (
    batch_id uuid DEFAULT gen_random_uuid() NOT NULL,
    chat_id uuid NOT NULL REFERENCES public.patient_doctor_chats(chat_id) ON DELETE RESTRICT,
    batch_number integer NOT NULL,
    archive_key text NOT NULL,
    aid uuid,
    pid uuid NOT NULL,
    did uuid NOT NULL,
    patient_name text,
    doctor_name text,
    transcript jsonb DEFAULT '[]'::jsonb NOT NULL,
    prescriptions jsonb DEFAULT '[]'::jsonb NOT NULL,
    message_count integer DEFAULT 0 NOT NULL,
    first_message_at timestamp with time zone,
    last_message_at timestamp with time zone,
    first_archived_at timestamp with time zone DEFAULT now() NOT NULL,
    finalized_at timestamp with time zone,
    purged_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chat_history_archives_pkey PRIMARY KEY (batch_id),
    CONSTRAINT chat_history_archives_key_uniq UNIQUE (archive_key),
    CONSTRAINT chat_history_archives_chat_batch_uniq UNIQUE (chat_id, batch_number)
);

CREATE INDEX IF NOT EXISTS chat_history_archives_chat_idx
    ON public.chat_history_archives (chat_id, batch_number DESC);

CREATE INDEX IF NOT EXISTS chat_history_archives_pair_idx
    ON public.chat_history_archives (pid, did, batch_number DESC);

CREATE INDEX IF NOT EXISTS chat_history_archives_aid_idx
    ON public.chat_history_archives (aid);

CREATE INDEX IF NOT EXISTS chat_history_archives_finalized_idx
    ON public.chat_history_archives (finalized_at DESC NULLS LAST);

-- These tables are read by the Next.js admin API through the database owner.
-- Block Supabase/PostgREST anon and authenticated roles even if project-wide
-- default grants are present.
ALTER TABLE public.patient_doctor_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_history_archives ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE public.patient_doctor_chats FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE public.chat_history_archives FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE public.patient_doctor_chats FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE public.chat_history_archives FROM authenticated';
    END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- Archive helper
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.archive_chat_batch(
    p_pid uuid,
    p_did uuid,
    p_aid uuid DEFAULT NULL,
    p_prescription_id uuid DEFAULT NULL,
    p_finalize boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_chat_id uuid;
    v_archive_key text;
    v_batch_id uuid;
    v_batch_number integer;
    v_patient_name text;
    v_doctor_name text;
    v_transcript jsonb;
    v_prescriptions jsonb;
    v_message_count integer;
    v_first_message_at timestamp with time zone;
    v_last_message_at timestamp with time zone;
    v_now timestamp with time zone := now();
BEGIN
    IF p_pid IS NULL OR p_did IS NULL THEN
        RETURN NULL;
    END IF;

    -- One stable chat id per patient/doctor relationship.
    INSERT INTO public.patient_doctor_chats (pid, did)
    VALUES (p_pid, p_did)
    ON CONFLICT (pid, did) DO UPDATE SET updated_at = now()
    RETURNING chat_id INTO v_chat_id;

    IF p_aid IS NOT NULL THEN
        v_archive_key := 'aid:' || p_aid::text;
    ELSIF p_prescription_id IS NOT NULL THEN
        v_archive_key := 'rx:' || p_prescription_id::text;
    ELSE
        v_archive_key := 'pair:' || p_pid::text || ':' || p_did::text;
    END IF;

    SELECT pu.name, du.name
      INTO v_patient_name, v_doctor_name
      FROM public.patients p
      JOIN public.users pu ON pu.uid = p.uid
      JOIN public.doctors d ON d.did = p_did
      JOIN public.users du ON du.uid = d.uid
     WHERE p.pid = p_pid
     LIMIT 1;

    IF p_aid IS NOT NULL THEN
        SELECT
            COALESCE(jsonb_agg(
                jsonb_build_object(
                    'message_id', m.message_id,
                    'appointment_id', m.aid,
                    'sender_uid', m.sender_uid,
                    'sender_role', m.sender_role,
                    'sender_name', u.name,
                    'content', m.content,
                    'media_url', m.media_url,
                    'created_at', m.created_at,
                    'read_at', m.read_at,
                    'appointment_date', a.scheduled_date,
                    'appointment_time', a.scheduled_time,
                    'appointment_status', a.status
                ) ORDER BY m.created_at ASC, m.message_id ASC
            ), '[]'::jsonb),
            COUNT(m.message_id)::integer,
            MIN(m.created_at),
            MAX(m.created_at)
          INTO v_transcript, v_message_count, v_first_message_at, v_last_message_at
          FROM public.appointment_messages m
          JOIN public.appointments a ON a.aid = m.aid
          LEFT JOIN public.users u ON u.uid = m.sender_uid
         WHERE m.aid = p_aid;

        SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY COALESCE(p.sent_at, p.created_at) ASC), '[]'::jsonb)
          INTO v_prescriptions
          FROM public.prescriptions p
         WHERE p.aid = p_aid
           AND p.sent_to_patient = true;
    ELSE
        -- Fallback for prescriptions that are not linked to an appointment.
        SELECT
            COALESCE(jsonb_agg(
                jsonb_build_object(
                    'message_id', m.message_id,
                    'appointment_id', m.aid,
                    'sender_uid', m.sender_uid,
                    'sender_role', m.sender_role,
                    'sender_name', u.name,
                    'content', m.content,
                    'media_url', m.media_url,
                    'created_at', m.created_at,
                    'read_at', m.read_at,
                    'appointment_date', a.scheduled_date,
                    'appointment_time', a.scheduled_time,
                    'appointment_status', a.status
                ) ORDER BY m.created_at ASC, m.message_id ASC
            ), '[]'::jsonb),
            COUNT(m.message_id)::integer,
            MIN(m.created_at),
            MAX(m.created_at)
          INTO v_transcript, v_message_count, v_first_message_at, v_last_message_at
          FROM public.appointment_messages m
          JOIN public.appointments a ON a.aid = m.aid
          LEFT JOIN public.users u ON u.uid = m.sender_uid
         WHERE a.pid = p_pid
           AND a.did = p_did;

        IF p_prescription_id IS NOT NULL THEN
            SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY COALESCE(p.sent_at, p.created_at) ASC), '[]'::jsonb)
              INTO v_prescriptions
              FROM public.prescriptions p
             WHERE p.prescription_id = p_prescription_id;
        ELSE
            v_prescriptions := '[]'::jsonb;
        END IF;
    END IF;

    -- Serialize batch numbering per chat. Archive rows stay append-only; this
    -- only protects the readable batch_number allocation.
    PERFORM pg_advisory_xact_lock(hashtext(v_chat_id::text)::bigint);

    SELECT COALESCE(MAX(batch_number), 0) + 1
      INTO v_batch_number
      FROM public.chat_history_archives
     WHERE chat_id = v_chat_id;

    INSERT INTO public.chat_history_archives (
        chat_id,
        batch_number,
        archive_key,
        aid,
        pid,
        did,
        patient_name,
        doctor_name,
        transcript,
        prescriptions,
        message_count,
        first_message_at,
        last_message_at,
        finalized_at
    ) VALUES (
        v_chat_id,
        v_batch_number,
        v_archive_key,
        p_aid,
        p_pid,
        p_did,
        v_patient_name,
        v_doctor_name,
        COALESCE(v_transcript, '[]'::jsonb),
        COALESCE(v_prescriptions, '[]'::jsonb),
        COALESCE(v_message_count, 0),
        v_first_message_at,
        v_last_message_at,
        CASE WHEN p_finalize THEN v_now ELSE NULL END
    )
    ON CONFLICT (archive_key) DO UPDATE SET
        patient_name = COALESCE(EXCLUDED.patient_name, public.chat_history_archives.patient_name),
        doctor_name = COALESCE(EXCLUDED.doctor_name, public.chat_history_archives.doctor_name),
        -- Never replace a captured transcript with an empty one after purge.
        transcript = CASE
            WHEN EXCLUDED.message_count >= public.chat_history_archives.message_count
                THEN EXCLUDED.transcript
            ELSE public.chat_history_archives.transcript
        END,
        message_count = GREATEST(
            EXCLUDED.message_count,
            public.chat_history_archives.message_count
        ),
        first_message_at = COALESCE(
            public.chat_history_archives.first_message_at,
            EXCLUDED.first_message_at
        ),
        last_message_at = GREATEST(
            public.chat_history_archives.last_message_at,
            EXCLUDED.last_message_at
        ),
        prescriptions = EXCLUDED.prescriptions,
        finalized_at = COALESCE(
            public.chat_history_archives.finalized_at,
            EXCLUDED.finalized_at
        ),
        updated_at = v_now
    RETURNING batch_id INTO v_batch_id;

    RETURN v_batch_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Purge the disposable live chat after the final archive is written
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.purge_appointment_chat(p_aid uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_aid IS NULL THEN
        RETURN;
    END IF;

    DELETE FROM public.appointment_messages WHERE aid = p_aid;

    UPDATE public.chat_history_archives
       SET purged_at = COALESCE(purged_at, now()),
           updated_at = now()
     WHERE aid = p_aid;
END;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.archive_chat_on_prescription_sent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_completed boolean := false;
BEGIN
    IF NEW.sent_to_patient IS DISTINCT FROM true THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.aid IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1 FROM public.appointments
                 WHERE aid = NEW.aid AND status = 'completed'
            ) INTO v_completed;
        END IF;

        PERFORM public.archive_chat_batch(
            NEW.pid,
            NEW.did,
            NEW.aid,
            NEW.prescription_id,
            v_completed
        );

        IF v_completed AND NEW.aid IS NOT NULL THEN
            PERFORM public.purge_appointment_chat(NEW.aid);
        END IF;

        RETURN NEW;
    END IF;

    -- Refresh an already-sent prescription when its clinical content changes.
    IF OLD.sent_to_patient IS DISTINCT FROM true
       OR OLD.diagnosis IS DISTINCT FROM NEW.diagnosis
       OR OLD.symptoms IS DISTINCT FROM NEW.symptoms
       OR OLD.medicines IS DISTINCT FROM NEW.medicines
       OR OLD.instructions IS DISTINCT FROM NEW.instructions
       OR OLD.diet_advice IS DISTINCT FROM NEW.diet_advice
       OR OLD.follow_up_date IS DISTINCT FROM NEW.follow_up_date
       OR OLD.follow_up_notes IS DISTINCT FROM NEW.follow_up_notes
    THEN
        IF NEW.aid IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1 FROM public.appointments
                 WHERE aid = NEW.aid AND status = 'completed'
            ) INTO v_completed;
        END IF;

        PERFORM public.archive_chat_batch(
            NEW.pid,
            NEW.did,
            NEW.aid,
            NEW.prescription_id,
            v_completed
        );

        IF v_completed AND NEW.aid IS NOT NULL THEN
            PERFORM public.purge_appointment_chat(NEW.aid);
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_archive_chat_on_prescription_sent ON public.prescriptions;
CREATE TRIGGER trg_archive_chat_on_prescription_sent
    AFTER INSERT OR UPDATE OF
        sent_to_patient,
        sent_at,
        diagnosis,
        symptoms,
        medicines,
        instructions,
        diet_advice,
        follow_up_date,
        follow_up_notes
    ON public.prescriptions
    FOR EACH ROW
    EXECUTE FUNCTION public.archive_chat_on_prescription_sent();

CREATE OR REPLACE FUNCTION public.archive_chat_on_appointment_completed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
        PERFORM public.archive_chat_batch(
            NEW.pid,
            NEW.did,
            NEW.aid,
            NULL,
            true
        );
        PERFORM public.purge_appointment_chat(NEW.aid);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_archive_chat_on_appointment_completed ON public.appointments;
CREATE TRIGGER trg_archive_chat_on_appointment_completed
    AFTER UPDATE OF status ON public.appointments
    FOR EACH ROW
    WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed')
    EXECUTE FUNCTION public.archive_chat_on_appointment_completed();

-- ---------------------------------------------------------------------------
-- Backfill existing history
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    r record;
    v_completed boolean;
BEGIN
    -- Prescriptions first so completed-visit batches include the prescription.
    FOR r IN
        SELECT prescription_id, pid, did, aid
          FROM public.prescriptions
         WHERE sent_to_patient = true
    LOOP
        v_completed := false;
        IF r.aid IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1 FROM public.appointments
                 WHERE aid = r.aid AND status = 'completed'
            ) INTO v_completed;
        END IF;

        PERFORM public.archive_chat_batch(
            r.pid,
            r.did,
            r.aid,
            r.prescription_id,
            v_completed
        );
    END LOOP;

    -- Then finalize completed visits and purge their live chat.
    FOR r IN
        SELECT aid, pid, did
          FROM public.appointments
         WHERE status = 'completed'
    LOOP
        PERFORM public.archive_chat_batch(r.pid, r.did, r.aid, NULL, true);
        PERFORM public.purge_appointment_chat(r.aid);
    END LOOP;
END;
$$;

COMMIT;
