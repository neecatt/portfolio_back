-- The reverted July 2026 showcase migration failed partway on some databases
-- and left a "Projects"."slug" column (NOT NULL, DEFAULT 'untitled-project',
-- UNIQUE) that the current schema no longer knows about. Prisma never sets it,
-- so every new project got the same default slug and the second insert failed
-- the unique index. Make the leftover column nullable without a default; NULLs
-- don't collide in a unique index. Nothing is dropped, and databases without
-- the column are not touched.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Projects' AND column_name = 'slug'
  ) THEN
    ALTER TABLE "Projects" ALTER COLUMN "slug" DROP NOT NULL;
    ALTER TABLE "Projects" ALTER COLUMN "slug" DROP DEFAULT;
  END IF;
END $$;
