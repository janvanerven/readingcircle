import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, Shield, ShieldOff, Trash2, UserPlus, Users } from 'lucide-react';
import type { InvitationResponse, UserResponse } from '@readingcircle/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CopyLinkBox } from './CopyLinkBox';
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
  const [actionError, setActionError] = useState('');

  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [link, setLink] = useState<SharedLink | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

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

  /** Runs a change to one member and shows why if the server refuses. */
  const act = async (change: () => Promise<void>) => {
    setActionError('');
    setNotice('');
    setBusy(true);
    try {
      await change();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleAdmin = (memberId: string) => act(async () => {
    await api(`/users/${memberId}/admin`, { method: 'PATCH' });
    await reload();
  });

  const removeMember = (member: UserResponse) => {
    if (!confirm(t('admin.confirmRemove', { name: member.username }))) return;
    return act(async () => {
      await api(`/users/${member.id}`, { method: 'DELETE' });
      await reload();
    });
  };

  const createResetLink = (member: UserResponse) => act(async () => {
    const data = await api<{ resetUrl: string }>(`/users/${member.id}/reset-link`, { method: 'POST' });
    setLink({
      url: data.resetUrl,
      note: t('admin.resetLinkNote', { name: member.username }),
      label: t('admin.resetLinkLabel'),
    });
  });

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
      showInviteLink(data);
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

  const resendInvitation = (invitation: InvitationResponse) => act(async () => {
    setLink(null);
    const data = await api<{ inviteUrl?: string; emailFailed?: boolean }>(`/invitations/${invitation.id}/resend`, { method: 'POST' });
    if (!showInviteLink(data)) setNotice(t('admin.invitationResent', { email: invitation.email }));
    await reload();
  });

  const withdrawInvitation = (invitation: InvitationResponse) => {
    if (!confirm(t('admin.confirmWithdrawInvitation', { email: invitation.email }))) return;
    return act(async () => {
      setLink(null);
      await api(`/invitations/${invitation.id}`, { method: 'DELETE' });
      await reload();
    });
  };

  const active = members.filter(m => !m.disabled);
  const removed = members.filter(m => m.disabled);

  return (
    <>
      <div className="bg-white rounded-xl border border-warm-gray p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif font-semibold text-brown text-lg">{t('admin.memberManagement')}</h2>
          <button onClick={() => setShowInvite(!showInvite)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg transition-colors text-sm font-medium">
            <UserPlus className="w-4 h-4" />
            {t('admin.inviteMember')}
          </button>
        </div>

        {showInvite && (
          <form onSubmit={sendInvite} className="bg-cream/50 rounded-lg border border-warm-gray p-4 space-y-3">
            <h3 className="font-medium text-brown text-sm">{t('admin.inviteNewMember')}</h3>
            {inviteError && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{inviteError}</div>}
            <div className="flex gap-3">
              <input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} required
                placeholder="friend@example.com"
                className="flex-1 px-4 py-2.5 rounded-lg border border-warm-gray bg-white text-brown focus:outline-none focus:ring-2 focus:ring-burgundy/30 focus:border-burgundy transition text-sm" />
              <button type="submit" disabled={inviting}
                className="px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg text-sm font-medium disabled:opacity-50">
                {inviting ? t('auth.forgot.sending') : t('common.send')}
              </button>
              <button type="button" onClick={() => setShowInvite(false)}
                className="px-4 py-2 text-brown hover:bg-warm-gray-light rounded-lg text-sm">{t('common.cancel')}</button>
            </div>
          </form>
        )}

        {link && <CopyLinkBox url={link.url} note={link.note} label={link.label} alert={link.alert} />}
        {notice && <div role="status" className="bg-sage/10 text-sage-dark px-4 py-3 rounded-lg text-sm border border-sage/30">{notice}</div>}

        {actionError && <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200 mb-3">{actionError}</div>}

        {loading ? (
          <div className="text-brown-light animate-pulse text-sm">{t('admin.loadingMembers')}</div>
        ) : loadError ? (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm border border-red-200">{t('common.loadError')}</div>
        ) : (
          <div className="divide-y divide-warm-gray-light">
            {active.map(m => (
              <div key={m.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-burgundy/10 flex items-center justify-center">
                    <Users className="w-4 h-4 text-burgundy" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-brown text-sm">{m.username}</span>
                      {m.isAdmin && (
                        <span title={t('common.admin')}><Shield className="w-3.5 h-3.5 text-burgundy" /></span>
                      )}
                      {m.id === user?.id && (
                        <span className="text-xs text-brown-lighter">{t('common.you')}</span>
                      )}
                    </div>
                    <p className="text-xs text-brown-light">{m.email}</p>
                  </div>
                </div>

                {m.id !== user?.id && (
                  <div className="flex gap-1">
                    <button onClick={() => createResetLink(m)} title={t('admin.resetLink')}
                      aria-label={t('admin.resetLink')}
                      className="p-2 text-brown-light hover:bg-warm-gray-light rounded-lg transition-colors">
                      <KeyRound className="w-4 h-4" />
                    </button>
                    <button onClick={() => toggleAdmin(m.id)} title={m.isAdmin ? t('admin.removeAdmin') : t('admin.makeAdmin')}
                      aria-label={m.isAdmin ? t('admin.removeAdmin') : t('admin.makeAdmin')}
                      className="p-2 text-brown-light hover:bg-warm-gray-light rounded-lg transition-colors">
                      {m.isAdmin ? <ShieldOff className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                    </button>
                    <button onClick={() => removeMember(m)} title={t('admin.removeFromCircle')}
                      aria-label={t('admin.removeFromCircle')}
                      className="p-2 text-red-400 hover:bg-red-50 rounded-lg transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {removed.length > 0 && (
          <div className="pt-4 border-t border-warm-gray">
            <h3 className="text-sm font-medium text-brown-light">{t('admin.removedMembers')}</h3>
            <p className="text-xs text-brown-lighter mt-1">{t('admin.removedMembersDesc')}</p>
            <div className="divide-y divide-warm-gray-light opacity-60">
              {removed.map(m => (
                <div key={m.id} className="flex items-center gap-3 py-3">
                  <div className="w-9 h-9 rounded-full bg-warm-gray-light flex items-center justify-center">
                    <Users className="w-4 h-4 text-brown-lighter" />
                  </div>
                  <span className="text-sm text-brown-light">{m.username}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {invitations.length > 0 && (
        <div className="bg-white rounded-xl border border-warm-gray p-6 space-y-4">
          <h2 className="font-serif font-semibold text-brown text-lg">{t('admin.sentInvitations')}</h2>
          <div className="divide-y divide-warm-gray-light">
            {invitations.map(inv => (
              <InvitationRow key={inv.id} invitation={inv} busy={busy} onResend={resendInvitation} onWithdraw={withdrawInvitation} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
