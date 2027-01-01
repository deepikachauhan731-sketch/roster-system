-- Smart Roster Management System: database schema
-- Run this first, then sample_data.sql.
-- Works on MySQL 8.x.

DROP DATABASE IF EXISTS roster_db;
CREATE DATABASE roster_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE roster_db;

-- 1. pods: a team, with a pod lead (lead_id is linked after employees exists)
CREATE TABLE pods (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(60) NOT NULL UNIQUE,
  lead_id   INT NULL
);

-- 2. employees: everyone in the system, including the manager
CREATE TABLE employees (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  name               VARCHAR(100) NOT NULL,
  email              VARCHAR(120) NOT NULL UNIQUE,
  pod_id             INT NULL,
  role               ENUM('member','pod_lead','manager') NOT NULL DEFAULT 'member',
  preferred_off_day  ENUM('Mon','Tue','Wed','Thu','Fri','Sat','Sun') NULL,
  max_consecutive_days TINYINT NOT NULL DEFAULT 6,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT fk_emp_pod FOREIGN KEY (pod_id) REFERENCES pods(id)
);

ALTER TABLE pods
  ADD CONSTRAINT fk_pod_lead FOREIGN KEY (lead_id) REFERENCES employees(id);

-- 3. brands
CREATE TABLE brands (
  id    INT AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(100) NOT NULL UNIQUE
);

-- 4. processes: belong to a brand, have a working-day rule and minimum staff
CREATE TABLE processes (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  brand_id      INT NOT NULL,
  name          VARCHAR(60) NOT NULL,
  working_rule  ENUM('ALL_365','EXCEPT_HOLIDAYS','MON_SAT_EXCEPT_HOLIDAYS') NOT NULL,
  min_staff     TINYINT NOT NULL DEFAULT 1,
  UNIQUE KEY uq_brand_process (brand_id, name),
  CONSTRAINT fk_proc_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE
);

-- 5. assignments: which employee is linked to which process (and is it a backup?)
CREATE TABLE assignments (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  employee_id  INT NOT NULL,
  process_id   INT NOT NULL,
  is_backup    BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_emp_process (employee_id, process_id),
  CONSTRAINT fk_asg_emp  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_asg_proc FOREIGN KEY (process_id)  REFERENCES processes(id) ON DELETE CASCADE
);

-- 6. holidays
CREATE TABLE holidays (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  holiday_date  DATE NOT NULL UNIQUE,
  name          VARCHAR(100) NOT NULL
);

-- 7. day_overrides: extra people needed on a particular date
CREATE TABLE day_overrides (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  process_id    INT NOT NULL,
  override_date DATE NOT NULL,
  min_staff     TINYINT NOT NULL,
  reason        VARCHAR(200) NULL,
  UNIQUE KEY uq_proc_date (process_id, override_date),
  CONSTRAINT fk_ovr_proc FOREIGN KEY (process_id) REFERENCES processes(id) ON DELETE CASCADE
);

-- 8. leaves: leave, comp-off or emergency, with status and decision details
CREATE TABLE leaves (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  employee_id    INT NOT NULL,
  leave_type     ENUM('leave','comp_off','emergency') NOT NULL DEFAULT 'leave',
  start_date     DATE NOT NULL,
  end_date       DATE NOT NULL,
  status         ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reason         VARCHAR(255) NULL,
  decided_by     INT NULL,
  decided_at     DATETIME NULL,
  decision_note  VARCHAR(255) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_leave_emp_dates (employee_id, start_date, end_date),
  CONSTRAINT fk_leave_emp  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_leave_dec  FOREIGN KEY (decided_by)  REFERENCES employees(id)
);

