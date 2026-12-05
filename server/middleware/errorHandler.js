const errorHandler = (err, req, res, next) => {
  console.error('API Error:', err);

  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message || 'Internal Server Error';

  // Handle Mongoose Bad ObjectId
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    statusCode = 404;
    message = 'Resource not found';
  }

  // Handle Mongoose Duplicate Key
  if (err.code === 11000) {
    statusCode = 400;
    message = 'Duplicate field value entered';
  }

  // Handle Mongoose Validation Error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map(val => val.message).join(', ');
  }

  // Handle MongoDB Connection / Server Selection / ECONNRESET (Atlas IP Whitelist issue)
  if (
    err.name === 'MongoServerSelectionError' ||
    err.code === 'ECONNRESET' ||
    (err.message && (err.message.includes('ECONNRESET') || err.message.includes('buffering timed out')))
  ) {
    statusCode = 503;
    message = 'Database unreachable (MongoDB Atlas IP access restricted or network dropped). Please whitelist your IP in MongoDB Atlas (Network Access -> Add 0.0.0.0/0) or check your connection.';
  }

  res.status(statusCode).json({
    success: false,
    message,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack
  });
};

module.exports = { errorHandler };
