-- The truck types most used in Mongolia. Loads and beds are the makers' figures, or the usual ones in advertisements.
-- An admin can change any of this later; what they already wrote is kept.
insert into public.vehicle_types (code, name, sort) values
  ('mayati', 'Маяти', 4),
  ('kran', 'Крантай машин', 5),
  ('tonn5', '5 тонн', 6),
  ('samosval', 'Самосвал', 7),
  ('shlanz', 'Шланз', 8)
on conflict (code) do nothing;

update public.vehicle_types t set description = d.description
  from (values
    ('porter', '1 тонн хүртэл, тэвш 2.9 × 1.6 м'),
    ('bongo', '1 тонн хүртэл, тэвш 2.9 × 1.6 м'),
    ('amjirgaa', '350 кг хүртэл, тэвш 1.9 × 1.4 м'),
    ('mayati', '2.5–3.5 тонн, тэвш 4.3 × 2 м'),
    ('kran', '2–5 тонны крантай, өөрөө ачиж буулгана'),
    ('tonn5', '4.5–5 тонн, тэвш 6.3 × 2.2 м'),
    ('samosval', 'Элс, хайрга, барилгын хог'),
    ('shlanz', '15–30 тонн, хот хооронд')
  ) as d (code, description)
 where t.code = d.code and t.description = '';
