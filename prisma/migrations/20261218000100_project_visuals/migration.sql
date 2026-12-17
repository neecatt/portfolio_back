-- Thumbnail, featured flag and manual order for projects.
-- IF NOT EXISTS keeps this safe on databases where the reverted July 2026
-- showcase migration already added columns with the same names and types.
ALTER TABLE "Projects"
  ADD COLUMN IF NOT EXISTS "thumbnail" TEXT,
  ADD COLUMN IF NOT EXISTS "featured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;
