-- Written by hand: drizzle-kit cannot describe SQLite virtual tables.
-- Full-text search over everything a user might look for. The app fills and refreshes it
-- (src/lib/server/search.ts) and rebuilds it at startup, so it never needs migrating data.
-- kind, record_id and asset_id are stored but not searched.
CREATE VIRTUAL TABLE `search_index` USING fts5(
	kind UNINDEXED,
	record_id UNINDEXED,
	asset_id UNINDEXED,
	title,
	body,
	tags,
	tokenize = 'porter unicode61 remove_diacritics 2'
);
