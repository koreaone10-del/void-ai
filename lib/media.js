// lib/media.js — معالجة الوسائط في المتصفح (قبل أي رفع أو إرسال).
// القاعدة من البحث: صورة ≤1024px / ≤1MB JPEG، 4 صور كحد أقصى لكل رسالة.
// الفيديو: استخراج إطارات 1fps (4–8 إطارات ≤1024px) وإرسالها كصور.
// لا يمرّ أي بايت فيديو عبر الخادم في v1.
// لا يوجد فيديو أصلي في وضع بلا مفاتيح (Gemini Files API يحتاج مفتاحاً،
// والمستخدم رفض المفاتيح) — الفيديو هنا إطارات مستخرجة في المتصفح فقط.

export const MAX_IMAGES_PER_MESSAGE = 4;
export const MAX_IMAGE_DIM = 1024;
export const MAX_IMAGE_BYTES = 1024 * 1024; // 1MB بعد الضغط

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذّر قراءة الصورة.'));
    img.src = src;
  });
}

function canvasToJpeg(canvas, quality = 0.82) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('تعذّر ضغط الصورة.'))), 'image/jpeg', quality);
  });
}

// يصغّر صورة ملف إلى ≤1024px ويعيد data URL بصيغة JPEG.
export async function resizeImageFile(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = await loadImage(src);
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    let quality = 0.85;
    let blob = await canvasToJpeg(canvas, quality);
    while (blob.size > MAX_IMAGE_BYTES && quality > 0.4) {
      quality -= 0.15;
      blob = await canvasToJpeg(canvas, quality);
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('تعذّر قراءة الصورة.'));
      r.readAsDataURL(blob);
    });
    return { dataUrl, width: w, height: h, bytes: blob.size };
  } finally {
    URL.revokeObjectURL(src);
  }
}

// يستخرج إطارات من فيديو: 1 إطار/ثانية، 4–8 إطارات كحد أقصى، ≤1024px.
// يعيد مصفوفة { dataUrl, atSeconds } مع طوابع زمنية تُرسَل في النص.
export async function extractVideoFrames(file, { fps = 1, maxFrames = 8 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = url;
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('تعذّر قراءة الفيديو.'));
      setTimeout(() => reject(new Error('انتهت مهلة قراءة الفيديو.')), 20000);
    });
    const duration = Math.min(video.duration || 0, 300); // 5 دقائق كحد أقصى للتحليل
    const step = 1 / fps;
    const times = [];
    for (let t = 0; t < duration && times.length < maxFrames; t += step) times.push(t);
    if (!times.length) times.push(0);
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(video.videoWidth || 1, video.videoHeight || 1));
    const frames = [];
    for (const t of times) {
      await new Promise((resolve) => {
        video.onseeked = resolve;
        video.currentTime = Math.min(t, Math.max(0, (video.duration || 1) - 0.05));
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToJpeg(canvas, 0.8);
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('تعذّر قراءة الإطار.'));
        r.readAsDataURL(blob);
      });
      frames.push({ dataUrl, atSeconds: Math.round(t * 10) / 10 });
    }
    return { frames, duration: Math.round(duration) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
