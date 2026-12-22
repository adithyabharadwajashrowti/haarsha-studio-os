-- Tightens function permissions flagged by Supabase's security advisor. Run after 0003.
-- Trigger functions still fire normally; they just can't be called directly through the API.
revoke execute on function public.enquiry_to_studio() from public, anon, authenticated;
revoke execute on function public.records_audit() from public, anon, authenticated;
revoke execute on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;
alter function public.can_read(text) set search_path = public;
alter function public.can_write(text) set search_path = public;
alter function public.is_boss() set search_path = public;
alter function public.my_email() set search_path = public;
alter function public.records_stamp() set search_path = public;
-- pc_report stays callable with the public key on purpose: it only accepts a valid device token.
