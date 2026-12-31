CREATE TABLE `note_list` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`NAME` varchar(50) NOT NULL,
	`TONE` varchar(10) NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `note_list_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `note_list` ADD CONSTRAINT `note_list_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;