CREATE TABLE `chat_message` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ROLE` varchar(10) NOT NULL,
	`CONTENT` text NOT NULL,
	`DATA` json NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chat_message_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `checkin` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`TIME` varchar(5) NOT NULL,
	`MOMENT` varchar(10) NOT NULL,
	`MOOD` tinyint NOT NULL,
	`ENERGY` tinyint,
	`TAGS` json NOT NULL,
	`NOTE` text,
	CONSTRAINT `checkin_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `commitment` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TEXT` varchar(200) NOT NULL,
	`DAY` date NOT NULL,
	`TIME` varchar(5),
	`STATUS` varchar(10) NOT NULL DEFAULT 'open',
	`NOTE` text,
	CONSTRAINT `commitment_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `day_plan` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`PRIORITIES` json NOT NULL,
	`REVIEW` text,
	CONSTRAINT `day_plan_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_day_plan_user_day` UNIQUE(`USER_ID`,`DAY`)
);
--> statement-breakpoint
CREATE TABLE `friend` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`NAME` varchar(100) NOT NULL,
	`GROUP_NAME` varchar(50),
	`EVERY_DAYS` int,
	`BIRTHDAY` date,
	`NOTES` text,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `friend_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `guide_entry` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TYPE` varchar(10) NOT NULL,
	`TITLE` varchar(150) NOT NULL,
	`BODY` text,
	`STEPS` json NOT NULL,
	`TAGS` json NOT NULL,
	`SOURCE` varchar(10) NOT NULL,
	`SOURCE_URL` varchar(500),
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `guide_entry_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `guide_use` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ENTRY_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`FEELING` varchar(50),
	`HELPED` tinyint NOT NULL,
	CONSTRAINT `guide_use_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `habit` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`NAME` varchar(100) NOT NULL,
	`ICON` varchar(30) NOT NULL,
	`TIME_OF_DAY` varchar(10) NOT NULL,
	`FREQUENCY` varchar(10) NOT NULL,
	`WEEKDAYS` json NOT NULL,
	`EVERY` int NOT NULL DEFAULT 1,
	`START_DAY` date NOT NULL,
	`TARGET` int NOT NULL DEFAULT 1,
	`UNIT` varchar(20),
	`REMINDER_TIME` varchar(5),
	`SPORT` varchar(50),
	`ROUTINE_ID` bigint,
	`ARCHIVED` tinyint NOT NULL DEFAULT 0,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `habit_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `habit_log` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`HABIT_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`COUNT` int NOT NULL,
	CONSTRAINT `habit_log_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_habit_log_day` UNIQUE(`HABIT_ID`,`DAY`)
);
--> statement-breakpoint
CREATE TABLE `hangout` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`KIND` varchar(10) NOT NULL,
	`ACTIVITY` varchar(200),
	`FEELING` tinyint,
	`NOTE` text,
	CONSTRAINT `hangout_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `hangout_friend` (
	`HANGOUT_ID` bigint NOT NULL,
	`FRIEND_ID` bigint NOT NULL,
	CONSTRAINT `hangout_friend_HANGOUT_ID_FRIEND_ID_pk` PRIMARY KEY(`HANGOUT_ID`,`FRIEND_ID`)
);
--> statement-breakpoint
CREATE TABLE `meal` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`TIME` varchar(5) NOT NULL,
	`KIND` varchar(10) NOT NULL,
	`DESCRIPTION` varchar(500) NOT NULL,
	`KCAL` int,
	`PROTEIN` int,
	`CARBS` int,
	`FAT` int,
	`HUNGER_BEFORE` tinyint,
	`FULLNESS_AFTER` tinyint,
	`ENERGY_AFTER` tinyint,
	`MOOD_AFTER` tinyint,
	`CONTEXT` varchar(10),
	`RUSHED` tinyint NOT NULL DEFAULT 0,
	CONSTRAINT `meal_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `notification` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TYPE` varchar(10) NOT NULL,
	`NOTIFICATION_KEY` varchar(80) NOT NULL,
	`DAY` date NOT NULL,
	`TITLE` varchar(150) NOT NULL,
	`BODY` text NOT NULL,
	`PATH` varchar(200) NOT NULL,
	`READ` tinyint NOT NULL DEFAULT 0,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_notification_key` UNIQUE(`USER_ID`,`NOTIFICATION_KEY`)
);
--> statement-breakpoint
CREATE TABLE `planner_item` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TITLE` varchar(200) NOT NULL,
	`DAY` date NOT NULL,
	`START_TIME` varchar(5),
	`END_TIME` varchar(5),
	`NOTES` text,
	`DONE` tinyint NOT NULL DEFAULT 0,
	CONSTRAINT `planner_item_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `push_subscription` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ENDPOINT` varchar(700) NOT NULL,
	`P256DH` varchar(255) NOT NULL,
	`AUTH` varchar(255) NOT NULL,
	CONSTRAINT `push_subscription_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `push_subscription_ENDPOINT_unique` UNIQUE(`ENDPOINT`)
);
--> statement-breakpoint
CREATE TABLE `routine` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`NAME` varchar(100) NOT NULL,
	`TIME_OF_DAY` varchar(10) NOT NULL,
	`START_TIME` varchar(5),
	`STEPS` json NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `routine_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `routine_log` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ROUTINE_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`DONE` json NOT NULL,
	`COMPLETED_AT` varchar(5),
	CONSTRAINT `routine_log_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_routine_log_day` UNIQUE(`ROUTINE_ID`,`DAY`)
);
--> statement-breakpoint
CREATE TABLE `saved_meal` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`KIND` varchar(10) NOT NULL,
	`DESCRIPTION` varchar(500) NOT NULL,
	`KCAL` int,
	`PROTEIN` int,
	`CARBS` int,
	`FAT` int,
	CONSTRAINT `saved_meal_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `sleep` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`BEDTIME` varchar(5),
	`WAKE_TIME` varchar(5),
	`SCORE` int,
	`RESTED` tinyint,
	CONSTRAINT `sleep_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_sleep_user_day` UNIQUE(`USER_ID`,`DAY`)
);
--> statement-breakpoint
CREATE TABLE `strava_account` (
	`USER_ID` bigint NOT NULL,
	`ACCESS_TOKEN` varchar(255) NOT NULL,
	`REFRESH_TOKEN` varchar(255) NOT NULL,
	`EXPIRES_AT` int NOT NULL,
	`SYNCED_AT` timestamp,
	CONSTRAINT `strava_account_USER_ID` PRIMARY KEY(`USER_ID`)
);
--> statement-breakpoint
CREATE TABLE `user` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`ACTIVE` tinyint NOT NULL DEFAULT 1,
	`EMAIL` varchar(255) NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`PASSWORD` varchar(255) NOT NULL,
	`TOKEN_VERSION` int NOT NULL DEFAULT 1,
	`COLOR_MODE` varchar(10) NOT NULL DEFAULT 'system',
	`CALENDAR_TOKEN` varchar(64),
	`SETTINGS` json NOT NULL,
	CONSTRAINT `user_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_user_email_unique` UNIQUE(`EMAIL`),
	CONSTRAINT `idx_user_calendar_token_unique` UNIQUE(`CALENDAR_TOKEN`)
);
--> statement-breakpoint
CREATE TABLE `water` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`DAY` date NOT NULL,
	`ML` int NOT NULL,
	CONSTRAINT `water_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_water_user_day` UNIQUE(`USER_ID`,`DAY`)
);
--> statement-breakpoint
CREATE TABLE `workout` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TYPE` varchar(50) NOT NULL,
	`DAY` date NOT NULL,
	`TIME` varchar(5) NOT NULL,
	`MINUTES` int NOT NULL,
	`DISTANCE_KM` decimal(6,2),
	`INTENSITY` varchar(10),
	`FEELING_BEFORE` tinyint,
	`FEELING_AFTER` tinyint,
	`FOOTBALL_KIND` varchar(10),
	`NOTES` text,
	`STRAVA_ID` varchar(30),
	`HEART_RATE` int,
	`ELEVATION` int,
	CONSTRAINT `workout_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_workout_strava` UNIQUE(`USER_ID`,`STRAVA_ID`)
);
--> statement-breakpoint
ALTER TABLE `chat_message` ADD CONSTRAINT `chat_message_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `checkin` ADD CONSTRAINT `checkin_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `commitment` ADD CONSTRAINT `commitment_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `day_plan` ADD CONSTRAINT `day_plan_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friend` ADD CONSTRAINT `friend_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `guide_entry` ADD CONSTRAINT `guide_entry_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `guide_use` ADD CONSTRAINT `guide_use_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `guide_use` ADD CONSTRAINT `guide_use_ENTRY_ID_guide_entry_ID_fk` FOREIGN KEY (`ENTRY_ID`) REFERENCES `guide_entry`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `habit` ADD CONSTRAINT `habit_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `habit` ADD CONSTRAINT `habit_ROUTINE_ID_routine_ID_fk` FOREIGN KEY (`ROUTINE_ID`) REFERENCES `routine`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `habit_log` ADD CONSTRAINT `habit_log_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `habit_log` ADD CONSTRAINT `habit_log_HABIT_ID_habit_ID_fk` FOREIGN KEY (`HABIT_ID`) REFERENCES `habit`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hangout` ADD CONSTRAINT `hangout_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hangout_friend` ADD CONSTRAINT `hangout_friend_HANGOUT_ID_hangout_ID_fk` FOREIGN KEY (`HANGOUT_ID`) REFERENCES `hangout`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `hangout_friend` ADD CONSTRAINT `hangout_friend_FRIEND_ID_friend_ID_fk` FOREIGN KEY (`FRIEND_ID`) REFERENCES `friend`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meal` ADD CONSTRAINT `meal_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `planner_item` ADD CONSTRAINT `planner_item_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `push_subscription` ADD CONSTRAINT `push_subscription_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `routine` ADD CONSTRAINT `routine_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `routine_log` ADD CONSTRAINT `routine_log_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `routine_log` ADD CONSTRAINT `routine_log_ROUTINE_ID_routine_ID_fk` FOREIGN KEY (`ROUTINE_ID`) REFERENCES `routine`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `saved_meal` ADD CONSTRAINT `saved_meal_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sleep` ADD CONSTRAINT `sleep_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `strava_account` ADD CONSTRAINT `strava_account_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `water` ADD CONSTRAINT `water_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `workout` ADD CONSTRAINT `workout_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_chat_message_user` ON `chat_message` (`USER_ID`,`ID`);--> statement-breakpoint
CREATE INDEX `idx_checkin_user_day` ON `checkin` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_commitment_user_day` ON `commitment` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_guide_use_entry` ON `guide_use` (`ENTRY_ID`);--> statement-breakpoint
CREATE INDEX `idx_habit_log_user_day` ON `habit_log` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_hangout_user_day` ON `hangout` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_meal_user_day` ON `meal` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_notification_user_day` ON `notification` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_planner_user_day` ON `planner_item` (`USER_ID`,`DAY`);--> statement-breakpoint
CREATE INDEX `idx_workout_user_day` ON `workout` (`USER_ID`,`DAY`);