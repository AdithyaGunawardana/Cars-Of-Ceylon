-- Backs GET /api/users (src/lib/user-search.ts): ILIKE '%term%' over "User"."name".
-- pg_trgm already exists from search_gin_indexes; repeating it is harmless.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "User_name_trgm_idx" ON "User" USING GIN ("name" gin_trgm_ops);
