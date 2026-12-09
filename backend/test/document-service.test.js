const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createDocumentService } = require('../src/services/document-service');

function createRepository(overrides = {}) {
  const rows = [];
  let nextId = 1;
  return {
    rows,
    async findDocuments(query) {
      return {
        rows: rows.slice(0, query.limit),
        total: rows.length,
        page: query.page,
        limit: query.limit
      };
    },
    async findDocumentFilters() {
      return {
        universities: ['Trường Đại học Nguyễn Tất Thành'],
        academicYears: ['2025-2026'],
        subjects: [{ code: 'IT3020', name: 'Lập trình Web' }]
      };
    },
    async create(userId, input, file) {
      const row = {
        id: nextId++,
        user_id: userId,
        university: input.university,
        academic_year: input.academicYear,
        subject_code: input.subjectCode,
        subject_name: input.subjectName,
        title: input.title,
        description: input.description,
        category: input.category,
        original_name: file.originalName,
        storage_name: file.storageName,
        mime_type: file.mimeType,
        file_size: file.size,
        source_url: file.sourceUrl,
        created_at: new Date('2026-11-24T05:00:00.000Z'),
        uploader_name: 'Nguyen Van A',
        uploader_university: 'Trường Đại học Nguyễn Tất Thành',
        uploader_student_year: 2
      };
      rows.push(row);
      return row;
    },
    async findById(id) {
      return rows.find(row => String(row.id) === String(id)) || null;
    },
    async deleteByIdAndOwner(id, userId) {
      const idx = rows.findIndex(
        row => String(row.id) === String(id) && String(row.user_id) === String(userId)
      );
      if (idx === -1) return false;
      rows.splice(idx, 1);
      return true;
    },
    async setBookmark() {},
    ...overrides
  };
}

async function createStorageDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'personalplanner-docs-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

test('Document service stores a validated file and returns list/download metadata', async t => {
  const storageDirectory = await createStorageDirectory(t);
  const repository = createRepository();
  const service = createDocumentService({ repository, storageDirectory });
  const fileBuffer = Buffer.from('%PDF-1.7\nsample document');

  const created = await service.createDocument('17', {
    subjectCode: 'IT3020',
    subjectName: 'Lập trình Web',
    title: 'Đề cương ôn tập',
    university: 'Trường Đại học Nguyễn Tất Thành',
    academicYear: '2025-2026',
    description: 'Cuối kỳ',
    category: 'summaries'
  }, {
    originalname: 'de-cuong.pdf',
    mimetype: 'application/pdf',
    size: fileBuffer.length,
    buffer: fileBuffer
  });

  assert.equal(created.id, 'doc_1');
  assert.equal(created.subjectCode, 'IT3020');
  assert.equal(created.fileName, 'de-cuong.pdf');
  assert.equal(created.uploaderUniversity, 'Trường Đại học Nguyễn Tất Thành');
  assert.equal(created.uploaderStudentYear, 2);
  assert.match(created.downloadUrl, /\/api\/documents\/doc_1\/file$/);

  const file = await service.getDocumentFile(created.id);
  assert.equal(file.fileName, 'de-cuong.pdf');
  assert.deepEqual(await fs.readFile(file.filePath), fileBuffer);

  const list = await service.listDocuments('17', { page: 1, limit: 12 });
  assert.equal(list.documents.length, 1);
  assert.equal(list.pagination.total, 1);
  assert.deepEqual(await service.getDocumentFilters(), {
    universities: ['Trường Đại học Nguyễn Tất Thành'],
    academicYears: ['2025-2026'],
    subjects: [{ code: 'IT3020', name: 'Lập trình Web' }],
    studentYears: [1, 2, 3, 4]
  });
});

test('Document service stores and removes bookmarks for an existing document', async () => {
  const calls = [];
  const repository = createRepository({
    async findById(id) {
      return id === '31' ? { id, title: 'Tài liệu' } : null;
    },
    async setBookmark(...args) {
      calls.push(args);
    }
  });
  const service = createDocumentService({ repository });

  assert.deepEqual(await service.setBookmark('17', 'doc_31', true), {
    id: 'doc_31',
    isBookmarked: true
  });
  assert.deepEqual(await service.setBookmark('17', 'doc_31', false), {
    id: 'doc_31',
    isBookmarked: false
  });
  assert.deepEqual(calls, [['17', '31', true], ['17', '31', false]]);
  await assert.rejects(
    () => service.setBookmark('17', 'doc_99', true),
    error => error.code === 'NOT_FOUND' && error.status === 404
  );
});

test('Document service rejects a file whose content does not match its extension', async t => {
  const storageDirectory = await createStorageDirectory(t);
  const service = createDocumentService({ repository: createRepository(), storageDirectory });

  await assert.rejects(
    () => service.createDocument('17', {
      subjectCode: 'IT3020',
      subjectName: 'Lập trình Web',
      title: 'Tài liệu giả mạo',
      university: 'Trường Đại học Nguyễn Tất Thành',
      academicYear: '2025-2026',
      category: 'lecture_notes'
    }, {
      originalname: 'malware.pdf',
      mimetype: 'application/pdf',
      size: 8,
      buffer: Buffer.from('not a pdf')
    }),
    error => error.code === 'INVALID_DOCUMENT_FILE' && error.status === 400
  );
  assert.deepEqual(await fs.readdir(storageDirectory), []);
});

test('Document service rejects requests without an uploaded file', async () => {
  const service = createDocumentService({ repository: createRepository() });
  await assert.rejects(
    () => service.createDocument('17', {}, null),
    error => error.code === 'FILE_REQUIRED' && error.status === 400
  );
});

