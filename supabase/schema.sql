create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  rating int not null check (rating between 1 and 5),
  message text not null check (char_length(message) between 3 and 1200),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  moderation_token text not null unique,
  created_at timestamptz not null default now()
);


alter table public.reviews enable row level security;


-- No public table policies: all reads/writes go through the Edge Function using the service role key.
