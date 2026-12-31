CREATE TABLE `goal` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TITLE` varchar(200) NOT NULL,
	`TERM` varchar(5) NOT NULL,
	`GOAL_ID` bigint,
	`AREA_ID` varchar(36),
	`WHY` text,
	`DAY` date,
	`DONE_DAY` date,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `goal_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `todo` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TITLE` varchar(200) NOT NULL,
	`GOAL_ID` bigint,
	`AREA_ID` varchar(36),
	`NOTES` text,
	`DAY` date,
	`DONE_DAY` date,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `todo_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `goal` ADD CONSTRAINT `goal_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal` ADD CONSTRAINT `goal_GOAL_ID_goal_ID_fk` FOREIGN KEY (`GOAL_ID`) REFERENCES `goal`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `todo` ADD CONSTRAINT `todo_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `todo` ADD CONSTRAINT `todo_GOAL_ID_goal_ID_fk` FOREIGN KEY (`GOAL_ID`) REFERENCES `goal`(`ID`) ON DELETE set null ON UPDATE no action;