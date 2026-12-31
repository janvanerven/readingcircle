import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, Shield, ShieldOff, Trash2, UserPlus } from 'lucide-react';
import type { InvitationResponse, UserResponse } from '@readingcircle/shared';
import { api } from '@/lib/api';
import { Avatar } from '@/components/Avatar';
import { useAuth } from '@/lib/auth';
import { useEmailEnabled } from '@/lib/emailEnabled';
import { CopyLinkBox } from './CopyLinkBox';
import { Alert, Button, Card, IconButton, Input, Inset, Loading, MailNote, SectionTitle, useConfirm } from '@/components/ui';
import { InvitationRow } from './InvitationRow';

/** A link the admin has to pass on by hand, and the words that go with it. */
interface SharedLink {
  url: string;
  note: string;
  label: string;
  alert?: boolean;
}

/** Members and invitations: invite, promote, remove, and help someone back into their account. */
export function MembersSection() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [invitations, setInvitations] = useState<InvitationResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [ask, dialog] = useConfirm();
  const emailEnabled = useEmailEnabled();

  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [link, setLink] = useState<SharedLink | null>(null);
  const [notice, setNotice] = useState('');

  const fetchAll = useCallback(() => Promise.all([
    api<UserResponse[]>('/users?includeDisabled=true'),
    api<InvitationResponse[]>('/invitations'),
  ]), []);

  useEffect(() => {
    let cancelled = false;
    fetchAll()
      .then(([membersData, invitationData]) => {
        if (cancelled) return;
        setMembers(membersData);
        setInvitations(invitationData);
      })
      .catch(() => { if (!cancelled) setLoadError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [fetchAll]);

  const reload = async () => {
    try {
      const [membersData, invitationData] = await fetchAll();
      setMembers(membersData);
      setInvitations(invitationData);
    } catch {
      // The list on screen stays; the next action reports its own failure
    }
  };

  const clearMessages = () => {
    setNotice('');
    setLink(null);
  };

  const toggleAdmin = (member: UserResponse) => {
    const stops = member.isAdmin;
    clearMessages();
    ask({
      title: t(stops ? 'admin.removeAdminTitle' : 'admin.makeAdminTitle', { name: member.username }),
      body: <><p>{t(stops ? 'admin.removeAdminMeans' : 'admin.makeAdminMeans')}</p><MailNote sends={false}>{t('mail.none')}</MailNote></>,
      confirmLabel: t(stops ? 'admin.removeAdmin' : 'admin.makeAdmin'),
      keepLabel: t('admin.leaveAsIs'),
      action: async () => {
        await api(`/users/${member.id}/admin`, { method: 'PATCH' });
        await reload();
      },
    });
  };

  const removeMember = (member: UserResponse) => {
    clearMessages();
    ask({
      title: t('admin.removeTitle', { name: member.username }),
      body: <><p>{t('admin.confirmRemove')}</p><MailNote sends={false}>{t('mail.none')}</MailNote></>,
      confirmLabel: t('admin.removeFromCircle'),
      keepLabel: t('admin.keepMember'),
      danger: true,
      action: async () => {
        await api(`/users/${member.id}`, { method: 'DELETE' });
        await reload();
      },
    });
  };

  const createResetLink = (member: UserResponse) => {
    clearMessages();
    ask({
      title: t('admin.resetLinkTitle', { name: member.username }),
      body: <><p>{t('admin.resetLinkMeans')}</p><MailNote sends={false}>{t('admin.resetLinkMail', { name: member.username })}</MailNote></>,
      confirmLabel: t('admin.resetLinkCreate'),
      keepLabel: t('progress.notYet'),
      action: async () => {
        const data = await api<{ resetUrl: string }>(`/users/${member.id}/reset-link`, { method: 'POST' });
        setLink({
          url: data.resetUrl,
          note: t('admin.resetLinkNote', { name: member.username }),
          label: t('admin.resetLinkLabel'),
        });
      },
    });
  };

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    setInviting(true);
    setLink(null);
    setNotice('');
    try {
      const data = await api<{ inviteUrl?: string; emailFailed?: boolean } | undefined>('/invitations', {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail }),
      });
      if (!showInviteLink(data)) setNotice(t('admin.invitationSent', { email: inviteEmail }));
      setInviteEmail('');
      setShowInvite(false);
      reload();
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : 'Failed to send invitation');
    } finally {
      setInviting(false);
    }
  };

  /** What the server hands back when it could not mail an invitation itself. */
  const showInviteLink = (data: { inviteUrl?: string; emailFailed?: boolean } | undefined) => {
    if (!data?.inviteUrl) return false;
    setLink({
      url: data.inviteUrl,
      note: data.emailFailed ? t('admin.inviteEmailFailedNote') : t('admin.inviteLinkNote'),
      label: t('admin.inviteLink'),
      alert: data.emailFailed,
    });
    return true;
  };

  const resendInvitation = (invitation: InvitationResponse) => {
    clearMessages();
    ask({
      title: t('admin.resendTitle'),
      body: <><p>{t('admin.resendMeans')}</p>{mailNote(invitation.email)}</>,
      confirmLabel: t('admin.resendInvitation'),
      keepLabel: t('progress.notYet'),
      action: async () => {
        const data = await api<{ inviteUrl?: string; emailFailed?: boolean }>(`/invitations/${invitation.id}/resend`, { method: 'POST' });
        if (!showInviteLink(data)) setNotice(t('admin.invitationResent', { email: invitation.email }));
        await reload();
      },
    });
  };

  const withdrawInvitation = (invitation: InvitationResponse) => {
    clearMessages();
    ask({
      title: t('admin.withdrawTitle', { email: invitation.email }),
      body: <><p>{t('admin.confirmWithdrawInvitation')}</p><MailNote sends={false}>{t('mail.none')}</MailNote></>,
      confirmLabel: t('admin.withdrawInvitation'),
      keepLabel: t('admin.keepInvitation'),
      danger: true,
      action: async () => {
        await api(`/invitations/${invitation.id}`, { method: 'DELETE' });
        await reload();
      },
    });
  };

  /** Where an invitation goes: by email, or as a link for the admin to pass on. */
  const mailNote = (email: string) => emailEnabled !== undefined && (
    <MailNote sends={emailEnabled}>{emailEnabled ? t(email ? 'mail.toAddress' : 'mail.invitation', { email }) : t('mail.inviteLink')}</MailNote>
  );

  const active = members.filter(m => !m.disabled);
  const removed = members.filter(m => m.disabled);

  return (
    <>
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <SectionTitle>{t('admin.memberManagement')}</SectionTitle>
          <Button variant="primary" onClick={() => setShowInvite(!showInvite)}>
            <UserPlus />
            {t('admin.inviteMember')}
          </Button>
        </div>

        {showInvite && (
          <Inset as="form" onSubmit={sendInvite} className="space-y-3">
            <SectionTitle as="h3">{t('admin.inviteNewMember')}</SectionTitle>
            {inviteError && <Alert>{inviteError}</Alert>}
            <div className="flex flex-wrap gap-3">
              <Input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} required
                placeholder="friend@example.com"
                aria-label={t('auth.emailAddress')} className="w-auto min-w-0 flex-1 basis-60" />
              <Button variant="primary" type="submit" busy={inviting}>
                {inviting ? t('auth.forgot.sending') : t(emailEnabled === false ? 'admin.createInviteLink' : 'admin.sendInvitation')}
              </Button>
              <Button variant="quiet" onClick={() => setShowInvite(false)}>{t('common.cancel')}</Button>
            </div>
            {mailNote(inviteEmail)}
          </Inset>
        )}

        {link && <CopyLinkBox url={link.url} note={link.note} label={link.label} alert={link.alert} />}
        {notice && <Alert tone="success">{notice}</Alert>}

        {loading ? (
          <Loading inline>{t('admin.loadingMembers')}</Loading>
        ) : loadError ? (
          <Alert>{t('common.loadError')}</Alert>
        ) : (
          <div className="divide-y divide-line">
            {active.map(m => (
              <div key={m.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <Avatar userId={m.id} username={m.username} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink text-sm">{m.username}</span>
                      {m.isAdmin && (
                        <span title={t('common.admin')}><Shield className="text-primary" /></span>
                      )}
                      {m.id === user?.id && (
                        <span className="text-xs text-muted">{t('common.you')}</span>
                      )}
                    </div>
                    <p className="text-xs text-muted">{m.email}</p>
                  </div>
                </div>

                {m.id !== user?.id && (
                  <div className="flex gap-1">
                    <IconButton onClick={() => createResetLink(m)}
                      label={t('admin.resetLink')}>
                      <KeyRound />
                    </IconButton>
                    <IconButton onClick={() => toggleAdmin(m)}
                      label={m.isAdmin ? t('admin.removeAdmin') : t('admin.makeAdmin')}>
                      {m.isAdmin ? <ShieldOff /> : <Shield />}
                    </IconButton>
                    <IconButton tone="danger" onClick={() => removeMember(m)}
                      label={t('admin.removeFromCircle')}>
                      <Trash2 />
                    </IconButton>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {removed.length > 0 && (
          <div className="pt-4 border-t border-line">
            <SectionTitle as="h3" className="text-muted">{t('admin.removedMembers')}</SectionTitle>
            <p className="text-xs text-muted mt-1">{t('admin.removedMembersDesc')}</p>
            <div className="divide-y divide-line opacity-60">
              {removed.map(m => (
                <div key={m.id} className="flex items-center gap-3 py-3">
                  <Avatar userId={m.id} username={m.username} />
                  <span className="text-sm text-muted">{m.username}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {invitations.length > 0 && (
        <Card className="space-y-4">
          <SectionTitle>{t('admin.sentInvitations')}</SectionTitle>
          <div className="divide-y divide-line">
            {invitations.map(inv => (
              <InvitationRow key={inv.id} invitation={inv} onResend={resendInvitation} onWithdraw={withdrawInvitation} />
            ))}
          </div>
        </Card>
      )}
      {dialog}
    </>
  );
}
