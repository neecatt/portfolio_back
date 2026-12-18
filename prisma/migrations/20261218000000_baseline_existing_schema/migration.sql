-- Catch the migration history up with the schema that earlier `prisma db push`
-- runs created. Every statement is idempotent: on a database that already has
-- these objects (production) this migration changes nothing; on a fresh
-- database it builds the current schema on top of the 2023 migrations.
-- Nothing is dropped. The legacy "File" table and "Experience"."header"
-- column are left in place.

-- Experience: legacy columns from the 2023 migrations
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Experience' AND column_name = 'header'
  ) THEN
    ALTER TABLE "Experience" ALTER COLUMN "header" DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Experience' AND column_name = 'description'
      AND data_type = 'text'
  ) THEN
    ALTER TABLE "Experience" ALTER COLUMN "description" DROP NOT NULL;
    ALTER TABLE "Experience" ALTER COLUMN "description" TYPE TEXT[]
      USING CASE WHEN "description" IS NULL THEN NULL ELSE ARRAY["description"] END;
  END IF;
END $$;

-- Experience: current columns
ALTER TABLE "Experience"
  ADD COLUMN IF NOT EXISTS "companyName" TEXT NOT NULL,
  ADD COLUMN IF NOT EXISTS "date" TEXT NOT NULL,
  ADD COLUMN IF NOT EXISTS "jobTitle" TEXT NOT NULL,
  ADD COLUMN IF NOT EXISTS "latest" BOOLEAN NOT NULL,
  ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "description" TEXT[];

-- CreateTable
CREATE TABLE IF NOT EXISTS "Education" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "dateStarted" TIMESTAMP(3) NOT NULL,
    "dateEnded" TIMESTAMP(3) NOT NULL,
    "school" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "current" BOOLEAN NOT NULL,

    CONSTRAINT "Education_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Projects" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "githubLink" TEXT,
    "websiteLink" TEXT,
    "category" TEXT NOT NULL DEFAULT 'AI',

    CONSTRAINT "Projects_pkey" PRIMARY KEY ("id")
);

-- Projects.category came later than the table on some databases
ALTER TABLE "Projects" ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'AI';

-- CreateTable
CREATE TABLE IF NOT EXISTS "TechStack" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "TechStack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Resume" (
    "id" SERIAL NOT NULL,
    "link" TEXT NOT NULL,

    CONSTRAINT "Resume_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "_ProjectsToTechStack" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_ProjectsToTechStack_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "TechStack_name_key" ON "TechStack"("name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "_ProjectsToTechStack_B_index" ON "_ProjectsToTechStack"("B");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = '_ProjectsToTechStack_A_fkey'
  ) THEN
    ALTER TABLE "_ProjectsToTechStack" ADD CONSTRAINT "_ProjectsToTechStack_A_fkey"
      FOREIGN KEY ("A") REFERENCES "Projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = '_ProjectsToTechStack_B_fkey'
  ) THEN
    ALTER TABLE "_ProjectsToTechStack" ADD CONSTRAINT "_ProjectsToTechStack_B_fkey"
      FOREIGN KEY ("B") REFERENCES "TechStack"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
