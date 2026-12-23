import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, Input, Inset, Label } from '@/components/ui';

interface Props {
  meetId: string;
  onSaved: () => void;
}

/**
 * Gives a completed meet the date it lacks. Imported meets come without one; this is the only
 * thing about a completed meet that can still be filled in, and only once.
 */
export function MissingDateForm({ meetId, onSaved }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value) return;
    setSaving(true);
    setError('');
    try {
      await api(`/meets/${meetId}`, { method: 'PUT', body: JSON.stringify({ selectedDate: new Date(value).toISOString() }) });
      onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <Button variant="quiet" onClick={() => setOpen(true)} className="mt-3 -ml-[11px]">
        <CalendarPlus /> {t('meetDetail.addMissingDate')}
      </Button>
    );
  }

  return (
    <Inset as="form" onSubmit={save} className="mt-3 space-y-3">
      <Label htmlFor="meet-missing-date" className="mb-0">{t('meetDetail.missingDateLabel')}</Label>
      <p className="text-xs text-muted">{t('meetDetail.missingDateHint')}</p>
      <div className="flex flex-wrap gap-2">
        <Input id="meet-missing-date" type="datetime-local" required value={value} onChange={e => setValue(e.target.value)}
          className="flex-1 min-w-0 w-auto" />
        <Button variant="primary" type="submit" disabled={saving || !value}>
          {t('common.save')}
        </Button>
        <Button variant="quiet" onClick={() => { setOpen(false); setError(''); }} disabled={saving}>
          {t('common.cancel')}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </Inset>
  );
}
