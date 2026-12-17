import React, { useCallback, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export type PortalLayerType = 'modal' | 'confirm' | 'alert' | 'popover';

export const PORTAL_ROOT_IDS: Record<PortalLayerType, string> = {
  modal: 'mystudent-modal-root',
  confirm: 'mystudent-confirm-root',
  alert: 'mystudent-alert-root',
  popover: 'mystudent-popover-root',
};

export const PORTAL_BASE_ZINDEX: Record<PortalLayerType, number> = {
  modal: 9000,
  confirm: 9400,
  alert: 9600,
  popover: 9850,
};

export function ensurePortalRoot(layer: PortalLayerType): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const id = PORTAL_ROOT_IDS[layer];
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.dataset.msPortalLayer = layer;
    document.body.appendChild(el);
  }
  return el;
}

export function useFloatingPopoverPosition(
  open: boolean,
  anchorRef: React.RefObject<HTMLElement | null>,
  options?: { matchAnchorWidth?: boolean; minWidth?: number; preferredHeight?: number }
) {
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    placement: 'bottom' | 'top';
  } | null>(null);

  const matchWidth = options?.matchAnchorWidth ?? true;
  const minWidth = options?.minWidth ?? 220;
  const preferredHeight = options?.preferredHeight ?? 280;

  const update = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof window === 'undefined') return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = matchWidth ? Math.max(rect.width, minWidth) : minWidth;

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const placeTop = spaceBelow < Math.min(preferredHeight, 220) && spaceAbove > spaceBelow;

    const maxLeft = Math.max(12, vw - width - 12);
    const left = Math.min(maxLeft, Math.max(12, rect.left));
    const top = placeTop ? Math.max(12, rect.top - 6) : Math.min(vh - 12, rect.bottom + 6);

    setCoords({
      top,
      left,
      width: Math.min(width, vw - 24),
      placement: placeTop ? 'top' : 'bottom',
    });
  }, [anchorRef, matchWidth, minWidth, preferredHeight]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, update]);

  return coords;
}

export function FloatingPopoverPortal({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}) {
  if (!open) return null;
  const root = ensurePortalRoot('popover');
  if (!root) return null;
  return createPortal(children, root);
}
