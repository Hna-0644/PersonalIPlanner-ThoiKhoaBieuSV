-- =====================================================================
-- PersonalPlanner - MySQL Database Schema
-- Đồng bộ 100% với migrations 001 -> 010 và migrate.js
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `personal_planner`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE `personal_planner`;

-- Tắt kiểm tra khóa ngoại tạm thời để khởi tạo/reset an toàn
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `study_document_bookmarks`;
DROP TABLE IF EXISTS `study_documents`;
DROP TABLE IF EXISTS `comment_votes`;
DROP TABLE IF EXISTS `post_votes`;
DROP TABLE IF EXISTS `post_comments`;
DROP TABLE IF EXISTS `class_posts`;
DROP TABLE IF EXISTS `course_reviews`;
DROP TABLE IF EXISTS `class_sections`;
DROP TABLE IF EXISTS `marketplace_items`;
DROP TABLE IF EXISTS `work_schedules`;
DROP TABLE IF EXISTS `refresh_tokens`;
DROP TABLE IF EXISTS `notifications`;
DROP TABLE IF EXISTS `scheduled_events`;
DROP TABLE IF EXISTS `tasks`;
DROP TABLE IF EXISTS `classes`;
DROP TABLE IF EXISTS `subjects`;
DROP TABLE IF EXISTS `study_preferences`;
DROP TABLE IF EXISTS `users`;

SET FOREIGN_KEY_CHECKS = 1;

