-- Optional single-trip receipt for the active Kandra trial only.
select kandra.assert_dev(kandra.campaign());
do $guard$
begin
  if to_regprocedure('private.kandra_decide(uuid,uuid,uuid,uuid,text,text,text,uuid)') is null or
     to_regprocedure('public.encounter_board(uuid,uuid,uuid,uuid,text[],jsonb)') is null or
     exists(select from private.kandra_step_trials where expires>clock_timestamp()) then
    raise exception 'Fel version eller aktivt tidsprov.';
  end if;
end $guard$;

-- Stay outside the privileged writer when projecting the player's view.
-- Both reads run under the caller's RLS. Never put this data on a cue.
create or replace function public.kandra_decide_board(f uuid,actor uuid,opponent uuid,request_id uuid,
  version text,choice text,item text,reaction uuid,figures text[]) returns jsonb
language plpgsql security invoker set search_path=''
  set plan_cache_mode='force_generic_plan' as $receipt$
declare
  reply jsonb; board jsonb; stamp bigint; projecting timestamptz;
begin
  if (cardinality(figures) between 2 and 32 and octet_length(figures::text)<=4096) is not true then
    raise exception 'Kontrollera spelplanen.';
  end if;
  reply:=private.kandra_decide(f,actor,opponent,request_id,version,choice,item,reaction);
  if reply->'repeated'='true'::jsonb then return reply;end if;
  projecting:=clock_timestamp();
  select public.encounter_board(f,i.campaign_id,i.session_id,i.map_id,figures,'{}'::jsonb),s.state_revision
    into strict board,stamp from public.combat_instances i join public.adventure_live_signals s on s.encounter_id=i.id
    where i.id=f;
  if (board#>>'{fight,id}'=f::text and stamp is not null and
      board->'actions' @> jsonb_build_array(jsonb_build_object('id',reply#>>'{cue,trialRoll}'))) is not true then
    raise exception 'Kontrollera synliga figurer.' using errcode='42501';
  end if;
  return reply||jsonb_build_object('snapshot',board,'stateRevision',stamp,
    'projectionMs',round(extract(epoch from clock_timestamp()-projecting)*1000,2));
end $receipt$;
revoke all on function public.kandra_decide_board(uuid,uuid,uuid,uuid,text,text,text,uuid,text[])
  from public,anon,authenticated;
grant execute on function public.kandra_decide_board(uuid,uuid,uuid,uuid,text,text,text,uuid,text[])
  to authenticated;
notify pgrst,'reload schema';
