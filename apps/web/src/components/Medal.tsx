/** A badge's round emoji on its background color. */
export function Medal({ emoji, color, size = 'medium' }: { emoji: string; color: string; size?: 'small' | 'medium' | 'large' }) {
  return (
    <span class={`medal ${size}`} style={{ background: color }} aria-hidden="true">
      {emoji}
    </span>
  );
}
