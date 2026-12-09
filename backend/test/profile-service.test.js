const test = require('node:test');
const assert = require('node:assert/strict');
const { createProfileService } = require('../src/services/profile-service');

test('profile updates accept unchanged values and return the canonical user', async () => {
  let committed = false;
  const executedStatements = [];
  const connection = {
    async beginTransaction() {},
    async commit() { committed = true; },
    async rollback() {},
    release() {},
    async execute(sql, params) {
      executedStatements.push({ sql, params });
      return [{ affectedRows: 0 }, []];
    }
  };
  const pool = {
    async getConnection() { return connection; },
    async execute() {
      return [[{
        id: '7',
        full_name: 'Student',
        email: 'student@example.com',
        student_id: null,
        student_year: 2,
        major: null,
        university: null,
        avatar: null,
        preferred_hours: {
          morning: { start: '08:00', end: '11:30', active: true },
          afternoon: { start: '14:00', end: '17:30', active: false },
          evening: { start: '19:30', end: '22:00', active: false }
        },
        break_minutes: 15,
        timezone: 'Asia/Ho_Chi_Minh',
        email_reminder: 1,
        browser_reminder: 1
      }], []];
    }
  };
  const service = createProfileService({ pool });

  const user = await service.updateProfile('7', { breakMinutes: 15, studentYear: 2 });

  assert.equal(committed, true);
  assert.equal(user.id, 'usr_7');
  assert.equal(user.breakMinutes, 15);
  assert.equal(user.studentYear, 2);
  assert.deepEqual(executedStatements[0], {
    sql: 'UPDATE users SET student_year = ? WHERE id = ?',
    params: [2, '7']
  });
});

test('profile updates to university or fullName invalidate marketplace and course review summary caches', async () => {
  const deletedKeys = [];
  let currentUniversity = 'UIT - VNUHCM';
  let currentFullName = 'Nguyen Van A';

  const authRepository = {
    async findUserProfileById() {
      return {
        id: '7',
        full_name: currentFullName,
        email: 'student@example.com',
        student_id: null,
        student_year: 2,
        major: 'IT',
        university: currentUniversity,
        avatar: null,
        preferred_hours: {
          morning: { start: '08:00', end: '11:30', active: true },
          afternoon: { start: '14:00', end: '17:30', active: false },
          evening: { start: '19:30', end: '22:00', active: false }
        },
        break_minutes: 15,
        timezone: 'Asia/Ho_Chi_Minh',
        email_reminder: 1,
        browser_reminder: 1
      };
    },
    async updateUserProfileById(_userId, input) {
      if (input.university !== undefined) currentUniversity = input.university;
      if (input.fullName !== undefined) currentFullName = input.fullName;
    }
  };

  const pool = {
    async execute(sql) {
      if (sql.includes('FROM course_reviews')) {
        return [[{ subject_id: '41' }], []];
      }
      return [[], []];
    }
  };

  const redisClient = {
    isReady: true,
    async del(key) {
      deletedKeys.push(key);
    }
  };

  const service = createProfileService({ pool, authRepository, redisClient });
  await service.updateProfile('7', {
    fullName: 'Nguyen Van B',
    university: 'Trường Đại học Nguyễn Tất Thành'
  });

  assert.deepEqual(deletedKeys, [
    'marketplace:items:latest:page1',
    'review:subject:41:summary',
    'review:subject:41:uni:uit - vnuhcm:summary',
    'review:subject:41:uni:trường đại học nguyễn tất thành:summary'
  ]);
});
