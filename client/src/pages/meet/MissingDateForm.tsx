import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarPlus } from 'lucide-react';
import { api } from '@/lib/api';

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
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 mt-3 text-sm font-medium text-burgundy hover:text-burgundy-light">
        <CalendarPlus className="w-4 h-4" /> {t('meetDetail.addMissingDate')}
      </button>
    );
  }

  return (
    <form onSubmit={save} className="bg-cream rounded-lg p-4 mt-3 space-y-3">
      <label htmlFor="meet-missing-date" className="block text-sm font-medium text-brown">{t('meetDetail.missingDateLabel')}</label>
      <p className="text-xs text-brown-light">{t('meetDetail.missingDateHint')}</p>
      <div className="flex flex-wrap gap-2">
        <input id="meet-missing-date" type="datetime-local" required value={value} onChange={e => setValue(e.target.value)}
          className="flex-1 min-w-0 px-4 py-2 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30" />
        <button type="submit" disabled={saving || !value}
          className="px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg text-sm font-medium disabled:opacity-50">
          {t('common.save')}
        </button>
        <button type="button" onClick={() => { setOpen(false); setError(''); }} disabled={saving}
          className="px-4 py-2 text-brown-light hover:bg-warm-gray-light rounded-lg text-sm">
          {t('common.cancel')}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
