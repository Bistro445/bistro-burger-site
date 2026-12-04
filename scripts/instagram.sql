-- Connexion du compte Instagram (publication automatique des stories, rubrique « Plat du jour express »).
-- À exécuter UNE SEULE FOIS : Supabase > projet "bistro-burger" > SQL Editor > New query > coller > Run.
-- Une seule ligne (id = 1) : la clé d'accès donnée par Meta, renouvelée par le serveur tous les 7 jours.
-- Table fermée au public (aucune politique) : seul le serveur du site (clé de service) la lit. Ne jamais
-- ranger cette clé dans site_content (recopié dans un fichier public).

create table if not exists public.instagram_connexion (
  id integer primary key default 1 check (id = 1),
  token text not null,
  ig_user_id text not null,
  username text,
  refreshed_at timestamptz,
  expires_at timestamptz,
  updated_by text,
  updated_at timestamptz not null default now()
);

alter table public.instagram_connexion enable row level security;

-- Indispensable sur ce projet : sans ces droits, même le serveur ne peut pas lire la table.
revoke all on public.instagram_connexion from anon, authenticated;
grant select, insert, update, delete on public.instagram_connexion to service_role;
notify pgrst, 'reload schema';
