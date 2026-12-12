-- A single bulk insert creates one radius-zero area per section. The existing
-- combat path validators (including Icarus and Jordväg) read area_terrain.
insert into public.rule_effects
 (code,name,description,polarity,category,target_type,duration_unit,expiration_condition,stacking,modifiers,active)
values ('area_stenvagg','STENVÄGG','Mitthex och en hex åt vardera hållet per EG. 45 KP per sektion. S/2 rutor, S/4 minuter.',
 'neutral','magic','hex','minute','manual','refresh',
 '{"type":"area_terrain","movement_mode":"blocked","sight_mode":"blocked"}',true);
