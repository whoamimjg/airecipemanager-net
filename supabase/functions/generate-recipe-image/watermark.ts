import jpeg from "npm:jpeg-js@0.4.4";
import { decode, encode } from "npm:fast-png@6.2.0";

// Grayscale "AI generated" lettering. No runtime font downloads.
const mask = decode(Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAALQAAAAmCAAAAABICO6mAAADy0lEQVR4nO1WbWxTVRh+2g4G27qx0aggduOHhslYBhKREUM0GRIom0yDBIGskBBIwLj4FbU/xJiQgAEMBIwJGGKiI4EwWBAyYbKqiPsAogb5MLIBhowPu9mta2vXx5xzu43T25twCUyI90n65n3v85xznntu73suYMGCBQsWLAwdfiL78hP5avIKhhqbyU9TEnbDIYVPA3Yv7jXce8yPMTZdJYLXmL8rcFSf8ZgfZWjKsQRdDXCX4Z5i8sZM3EXTL4zBwS+B5bgPYTcivMC+2hgqXCm4+d91/33MU0VuFZWnPhC+8MlYkVaRm92fXYm0fZyDJMpHvrm2LdQ6GmmvNQX7upqr04CaZiCdLFClwKLj3Z37i03fTF6YvVk4Qlbru8dHlGjRTG/QqhtTNdP+gCxPOJIoH/kLyQZgj3aV+4AaLStQpdgi81CzUfcwwmryALCK/FVn+nky/r5r0nFK06+Sl2dme6O8mCFNs3XKyJUky5IoH8mdOROLUUn63RlzouTjwFQyLOZUpOVk3Od68nuaNd1CeoGH+8hpyaZryV0Acruk6TPkSwC2kVXSdHw8gFPyCSmUj4zmieEHySnaArMHTSvSw2SNWCBosk8XPYW+OqDjhxSv4rPAXgCBelE8Wgg0Qv60RtN+UQQgS0+d/UvEuTbbJc9a/2QgY2BKVTod2C0W8BvtaFrqy17AcV1LF1b3KNTwPOCySNpEEEdmQjhBxpsiRACHnrqmFcvWlGgJB+ZUpCOyEwtcMjKdeqfTFg/mzgUqJ94wiXSlApwyxgbs6KgeGT/cURJveO+ZH4G4fk4hFYMlNczcTs956JZi+ecK1xvIRf4pAKJR4U8A2cGUk+iomAhZbwGeQ8DwW00r0sgNF/JPihPe3E57gcM2icXADO3hDqAReBHAmFmi+KMdEMlO8t2kSXQURXhsBPgtkPUEYJP3YddJjwHzAYybCTNwReVbLJARJDeo3eM5Mv5OXkmr1vLWkFdnZ1ZEGciV3eOEkNSQHyRRPlJ+Gjmj5EZn0VGSrwBuksUFI1VpaZx8w1nUZK7lvU5GRiXyL8iOYerhsk72/th5cgtg36UdC2GxL6pphfIlTGO9dvGqtv+/i3yaKsXbWnHUlOnTZF1/PotkZdL39KKmUOfXpVvJTaJ6+dC1fzp2y0NXNa1Qvn7TtmUnuzu/mVdGtgCYdCQU+q1UlQJz/T3BxvKFZg+X28C2hLOhh/3Ohz4CnMODgh0ky9NHLY2wu/+Pf/9jejjxmRZfgQcHhdt/7or1tn814782YsGCBQv/A/wLTFleUvMHj7UAAAAASUVORK5CYII="), c => c.charCodeAt(0)));

export function watermark(bytes: Uint8Array, mime: string) {
  const jpg = mime === "image/jpeg" || mime === "image/jpg";
  if (!jpg && mime !== "image/png") throw new Error("Unsupported generated image format");
  const image = jpg
    ? { ...jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 6 }), channels: 4, depth: 8 }
    : decode(bytes);
  const { width, height, channels, data } = image;
  if (image.depth !== 8 || channels < 3 || width < 128 || height < 48) {
    throw new Error("Unexpected generated image dimensions or color format");
  }

  const margin = Math.round(Math.min(width, height) * 0.016);
  const w = Math.min(width - 2 * margin, Math.max(105, Math.round(width * 0.16)));
  const h = Math.round(w * mask.height / mask.width);
  const radius = h / 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(0, radius - Math.min(x, w - x - 1));
      const dy = Math.max(0, radius - Math.min(y, h - y - 1));
      if (dx * dx + dy * dy > radius * radius) continue;
      const i = ((height - margin - h + y) * width + width - margin - w + x) * channels;
      const alpha = mask.data[Math.floor(y * mask.height / h) * mask.width + Math.floor(x * mask.width / w)] / 255;
      for (let c = 0; c < 3; c++) {
        data[i+c] = Math.round(data[i+c] * 0.42 * (1 - alpha) + 255 * alpha);
      }
      if (channels === 4) data[i+3] = 255;
    }
  }
  return jpg ? new Uint8Array(jpeg.encode({width, height, data: new Uint8Array(data)}, 94).data)
    : encode({ width, height, channels, data: new Uint8Array(data) });
}
