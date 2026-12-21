-- SEO automatique : historique des contrôles (ajouté le 21/12/2026).
-- À exécuter UNE SEULE FOIS : Supabase > projet "bistro-burger" > SQL Editor > New query > coller > Run.
-- La table est fermée au public (aucune politique) : seul le serveur du site (clé de service) y accède,
-- et les résultats ne s'affichent que dans l'espace admin (rubrique « SEO automatique »).
-- Tant que ce script n'est pas exécuté, le contrôle fonctionne quand même, mais l'historique est perdu à chaque
-- redémarrage du serveur.

create table if not exists public.seo_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null default 'technique',      -- 'technique' aujourd'hui ; 'google', 'ia', 'article' plus tard
  status text not null default 'ok',            -- ok / warn / error
  score integer,                                 -- 0 à 100 (contrôle technique)
  summary text,
  details jsonb not null default '{}'::jsonb
);

alter table public.seo_runs enable row level security;

-- Piège de ce projet : une table créée par SQL n'a aucun droit, même pour la clé de service.
grant select, insert, update, delete on public.seo_runs to service_role;
grant usage, select on sequence public.seo_runs_id_seq to service_role;

create index if not exists seo_runs_kind_created_idx on public.seo_runs (kind, created_at desc);
