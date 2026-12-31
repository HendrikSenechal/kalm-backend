CREATE TABLE `quit` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`NAME` varchar(100) NOT NULL,
	`START_DAY` date NOT NULL,
	`REASON` text,
	`PLAN` text,
	`ON_TODAY` tinyint NOT NULL DEFAULT 1,
	`ARCHIVED` tinyint NOT NULL DEFAULT 0,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `quit_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `quit_log` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`QUIT_ID` bigint NOT NULL,
	`KIND` varchar(10) NOT NULL,
	`DAY` date NOT NULL,
	`TIME` varchar(5) NOT NULL,
	`STRENGTH` tinyint,
	`TRIGGERS` json NOT NULL,
	`NOTE` text,
	CONSTRAINT `quit_log_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `quit` ADD CONSTRAINT `quit_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `quit_log` ADD CONSTRAINT `quit_log_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `quit_log` ADD CONSTRAINT `quit_log_QUIT_ID_quit_ID_fk` FOREIGN KEY (`QUIT_ID`) REFERENCES `quit`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_quit_log_quit_day` ON `quit_log` (`QUIT_ID`,`DAY`);