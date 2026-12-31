CREATE TABLE `journal` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`TIME` varchar(5),
	`MOMENT` varchar(10) NOT NULL,
	`TEXT` text NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `journal_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `journal` ADD CONSTRAINT `journal_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_journal_user_day` ON `journal` (`USER_ID`,`DAY`);--> statement-breakpoint
-- What was written in the evening before there was a journal. DAY_PLAN keeps its copy.
INSERT INTO `journal` (`USER_ID`, `DAY`, `TIME`, `MOMENT`, `TEXT`)
SELECT p.`USER_ID`, p.`DAY`, (SELECT MIN(c.`TIME`) FROM `checkin` c WHERE c.`USER_ID` = p.`USER_ID` AND c.`DAY` = p.`DAY` AND c.`MOMENT` = 'evening'), 'evening', p.`REVIEW`
FROM `day_plan` p WHERE TRIM(COALESCE(p.`REVIEW`, '')) <> '';