test('Document service removes a stored file if database insertion fails', async t => {
  const storageDirectory = await createStorageDirectory(t);
  const repository = createRepository({
    async create() {
      throw new Error('database unavailable');
    }
  });
  const service = createDocumentService({ repository, storageDirectory });

  await assert.rejects(
    () => service.createDocument('17', {
      subjectCode: 'IT3020',
      subjectName: 'Lập trình Web',
      title: 'Ghi chú tuần 1',
      university: 'Trường Đại học Nguyễn Tất Thành',
      academicYear: '2025-2026',
      category: 'lecture_notes'
    }, {
      originalname: 'notes.pdf',
      mimetype: 'application/pdf',
      size: 14,
      buffer: Buffer.from('%PDF-1.7 notes')
    }),
    /database unavailable/
  );
  assert.deepEqual(await fs.readdir(storageDirectory), []);
});

test('Document service stores a PPTX and external HTTPS link without local files', async t => {
  const storageDirectory = await createStorageDirectory(t);
  const repository = createRepository();
  const service = createDocumentService({ repository, storageDirectory });

  const pptx = await service.createDocument('17', {
    subjectCode: 'IT3020',
    subjectName: 'Lập trình Web',
    title: 'Slide bài giảng',
    university: 'Trường Đại học Nguyễn Tất Thành',
    academicYear: '2025-2026',
    category: 'lecture_notes'
  }, {
    originalname: 'slides.pptx',
    mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    size: 5,
    buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])
  });
  assert.equal(pptx.fileName, 'slides.pptx');
  assert.equal(pptx.mimeType, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  const pptxFile = await service.getDocumentFile(pptx.id);
  assert.equal(pptxFile.fileName, 'slides.pptx');

  const link = await service.createDocument('17', {
    subjectCode: 'IT3020',
    subjectName: 'Lập trình Web',
    title: 'Tài liệu trực tuyến',
    university: 'Trường Đại học Nguyễn Tất Thành',
    academicYear: '2025-2026',
    sourceUrl: 'https://example.com/notes',
    category: 'lecture_notes'
  });
  assert.equal(link.sourceUrl, 'https://example.com/notes');
  assert.equal(link.downloadUrl, 'https://example.com/notes');
  assert.equal(link.fileSize, null);
  assert.equal((await fs.readdir(storageDirectory)).length, 1);
  await assert.rejects(
    () => service.createDocument('17', {
      subjectCode: 'IT3020',
      subjectName: 'Lập trình Web',
      title: 'Nguồn không hợp lệ',
      university: 'Trường Đại học Nguyễn Tất Thành',
      academicYear: '2025-2026',
      sourceUrl: 'https://example.com/notes',
      category: 'lecture_notes'
    }, {
      originalname: 'notes.pdf',
      mimetype: 'application/pdf',
      size: 12,
      buffer: Buffer.from('%PDF-1.7 data')
    }),
    error => error.code === 'RESOURCE_CONFLICT' && error.status === 400
  );
});

test('Document service caches filters for 300s, blocks non-owner delete, and deletes physical file + invalidates cache for owner', async t => {
  const storageDirectory = await createStorageDirectory(t);
  const repository = createRepository();
  const cacheStore = new Map();
  let filterDbCalls = 0;
  repository.findDocumentFilters = async () => {
    filterDbCalls += 1;
    return {
      universities: ['NTTU'],
      academicYears: ['2025-2026'],
      subjects: [{ code: 'IT3020', name: 'Lập trình Web' }]
    };
  };
  const redisClient = {
    isReady: true,
    async get(key) {
      return cacheStore.has(key) ? cacheStore.get(key) : null;
    },
    async setEx(key, ttl, value) {
      assert.equal(ttl, 300);
      cacheStore.set(key, value);
    },
    async del(key) {
      cacheStore.delete(key);
    }
  };

  const service = createDocumentService({ repository, redisClient, storageDirectory });

  // Cache MISS then HIT
  await service.getDocumentFilters();
  await service.getDocumentFilters();
  assert.equal(filterDbCalls, 1);

  // Creating a document invalidates filters cache
  const created = await service.createDocument('17', {
    subjectCode: 'IT3020',
    subjectName: 'Lập trình Web',
    title: 'Đề thi cuối kỳ',
    university: 'NTTU',
    academicYear: '2025-2026',
    category: 'past_exams'
  }, {
    originalname: 'de-thi.pdf',
    mimetype: 'application/pdf',
    size: 14,
    buffer: Buffer.from('%PDF-1.7 exam!')
  });
  assert.equal(cacheStore.size, 0);
  assert.equal((await fs.readdir(storageDirectory)).length, 1);

  // Re-populate cache
  await service.getDocumentFilters();
  assert.equal(filterDbCalls, 2);
  assert.equal(cacheStore.size, 1);

  // Non-owner cannot delete (403 FORBIDDEN)
  await assert.rejects(
    () => service.deleteDocument('99', created.id),
    err => err.status === 403 && err.code === 'FORBIDDEN'
  );
  assert.equal((await fs.readdir(storageDirectory)).length, 1);

  // Owner deletes document -> removes physical file and invalidates filters cache
  const deletedRes = await service.deleteDocument('17', created.id);
  assert.deepEqual(deletedRes, { id: 'doc_1', deleted: true });
  assert.equal((await fs.readdir(storageDirectory)).length, 0);
  assert.equal(cacheStore.size, 0);
});
