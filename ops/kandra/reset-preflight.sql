-- All supported entry points run inside a serializable transaction.
do $preflight$
begin
 perform kandra.assert_dev(kandra.campaign());
 perform pg_advisory_xact_lock(hashtextextended(kandra.campaign()::text,0));
 if not exists(select from kandra.installation where version=3) then raise exception 'Register fixture keys first'; end if;
end $preflight$;
