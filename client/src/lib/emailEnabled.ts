import { useEffect, useState } from 'react';

/** Whether this installation can send email. Undefined until the server has answered. */
export function useEmailEnabled(): boolean | undefined {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/config')
      .then(res => (res.ok ? res.json() : null))
      .then((config: { emailEnabled?: boolean } | null) => { if (!cancelled && config) setEnabled(config.emailEnabled); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return enabled;
}
