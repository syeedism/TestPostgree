import { useCallback, useRef, useState } from 'react';

/** Server accepts up to 450 KB; aim lower so uploads stay quick on mobile data. */
const TARGET_BYTES = 360 * 1024;
const MAX_SIDE = 1280;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file is not a readable image.'));
    };
    img.src = url;
  });
}

/** Shrinks a photo/screenshot to a JPEG data URL small enough for chat. */
export async function compressImageToDataUrl(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !file.type.startsWith('image/')) {
    throw new Error('Please choose an image (PNG, JPEG or WebP).');
  }
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not process this image.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let quality = 0.82;
  let out = canvas.toDataURL('image/jpeg', quality);
  while (out.length * 0.75 > TARGET_BYTES && quality > 0.4) {
    quality -= 0.1;
    out = canvas.toDataURL('image/jpeg', quality);
  }
  if (out.length * 0.75 > 440 * 1024) throw new Error('That picture is too large. Try a smaller one.');
  return out;
}

/** Small state helper shared by the player and admin chat boxes. */
export function useChatImage() {
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const pick = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      setImage(await compressImageToDataUrl(file));
    } catch (err) {
      setImage(null);
      setError(err instanceof Error ? err.message : 'Could not use that picture.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }, []);

  const clear = useCallback(() => {
    setImage(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  return { image, busy, error, inputRef, pick, clear };
}
