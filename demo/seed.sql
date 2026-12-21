-- Demo data for OpenGrower: a garden centre that grows its own bedding plants
-- and lavender. Dates are relative to today so the demo always looks current.
-- Every name here is made up.

INSERT INTO settings (id, business_name, currency) VALUES (1, 'Hillside Plants', 'EUR');

INSERT INTO suppliers (id, name, email, phone) VALUES
  ('5a000000-0000-4000-8000-000000000001', 'Valley Substrates', 'orders@valley-substrates.example', '+31 20 555 0101'),
  ('5a000000-0000-4000-8000-000000000002', 'Greenpot Supplies', 'sales@greenpot.example', '+31 20 555 0102'),
  ('5a000000-0000-4000-8000-000000000003', 'Young Plant Co.', 'plugs@youngplant.example', '+31 20 555 0103');

-- Unit costs in cents, fractions allowed: potting compost is 9 cents a litre.
INSERT INTO materials (id, name, category, unit, unit_cost_cents, supplier_id) VALUES
  ('3a000000-0000-4000-8000-000000000001', 'Pot 12 cm', 'pot', 'pot', 7, '5a000000-0000-4000-8000-000000000002'),
  ('3a000000-0000-4000-8000-000000000002', 'Pot 17 cm', 'pot', 'pot', 14, '5a000000-0000-4000-8000-000000000002'),
  ('3a000000-0000-4000-8000-000000000003', 'Potting compost', 'substrate', 'litre', 9, '5a000000-0000-4000-8000-000000000001'),
  ('3a000000-0000-4000-8000-000000000004', 'Geranium plug', 'plug', 'plug', 19, '5a000000-0000-4000-8000-000000000003'),
  ('3a000000-0000-4000-8000-000000000005', 'Petunia plug', 'plug', 'plug', 12, '5a000000-0000-4000-8000-000000000003'),
  ('3a000000-0000-4000-8000-000000000006', 'Lavender liner', 'plug', 'plug', 32, '5a000000-0000-4000-8000-000000000003'),
  ('3a000000-0000-4000-8000-000000000007', 'Slow-release fertiliser', 'fertiliser', 'g', 0.4, '5a000000-0000-4000-8000-000000000001'),
  ('3a000000-0000-4000-8000-000000000008', 'Plant label', 'label', 'label', 1, '5a000000-0000-4000-8000-000000000002'),
  ('3a000000-0000-4000-8000-000000000009', 'Fungicide', 'crop_protection', 'ml', 3.8, '5a000000-0000-4000-8000-000000000001');

INSERT INTO price_history (id, material_id, unit_cost_cents, effective_on) VALUES
  ('9a000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 7, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000002', 14, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000003', '3a000000-0000-4000-8000-000000000003', 8.6, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000004', '3a000000-0000-4000-8000-000000000004', 19, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000005', '3a000000-0000-4000-8000-000000000005', 12, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000006', '3a000000-0000-4000-8000-000000000006', 32, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000007', '3a000000-0000-4000-8000-000000000007', 0.4, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000008', '3a000000-0000-4000-8000-000000000008', 1, date('now', '-120 days')),
  ('9a000000-0000-4000-8000-000000000009', '3a000000-0000-4000-8000-000000000009', 3.8, date('now', '-120 days'));

-- Geranium 12 cm: 7 + 0.6 x 9 + 19 + 4 x 0.4 + 1 = 34 cents of materials, plus 7 overhead = 41 cents a pot.
INSERT INTO crops (id, name, pot_size, weeks_to_ready, pots_per_m2, overhead_cents_per_pot, sale_price_cents, notes) VALUES
  ('c0000000-0000-4000-8000-000000000001', 'Geranium', '12 cm', 7, 40, 7, 249, 'Zonal geraniums, mixed colours.'),
  ('c0000000-0000-4000-8000-000000000002', 'Petunia', '12 cm', 6, 45, 6, 199, NULL),
  ('c0000000-0000-4000-8000-000000000003', 'Lavender', '17 cm', 14, 20, 15, 599, 'Lavandula angustifolia ''Hidcote''.');

