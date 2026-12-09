const fs = require('node:fs');
const { asyncHandler } = require('../utils/async-handler');
const { toDatabaseId } = require('../utils/public-id');

function parseByteRange(rangeHeader, totalSize) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader || '').trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  let start;
  let end;
  if (!rawStart) {
    const suffixLength = Number(rawEnd);
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Number(rawEnd) : totalSize - 1;
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    start >= totalSize
  ) {
    return { unsatisfiable: true };
  }

  return {
    start,
    end: Math.min(end, totalSize - 1)
  };
}

function buildContentDispositionHeader(fileName) {
  const safeAscii = String(fileName || 'document')
    .replace(/["\\\r\n]/g, '_');
  return `attachment; filename="${safeAscii}"`;
}

function createDocumentController(documentService) {
  const listDocuments = asyncHandler(async (req, res) => {
    const data = await documentService.listDocuments(req.user.id, req.query);
    res.json({ data });
  });

  const listDocumentFilters = asyncHandler(async (_req, res) => {
    const data = await documentService.getDocumentFilters();
    res.json({ data });
  });

  const createDocument = asyncHandler(async (req, res) => {
    const data = await documentService.createDocument(req.user.id, req.body, req.file);
    res.status(201).json({ data });
  });

  const deleteDocument = asyncHandler(async (req, res) => {
    const data = await documentService.deleteDocument(req.user.id, req.params.id);
    res.json({ data });
  });

  const setBookmark = isBookmarked => asyncHandler(async (req, res) => {
    const data = await documentService.setBookmark(
      req.user.id,
      req.params.id,
      isBookmarked
    );
    res.json({ data });
  });

  const downloadDocument = asyncHandler(async (req, res, next) => {
    const file = await documentService.getDocumentFile(
      toDatabaseId(req.params.id, 'document')
    );
    const stat = await fs.promises.stat(file.filePath);
    const totalSize = stat.size;

    res.set('Content-Type', file.mimeType);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Accept-Ranges', 'bytes');
    res.set('Content-Disposition', buildContentDispositionHeader(file.fileName));

    const rangeHeader = req.get('range');
    if (rangeHeader && totalSize > 0) {
      const parsedRange = parseByteRange(rangeHeader, totalSize);
      if (parsedRange && parsedRange.unsatisfiable) {
        res.set('Content-Range', `bytes */${totalSize}`);
        res.status(416).end();
        return;
      }
      if (parsedRange) {
        const { start, end } = parsedRange;
        const chunkLength = end - start + 1;
        res.status(206);
        res.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.set('Content-Length', String(chunkLength));
        const partialStream = fs.createReadStream(file.filePath, { start, end });
        partialStream.on('error', err => {
          if (!res.headersSent) next(err);
          else res.destroy(err);
        });
        partialStream.pipe(res);
        return;
      }
    }

    res.status(200);
    res.set('Content-Length', String(totalSize));
    const fullStream = fs.createReadStream(file.filePath);
    fullStream.on('error', err => {
      if (!res.headersSent) next(err);
      else res.destroy(err);
    });
    fullStream.pipe(res);
  });

  return {
    listDocuments,
    listDocumentFilters,
    createDocument,
    deleteDocument,
    setBookmark: setBookmark(true),
    removeBookmark: setBookmark(false),
    downloadDocument
  };
}

module.exports = { createDocumentController, parseByteRange };
