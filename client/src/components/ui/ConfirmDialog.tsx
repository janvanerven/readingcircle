import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Alert } from './Alert';
import { Button } from './Button';
import { SectionTitle } from './Text';

interface ConfirmDialogProps {
  open: boolean;
  /** The question, naming what it is about */
  title: string;
  /** What the action leads to, and whether it can be undone */
  children: ReactNode;
  /** Both buttons say what they do: "Reset voting" and "Keep votes", not "OK" and "Cancel" */
  confirmLabel: string;
  busyLabel: string;
  keepLabel: string;
  /** For an action that cannot be undone */
  danger?: boolean;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Asks before something with consequences. It is a native modal dialog, so the browser keeps the
 * focus inside, closes it on Escape and returns the focus afterwards. Keep it in the page and
 * switch `open`: the focus is not returned when an open dialog is taken away.
 */
export function ConfirmDialog({
  open, title, children, confirmLabel, busyLabel, keepLabel, danger, busy, error, onConfirm, onClose,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}
      onCancel={e => { if (busy) e.preventDefault(); }}
      className="m-auto w-[min(440px,92%)] rounded-[12px] border border-line bg-canvas p-6 text-ink backdrop:bg-[#10182066]">
      <SectionTitle id={`${id}-title`} className="mb-2">{title}</SectionTitle>
      <div id={`${id}-text`} className="space-y-3 text-sm">{children}</div>
      {error && <Alert className="mt-4">{error}</Alert>}
      {/* The safe choice comes first, so it is the one that gets the focus */}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button disabled={busy} onClick={() => ref.current!.close()}>{keepLabel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
          {busy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
