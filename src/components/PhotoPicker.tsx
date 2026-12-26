import { useRef, useState } from 'react';
import { Camera, Upload } from 'lucide-react';
import { carryMetadata } from '../lib/photoExif';

const LIMIT = 2.5 * 1024 * 1024;
/** Camera photos are made much smaller than the limit: they stay readable and cost the server little memory. */
const JPEG_TARGET = 700 * 1024;
async function fit(file: File): Promise<File> {
  if (file.size <= (file.type === 'image/jpeg' ? JPEG_TARGET : LIMIT)) return file;
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('shrink failed'))), 'image/jpeg', 0.8));
  const bytes = carryMetadata(new Uint8Array(await file.arrayBuffer()), new Uint8Array(await blob.arrayBuffer()));
  return new File([bytes as BlobPart], 'photo.jpg', { type: 'image/jpeg' });
}

/** A photo field with two choices: take one with the camera, or pick a file. */
export function PhotoPicker({ label, file, onPick }: { label: string; file: File | null; onPick: (file: File | null) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const pick = async (input: HTMLInputElement) => {
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    setError('');
    try {
      onPick(await fit(chosen));
    } catch {
      onPick(null);
      setError('This photo could not be read. Please try another one.');
    }
  };

  const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-night-950 px-3 py-2 text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer';
  return (
    <div className="text-xs text-stone-700 dark:text-stone-300">
      {label}
      <div className="mt-1 grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={() => camera.current?.click()}><Camera className="w-3.5 h-3.5" /> Take photo</button>
        <button type="button" className={button} onClick={() => gallery.current?.click()}><Upload className="w-3.5 h-3.5" /> Choose file</button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void pick(e.target)} />
      <input ref={gallery} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void pick(e.target)} />
      {file && <span className="block mt-1 truncate text-emerald-600 dark:text-emerald-400">✓ {file.name}</span>}
      {error && <span className="block mt-1 text-rose-600 dark:text-rose-300">{error}</span>}
    </div>
  );
}