INSERT INTO crop_materials (id, crop_id, material_id, qty_per_pot) VALUES
  ('cb000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000001', 1),
  ('cb000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000003', 0.6),
  ('cb000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000004', 1),
  ('cb000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000007', 4),
  ('cb000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000008', 1),
  ('cb000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000001', 1),
  ('cb000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000003', 0.6),
  ('cb000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000005', 1),
  ('cb000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000007', 4),
  ('cb000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000008', 1),
  ('cb000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000003', '3a000000-0000-4000-8000-000000000002', 1),
  ('cb000000-0000-4000-8000-000000000012', 'c0000000-0000-4000-8000-000000000003', '3a000000-0000-4000-8000-000000000003', 1.5),
  ('cb000000-0000-4000-8000-000000000013', 'c0000000-0000-4000-8000-000000000003', '3a000000-0000-4000-8000-000000000006', 1),
  ('cb000000-0000-4000-8000-000000000014', 'c0000000-0000-4000-8000-000000000003', '3a000000-0000-4000-8000-000000000007', 8),
  ('cb000000-0000-4000-8000-000000000015', 'c0000000-0000-4000-8000-000000000003', '3a000000-0000-4000-8000-000000000008', 1);

INSERT INTO houses (id, name, kind, bench_area_m2, notes) VALUES
  ('4a000000-0000-4000-8000-000000000001', 'House 1', 'greenhouse', 220, 'Heated, ebb-and-flow benches.'),
  ('4a000000-0000-4000-8000-000000000002', 'House 2', 'greenhouse', 160, 'Heated.'),
  ('4a000000-0000-4000-8000-000000000003', 'Tunnel A', 'tunnel', 300, 'Unheated, frost fleece.'),
  ('4a000000-0000-4000-8000-000000000004', 'Outdoor beds', 'outdoor', 400, NULL);

-- House 2: 2,000 geraniums at 40 a square metre (50 m2) and 2,000 petunias
-- at 45 (44.4 m2) fill 94.4 of its 160 m2, about 60%.
INSERT INTO batches (id, code, crop_id, house_id, started_on, ready_on, pots_started, pots_per_m2, material_cents_per_pot, overhead_cents_per_pot, status, notes) VALUES
  ('ba000000-0000-4000-8000-000000000001', '26-001', 'c0000000-0000-4000-8000-000000000001', '4a000000-0000-4000-8000-000000000002', date('now', '-20 days'), date('now', '+29 days'), 2000, 40, 34, 7, 'growing', NULL),
  ('ba000000-0000-4000-8000-000000000002', '26-002', 'c0000000-0000-4000-8000-000000000002', '4a000000-0000-4000-8000-000000000002', date('now', '-10 days'), date('now', '+32 days'), 2000, 45, 27, 6, 'growing', NULL),
  ('ba000000-0000-4000-8000-000000000003', '26-003', 'c0000000-0000-4000-8000-000000000003', '4a000000-0000-4000-8000-000000000003', date('now', '-70 days'), date('now', '+28 days'), 1200, 20, 63.1, 15, 'growing', 'Potted before the compost price rise.'),
  ('ba000000-0000-4000-8000-000000000004', '26-004', 'c0000000-0000-4000-8000-000000000001', '4a000000-0000-4000-8000-000000000001', date('now', '-52 days'), date('now', '-3 days'), 1500, 40, 33.76, 7, 'ready', NULL),
  ('ba000000-0000-4000-8000-000000000005', '26-005', 'c0000000-0000-4000-8000-000000000003', '4a000000-0000-4000-8000-000000000004', date('now', '-100 days'), date('now', '-2 days'), 800, 16, 63.1, 15, 'ready', NULL),
  ('ba000000-0000-4000-8000-000000000006', '25-031', 'c0000000-0000-4000-8000-000000000002', '4a000000-0000-4000-8000-000000000001', date('now', '-120 days'), date('now', '-78 days'), 1800, 45, 26.76, 6, 'closed', 'Autumn batch.');

INSERT INTO losses (id, batch_id, recorded_on, pots, reason, note, recorded_by) VALUES
  ('1a000000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-000000000004', date('now', '-30 days'), 60, 'cold', 'Heating failed overnight at the north end.', 'Sam'),
  ('1a000000-0000-4000-8000-000000000002', 'ba000000-0000-4000-8000-000000000003', date('now', '-20 days'), 25, 'pests', 'Vine weevil in two trays.', 'Sam'),
  ('1a000000-0000-4000-8000-000000000003', 'ba000000-0000-4000-8000-000000000005', date('now', '-15 days'), 40, 'drought', 'Irrigation line blocked.', 'Agent'),
  ('1a000000-0000-4000-8000-000000000004', 'ba000000-0000-4000-8000-000000000006', date('now', '-78 days'), 150, 'unsold', 'Composted at the end of the season.', 'Sam');

