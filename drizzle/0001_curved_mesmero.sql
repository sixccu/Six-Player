CREATE TABLE `lyrics_cache` (
	`cacheKey` varchar(64) NOT NULL,
	`trackTitle` varchar(512) NOT NULL,
	`artistName` varchar(512) NOT NULL,
	`albumName` varchar(512),
	`durationSeconds` int NOT NULL DEFAULT 0,
	`plainLyrics` text,
	`syncedLyrics` text,
	`found` int NOT NULL DEFAULT 0,
	`cachedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lyrics_cache_cacheKey` PRIMARY KEY(`cacheKey`)
);
