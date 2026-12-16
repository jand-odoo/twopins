-- The three real places from the brief (Appendix A), geocoded.
-- Users use placeholder emails; set the real ones with the command in the README.
INSERT INTO users (key, email, display_name, initial) VALUES
  ('jonathan', 'jonathan@example.com', 'Jonathan', 'J'),
  ('partner',  'partner@example.com',  'Partner',  'P');

INSERT INTO places (id, name, area, address, lat, lng, approx, category, label, vibe, mood, indoor_outdoor,
  price_per_person_hkd, price_note, deal, hours, valid_until, booking, description, notes,
  image_url, image_alt, image_w, image_h, source_type, source_url, added_by, status, created_at) VALUES
('ngong-ping-360-cable-car', 'Ngong Ping 360', 'Tung Chung',
  'Tung Chung Cable Car Terminal to Ngong Ping Village', 22.28997, 113.93873, 0, 'activity', 'Cable car',
  '["views","daytrip","christmas village"]', 'Scenic', 'outdoor',
  165, 'Locals-only half price: adult HK$165 (the headline HK$92 is the child fare). HKID shown in person.', '50% OFF',
  'Weekdays 10:00–18:00; weekends and public holidays 09:00–18:30', '2027-01-10',
  'Official website or Tung Chung counter; non-refundable',
  'Crystal cabin up, Standard cabin down. HK$330 for two adults.',
  'Offer ends 2027-01-10, the same day as the Ocean Park HK$50 ticket day, so it needs its own day before then.',
  '/places/cable.webp', 'Ngong Ping 360 Crystal Cabin', 800, 600, 'screenshot',
  'https://www.np360.com.hk/en/tickets-promotions/promotions/xmas-locals-exclusive-1plus1-50-off-offer',
  'jonathan', 'idea', '2026-12-15T10:00:03.000Z'),
('ocean-park-animal-feeding', 'Ocean Park animal feeding', 'Aberdeen',
  'Ocean Park Hong Kong, Ocean Park Road', 22.2467, 114.1757, 1, 'activity', 'Animal feeding',
  '["animals","daytime","playful"]', 'Playful', 'outdoor',
  100, 'Feeding tickets HK$100 (sea lion, coral fish, meerkat), HK$120 penguin. Park admission extra. Same-day on-site purchase, e-payment only.', NULL,
  'Penguin 12:00/14:00 (+15:30 weekends); sea lion 14:15 (+12:15 weekends); coral fish 15:00', NULL,
  'Same-day on-site, first come first served',
  'Animal feeding programmes inside Ocean Park.',
  'Pairs with the HK$50 anniversary ticket on 2027-01-10 if Jonathan gets two tickets. Penguin Expedition suspended until 2027-02-28.',
  NULL, NULL, NULL, NULL, 'screenshot', NULL,
  'jonathan', 'idea', '2026-12-15T10:00:02.000Z'),
('harbour-christmas-market-central', 'Harbour Christmas Market', 'Central',
  'Anchor Plaza, Central harbourfront, opposite Central Piers 9–10', 22.28603, 114.16224, 1, 'market', 'Market',
  '["christmas","evening","walkable"]', 'Chill', 'outdoor',
  0, 'Free entry; food and shopping extra. Shake Shack IFC nearby is about HK$91 for burger and fries.', NULL,
  'Daily 12:00–21:00 (Dec 2026 season)', NULL, 'None',
  'Christmas market on the Central harbourfront.',
  'Jonathan planned to go the evening of 2026-12-15, then the Statue Square tree.',
  '/places/market.webp', 'Harbour Christmas Market at Anchor Plaza', 720, 960, 'chat', NULL,
  'jonathan', 'planned', '2026-12-15T10:00:01.000Z');

INSERT INTO saves (place_id, user_key) VALUES
  ('ngong-ping-360-cable-car', 'jonathan'),
  ('ocean-park-animal-feeding', 'jonathan'),
  ('harbour-christmas-market-central', 'jonathan');
