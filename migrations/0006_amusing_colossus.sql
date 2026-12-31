CREATE TABLE `routine_day` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ROUTINE_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`START_TIME` varchar(5) NOT NULL,
	`CHOSEN` tinyint NOT NULL DEFAULT 0,
	CONSTRAINT `routine_day_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_routine_day` UNIQUE(`ROUTINE_ID`,`DAY`)
);
--> statement-breakpoint
ALTER TABLE `routine_day` ADD CONSTRAINT `routine_day_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `routine_day` ADD CONSTRAINT `routine_day_ROUTINE_ID_routine_ID_fk` FOREIGN KEY (`ROUTINE_ID`) REFERENCES `routine`(`ID`) ON DELETE cascade ON UPDATE no action;