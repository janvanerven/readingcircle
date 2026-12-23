import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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
    <div className="bg-cream/50 rounded-lg border border-warm-gray p-4 space-y-2">
      <p className="text-sm text-brown" role={alert ? 'alert' : undefined}>{note}</p>
      <div className="flex gap-3">
        <input ref={inputRef} type="text" readOnly value={url} onFocus={e => e.target.select()}
          aria-label={label}
          className="flex-1 min-w-0 px-4 py-2.5 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 text-sm" />
        <button type="button" onClick={copy}
          className="px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg text-sm font-medium">
          {copiedUrl === url ? t('admin.linkCopied') : t('admin.copyLink')}
        </button>
      </div>
    </div>
  );
}
