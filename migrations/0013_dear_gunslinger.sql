ALTER TABLE `todo` ADD `TIME` varchar(5);--> statement-breakpoint
-- What you asked to be held to is a to-do now; "didn't happen" has no place there
INSERT INTO `todo` (`USER_ID`, `TITLE`, `NOTES`, `DAY`, `TIME`, `DONE_DAY`)
SELECT `USER_ID`, `TEXT`, `NOTE`, `DAY`, `TIME`, IF(`STATUS` = 'kept', `DAY`, NULL) FROM `commitment` WHERE `STATUS` <> 'missed';--> statement-breakpoint
UPDATE `notification` SET `TYPE` = 'todo' WHERE `TYPE` = 'commitment';--> statement-breakpoint
DROP TABLE `commitment`;
