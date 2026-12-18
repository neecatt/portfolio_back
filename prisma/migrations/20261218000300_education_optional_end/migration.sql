-- Ongoing studies have no end date yet. Relaxing NOT NULL is safe to re-run.
ALTER TABLE "Education" ALTER COLUMN "dateEnded" DROP NOT NULL;
