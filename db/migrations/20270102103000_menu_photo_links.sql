-- Link two cafe menu photographs to their files (2 Jan 2027).
--
-- Operator, 2 Jan 2027: "Sen fotoları ürünlere bağla". On 29 Dec 2026 the
-- pictures of Dilim Pizza and L'Af Mango were uploaded in the panel, so they
-- sit in menu_items as base64 and are read out of the database. The same two
-- pictures are files in public/menu/studio/ since #350; this points the rows
-- at the files. Nothing changes to the eye. docs/MENU-PHOTOS.md.
--
-- Same rules as 20261124150000_menu_studio_photos.sql: new file names (the
-- app's disk cache is keyed by URL), a site-relative path, "photoCutout"
-- false, `updatedAt` left alone. A row is written only when it still has the
-- name the picture was made for and this file has not run before (the bundle
-- re-runs every migration; without the guard a photo changed in the panel
-- later would be put back).
--
-- Rollback (no schema change): upload a picture in the panel (Menü › the
-- item › Görsel).

update public.menu_items as m
   set image = v.image,
       "photoCutout" = false
  from (values
    ('mnu-0060', 'L''Af Mango', '/menu/studio/laf-mango.webp'),
    ('mnu-0105', 'Dilim Pizza', '/menu/studio/pizza-slice.webp')
  ) as v (id, name, image)
 where m.id = v.id
   and m.name = v.name
   and not exists (
     select 1
       from public._migrations as applied
      where applied.name = '20270102103000_menu_photo_links.sql'
   );

insert into public._migrations (name) values ('20270102103000_menu_photo_links.sql')
  on conflict (name) do nothing;
