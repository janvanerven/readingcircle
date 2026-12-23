import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Inset } from '@/components/ui';

interface Props {
  url: string;
  note: string;
  /** Names the field for screen readers. */
  label: string;
  /** The note reports a problem, so it is announced. */
  alert?: boolean;
}

/** A link for the admin to pass on by hand, with a button that copies it. */
export function CopyLinkBox({ url, note, label, alert }: Props) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [copiedUrl, setCopiedUrl] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
    } catch {
      // Clipboard API is unavailable over plain HTTP
      inputRef.current?.select();
      if (document.execCommand('copy')) setCopiedUrl(url);
    }
  };

  return (
    <Inset className="space-y-2">
      <p className="text-sm text-ink" role={alert ? 'alert' : undefined}>{note}</p>
      <div className="flex gap-3">
        <Input ref={inputRef} type="text" readOnly value={url} onFocus={e => e.target.select()}
          aria-label={label}
          className="flex-1 min-w-0" />
        <Button variant="primary" onClick={copy}>
          {copiedUrl === url ? t('admin.linkCopied') : t('admin.copyLink')}
        </Button>
      </div>
    </Inset>
  );
}
