import { useEffect, useState } from 'preact/hooks';

type Kind = 'info' | 'success' | 'warning' | 'error';
interface Toast {
  id: number;
  kind: Kind;
  message: string;
}

// A tiny module-level store, so any code (not just components) can raise a toast.
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<(t: Toast[]) => void>();
const emit = () => listeners.forEach((l) => l(toasts));

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Shows a toast. Warnings and errors stay longer so they aren't missed. */
export function toast(message: string, kind: Kind = 'info') {
  const id = nextId++;
  toasts = [...toasts, { id, kind, message }];
  emit();
  setTimeout(() => dismiss(id), kind === 'warning' || kind === 'error' ? 8000 : 4000);
}

export function Toaster() {
  const [items, setItems] = useState(toasts);
  useEffect(() => {
    listeners.add(setItems);
    return () => void listeners.delete(setItems);
  }, []);
  return (
    <div class="toaster" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`}>
          <span>{t.message}</span>
          <button class="link" aria-label="Dismiss" onClick={() => dismiss(t.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
