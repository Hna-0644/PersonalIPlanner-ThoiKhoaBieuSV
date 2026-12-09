-- Migration 011: Optimize P2 indexes, fulltext search, foreign keys, and drop unused refresh_tokens

-- Chuẩn hóa dữ liệu sẵn có để loại bỏ nhu cầu gọi TRIM() lúc SELECT
UPDATE users
SET university = NULLIF(TRIM(university), '')
WHERE university IS NOT NULL;

UPDATE study_documents
SET university = NULLIF(TRIM(university), ''),
    academic_year = NULLIF(TRIM(academic_year), '')
WHERE university IS NOT NULL OR academic_year IS NOT NULL;

-- 1. marketplace_items: thêm composite index (status, created_at DESC), FK subject_id -> subjects(id) và FULLTEXT
ALTER TABLE marketplace_items
  ADD INDEX idx_marketplace_status_created (status, created_at DESC);

ALTER TABLE marketplace_items
  ADD CONSTRAINT fk_marketplace_items_subject
  FOREIGN KEY (subject_id) REFERENCES subjects (id)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE marketplace_items
  ADD FULLTEXT INDEX ft_marketplace_title_subject (title, subject_tag);

-- 2. study_documents: thêm index phân trang (created_at DESC, id DESC) và FULLTEXT tìm kiếm
ALTER TABLE study_documents
  ADD INDEX ix_study_documents_created (created_at DESC, id DESC);

ALTER TABLE study_documents
  ADD FULLTEXT INDEX ft_study_documents_search (title, description, subject_code, subject_name);

-- 3. users: thêm prefix index cho university
ALTER TABLE users
  ADD INDEX ix_users_university (university(100));

-- 4. notifications: bổ sung metadata task_id để chống tạo trùng nhắc hạn kể cả sau khi user đã đọc
ALTER TABLE notifications
  ADD COLUMN task_id BIGINT UNSIGNED NULL AFTER user_id;

ALTER TABLE notifications
  ADD INDEX ix_notifications_user_task (user_id, task_id);

ALTER TABLE notifications
  ADD CONSTRAINT fk_notifications_task
  FOREIGN KEY (task_id) REFERENCES tasks (id)
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 5. classes: xóa index dư ix_classes_user_weekday (đã được bao phủ bởi idx_classes_user_day_time)
ALTER TABLE classes
  DROP INDEX ix_classes_user_weekday;

-- 6. Dọn bảng refresh_tokens dư thừa không sử dụng trong thiết kế JWT stateless hiện tại
DROP TABLE IF EXISTS refresh_tokens;