-- 9. rosters: one per month (and version) with its approval status
CREATE TABLE rosters (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  roster_year   SMALLINT NOT NULL,
  roster_month  TINYINT NOT NULL,
  version       INT NOT NULL DEFAULT 1,
  status        ENUM('draft','in_review','approved','published') NOT NULL DEFAULT 'draft',
  created_by    INT NULL,
  reviewed_by   INT NULL,
  approved_by   INT NULL,
  approved_at   DATETIME NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roster_month (roster_year, roster_month, version),
  CONSTRAINT fk_ros_creator  FOREIGN KEY (created_by)  REFERENCES employees(id),
  CONSTRAINT fk_ros_reviewer FOREIGN KEY (reviewed_by) REFERENCES employees(id),
  CONSTRAINT fk_ros_approver FOREIGN KEY (approved_by) REFERENCES employees(id)
);

-- 10. roster_entries: one row per employee per day
CREATE TABLE roster_entries (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  roster_id    INT NOT NULL,
  employee_id  INT NOT NULL,
  entry_date   DATE NOT NULL,
  status       ENUM('working','weekly_off','not_required','holiday','leave','comp_off') NOT NULL,
  is_manual    BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_entry (roster_id, employee_id, entry_date),
  INDEX idx_entry_date (roster_id, entry_date),
  CONSTRAINT fk_ent_roster FOREIGN KEY (roster_id)   REFERENCES rosters(id) ON DELETE CASCADE,
  CONSTRAINT fk_ent_emp    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
);

-- 11. roster_assignments: which process each person covers on each day
CREATE TABLE roster_assignments (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  roster_id    INT NOT NULL,
  employee_id  INT NOT NULL,
  entry_date   DATE NOT NULL,
  process_id   INT NOT NULL,
  UNIQUE KEY uq_cover (roster_id, employee_id, entry_date, process_id),
  INDEX idx_cover_proc_date (roster_id, process_id, entry_date),
  CONSTRAINT fk_ra_roster FOREIGN KEY (roster_id)   REFERENCES rosters(id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_emp    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_proc   FOREIGN KEY (process_id)  REFERENCES processes(id) ON DELETE CASCADE
);

-- 12. issues: problems found by the checker
CREATE TABLE issues (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  roster_id     INT NOT NULL,
  process_id    INT NULL,
  employee_id   INT NULL,
  issue_date    DATE NULL,
  severity      ENUM('must_fix','warning','preference') NOT NULL,
  issue_type    VARCHAR(50) NOT NULL,
  message       TEXT NOT NULL,
  suggestion    TEXT NULL,
  state         ENUM('open','resolved','ignored') NOT NULL DEFAULT 'open',
  first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_new        BOOLEAN NOT NULL DEFAULT TRUE,
  INDEX idx_issue_roster (roster_id, state),
  CONSTRAINT fk_iss_roster FOREIGN KEY (roster_id)  REFERENCES rosters(id) ON DELETE CASCADE,
  CONSTRAINT fk_iss_proc   FOREIGN KEY (process_id) REFERENCES processes(id) ON DELETE SET NULL,
  CONSTRAINT fk_iss_emp    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL
);

-- 13. users: login accounts (used in the login stage)
CREATE TABLE users (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  email          VARCHAR(120) NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('manager','pod_lead','employee','brand_viewer') NOT NULL,
  employee_id    INT NULL,
  brand_id       INT NULL,
  CONSTRAINT fk_user_emp   FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_brand FOREIGN KEY (brand_id)    REFERENCES brands(id)    ON DELETE CASCADE
);

-- 14. settings: adjustable values such as the leave request window
CREATE TABLE settings (
  setting_key    VARCHAR(60) PRIMARY KEY,
  setting_value  VARCHAR(200) NOT NULL
);

-- 15. comp_off_credits: comp-offs earned and used
CREATE TABLE comp_off_credits (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  employee_id  INT NOT NULL,
  earned_on    DATE NOT NULL,
  reason       VARCHAR(200) NULL,
  approved_by  INT NULL,
  used_on      DATE NULL,
  CONSTRAINT fk_co_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_co_app FOREIGN KEY (approved_by) REFERENCES employees(id)
);
