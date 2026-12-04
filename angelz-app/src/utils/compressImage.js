const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;
const WEBP_QUALITY = 0.8;
const SKIP_UNDER_BYTES = 150 * 1024; // 150 KB

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function hasTransparency(ctx, width, height) {
  try {
    const { data } = ctx.getImageData(0, 0, width, height);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
  } catch {
    return true;
  }
  return false;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses an image File in the browser before uploading via FormData.
 * Resizes images larger than 1600px and re-encodes JPEG/WebP (or opaque PNG -> JPEG)
 * without ever increasing file size.
 */
export async function compressImageFile(file) {
  if (!(file instanceof File)) return file;
  if (!file.type || !file.type.startsWith("image/")) return file;
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;

  try {
    const img = await loadImageElement(file);
    const origWidth = img.naturalWidth || img.width;
    const origHeight = img.naturalHeight || img.height;
    if (!origWidth || !origHeight) return file;

    const maxSide = Math.max(origWidth, origHeight);
    if (maxSide <= MAX_DIMENSION && file.size <= SKIP_UNDER_BYTES) {
      return file;
    }

    const scale = maxSide > MAX_DIMENSION ? MAX_DIMENSION / maxSide : 1;
    const targetWidth = Math.max(1, Math.round(origWidth * scale));
    const targetHeight = Math.max(1, Math.round(origHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let outputMime = file.type;
    let outputName = file.name;
    let quality = JPEG_QUALITY;

    if (file.type === "image/png") {
      if (!hasTransparency(ctx, targetWidth, targetHeight)) {
        outputMime = "image/jpeg";
        outputName = file.name.replace(/\.png$/i, ".jpg");
        if (!/\.jpe?g$/i.test(outputName)) outputName += ".jpg";
      } else {
        quality = undefined;
      }
    } else if (file.type === "image/webp") {
      quality = WEBP_QUALITY;
    } else {
      outputMime = "image/jpeg";
      if (!/\.(jpe?g)$/i.test(outputName)) {
        outputName = outputName.replace(/\.[^.]+$/, "") + ".jpg";
      }
    }

    const blob = await canvasToBlob(canvas, outputMime, quality);
    if (!blob || blob.size >= file.size) {
      return file;
    }

    return new File([blob], outputName, {
      type: outputMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}
