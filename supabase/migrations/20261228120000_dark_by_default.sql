-- New accounts start in the dark theme. Existing choices stay as they are.
alter table public.user_settings alter column theme set default 'dark';
