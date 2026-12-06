import { useEffect, useState } from 'react';

interface Props {
  /** CSS variable on the root that holds the width, also the localStorage key. */
  name: string;
  label: string;
  min: number;
  max: number;
  initial: number;
  /** -1 when the column sits right of the handle, so dragging left widens it. */
  direction?: 1 | -1;
  className?: string;
}

export function Resizer({ name, label, min, max, initial, direction = 1, className }: Props) {
  const key = `overdocs.${name}`;
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)));
  const [width, setWidth] = useState(() => clamp(Number(localStorage.getItem(key)) || initial));

  useEffect(() => {
    document.documentElement.style.setProperty(`--${name}`, `${width}px`);
    localStorage.setItem(key, String(width));
  }, [name, key, width]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = width;
    const move = (ev: PointerEvent) => setWidth(clamp(startWidth + direction * (ev.clientX - startX)));
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    document.body.classList.add('resizing');
  };

  return (
    <div
      className={className ? `resizer ${className}` : 'resizer'}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={() => setWidth(initial)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') setWidth((w) => clamp(w - 16 * direction));
        else if (e.key === 'ArrowRight') setWidth((w) => clamp(w + 16 * direction));
        else return;
        e.preventDefault();
      }}
    />
  );
}
