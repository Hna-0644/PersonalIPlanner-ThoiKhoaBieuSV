const jwt = require('jsonwebtoken');
const { AppError } = require('../utils/app-error');
const { toDatabaseId } = require('../utils/public-id');

function verifyBearerToken(req, secret) {
  const authorization = req.get('authorization') || '';
  const [scheme, token] = authorization.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return { status: 'missing', user: null };
  }

  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: 'personalplanner-api',
      audience: 'personalplanner-client'
    });
    if (!payload.sub) {
      throw new Error('Token subject is missing');
    }
    return { status: 'valid', user: { id: toDatabaseId(payload.sub, 'user') } };
  } catch {
    return { status: 'invalid', user: null };
  }
}

function createOptionalAuthenticate(secret) {
  return function optionalAuthenticate(req, _res, next) {
    const result = verifyBearerToken(req, secret);
    req.user = result.status === 'valid' ? result.user : null;
    return next();
  };
}

function createAuthenticate(secret) {
  function authenticate(req, _res, next) {
    const result = verifyBearerToken(req, secret);
    if (result.status === 'missing') {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.'));
    }
    if (result.status === 'invalid') {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'));
    }
    req.user = result.user;
    return next();
  }

  authenticate.optional = createOptionalAuthenticate(secret);
  return authenticate;
}

module.exports = { createAuthenticate, createOptionalAuthenticate };
