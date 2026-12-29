-- People tagged in a post. Whoever is tagged can take the tag away.
create table post_tags (
  post_id text not null references posts (id) on delete cascade,
  member_id text not null references members (id) on delete cascade,
  primary key (post_id, member_id)
);
create index post_tags_member on post_tags (member_id);
