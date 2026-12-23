import { useTranslation } from 'react-i18next';
import type { InvitationResponse } from '@readingcircle/shared';
import { Mail, Send, X } from 'lucide-react';
import { formatDate } from '@/lib/utils';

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
        <Mail className="w-4 h-4 text-brown-lighter flex-shrink-0" />
        <div className="min-w-0">
          <span className="text-sm font-medium text-brown break-all">{invitation.email}</span>
          <p className="text-xs text-brown-lighter">
            {t('admin.invitedByOn', { name: invitation.invitedByUsername, date: formatDate(invitation.createdAt) })}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <span className={`text-xs px-2.5 py-1 rounded-full ${invitation.used ? 'bg-sage/20 text-sage-dark' : 'bg-warm-gray text-brown-light'}`}>
          {invitation.used ? t('admin.accepted') : expired ? t('admin.expired') : t('admin.pending')}
        </span>
        {!invitation.used && (
          <>
            <button type="button" onClick={() => onResend(invitation)} disabled={busy}
              title={t('admin.resendInvitation')} aria-label={t('admin.resendInvitationTo', { email: invitation.email })}
              className="p-2 text-brown-lighter hover:text-burgundy hover:bg-burgundy/5 rounded-lg transition-colors disabled:opacity-50">
              <Send className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => onWithdraw(invitation)} disabled={busy}
              title={t('admin.withdrawInvitation')} aria-label={t('admin.withdrawInvitationFor', { email: invitation.email })}
              className="p-2 text-red-400 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50">
              <X className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
