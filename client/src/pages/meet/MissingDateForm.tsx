import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Button, Input, Inset, Label, MailNote, useConfirm } from '@/components/ui';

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
  const [ask, dialog] = useConfirm();

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value) return;
    ask({
      title: t('meetDetail.missingDateTitle', { date: formatDateTime(new Date(value).toISOString()) }),
      body: <><p>{t('meetDetail.missingDateMeans')}</p><MailNote sends={false}>{t('mail.none')}</MailNote></>,
      confirmLabel: t('meetDetail.saveDate'),
      keepLabel: t('progress.notYet'),
      action: async () => {
        await api(`/meets/${meetId}`, { method: 'PUT', body: JSON.stringify({ selectedDate: new Date(value).toISOString() }) });
        onSaved();
      },
    });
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
        <Button variant="primary" type="submit" disabled={!value}>
          {t('meetDetail.saveDate')}
        </Button>
        <Button variant="quiet" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
      {dialog}
    </Inset>
  );
}
