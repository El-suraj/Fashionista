-- Product change (Dec 2026): guest suggestions are public as soon as they're posted.
-- The maker or a moderator can hide one afterwards. 'approved' means "visible".
alter table suggestions alter column state set default 'approved';
update suggestions set state = 'approved' where state = 'pending';