-- =====================================================================
-- 1. BẢNG USERS (Người dùng - 001, 007, migrate.js)
-- =====================================================================
CREATE TABLE `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(254) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `student_id` VARCHAR(50) NULL,
  `student_year` TINYINT UNSIGNED NULL,
  `major` VARCHAR(500) NULL,
  `university` VARCHAR(500) NULL,
  `avatar` MEDIUMTEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 2. BẢNG STUDY_PREFERENCES (Khung giờ rảnh & Cài đặt lập lịch AI - 001)
-- =====================================================================
CREATE TABLE `study_preferences` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `preferred_hours` JSON NOT NULL COMMENT 'Cấu hình JSON: morning, afternoon, evening kèm active, start, end',
  `break_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 15,
  `timezone` VARCHAR(100) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  `email_reminder` BOOLEAN NOT NULL DEFAULT TRUE,
  `browser_reminder` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_study_preferences_user` (`user_id`),
  CONSTRAINT `fk_study_preferences_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_study_pref_break` CHECK (`break_minutes` BETWEEN 0 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 3. BẢNG SUBJECTS (Danh mục môn học - 005)
-- =====================================================================
CREATE TABLE `subjects` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `course_code` VARCHAR(50) NOT NULL,
  `subject_name` VARCHAR(255) NOT NULL,
  `school_code` VARCHAR(50) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_subjects_course_code` (`course_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 4. BẢNG CLASSES (Thời khóa biểu / Buổi học định kỳ - 001, 002, 005)
-- =====================================================================
CREATE TABLE `classes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `code` VARCHAR(500) NULL,
  `subject_id` BIGINT UNSIGNED NULL,
  `room` VARCHAR(500) NULL,
  `lecturer` VARCHAR(500) NULL,
  `day_of_week` TINYINT UNSIGNED NOT NULL COMMENT '0 = Chủ Nhật, 1 = Thứ Hai, ..., 6 = Thứ Bảy',
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  `semester_start` DATE NULL,
  `semester_end` DATE NULL,
  `color` CHAR(7) NULL,
  `notes` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_classes_user_weekday` (`user_id`, `day_of_week`),
  INDEX `idx_classes_user_day_time` (`user_id`, `day_of_week`, `start_time`),
  KEY `ix_classes_subject_id` (`subject_id`),
  CONSTRAINT `fk_classes_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_classes_subject` FOREIGN KEY (`subject_id`)
    REFERENCES `subjects` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_classes_day_of_week` CHECK (`day_of_week` BETWEEN 0 AND 6),
  CONSTRAINT `chk_classes_time_order` CHECK (`start_time` < `end_time`),
  CONSTRAINT `chk_classes_semester_order` CHECK (`semester_start` IS NULL OR `semester_end` IS NULL OR `semester_start` <= `semester_end`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 5. BẢNG TASKS (Kế hoạch & Công việc cá nhân - 001, 002)
-- =====================================================================
CREATE TABLE `tasks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `subject` VARCHAR(500) NULL,
  `description` TEXT NULL,
  `priority` ENUM('urgent', 'high', 'medium', 'low') NOT NULL DEFAULT 'medium',
  `status` ENUM('todo', 'inprogress', 'done') NOT NULL DEFAULT 'todo',
  `progress` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0 đến 100',
  `estimated_hours` DECIMAL(7, 2) NULL,
  `deadline` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_tasks_user_status_deadline` (`user_id`, `status`, `deadline`),
  INDEX `idx_tasks_user_deadline` (`user_id`, `deadline`),
  INDEX `idx_tasks_user_status_priority` (`user_id`, `status`, `priority`),
  CONSTRAINT `fk_tasks_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_tasks_progress` CHECK (`progress` BETWEEN 0 AND 100),
  CONSTRAINT `chk_tasks_estimated_hours` CHECK (`estimated_hours` IS NULL OR `estimated_hours` > 0),
  CONSTRAINT `chk_tasks_done_progress` CHECK (`status` <> 'done' OR `progress` = 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 6. BẢNG SCHEDULED_EVENTS (Sự kiện đã xác nhận trên lịch - 001)
-- =====================================================================
CREATE TABLE `scheduled_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `subject` VARCHAR(500) NULL,
  `start_at` DATETIME(3) NOT NULL,
  `end_at` DATETIME(3) NOT NULL,
  `source` ENUM('auto', 'manual') NOT NULL DEFAULT 'auto',
  `color` CHAR(7) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_scheduled_events_user_time` (`user_id`, `start_at`, `end_at`),
  UNIQUE KEY `uq_scheduled_events_task` (`task_id`),
  CONSTRAINT `fk_scheduled_events_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_scheduled_events_task` FOREIGN KEY (`task_id`)
    REFERENCES `tasks` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_scheduled_events_time_order` CHECK (`start_at` < `end_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 7. BẢNG NOTIFICATIONS (Thông báo nhắc lịch - 001, 002)
-- =====================================================================
CREATE TABLE `notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `type` ENUM('urgent', 'info', 'success') NOT NULL DEFAULT 'info',
  `title` VARCHAR(200) NOT NULL,
  `message` TEXT NOT NULL,
  `read_at` DATETIME(3) NULL,
  `scheduled_at` DATETIME(3) NULL,
  `delivery_status` VARCHAR(30) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_notifications_user_created` (`user_id`, `created_at`),
  INDEX `idx_notifications_user_read` (`user_id`, `read_at`, `created_at`),
  CONSTRAINT `fk_notifications_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 8. BẢNG REFRESH_TOKENS (Quản lý phiên đăng nhập JWT)
-- =====================================================================
CREATE TABLE `refresh_tokens` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `token` VARCHAR(255) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `revoked` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_refresh_token` (`token`),
  INDEX `idx_refresh_lookup` (`token`, `revoked`),
  INDEX `idx_refresh_user` (`user_id`, `expires_at`),
  CONSTRAINT `fk_refresh_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 9. BẢNG WORK_SCHEDULES (Lịch làm việc / ca làm bán thời gian - 003)
-- =====================================================================
CREATE TABLE `work_schedules` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `workplace` VARCHAR(500) NULL,
  `day_of_week` TINYINT UNSIGNED NULL,
  `work_date` DATE NULL,
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `color` VARCHAR(20) DEFAULT '#0d7480',
  `notes` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_work_schedules_user_day` (`user_id`, `day_of_week`, `start_time`),
  KEY `ix_work_schedules_user_date` (`user_id`, `work_date`, `start_time`),
  CONSTRAINT `fk_work_schedules_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_work_schedules_day_or_date` CHECK (`day_of_week` IS NOT NULL OR `work_date` IS NOT NULL),
  CONSTRAINT `chk_work_schedules_day_of_week` CHECK (`day_of_week` IS NULL OR `day_of_week` BETWEEN 0 AND 6),
  CONSTRAINT `chk_work_schedules_time_order` CHECK (`start_time` < `end_time`),
  CONSTRAINT `chk_work_schedules_date_order` CHECK (`start_date` IS NULL OR `end_date` IS NULL OR `start_date` <= `end_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 10. BẢNG MARKETPLACE_ITEMS (Chợ giáo trình & tài liệu - 004)
-- =====================================================================
CREATE TABLE `marketplace_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `subject_id` BIGINT UNSIGNED NULL,
  `subject_tag` VARCHAR(150) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `description` TEXT NULL,
  `category` ENUM('textbook', 'slides', 'notes', 'supplies', 'other') NOT NULL DEFAULT 'textbook',
  `price` INT UNSIGNED NOT NULL DEFAULT 0,
  `contact_info` VARCHAR(255) NOT NULL,
  `image_url` VARCHAR(500) NULL,
  `status` ENUM('available', 'sold') NOT NULL DEFAULT 'available',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_marketplace_status_subject_created` (`status`, `subject_tag`, `created_at` DESC),
  KEY `idx_marketplace_user_status` (`user_id`, `status`),
  CONSTRAINT `fk_marketplace_items_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_marketplace_title_len` CHECK (CHAR_LENGTH(`title`) >= 5),
  CONSTRAINT `chk_marketplace_subject_tag_not_empty` CHECK (CHAR_LENGTH(TRIM(`subject_tag`)) > 0),
  CONSTRAINT `chk_marketplace_contact_not_empty` CHECK (CHAR_LENGTH(TRIM(`contact_info`)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 11. BẢNG COMMUNITY (Class Sections, Reviews, Q&A, Votes - 005)
-- =====================================================================
CREATE TABLE `class_sections` (
  `class_code` VARCHAR(50) NOT NULL,
  `subject_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`class_code`),
  UNIQUE KEY `uq_class_sections_code_subject` (`class_code`, `subject_id`),
  CONSTRAINT `fk_class_sections_subject`
    FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `course_reviews` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `subject_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `lecturer_name` VARCHAR(150) NULL,
  `rating` TINYINT UNSIGNED NOT NULL,
  `difficulty` TINYINT UNSIGNED NOT NULL,
  `attendance_required` BOOLEAN NOT NULL,
  `grading_notes` TEXT NULL,
  `materials_notes` TEXT NULL,
  `content` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_course_reviews_user_subject` (`user_id`, `subject_id`),
  KEY `ix_course_reviews_subject_created` (`subject_id`, `created_at` DESC),
  CONSTRAINT `fk_course_reviews_subject`
    FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_course_reviews_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_course_reviews_rating` CHECK (`rating` BETWEEN 1 AND 5),
  CONSTRAINT `chk_course_reviews_difficulty` CHECK (`difficulty` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `class_posts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `subject_id` BIGINT UNSIGNED NOT NULL,
  `class_code` VARCHAR(50) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `content` TEXT NOT NULL,
  `upvote_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_class_posts_subject_section_created` (`subject_id`, `class_code`, `created_at` DESC),
  KEY `ix_class_posts_section_created` (`class_code`, `created_at` DESC),
  CONSTRAINT `fk_class_posts_subject`
    FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_class_posts_section`
    FOREIGN KEY (`class_code`, `subject_id`)
    REFERENCES `class_sections` (`class_code`, `subject_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_class_posts_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `post_comments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `content` TEXT NOT NULL,
  `upvote_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_post_comments_post_created` (`post_id`, `created_at` ASC),
  CONSTRAINT `fk_post_comments_post`
    FOREIGN KEY (`post_id`) REFERENCES `class_posts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_post_comments_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `post_votes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_post_votes_user_post` (`user_id`, `post_id`),
  CONSTRAINT `fk_post_votes_post`
    FOREIGN KEY (`post_id`) REFERENCES `class_posts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_post_votes_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `comment_votes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `comment_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_comment_votes_user_comment` (`user_id`, `comment_id`),
  CONSTRAINT `fk_comment_votes_comment`
    FOREIGN KEY (`comment_id`) REFERENCES `post_comments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comment_votes_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- =====================================================================
-- 12. BẢNG STUDY_DOCUMENTS & BOOKMARKS (Thư viện tài liệu - 006, 008, 009, 010)
-- =====================================================================
CREATE TABLE `study_documents` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `university` VARCHAR(500) NULL,
  `academic_year` VARCHAR(9) NULL,
  `subject_code` VARCHAR(50) NOT NULL,
  `subject_name` VARCHAR(150) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `description` TEXT NULL,
  `category` ENUM('lecture_notes', 'summaries', 'assignments', 'past_exams', 'other') NOT NULL,
  `original_name` VARCHAR(255) NULL,
  `storage_name` VARCHAR(80) NULL,
  `mime_type` VARCHAR(127) NULL,
  `file_size` INT UNSIGNED NULL,
  `source_url` VARCHAR(2048) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_study_documents_storage_name` (`storage_name`),
  KEY `ix_study_documents_subject_created` (`subject_code`, `created_at` DESC),
  KEY `ix_study_documents_category_created` (`category`, `created_at` DESC),
  KEY `ix_study_documents_university_year` (`university`, `academic_year`),
  CONSTRAINT `fk_study_documents_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_study_documents_title_len` CHECK (CHAR_LENGTH(`title`) >= 3),
  CONSTRAINT `chk_study_documents_subject_code_not_empty` CHECK (CHAR_LENGTH(TRIM(`subject_code`)) > 0),
  CONSTRAINT `chk_study_documents_subject_name_not_empty` CHECK (CHAR_LENGTH(TRIM(`subject_name`)) > 0),
  CONSTRAINT `chk_study_documents_single_source`
    CHECK ((`storage_name` IS NULL) <> (`source_url` IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `study_document_bookmarks` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `document_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `document_id`),
  KEY `ix_study_document_bookmarks_document` (`document_id`),
  CONSTRAINT `fk_study_document_bookmarks_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_study_document_bookmarks_document`
    FOREIGN KEY (`document_id`) REFERENCES `study_documents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
