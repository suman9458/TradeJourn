/**
 * Client-side Image Optimization & Cloudinary Upload Utility for TradeJourn
 * Scales high-resolution trading charts & screenshots down to optimal storage size
 * while enforcing client-side validation and surfacing upload failures clearly.
 */
import { api } from '../services/api.js';

export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml'
];
export const MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export const compressImageFile = (file, maxWidth = 1600, maxHeight = 1600, quality = 0.85) => {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (!file.type || !file.type.startsWith('image/')) {
      return reject(new Error('Unsupported file format. Please select a PNG, JPG, WebP, or GIF image.'));
    }
    if (typeof file.size === 'number' && file.size > MAX_RAW_IMAGE_BYTES) {
      return reject(new Error('Screenshot file is too large. Please select an image under 10 MB.'));
    }

    if (typeof FileReader === 'undefined') {
      return reject(new Error('Image processing is not supported in this environment.'));
    }

    // For GIFs or SVGs, read directly as data URL to preserve vector/frames
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Unable to read the selected screenshot file.'));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // If dimensions are within bounds and file is small (< 400KB), return original
        if (width <= maxWidth && height <= maxHeight && file.size < 400 * 1024) {
          return resolve(e.target.result);
        }

        // Scale proportionally if too large
        if (width > maxWidth || height > maxHeight) {
          if (width / maxWidth > height / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Try WebP first for optimal compression
        try {
          const webpData = canvas.toDataURL('image/webp', quality);
          if (webpData.startsWith('data:image/webp')) {
            return resolve(webpData);
          }
        } catch {
          // Ignore browser WebP encoding absence and fall back to JPEG
        }

        const jpegData = canvas.toDataURL('image/jpeg', quality);
        resolve(jpegData);
      };

      img.onerror = () => reject(new Error('Your screenshot could not be processed. Please choose another image.'));
      img.src = e.target.result;
    };

    reader.onerror = () => reject(new Error('Your screenshot could not be read.'));
    reader.readAsDataURL(file);
  });
};

/**
 * Compresses an image and uploads it to Cloudinary CDN via the backend.
 * Throws a user-friendly error when upload fails so callers never silently
 * embed oversized broken blobs or File objects into trade payloads.
 */
export const processAndUploadChartImage = async (fileOrUrl, options = {}) => {
  if (!fileOrUrl) return '';

  // Pass through existing HTTP/HTTPS image URLs directly
  if (typeof fileOrUrl === 'string' && (fileOrUrl.startsWith('http://') || fileOrUrl.startsWith('https://'))) {
    return fileOrUrl;
  }

  let dataUrl;
  if (typeof fileOrUrl === 'string') {
    dataUrl = fileOrUrl;
  } else {
    dataUrl = await compressImageFile(fileOrUrl);
  }

  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('Your screenshot could not be uploaded.');
  }

  try {
    const res = await api.uploadImage(dataUrl);
    if (res && res.success && res.url) {
      return res.url;
    }
    throw new Error('Your screenshot could not be uploaded.');
  } catch (uploadErr) {
    if (
      options.allowInlineFallback === true &&
      uploadErr?.code === 'DEMO_READ_ONLY' &&
      dataUrl.length <= 65000
    ) {
      return dataUrl;
    }

    if (uploadErr?.status === 413) {
      throw new Error('Your screenshot is too large to upload. Please select a smaller image.');
    }
    if (uploadErr?.code === 'DEMO_READ_ONLY') {
      throw new Error('Demo accounts cannot upload permanent screenshots. Please sign in to upload charts.');
    }
    if (uploadErr?.code === 'NETWORK_ERROR' || uploadErr?.code === 'REQUEST_TIMEOUT') {
      throw new Error('Your screenshot could not be uploaded. Please check your connection and try again.');
    }
    throw new Error('Your screenshot could not be uploaded.');
  }
};

/**
 * Safely extracts up to 3 image URLs from any trade object,
 * seamlessly bridging newer `images` arrays and legacy single `screenshotUrl`/`imageUrl`.
 */
export const getTradeImages = (trade) => {
  if (!trade) return [];
  if (Array.isArray(trade.images) && trade.images.length > 0) {
    const list = trade.images
      .filter((img) => typeof img === 'string' && img.trim() !== '')
      .slice(0, 3);
    if (list.length > 0) return list;
  }
  const fallback = trade.screenshotUrl || trade.imageUrl;
  if (fallback && typeof fallback === 'string' && fallback.trim() !== '') {
    return [fallback.trim()];
  }
  return [];
};

/**
 * Batch processes up to the remaining allowed image count (maximum 3 total).
 * Surfaces clear error when any screenshot upload fails cleanly.
 */
export const processAndUploadMultipleImages = async (filesOrUrls, currentCount = 0, maxTotal = 3, options = {}) => {
  if (!filesOrUrls) return [];
  const items = Array.isArray(filesOrUrls) ? filesOrUrls : Array.from(filesOrUrls);
  const remainingSlots = Math.max(0, maxTotal - currentCount);
  const toProcess = items.slice(0, remainingSlots);

  const results = [];
  let firstError = null;

  for (const item of toProcess) {
    try {
      const url = await processAndUploadChartImage(item, options);
      if (url) results.push(url);
    } catch (err) {
      if (!firstError) firstError = err;
    }
  }

  if (results.length === 0 && firstError) {
    throw firstError;
  }
  if (firstError) {
    const partialError = new Error(firstError.message || 'Your screenshot could not be uploaded.');
    partialError.partialResults = results;
    throw partialError;
  }

  return results;
};

/**
 * Center-crops an image file to a 512x512 WebP avatar data URL and uploads
 * to Cloudinary CDN when configured, falling back to compressed data URL.
 */
export const cropAvatarImageFile = (file) => {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('Please select an image file (PNG, JPG, WEBP)'));
      return;
    }
    if (typeof file.size === 'number' && file.size > MAX_RAW_IMAGE_BYTES) {
      reject(new Error('Image is too large. Please select an image under 10MB'));
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const targetSize = 512;
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');

        const minDim = Math.min(img.width, img.height);
        const startX = (img.width - minDim) / 2;
        const startY = (img.height - minDim) / 2;

        ctx.drawImage(img, startX, startY, minDim, minDim, 0, 0, targetSize, targetSize);
        resolve(canvas.toDataURL('image/webp', 0.88));
      };
      img.onerror = () => reject(new Error('Failed to load image file'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Failed to read file from disk'));
    reader.readAsDataURL(file);
  });
};

export const uploadAvatarImage = async (file) => {
  const compressedDataUrl = await cropAvatarImageFile(file);
  try {
    const uploadRes = await api.uploadImage(compressedDataUrl);
    if (uploadRes?.url) {
      return uploadRes.url;
    }
  } catch {
    // Fall back gracefully to direct compressed WebP data URL
  }
  return compressedDataUrl;
};
