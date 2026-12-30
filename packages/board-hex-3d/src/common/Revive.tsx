import { type ReactNode, useState } from 'react';

/**
 * Builds the board anew when the browser gives a lost graphics context back.
 * The baked surfaces lived on the GPU only, so three cannot restore them.
 */
export function Revive({ children }: { readonly children: (life: number) => ReactNode }) {
  const [life, setLife] = useState(0);
  return (
    <div
      style={{ width: '100%', height: '100%' }}
      ref={(box) => {
        const again = () => setLife((n) => n + 1);
        box?.addEventListener('webglcontextrestored', again, true);
        return () => box?.removeEventListener('webglcontextrestored', again, true);
      }}
    >
      {children(life)}
    </div>
  );
}
