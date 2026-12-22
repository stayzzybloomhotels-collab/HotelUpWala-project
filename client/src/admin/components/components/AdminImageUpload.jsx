import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { extractError } from '../../../utils/format.js';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export default function AdminImageUpload({ image, onUpload, onRemove, onChanged, alt = 'Content image' }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!IMAGE_TYPES.has(file.type)) {
      toast.error('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      toast.error('Image files must be 5 MB or smaller.');
      return;
    }
    setBusy(true);
    setProgress(0);
    try {
      await onUpload(file, (eventProgress) => {
        if (eventProgress.total) setProgress(Math.round((eventProgress.loaded / eventProgress.total) * 100));
      });
      toast.success('Image uploaded.');
      onChanged();
    } catch (error) {
      toast.error(extractError(error, 'Could not upload this image.'));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function remove() {
    if (!image?.url || !onRemove) return;
    if (!window.confirm('Remove this image from the content?')) return;
    setBusy(true);
    try {
      await onRemove();
      toast.success('Image removed.');
      onChanged();
    } catch (error) {
      toast.error(extractError(error, 'Could not remove this image.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-[170px] flex items-center gap-2" data-tw-admin-image-control="" >
      {image?.url ? <img className="w-13 h-[38px] flex-[0_0_52px] object-cover border border-admin-border rounded-[5px] bg-admin-surface" src={image.url} alt={alt} loading="lazy" /> : <span className="w-13 flex-[0_0_52px] text-admin-muted text-xs">No image</span>}
      <div className="flex items-center gap-[5px] flex-wrap">
        <input ref={inputRef} className="hidden" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy}  data-tw-admin-image-input="" />
        <button type="button" className="min-h-7 py-0 px-[9px] border border-admin-border rounded-[5px] text-admin-text bg-admin-white text-xs font-medium cursor-pointer hover:border-admin-border-strong hover:bg-admin-surface [&.danger]:text-admin-danger" disabled={busy} onClick={() => inputRef.current?.click()}>
          <ImagePlus size={13} /> {busy ? 'Uploading…' : image?.url ? 'Replace image' : 'Upload image'}
        </button>
        {image?.url && <button type="button" className="min-h-7 py-0 px-[9px] border border-admin-border rounded-[5px] text-admin-text bg-admin-white text-xs font-medium cursor-pointer hover:border-admin-border-strong hover:bg-admin-surface [&.danger]:text-admin-danger danger" disabled={busy} onClick={remove}><Trash2 size={12} /> Remove</button>}
      </div>
      {busy && <progress className="w-[min(220px,_100%)] h-[5px] accent-admin-ink" max="100" value={progress ?? 0} aria-label="Image upload progress" />}
      {busy && <small className="text-admin-muted text-xs">{progress === null ? 'Uploading…' : `${progress}% uploaded`}</small>}
    </div>
  );
}
