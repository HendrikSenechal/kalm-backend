CREATE TABLE `weekly_report` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`DATA` json NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `weekly_report_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_weekly_report_user_day` UNIQUE(`USER_ID`,`DAY`)
);
--> statement-breakpoint
ALTER TABLE `weekly_report` ADD CONSTRAINT `weekly_report_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;