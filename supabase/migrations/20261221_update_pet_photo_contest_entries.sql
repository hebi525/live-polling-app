-- Update the seven poll choices for the CoDev Pet Photo Contest.
-- This updates option labels only. Existing voters, verification states, and votes are preserved.
update public.poll_options
set label = case position
  when 1 then 'Makati — Jeffrey Garcia — Hepy and Yuna'
  when 2 then 'Cebu — AJ Estrada — Star'
  when 3 then 'Bacolod — Petty Mae Roldan — Oreo'
  when 4 then 'Cebu — Richie Lubon — Goldin'
  when 5 then 'Makati — Jona Locsin — Kisses and Keesha'
  when 6 then 'Cebu — Geaf Fernandez — Ringgai'
  when 7 then 'Cebu — Ivy Briones — Puchin'
  else label
end
where position between 1 and 7;
