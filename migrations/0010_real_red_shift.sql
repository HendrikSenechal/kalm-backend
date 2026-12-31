ALTER TABLE `friend` ADD `SEEN_ON` date;--> statement-breakpoint
ALTER TABLE `hangout` ADD `PLANNER_ITEM_ID` bigint;--> statement-breakpoint
ALTER TABLE `planner_item` ADD `FRIEND_IDS` json;--> statement-breakpoint
ALTER TABLE `hangout` ADD CONSTRAINT `hangout_PLANNER_ITEM_ID_planner_item_ID_fk` FOREIGN KEY (`PLANNER_ITEM_ID`) REFERENCES `planner_item`(`ID`) ON DELETE set null ON UPDATE no action;