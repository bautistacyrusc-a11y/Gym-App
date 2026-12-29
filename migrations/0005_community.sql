-- Small vibrations on taps, the music link for workouts and messages about one's own posts.
alter table user_settings add column haptics integer not null default 1 check (haptics in (0, 1));
-- A link to Spotify that opens next to a workout.
alter table user_settings add column music_url text check (length(music_url) <= 300);
-- Tells people when someone reacts to or comments on their post.
alter table user_settings add column community_notify integer not null default 1 check (community_notify in (0, 1));

-- Devices that receive messages while the app is closed. The address and keys come from the browser.
create table push_devices (
  endpoint text primary key check (length(endpoint) <= 1000),
  user_id text not null references users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at text not null
);
create index push_devices_user on push_devices (user_id);

-- The name someone chose for the community. The id is what others see, never the account.
create table members (
  id text primary key,
  user_id text not null unique references users (id) on delete cascade,
  name text not null collate nocase unique check (length(name) between 2 and 24),
  moderator integer not null default 0 check (moderator in (0, 1)),
  created_at text not null
);

create table posts (
  id text primary key,
  member_id text not null references members (id) on delete cascade,
  caption text not null default '' check (length(caption) <= 500),
  workout text check (length(workout) <= 2000),
  created_at text not null
);
create index posts_time on posts (created_at desc, id desc);
create index posts_member on posts (member_id, created_at);

-- The files are kept outside the database. A row without a post is an upload that was never posted.
create table post_media (
  id text primary key,
  member_id text not null references members (id) on delete cascade,
  post_id text references posts (id) on delete cascade,
  position integer not null default 0,
  type text not null,
  bytes integer not null,
  created_at text not null
);
create index post_media_post on post_media (post_id, position);
create index post_media_member on post_media (member_id, created_at);

create table reactions (
  post_id text not null references posts (id) on delete cascade,
  member_id text not null references members (id) on delete cascade,
  kind text not null check (kind in ('strong', 'fire', 'love', 'clap', 'wow', 'laugh')),
  created_at text not null,
  primary key (post_id, member_id)
);
create index reactions_member on reactions (member_id);

create table comments (
  id text primary key,
  post_id text not null references posts (id) on delete cascade,
  member_id text not null references members (id) on delete cascade,
  text text not null check (length(text) between 1 and 300),
  created_at text not null
);
create index comments_post on comments (post_id, created_at);
create index comments_member on comments (member_id, created_at);

-- Something reported by three people is hidden from everybody, and at once from whoever reported it.
create table community_reports (
  target_id text not null,
  member_id text not null references members (id) on delete cascade,
  created_at text not null,
  primary key (target_id, member_id)
);
create index community_reports_member on community_reports (member_id);

create table blocks (
  member_id text not null references members (id) on delete cascade,
  blocked_id text not null references members (id) on delete cascade,
  primary key (member_id, blocked_id)
);
create index blocks_blocked on blocks (blocked_id);
