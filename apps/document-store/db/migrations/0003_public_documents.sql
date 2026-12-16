-- Public documents P1 (approved by the owner 2026-12-16, docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md): the owner ticks which
-- documents a plant's public website (bluemins.life for plant 001) may show. Nothing is public until ticked.
--
-- public_listings is APPEND-ONLY: every tick / untick / rename / reorder is a new row and the newest row per document
-- wins, so the history of what was public, and who decided it, is kept. doc_app has no UPDATE or DELETE on it.
-- public_id is the random id used in the public address (never the document's uuid); it stays the same for a document.
create table document_store.public_listings (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  document_id uuid not null,
  public_id   text not null check (public_id ~ '^[A-Za-z0-9_-]{16,32}$'),
  shown       boolean not null,
  public_name text not null check (length(trim(public_name)) between 1 and 80),
  public_line text check (length(public_line) <= 160),
  kind        text not null default 'certificate' check (kind in ('licence', 'report', 'certificate')),
  sort        integer not null default 0 check (sort between 0 and 1000),
  by_user_id  uuid not null,
  by_name     text not null,
  at          timestamptz not null default now(),
  foreign key (tenant_id, document_id) references document_store.documents (tenant_id, id)
);
create index public_listings_latest on document_store.public_listings (tenant_id, document_id, at desc);
create index public_listings_public_id on document_store.public_listings (tenant_id, public_id);

-- How often each public file was opened: one counter per document per India day. No address, device or person kept.
create table document_store.public_views (
  tenant_id   uuid not null,
  document_id uuid not null,
  day         date not null,
  views       integer not null default 1 check (views >= 1),
  primary key (tenant_id, document_id, day),
  foreign key (tenant_id, document_id) references document_store.documents (tenant_id, id)
);

do $$
declare t text;
begin
  foreach t in array array['public_listings', 'public_views'] loop
    execute format('alter table document_store.%I enable row level security', t);
    execute format('alter table document_store.%I force row level security', t);
    execute format(
      'create policy tenant_isolation on document_store.%I
         using (tenant_id = current_setting(''app.tenant_id'')::uuid)
         with check (tenant_id = current_setting(''app.tenant_id'')::uuid)', t);
  end loop;
end $$;

grant select, insert on document_store.public_listings to doc_app;
grant select, insert on document_store.public_views to doc_app;
grant update (views) on document_store.public_views to doc_app;
