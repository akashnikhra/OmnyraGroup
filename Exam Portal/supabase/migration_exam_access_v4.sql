-- ============================================================
-- OMNyra Exam Portal — per-student access duration (migration v4)
-- Run AFTER migration_exam_access.sql and _v3.sql in Supabase SQL Editor.
-- Safe to re-run. Run it BEFORE deploying the updated portal pages
-- (they read and write exam_invites.access_expires_at).
--
-- Adds exam_invites.access_expires_at:
--   NULL      = no limit (every existing invite stays NULL — nobody is locked out)
--   timestamp = the student's access ends then (2 or 6 months, set by the admin)
-- An invite is live only when it is not revoked, its code is active and
-- unexpired, AND its access_expires_at is NULL or in the future.
-- A student mid-exam when access ends may still resume and submit that
-- attempt; starting a new attempt is refused (NOT_INVITED).
-- ============================================================

alter table public.exam_invites
  add column if not exists access_expires_at timestamptz;

-- ---- students read only codes behind a LIVE invite ----
drop policy if exists "own codes read" on public.exam_codes;
create policy "own codes read" on public.exam_codes for select
  using (exists (select 1 from public.exam_invites i
                 where i.exam_code = public.exam_codes.code
                   and i.email = (auth.jwt() ->> 'email')::citext
                   and i.status <> 'revoked'
                   and (i.access_expires_at is null or i.access_expires_at > now())));

-- ---- check_invite: anon-safe boolean, now honours access end ----
create or replace function public.check_invite(p_email citext)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.exam_invites i
    join public.exam_codes c on c.code = i.exam_code
    where i.email = p_email
      and i.status <> 'revoked'
      and c.active = true
      and (c.expires_at is null or c.expires_at > now())
      and (i.access_expires_at is null or i.access_expires_at > now())
  );
$$;
grant execute on function public.check_invite(citext) to anon, authenticated;

-- ---- validate_invite: adds ACCESS_EXPIRED ----
create or replace function public.validate_invite(p_email citext, p_code text)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_code public.exam_codes%rowtype;
  v_inv  public.exam_invites%rowtype;
begin
  select * into v_code from public.exam_codes where code = upper(trim(p_code));
  if not found then raise exception 'NOT_INVITED'; end if;
  if v_code.active = false then raise exception 'CODE_INACTIVE'; end if;
  if v_code.expires_at is not null and v_code.expires_at <= now() then
    raise exception 'CODE_EXPIRED';
  end if;
  select * into v_inv from public.exam_invites
   where email = p_email and exam_code = v_code.code;
  if not found then raise exception 'NOT_INVITED'; end if;
  if v_inv.status = 'revoked' then raise exception 'INVITE_REVOKED'; end if;
  if v_inv.access_expires_at is not null and v_inv.access_expires_at <= now() then
    raise exception 'ACCESS_EXPIRED';
  end if;
  return v_code.exam_id;
end $$;
grant execute on function public.validate_invite(citext, text) to anon, authenticated;

-- ---- start_attempt: resume first, then the live-invite guard ----
create or replace function public.start_attempt(p_exam_id text)
returns public.attempts
language plpgsql security definer set search_path = public as $$
declare
  v_exam   public.exams%rowtype;
  v_active public.attempts%rowtype;
  v_new    public.attempts%rowtype;
  v_email  citext;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select * into v_exam from public.exams where id = p_exam_id;
  if not found then raise exception 'EXAM_NOT_FOUND'; end if;
  if v_exam.status <> 'published' then raise exception 'EXAM_NOT_PUBLISHED'; end if;

  -- Resume existing active attempt (concurrent guard). Runs before the
  -- invite guard so a student whose access ends mid-exam can finish it.
  select * into v_active from public.attempts
   where student_id = auth.uid() and exam_id = p_exam_id
     and status in ('created','in-progress','autosaved')
   order by updated_at desc limit 1;
  if found then
    update public.attempts set status = 'in-progress', updated_at = now()
     where id = v_active.id;
    select * into v_new from public.attempts where id = v_active.id;
    return v_new;
  end if;

  -- Invite-only guard for NEW attempts: admins bypass; students need a live invite.
  if not public.is_admin() then
    v_email := (auth.jwt() ->> 'email')::citext;
    if not exists (
      select 1 from public.exam_invites i
      join public.exam_codes c on c.code = i.exam_code
      where i.email = v_email and i.exam_id = p_exam_id
        and i.status <> 'revoked'
        and c.active = true
        and (c.expires_at is null or c.expires_at > now())
        and (i.access_expires_at is null or i.access_expires_at > now())
    ) then
      raise exception 'NOT_INVITED';
    end if;
  end if;

  -- Fresh attempt: shuffled order + expiry baked server-side
  insert into public.attempts (student_id, exam_id, status, question_order, expires_at)
  select auth.uid(), p_exam_id, 'in-progress',
         coalesce(array_agg(q.id order by random()), '{}'),
         now() + (v_exam.duration_minutes || ' minutes')::interval + interval '15 minutes'
  from public.questions q where q.exam_id = p_exam_id
  returning * into v_new;

  if coalesce(array_length(v_new.question_order,1),0) = 0 then
    raise exception 'EXAM_HAS_NO_QUESTIONS';
  end if;
  return v_new;
exception when unique_violation then
  -- Lost a race with another tab: return the winner.
  select * into v_new from public.attempts
   where student_id = auth.uid() and exam_id = p_exam_id
     and status in ('created','in-progress','autosaved')
   order by updated_at desc limit 1;
  return v_new;
end $$;
