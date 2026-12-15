CREATE TABLE `attachment_blobs` (
	`key` text NOT NULL,
	`idx` integer NOT NULL,
	`data` blob NOT NULL,
	PRIMARY KEY(`key`, `idx`)
);
--> statement-breakpoint
ALTER TABLE `attachments` ADD `storage` text DEFAULT 'r2' NOT NULL;