CREATE TABLE `planned_day` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`STATE` json NOT NULL,
	`CHANGE_MADE` json,
	CONSTRAINT `planned_day_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_planned_day` UNIQUE(`USER_ID`,`DAY`)
);
--> statement-breakpoint
ALTER TABLE `planned_day` ADD CONSTRAINT `planned_day_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;