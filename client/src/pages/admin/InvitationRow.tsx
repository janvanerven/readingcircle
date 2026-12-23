import { useTranslation } from 'react-i18next';
import type { InvitationResponse } from '@readingcircle/shared';
import { Mail, Send, X } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { Badge, IconButton } from '@/components/ui';

interface Props {
  invitation: InvitationResponse;
  busy: boolean;
  onResend: (invitation: InvitationResponse) => void;
  onWithdraw: (invitation: InvitationResponse) => void;
}

/** One sent invitation. While it has not been accepted it can be sent again or withdrawn. */
export function InvitationRow({ invitation, busy, onResend, onWithdraw }: Props) {
  const { t } = useTranslation();
  const expired = new Date(invitation.expiresAt) < new Date();

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <Mail className="text-muted" />
        <div className="min-w-0">
          <span className="text-sm font-bold text-ink break-all">{invitation.email}</span>
          <p className="text-xs text-muted">
            {t('admin.invitedByOn', { name: invitation.invitedByUsername, date: formatDate(invitation.createdAt) })}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Badge tone={invitation.used ? 'primary' : 'neutral'}>
          {invitation.used ? t('admin.accepted') : expired ? t('admin.expired') : t('admin.pending')}
        </Badge>
        {!invitation.used && (
          <>
            <IconButton onClick={() => onResend(invitation)} disabled={busy}
              title={t('admin.resendInvitation')} label={t('admin.resendInvitationTo', { email: invitation.email })}>
              <Send />
            </IconButton>
            <IconButton tone="danger" onClick={() => onWithdraw(invitation)} disabled={busy}
              title={t('admin.withdrawInvitation')} label={t('admin.withdrawInvitationFor', { email: invitation.email })}>
              <X />
            </IconButton>
          </>
        )}
      </div>
    </div>
  );
}
