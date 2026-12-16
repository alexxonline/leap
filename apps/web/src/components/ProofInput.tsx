import type { ProofType } from '@leap/shared';
import { useRef, useState } from 'preact/hooks';
import { imageToProof } from '../lib/image';

/** Input for a completion's proof. `value` is text, a URL, or an image data URL. */
export function ProofInput(props: { type: ProofType; value: string; onChange: (value: string) => void }) {
  const { type, value, onChange } = props;

  if (type === 'text') {
    return (
      <textarea
        required
        rows={2}
        placeholder="Describe what you did (required)"
        value={value}
        onInput={(e) => onChange(e.currentTarget.value)}
        maxLength={2000}
      />
    );
  }

  if (type === 'link') {
    return (
      <input
        required
        type="url"
        placeholder="https://… (proof link, required)"
        value={value}
        onInput={(e) => onChange(e.currentTarget.value)}
        maxLength={2000}
      />
    );
  }

  return <ImageDrop value={value} onChange={onChange} />;
}

function ImageDrop({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const take = async (file: Blob | null | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await imageToProof(file));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fromItems = (items: DataTransferItemList | undefined) =>
    [...(items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();

  if (value) {
    return (
      <div class="proof-preview">
        <img src={value} alt="Proof" />
        <button type="button" class="link small" onClick={() => onChange('')}>Remove image</button>
      </div>
    );
  }

  return (
    <>
      <div
        class={`dropzone ${dragging ? 'over' : ''}`}
        tabIndex={0}
        aria-label="Proof image: focus and paste, or drop an image here"
        onPaste={(e) => {
          const file = fromItems(e.clipboardData?.items);
          if (file) {
            e.preventDefault();
            void take(file);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void take(e.dataTransfer?.files[0] ?? fromItems(e.dataTransfer?.items));
        }}
        onClick={(e) => e.currentTarget.focus()}
      >
        {busy ? (
          'Processing…'
        ) : (
          <>
            <span>📷 Click here and paste (Ctrl/⌘+V), or drop an image</span>
            <span class="small">
              or{' '}
              <button type="button" class="link small" onClick={() => fileInput.current?.click()}>
                choose a file
              </button>{' '}
              · required
            </span>
          </>
        )}
        {error && <span class="error small">{error}</span>}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void take(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
    </>
  );
}

/** Shows a logged completion's proof. `imageUrl` is where an image proof can be fetched. */
export function ProofView(props: {
  proofType: ProofType | null;
  proof: string | null;
  imageSize: number | null;
  imageUrl: string;
}) {
  const { proofType, proof, imageSize, imageUrl } = props;
  if (proofType === 'image') {
    if (imageSize === null) return <span class="small muted proof-deleted">🖼️ Image deleted</span>;
    return (
      <a href={imageUrl} target="_blank" rel="noopener noreferrer" class="proof-thumb">
        <img src={imageUrl} alt="Proof" loading="lazy" />
      </a>
    );
  }
  if (!proof) return null;
  if (proofType === 'link') {
    return (
      <a href={proof} target="_blank" rel="noopener noreferrer nofollow" class="small proof-link">
        🔗 {proof}
      </a>
    );
  }
  return <span class="small proof-text">📝 {proof}</span>;
}
