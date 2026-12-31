import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from './ConfirmDialog';

export interface ConfirmQuestion {
  /** The question, naming what it is about */
  title: string;
  /** What will happen, and whether it can be undone */
  body: ReactNode;
  /** What the button does, in the words of the button that opened the question */
  confirmLabel: string;
  /** What not doing it means: "Keep the book" */
  keepLabel: string;
  danger?: boolean;
  /** Runs after a yes. The dialog stays open while it works, and shows why if it fails. */
  action: () => Promise<unknown>;
}

/** Asks before doing something. Put the second value in the page and call the first. */
export function useConfirm(): [ask: (question: ConfirmQuestion) => void, dialog: ReactNode] {
  const { t } = useTranslation();
  const [question, setQuestion] = useState<ConfirmQuestion | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ask = (next: ConfirmQuestion) => {
    setQuestion(next);
    setError('');
    setOpen(true);
  };

  const confirm = async () => {
    if (!question) return;
    setBusy(true);
    setError('');
    try {
      await question.action();
      setOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  // The dialog stays in the page when it closes, so that the browser can return the focus
  const dialog = question && (
    <ConfirmDialog
      open={open}
      title={question.title}
      confirmLabel={question.confirmLabel}
      busyLabel={t('common.oneMoment')}
      keepLabel={question.keepLabel}
      danger={question.danger}
      busy={busy}
      error={error}
      onConfirm={confirm}
      onClose={() => setOpen(false)}
    >
      {question.body}
    </ConfirmDialog>
  );
  return [ask, dialog];
}
