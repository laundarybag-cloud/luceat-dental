-- =====================================================================
-- 009 — The first person who can get in
--
-- A login and a staff row are two different things, and 002 is built on
-- that distinction: every policy asks current_staff(), which looks up the
-- staff row behind auth.uid(). A login with no staff row sees nothing,
-- which is the correct answer for a stranger who has signed up.
--
-- So the account alone is not access. This is the row that makes it one.
--
-- The uuid below is the account created in the Supabase dashboard. It is
-- not a secret: it identifies a row, it authenticates nothing. The
-- password is not here and is not known to this repository.
--
-- Written to run once and do nothing afterwards, so it is safe to replay
-- with the rest of the migrations.
-- =====================================================================

INSERT INTO staff (auth_user_id, full_name, role, status, branch_id)
VALUES (
  '6d5e75ae-0952-44ef-8d83-e56e902294bb',
  'د. مريم النفيلي',
  'owner',
  'active',
  '00000000-0000-4000-8000-000000000001'
)
ON CONFLICT (auth_user_id) DO NOTHING;

DO $$
DECLARE owners int;
BEGIN
  SELECT count(*) INTO owners
    FROM staff
   WHERE role = 'owner' AND status = 'active' AND archived_at IS NULL
     AND auth_user_id IS NOT NULL;
  IF owners = 0 THEN
    RAISE EXCEPTION 'no active owner is attached to a login; nobody can get in';
  END IF;
  RAISE NOTICE 'active owners with a login: %', owners;
END $$;
