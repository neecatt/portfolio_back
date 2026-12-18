-- Local-only demo content for trying the site and admin panel.
-- Safe to run more than once: rows are guarded by title, tech names by their
-- unique index and project/tech links by their primary key.
-- Thumbnails are external placeholder images (picsum.photos).

-- Projects
INSERT INTO "Projects" (title, description, "githubLink", "websiteLink", category, thumbnail, featured, "sortOrder")
SELECT v.title, v.description, v.github, v.website, v.category, v.thumbnail, v.featured, v.sort_order
FROM (VALUES
  ('Demo · Speech Studio', 'Fine-tuned speech-to-text models with a small web studio for recording, transcribing and comparing model outputs.', 'https://github.com/example/speech-studio', NULL, 'AI', 'https://picsum.photos/seed/speech-studio/1200/750', true, 1),
  ('Demo · Tenant Cloud', 'Multi-tenant SaaS backend built around CQRS, with per-tenant data isolation and an event-sourced audit trail.', 'https://github.com/example/tenant-cloud', 'https://example.com', 'Full-Stack', 'https://picsum.photos/seed/tenant-cloud/1200/750', true, 2),
  ('Demo · Case Assistant', 'Retrieval-augmented chatbot that answers questions over a large document archive and cites its sources.', NULL, NULL, 'AI', NULL, true, 3),
  ('Demo · Learning CRM', 'CRM and learning management system designed from the database schema up, with role-based dashboards.', 'https://github.com/example/learning-crm', NULL, 'Full-Stack', 'https://picsum.photos/seed/learning-crm/1200/750', false, 4),
  ('Demo · Recommender', 'Content-based recommendation engine with an offline evaluation harness and a small serving API.', 'https://github.com/example/recommender', NULL, 'AI', NULL, false, 5),
  ('Demo · Portfolio', 'This site: React, Three.js and a NestJS API, with an admin panel for content.', 'https://github.com/example/portfolio', 'https://example.com', 'Full-Stack', NULL, false, 6)
) AS v(title, description, github, website, category, thumbnail, featured, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM "Projects" p WHERE p.title = v.title);

-- Tech names
INSERT INTO "TechStack" (name)
VALUES ('Python'), ('PyTorch'), ('Hugging Face'), ('React'), ('TypeScript'),
       ('NestJS'), ('PostgreSQL'), ('Docker'), ('Kafka'), ('LangChain'),
       ('FastAPI'), ('Redis'), ('Scikit-learn'), ('Three.js'), ('Prisma')
ON CONFLICT (name) DO NOTHING;

-- Project ↔ tech links
INSERT INTO "_ProjectsToTechStack" ("A", "B")
SELECT p.id, t.id
FROM (VALUES
  ('Demo · Speech Studio', 'Python'), ('Demo · Speech Studio', 'PyTorch'),
  ('Demo · Speech Studio', 'Hugging Face'), ('Demo · Speech Studio', 'React'),
  ('Demo · Tenant Cloud', 'TypeScript'), ('Demo · Tenant Cloud', 'NestJS'),
  ('Demo · Tenant Cloud', 'PostgreSQL'), ('Demo · Tenant Cloud', 'Kafka'),
  ('Demo · Tenant Cloud', 'Docker'),
  ('Demo · Case Assistant', 'Python'), ('Demo · Case Assistant', 'LangChain'),
  ('Demo · Case Assistant', 'FastAPI'),
  ('Demo · Learning CRM', 'TypeScript'), ('Demo · Learning CRM', 'React'),
  ('Demo · Learning CRM', 'PostgreSQL'), ('Demo · Learning CRM', 'Redis'),
  ('Demo · Recommender', 'Python'), ('Demo · Recommender', 'Scikit-learn'),
  ('Demo · Recommender', 'FastAPI'),
  ('Demo · Portfolio', 'React'), ('Demo · Portfolio', 'Three.js'),
  ('Demo · Portfolio', 'NestJS'), ('Demo · Portfolio', 'Prisma')
) AS v(project_title, tech_name)
JOIN "Projects" p ON p.title = v.project_title
JOIN "TechStack" t ON t.name = v.tech_name
ON CONFLICT DO NOTHING;

-- Experience
INSERT INTO "Experience" ("jobTitle", "companyName", date, description, latest, "sortOrder")
SELECT v.job_title, v.company, v.date, v.description, v.latest, v.sort_order
FROM (VALUES
  ('Demo · ML Engineer', 'Example Labs', '2024 — Present', ARRAY['Fine-tuned speech-to-text transformer models.', 'Cut model inference latency with batching and quantization.'], true, 1),
  ('Demo · Software Engineer', 'Example Cloud', '2022 — 2024', ARRAY['Implemented CQRS for a multi-tenant SaaS product.', 'Owned CI/CD pipelines for an AI product backend.'], false, 2),
  ('Demo · Full-Stack Developer', 'Example Studio', '2021 — 2022', ARRAY['Designed the database schema for a CRM and LMS from scratch.'], false, 3),
  ('Demo · Junior Developer', 'Example Works', '2020 — 2021', ARRAY['Built internal tools with React and Node.js.'], false, 4)
) AS v(job_title, company, date, description, latest, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM "Experience" e WHERE e."jobTitle" = v.job_title);

-- Education
INSERT INTO "Education" (title, description, "dateStarted", "dateEnded", school, location, current)
SELECT v.title, v.description, v.date_started::timestamp, v.date_ended::timestamp, v.school, v.location, v.current
FROM (VALUES
  ('Demo · M.Sc. Artificial Intelligence', E'Focus on speech and language models.\nThesis on efficient transformer inference.', '2024-10-01', NULL, 'Example Technical University', 'Example City', true),
  ('Demo · B.Sc. Computer Science', E'Distributed systems, databases and machine learning.\nGraduated with a project on recommender systems.', '2019-09-01', '2023-07-31', 'Example University', 'Example Town', false)
) AS v(title, description, date_started, date_ended, school, location, current)
WHERE NOT EXISTS (SELECT 1 FROM "Education" e WHERE e.title = v.title);
