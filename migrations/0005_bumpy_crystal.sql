CREATE TABLE `idea` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TITLE` varchar(500) NOT NULL,
	`DONE` tinyint NOT NULL DEFAULT 0,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `idea_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `idea` ADD CONSTRAINT `idea_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;