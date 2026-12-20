const express = require('express');
const router = express.Router();
const cloudinary = require('../config/cloudinary');
const { protect, preventDemoModification } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { logEvent } = require('../utils/logger');
const { uploadImageSchema, deleteImageSchema } = require('../validators/uploadValidators');

// Scoped 12MB body parser applied ONLY to image uploads (global API remains strictly 100kb)
const uploadJsonParser = express.json({ limit: '12mb' });

/**
 * Validates real binary magic bytes of the decoded buffer
 */
const validateMagicBytes = (base64String) => {
  try {
    const rawData = base64String.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(rawData, 'base64');
    if (buffer.length < 8) return false;

    // JPEG: FF D8 FF
    const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
    // PNG: 89 50 4E 47
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
    // GIF: 47 49 46 38
    const isGif = buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38;
    // WebP: RIFF .... WEBP
    const isWebp = buffer.length > 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';

    return isJpeg || isPng || isGif || isWebp;
  } catch {
    return false;
  }
};

// POST /api/upload/image
// Accepts base64 data URL from frontend, uploads to Cloudinary, returns secure CDN URL
router.post('/image', protect, preventDemoModification, uploadJsonParser, validateBody(uploadImageSchema), asyncHandler(async (req, res) => {
  const { image } = req.body;

  // SEC-MAGIC: Verify true binary file signature (magic bytes) to defeat content-type spoofing
  if (!validateMagicBytes(image)) {
    throw new AppError(
      'Invalid image format. Please upload a valid JPEG, PNG, GIF, or WebP screenshot.',
      400,
      'INVALID_IMAGE_FILE'
    );
  }

  // Check Cloudinary environment
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError(
      'Screenshot storage is temporarily unavailable.',
      503,
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  const userId = req.user._id.toString();
  const uploadFolder = `tradejourn/${userId}`;

  try {
    const result = await cloudinary.uploader.upload(image, {
      folder: uploadFolder,
      resource_type: 'image',
      quality: 'auto:good',
      format: 'webp',
      timeout: 20000,
      transformation: [
        { width: 1920, height: 1920, crop: 'limit' }
      ]
    });

    if (!result || !result.secure_url) {
      throw new AppError('Your screenshot could not be uploaded. Please try again.', 502, 'CLOUDINARY_INVALID_RESPONSE');
    }

    return res.json({
      success: true,
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      bytes: result.bytes
    });
  } catch (err) {
    if (err instanceof AppError) throw err;

    const httpCode = Number(err?.http_code || err?.statusCode || err?.status);
    logEvent('error', 'CLOUDINARY_UPLOAD_FAILED', {
      requestId: req.requestId,
      httpCode: isNaN(httpCode) ? undefined : httpCode,
      error: err
    });

    if (err?.name === 'TimeoutError' || err?.code === 'ETIMEDOUT' || httpCode === 499 || httpCode === 504) {
      throw new AppError('Your screenshot upload timed out. Please try again.', 504, 'UPLOAD_TIMEOUT');
    }
    if (httpCode === 413 || /file size too large/i.test(err?.message || '')) {
      throw new AppError('Screenshot file is too large. Please upload a smaller image.', 413, 'PAYLOAD_TOO_LARGE');
    }
    if (httpCode === 400 || httpCode === 415) {
      throw new AppError('Unsupported screenshot format or corrupted image.', 400, 'INVALID_IMAGE_FILE');
    }
    if (httpCode === 429) {
      throw new AppError('Too many upload requests. Please wait a moment and try again.', 429, 'RATE_LIMIT_EXCEEDED');
    }
    throw new AppError('Your screenshot could not be uploaded.', 503, 'UPLOAD_SERVICE_UNAVAILABLE');
  }
}));

// DELETE /api/upload/image
// Removes image from Cloudinary
router.delete('/image', protect, preventDemoModification, validateBody(deleteImageSchema), asyncHandler(async (req, res) => {
  const { publicId } = req.body;

  if (!publicId || typeof publicId !== 'string' || publicId.includes('..') || publicId.includes('\\')) {
    throw new AppError('Valid, sanitized publicId required.', 400, 'INVALID_PUBLIC_ID');
  }

  // SEC-07 Hardening: Prevent IDOR - ensure users can only delete their own Cloudinary assets
  const userId = req.user._id.toString();
  const expectedPrefix = `tradejourn/${userId}/`;

  if (!publicId.startsWith(expectedPrefix) && req.user.role !== 'admin') {
    throw new AppError('Access denied: You do not have permission to delete this asset.', 403, 'FORBIDDEN');
  }

  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError('Screenshot storage is temporarily unavailable.', 503, 'CLOUDINARY_NOT_CONFIGURED');
  }

  try {
    await cloudinary.uploader.destroy(publicId);
    return res.json({ success: true, message: 'Image deleted successfully' });
  } catch (err) {
    logEvent('error', 'CLOUDINARY_DELETE_FAILED', {
      requestId: req.requestId,
      error: err
    });
    throw new AppError('Screenshot removal failed. Please try again later.', 503, 'UPLOAD_SERVICE_UNAVAILABLE');
  }
}));

module.exports = router;
