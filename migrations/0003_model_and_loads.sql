-- Which person shows the exercises. Empty until it is chosen.
alter table user_settings add column coach text
  check (coach is null or coach in ('man', 'woman'));
-- The weight a plan starts with, and when it was set. Results logged after that moment take over.
alter table routine_exercises add column load_kg real
  check (load_kg is null or (load_kg >= 0 and load_kg <= 5000));
-- An ISO time.
alter table routine_exercises add column load_set_at text;