-- 250 ml of fungicide at 3.8 cents a ml is charged to batch 26-004.
INSERT INTO treatments (id, applied_on, batch_id, house_id, kind, material_id, product, target, rate, quantity, cost_cents, reentry_hours, applied_by, note) VALUES
  ('7a000000-0000-4000-8000-000000000001', date('now', '-25 days'), 'ba000000-0000-4000-8000-000000000004', '4a000000-0000-4000-8000-000000000001', 'spray', '3a000000-0000-4000-8000-000000000009', 'Fungicide', 'Botrytis', '1 ml/L', 250, 950, 24, 'Sam', 'After the cold night.'),
  ('7a000000-0000-4000-8000-000000000002', date('now', '-5 days'), NULL, '4a000000-0000-4000-8000-000000000002', 'biocontrol', NULL, 'Aphid parasitoids', 'Aphids', '0.5 per m2', NULL, 0, 0, 'Sam', 'Whole house.'),
  ('7a000000-0000-4000-8000-000000000003', date('now', '-14 days'), 'ba000000-0000-4000-8000-000000000003', '4a000000-0000-4000-8000-000000000003', 'fertiliser', NULL, 'Liquid feed 3-1-3', NULL, '1:100', NULL, 0, NULL, 'Sam', NULL);

INSERT INTO till_items (id, provider, till_item_id, till_item_name, crop_id) VALUES
  ('6a000000-0000-4000-8000-000000000001', 'lightspeed', 'GER-12', 'Geranium 12cm', 'c0000000-0000-4000-8000-000000000001'),
  ('6a000000-0000-4000-8000-000000000002', 'lightspeed', 'PET-12', 'Petunia 12cm', 'c0000000-0000-4000-8000-000000000002'),
  ('6a000000-0000-4000-8000-000000000003', 'lightspeed', 'LAV-17', 'Lavender 17cm', 'c0000000-0000-4000-8000-000000000003');

INSERT INTO sales (id, batch_id, sold_on, pots, source, provider) VALUES
  ('8a000000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-000000000004', date('now', '-2 days'), 140, 'till', 'lightspeed'),
  ('8a000000-0000-4000-8000-000000000002', 'ba000000-0000-4000-8000-000000000004', date('now', '-1 days'), 160, 'till', 'lightspeed'),
  ('8a000000-0000-4000-8000-000000000003', 'ba000000-0000-4000-8000-000000000005', date('now', '-1 days'), 120, 'till', 'lightspeed'),
  ('8a000000-0000-4000-8000-000000000004', 'ba000000-0000-4000-8000-000000000006', date('now', '-80 days'), 1650, 'manual', NULL);

-- One reconciled invoice that raised compost from 8.6 to 9 cents a litre,
-- and one the agent has just read, waiting to be applied.
INSERT INTO invoices (id, supplier_id, invoice_number, invoice_date, total_cents, status, source, notes) VALUES
  ('1b000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000001', 'VS-4471', date('now', '-40 days'), 27000, 'reconciled', 'agent', NULL),
  ('1b000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000002', 'GP-20931', date('now', '-2 days'), 66500, 'pending', 'agent', 'Read from the PDF attached to the supplier''s email.');

INSERT INTO invoice_lines (id, invoice_id, material_id, description, qty, unit_cost_cents, line_total_cents) VALUES
  ('2b000000-0000-4000-8000-000000000001', '1b000000-0000-4000-8000-000000000001', '3a000000-0000-4000-8000-000000000003', 'Potting compost 70 L bag x 43', 3010, 9, 27090),
  ('2b000000-0000-4000-8000-000000000002', '1b000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000001', 'Pot 12cm black, 5000', 5000, 7.3, 36500),
  ('2b000000-0000-4000-8000-000000000003', '1b000000-0000-4000-8000-000000000002', '3a000000-0000-4000-8000-000000000002', 'Pot 17cm anthracite, 2000', 2000, 14.5, 29000),
  ('2b000000-0000-4000-8000-000000000004', '1b000000-0000-4000-8000-000000000002', NULL, 'Pallet charge', 1, 1000, 1000);

INSERT INTO price_history (id, material_id, unit_cost_cents, effective_on, invoice_id) VALUES
  ('9a000000-0000-4000-8000-000000000010', '3a000000-0000-4000-8000-000000000003', 9, date('now', '-40 days'), '1b000000-0000-4000-8000-000000000001');

INSERT INTO documents (id, kind, name, reference, expiry_date, notes) VALUES
  ('da000000-0000-4000-8000-000000000001', 'plant_passport', 'Plant passport registration', 'PP-REG 104233', date('now', '+20 days'), 'Renew with the plant health authority before it lapses.'),
  ('da000000-0000-4000-8000-000000000002', 'spray_licence', 'Spray licence, Sam', 'PA1/PA6', date('now', '+400 days'), NULL),
  ('da000000-0000-4000-8000-000000000003', 'insurance', 'Public liability insurance', NULL, date('now', '+150 days'), NULL);
