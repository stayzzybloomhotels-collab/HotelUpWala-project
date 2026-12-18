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
    <div className="admin-image-control">
      {image?.url ? <img className="admin-image-preview" src={image.url} alt={alt} loading="lazy" /> : <span className="admin-image-empty">No image</span>}
      <div className="admin-image-actions">
        <input ref={inputRef} className="admin-image-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy} />
        <button type="button" className="admin-row-action" disabled={busy} onClick={() => inputRef.current?.click()}>
          <ImagePlus size={13} /> {busy ? 'Uploading…' : image?.url ? 'Replace image' : 'Upload image'}
        </button>
        {image?.url && <button type="button" className="admin-row-action danger" disabled={busy} onClick={remove}><Trash2 size={12} /> Remove</button>}
      </div>
      {busy && <progress className="admin-image-progress" max="100" value={progress ?? 0} aria-label="Image upload progress" />}
      {busy && <small className="admin-image-progress-label">{progress === null ? 'Uploading…' : `${progress}% uploaded`}</small>}
    </div>
  );
}
