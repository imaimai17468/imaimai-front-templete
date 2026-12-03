-- void:allow-destructive
CREATE TABLE `account` (
	`accessToken` text,
	`accessTokenExpiresAt` integer,
	`accountId` text NOT NULL,
	`createdAt` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`idToken` text,
	`password` text,
	`providerId` text NOT NULL,
	`refreshToken` text,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`updatedAt` integer NOT NULL,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`userId`);--> statement-breakpoint
CREATE UNIQUE INDEX `account_providerId_accountId_uidx` ON `account` (`providerId`,`accountId`);--> statement-breakpoint
CREATE TABLE `rateLimit` (
	`count` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`lastRequest` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rateLimit_key_unique` ON `rateLimit` (`key`);--> statement-breakpoint
CREATE TABLE `session` (
	`createdAt` integer NOT NULL,
	`expiresAt` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`ipAddress` text,
	`token` text NOT NULL,
	`updatedAt` integer NOT NULL,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`userId`);--> statement-breakpoint
CREATE TABLE `user` (
	`avatarKey` text,
	`createdAt` integer NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`image` text,
	`name` text NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`createdAt` integer NOT NULL,
	`expiresAt` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`updatedAt` integer NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
INSERT INTO `user` (`avatarKey`, `createdAt`, `email`, `emailVerified`, `id`, `image`, `name`, `updatedAt`)
	SELECT `avatar_key`, `created_at` * 1000, `email`, COALESCE(`email_verified`, 0), `id`, `image`, COALESCE(`name`, ''), `updated_at` * 1000 FROM `users`;--> statement-breakpoint
INSERT INTO `session` (`createdAt`, `expiresAt`, `id`, `ipAddress`, `token`, `updatedAt`, `userAgent`, `userId`)
	SELECT `created_at` * 1000, `expires_at` * 1000, `id`, `ip_address`, `token`, `updated_at` * 1000, `user_agent`, `user_id` FROM `sessions`;--> statement-breakpoint
INSERT INTO `account` (`accessToken`, `accessTokenExpiresAt`, `accountId`, `createdAt`, `id`, `idToken`, `password`, `providerId`, `refreshToken`, `refreshTokenExpiresAt`, `scope`, `updatedAt`, `userId`)
	SELECT `access_token`, `access_token_expires_at` * 1000, `account_id`, `created_at` * 1000, `id`, `id_token`, `password`, `provider_id`, `refresh_token`, `refresh_token_expires_at` * 1000, `scope`, `updated_at` * 1000, `user_id` FROM `accounts`;--> statement-breakpoint
INSERT INTO `verification` (`createdAt`, `expiresAt`, `id`, `identifier`, `updatedAt`, `value`)
	SELECT COALESCE(`created_at`, 0) * 1000, `expires_at` * 1000, `id`, `identifier`, COALESCE(`updated_at`, `created_at`, 0) * 1000, `value` FROM `verifications`;--> statement-breakpoint
INSERT INTO `rateLimit` (`count`, `id`, `key`, `lastRequest`)
	SELECT `count`, `id`, `key`, `last_request` FROM `rate_limits`;--> statement-breakpoint
DROP TABLE `accounts`;--> statement-breakpoint
DROP TABLE `rate_limits`;--> statement-breakpoint
DROP TABLE `sessions`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
DROP TABLE `verifications`;