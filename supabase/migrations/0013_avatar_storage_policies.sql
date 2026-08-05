-- RLS for the "avatars" Storage bucket (created by
-- scripts/ensure-avatars-bucket.mjs — run that once before this matters).
-- storage.objects has RLS enabled by default with no policies, so uploads
-- are denied until policies exist. Additive/idempotent: drops and
-- recreates only these two named policies, nothing else on storage.objects.
do $$
begin
  if not exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    raise notice 'storage.objects does not exist yet — skipping avatar storage policies.';
    return;
  end if;

  execute 'drop policy if exists "avatars public read" on storage.objects';
  execute $policy$
    create policy "avatars public read" on storage.objects
      for select
      using (bucket_id = 'avatars')
  $policy$;

  -- A user may only write to their own folder within the bucket
  -- (avatars/<their auth uid>/...), enforced by matching the path's first
  -- segment against auth.uid() rather than trusting the filename.
  execute 'drop policy if exists "avatars own folder write" on storage.objects';
  execute $policy$
    create policy "avatars own folder write" on storage.objects
      for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  $policy$;

  execute 'drop policy if exists "avatars own folder update" on storage.objects';
  execute $policy$
    create policy "avatars own folder update" on storage.objects
      for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  $policy$;
end $$;
