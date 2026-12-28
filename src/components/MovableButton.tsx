import type { ButtonHTMLAttributes } from 'react';
import { GripVertical } from 'lucide-react';
import { useDragPosition } from '../lib/useDragPosition';

/**
 * A floating button that can be dragged anywhere on screen (staff buttons: Admin, Mod, Edit UI).
 * Drag it by holding and moving; a short tap still presses it. The spot is remembered on this device.
 */
export function MovableButton({
  storageKey,
  className = '',
  children,
  title,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { storageKey: string }) {
  const { targetRef, handleProps } = useDragPosition(storageKey);
  return (
    <button
      type="button"
      {...rest}
      ref={targetRef}
      {...handleProps}
      title={title ? `${title} (drag to move)` : 'Drag to move'}
      className={`${className} select-none data-[dragging]:cursor-grabbing data-[dragging]:opacity-90 data-[dragging]:shadow-2xl`}
    >
      <GripVertical className="-ml-1 h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
      {children}
    </button>
  );
}
