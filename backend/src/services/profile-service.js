const { AppError } = require('../utils/app-error');
const { mapUser } = require('./auth-service');
const { createAuthRepository } = require('../repositories/auth-repository');
const { LATEST_PAGE1_CACHE_KEY } = require('./marketplace-service');
const { getReviewSummaryCacheKey } = require('./community-service');

function createProfileService({ pool, authRepository, redisClient }) {
  const repository = authRepository || createAuthRepository({ pool });

  async function getProfile(userId) {
    const row = await repository.findUserProfileById(userId);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng.');
    return mapUser(row);
  }

  async function invalidateAuthorCaches(userId, previousRow, updatedUser) {
    if (!redisClient || redisClient.isReady === false || typeof redisClient.del !== 'function') {
      return;
    }

    const keysToDelete = new Set([LATEST_PAGE1_CACHE_KEY]);
    const oldUniversity = previousRow?.university ? String(previousRow.university).trim() : '';
    const newUniversity = updatedUser?.university ? String(updatedUser.university).trim() : '';

    try {
      let reviewedSubjectIds = [];
      if (pool && typeof pool.execute === 'function') {
        const [rows] = await pool.execute(
          'SELECT DISTINCT subject_id FROM course_reviews WHERE user_id = ?',
          [userId]
        );
        if (Array.isArray(rows)) {
          reviewedSubjectIds = rows
            .map(row => row?.subject_id)
            .filter(id => id !== null && id !== undefined);
        }
      }

      for (const subjectId of reviewedSubjectIds) {
        keysToDelete.add(getReviewSummaryCacheKey(subjectId));
        if (oldUniversity) {
          keysToDelete.add(getReviewSummaryCacheKey(subjectId, oldUniversity));
        }
        if (newUniversity) {
          keysToDelete.add(getReviewSummaryCacheKey(subjectId, newUniversity));
        }
      }

      if (reviewedSubjectIds.length === 0 && typeof redisClient.keys === 'function') {
        const matchedKeys = await redisClient.keys('review:subject:*:summary');
        if (Array.isArray(matchedKeys)) {
          for (const key of matchedKeys) {
            keysToDelete.add(key);
          }
        }
      }
    } catch (error) {
      console.error('Failed to resolve review summary cache keys on profile update:', error);
    }

    for (const key of keysToDelete) {
      try {
        await redisClient.del(key);
      } catch (error) {
        console.error(`Failed to delete cache key ${key} on profile update:`, error);
      }
    }
  }

  async function updateProfile(userId, input) {
    const tracksAuthorFields =
      Object.hasOwn(input || {}, 'university') || Object.hasOwn(input || {}, 'fullName');
    const previousRow = tracksAuthorFields
      ? await repository.findUserProfileById(userId)
      : null;

    await repository.updateUserProfileById(userId, input);
    const updatedUser = await getProfile(userId);

    if (tracksAuthorFields && previousRow) {
      const prevFullName = previousRow.full_name ?? null;
      const prevUniversity = previousRow.university ?? null;
      const fullNameChanged = prevFullName !== (updatedUser.fullName ?? null);
      const universityChanged = prevUniversity !== (updatedUser.university ?? null);

      if (fullNameChanged || universityChanged) {
        await invalidateAuthorCaches(userId, previousRow, updatedUser);
      }
    }

    return updatedUser;
  }

  return { getProfile, updateProfile };
}

module.exports = { createProfileService };
