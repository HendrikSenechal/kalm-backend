ALTER TABLE `goal` MODIFY COLUMN `TERM` varchar(6) NOT NULL;--> statement-breakpoint
-- What was short-term (weeks) is medium-term now; short-term is for days
UPDATE `goal` SET `TERM` = 'medium' WHERE `TERM` = 'short';