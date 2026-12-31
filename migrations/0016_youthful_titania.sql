CREATE TABLE `anchor_day` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`NAME` varchar(100) NOT NULL,
	`DAY` date NOT NULL,
	`START_TIME` varchar(5) NOT NULL,
	CONSTRAINT `anchor_day_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_anchor_day` UNIQUE(`USER_ID`,`NAME`,`DAY`)
);
--> statement-breakpoint
ALTER TABLE `anchor_day` ADD CONSTRAINT `anchor_day_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;