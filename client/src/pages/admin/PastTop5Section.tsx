import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Upload } from 'lucide-react';
import type { BookResponse, ImportTop5Response, ImportTop5Row, MeetResponse, UserResponse } from '@readingcircle/shared';
import { Alert, Button, Card, Inset, Label, MailNote, SectionTitle, Select, TextLink, Textarea, buttonVariants, focusWithinRing, tableClass, useConfirm } from '@/components/ui';
import { api } from '@/lib/api';
import { findBook, findMeet, parseTop5Lists, rankedMeets, type Top5Line } from '@/lib/top5Lists';
import { cn, formatDate, meetLabel } from '@/lib/utils';

const FORMER = 'former';
const LEAVE_OUT = 'none';
const MAX_LISTS = 1000;

const key = (text: string) => text.trim().toLowerCase();

interface Lists {
  members: UserResponse[];
  /** Only books the circle has read: those can be ranked. */
  books: BookResponse[];
  /** The latest first. */
  meets: MeetResponse[];
}

/** What the names, titles and meets in the lists stand for. Empty means the reader still has to say so. */
interface Choices {
  members: Record<string, string>;
  books: Record<string, string>;
  meets: Record<string, string>;
  leftOut: Record<number, boolean>;
}

const NOTHING: Lists = { members: [], books: [], meets: [] };

function match(lines: Top5Line[], { members, books, meets }: Lists): Choices {
  const choices: Choices = { members: {}, books: {}, meets: {}, leftOut: {} };
  for (const line of lines) {
    const name = key(line.member);
    choices.members[name] ??= (members.find(m => key(m.username) === name) ?? members.find(m => m.disabled && key(m.username) === `${name} (removed)`))?.id ?? '';
    // A list that names no meet is most likely how things stand now
    choices.meets[key(line.meet)] ??= (line.meet ? findMeet(line.meet, meets) : meets[0])?.id ?? '';
    for (const { title } of line.titles) choices.books[key(title)] ??= findBook(title, books)?.id ?? '';
  }
  return choices;
}

/** Brings in the Top 5 lists members made before the app. Works like the import of past meets, and comes after it. */
export function PastTop5Section() {
  const { t } = useTranslation();
  const [ask, dialog] = useConfirm();
  const [text, setText] = useState('');
  const [lines, setLines] = useState<Top5Line[]>([]);
  const [lists, setLists] = useState<Lists>(NOTHING);
  const [choices, setChoices] = useState<Choices>({ members: {}, books: {}, meets: {}, leftOut: {} });
  const [replace, setReplace] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportTop5Response | null>(null);

  const check = async (input: string) => {
    setError('');
    setResult(null);
    const read = parseTop5Lists(input);
    if (read.length === 0) return setError(t('pastTop5.nothingFound'));
    if (read.length > MAX_LISTS) return setError(t('pastTop5.tooMany', { max: MAX_LISTS }));
    setChecking(true);
    try {
      const [members, books, allMeets] = await Promise.all([
        api<UserResponse[]>('/users?includeDisabled=true'), api<BookResponse[]>('/books'), api<MeetResponse[]>('/meets'),
      ]);
      const meets = rankedMeets(allMeets);
      if (meets.length === 0) return setError(t('pastTop5.noMeets'));
      const readBooks = new Set(meets.map(m => m.selectedBookId));
      const next = {
        members: members.filter(m => !m.isTemporary),
        books: books.filter(b => readBooks.has(b.id)).sort((a, b) => a.title.localeCompare(b.title)),
        meets,
      };
      setLists(next);
      setChoices(match(read, next));
      setReplace(false);
      setLines(read);
    } catch {
      setError(t('common.loadError'));
    } finally {
      setChecking(false);
    }
  };

  const chooseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const content = await file.text();
    setText(content);
    await check(content);
  };

  const bookOf = (title: string) => choices.books[key(title)] ?? '';
  const entriesOf = (line: Top5Line) => line.titles
    .filter(({ title }) => bookOf(title) !== LEAVE_OUT)
    .map(({ rank, title }) => ({ bookId: bookOf(title), rank }));
  const memberOf = (line: Top5Line) => choices.members[key(line.member)] ?? '';
  const meetOf = (line: Top5Line) => choices.meets[key(line.meet)] ?? '';
  /** The same for two lists of one member for one meet. */
  const placeOf = (line: Top5Line) => `${meetOf(line)} ${memberOf(line) === FORMER ? key(line.member) : memberOf(line)}`;

  const kept = lines.filter(line => !choices.leftOut[line.row]);

  /** Why a list cannot be imported yet, or nothing. */
  const problemOf = (line: Top5Line): string => {
    if (!line.member) return t('pastTop5.noMember');
    if (!memberOf(line)) return t('pastTop5.memberUnknown');
    if (!meetOf(line)) return t('pastTop5.meetUnknown');
    const entries = entriesOf(line);
    if (entries.some(e => !e.bookId)) return t('pastTop5.bookUnknown');
    if (entries.length === 0) return t('pastTop5.empty');
    if (entries.some(e => !e.rank)) return t('pastTop5.rankUnknown');
    if (new Set(entries.map(e => e.rank)).size < entries.length || new Set(entries.map(e => e.bookId)).size < entries.length) return t('pastTop5.doubled');
    if (kept.some(other => other.row !== line.row && placeOf(other) === placeOf(line))) return t('pastTop5.twoLists');
    return '';
  };

  const ready = kept.filter(line => !problemOf(line));
  const unsolved = kept.length - ready.length;

  // What to sort out, each once. It stays visible once chosen.
  const unknown = useMemo(() => {
    const found = match(lines, lists);
    const once = (texts: string[], known: Record<string, string>) =>
      [...new Map(texts.filter(x => !known[key(x)]).map(x => [key(x), x])).entries()];
    return {
      members: once(lines.map(l => l.member).filter(Boolean), found.members),
      books: once(lines.flatMap(l => l.titles.map(x => x.title)), found.books),
      meets: once(lines.map(l => l.meet).filter(Boolean), found.meets),
    };
  }, [lines, lists]);

  const meetName = (meet: MeetResponse) => (meet.selectedDate ? `${meetLabel(meet)} — ${formatDate(meet.selectedDate)}` : meetLabel(meet));
  const choose = (group: 'members' | 'books' | 'meets', id: string, value: string) =>
    setChoices({ ...choices, [group]: { ...choices[group], [id]: value } });

  const newMembers = new Set(ready.filter(l => memberOf(l) === FORMER).map(l => key(l.member))).size;

  const runImport = async () => {
    const sent = ready;
    const body = sent.map((line): ImportTop5Row => ({
      meetId: meetOf(line),
      ...(memberOf(line) === FORMER ? { member: line.member, formerMember: true } : { userId: memberOf(line) }),
      entries: entriesOf(line),
    }));
    const answer = await api<ImportTop5Response>('/meets/top5/import', { method: 'POST', body: JSON.stringify({ lists: body, replace }) });
    // The server counts what it was sent; the reader knows the lists by their own number
    setResult({ ...answer, errors: answer.errors.map(e => ({ ...e, row: sent[e.row - 1]?.row ?? e.row })) });
    setLines([]);
    setText('');
  };

  const confirmImport = () => ask({
    title: t('pastTop5.confirmTitle', { count: ready.length }),
    body: <>
      <ul className="list-disc space-y-1 pl-5">
        <li>{t('pastTop5.confirmRanking')}</li>
        <li>{t(replace ? 'pastTop5.confirmReplace' : 'pastTop5.confirmKeep')}</li>
        {newMembers > 0 && <li>{t('pastTop5.confirmMembers', { count: newMembers })}</li>}
        {lines.length > ready.length && <li>{t('pastTop5.confirmLeftOut', { count: lines.length - ready.length })}</li>}
      </ul>
      <MailNote sends={false}>{t('mail.none')}</MailNote>
    </>,
    confirmLabel: t('pastTop5.import', { count: ready.length }),
    keepLabel: t('pastMeets.keepChecking'),
    action: runImport,
  });

  const question = (group: 'members' | 'books' | 'meets', id: string, name: string, index: number, options: React.ReactNode) => (
    <div key={id} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[14rem_1fr]">
      <Label htmlFor={`top5-${group}-${index}`} className="mb-0 break-words">{name}</Label>
      <Select id={`top5-${group}-${index}`} value={choices[group][id]} aria-invalid={!choices[group][id]} onChange={e => choose(group, id, e.target.value)}>
        {options}
      </Select>
    </div>
  );
  const meetOptions = (
    <>
      <option value="">{t('pastTop5.chooseMeet')}</option>
      {lists.meets.map(m => <option key={m.id} value={m.id}>{meetName(m)}</option>)}
    </>
  );

  return (
    <Card className="space-y-4">
      <div>
        <SectionTitle>{t('pastTop5.title')}</SectionTitle>
        <p className="mt-1 text-sm text-muted">{t('pastTop5.intro')}</p>
      </div>
      {error && <Alert>{error}</Alert>}

      {result && (
        <Alert tone="success">
          <p className="font-bold">{t('pastTop5.imported', { count: result.imported })}</p>
          {result.errors.length > 0 && (
            <>
              <p className="mt-2 font-bold">{t('pastTop5.skipped', { count: result.errors.length })}</p>
              <ul className="list-inside list-disc">
                {result.errors.map(e => <li key={e.row}>{t('pastTop5.listError', { row: e.row, error: e.error === 'already there' ? t('pastTop5.already') : e.error })}</li>)}
              </ul>
            </>
          )}
          <TextLink to="/" className="mt-2 inline-block">{t('pastTop5.seeRanking')}</TextLink>
        </Alert>
      )}

      {lines.length === 0 ? (
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); void check(text); }}>
          <div>
            <Label htmlFor="past-top5">{t('pastTop5.pasteLabel')}</Label>
            <Textarea id="past-top5" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={t('pastTop5.placeholder')}
              aria-describedby="past-top5-hint" className="resize-y" />
            <p id="past-top5-hint" className="mt-1.5 text-xs text-muted">{t('pastTop5.layouts')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" type="submit" busy={checking} disabled={!text.trim()}>{t('pastTop5.check')}</Button>
            <label className={cn(buttonVariants(), focusWithinRing)}>
              <Upload /> {t('pastMeets.chooseFile')}
              <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={chooseFile} className="sr-only" />
            </label>
          </div>
          <p className="text-sm text-muted">{t('pastMeets.nothingYet')}</p>
        </form>
      ) : (
        <div className="space-y-5">
          {unknown.members.length > 0 && (
            <Inset className="space-y-3">
              <SectionTitle as="h3">{t('pastMeets.whoTitle')}</SectionTitle>
              <p className="text-sm text-muted">{t('pastTop5.whoText')}</p>
              {unknown.members.map(([id, name], i) => question('members', id, name, i, <>
                <option value="">{t('pastMeets.chooseHost')}</option>
                <option value={FORMER}>{t('pastMeets.formerMember')}</option>
                {lists.members.map(m => <option key={m.id} value={m.id}>{m.username}</option>)}
              </>))}
            </Inset>
          )}

          {unknown.books.length > 0 && (
            <Inset className="space-y-3">
              <SectionTitle as="h3">{t('pastTop5.booksTitle')}</SectionTitle>
              <p className="text-sm text-muted">{t('pastTop5.booksText')}</p>
              {unknown.books.map(([id, name], i) => question('books', id, name, i, <>
                <option value="">{t('pastTop5.chooseBook')}</option>
                <option value={LEAVE_OUT}>{t('pastTop5.leaveOutBook')}</option>
                {lists.books.map(b => <option key={b.id} value={b.id}>{b.title} — {b.author}</option>)}
              </>))}
            </Inset>
          )}

          {(unknown.meets.length > 0 || lines.some(l => !l.meet)) && (
            <Inset className="space-y-3">
              <SectionTitle as="h3">{t('pastTop5.meetsTitle')}</SectionTitle>
              <p className="text-sm text-muted">{t('pastTop5.meetsText')}</p>
              {lines.some(l => !l.meet) && question('meets', '', t('pastTop5.withoutMeet'), unknown.meets.length, meetOptions)}
              {unknown.meets.map(([id, name], i) => question('meets', id, name, i, meetOptions))}
            </Inset>
          )}

          <div>
            <SectionTitle as="h3" className="mb-2">{t('pastTop5.overview', { count: lines.length })}</SectionTitle>
            <div className="max-h-[28rem] overflow-auto rounded-control border border-line">
              <table className={tableClass.table}>
                <thead>
                  <tr>
                    {['#', t('pastTop5.member'), t('pastTop5.meet'), t('pastTop5.list'), t('pastMeets.state'), ''].map((head, i) => (
                      <th key={i} className={cn(tableClass.th, 'px-3')}>{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map(line => {
                    const leftOut = !!choices.leftOut[line.row];
                    const problem = problemOf(line);
                    const meet = lists.meets.find(m => m.id === meetOf(line));
                    return (
                      <tr key={line.row} className={cn('align-top last:*:border-b-0', leftOut && 'opacity-50')}>
                        <td className={cn(tableClass.td, 'px-3 text-muted')}>{line.row}</td>
                        <td className={cn(tableClass.td, 'px-3 font-bold')}>{lists.members.find(m => m.id === memberOf(line))?.username ?? (line.member || '—')}</td>
                        <td className={cn(tableClass.td, 'px-3')}>{meet ? meetName(meet) : line.meet || '—'}</td>
                        <td className={cn(tableClass.td, 'px-3')}>
                          <ul>
                            {line.titles.map(({ rank, title }, i) => (
                              <li key={i} className={cn(bookOf(title) === LEAVE_OUT && 'text-muted line-through', !bookOf(title) && 'text-error')}>
                                {rank || '?'}. {lists.books.find(b => b.id === bookOf(title))?.title ?? title}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className={cn(tableClass.td, 'px-3', problem && !leftOut && 'text-error')}>
                          {leftOut ? t('pastMeets.leftOut') : problem || <span className="flex items-center gap-1.5"><CheckCircle className="text-primary" aria-hidden="true" /> {t('pastMeets.ok')}</span>}
                        </td>
                        <td className={cn(tableClass.td, 'px-3 text-right')}>
                          <Button variant="quiet" aria-label={t(leftOut ? 'pastTop5.takeBackList' : 'pastTop5.leaveOutList', { row: line.row })}
                            onClick={() => setChoices({ ...choices, leftOut: { ...choices.leftOut, [line.row]: !leftOut } })}>
                            {t(leftOut ? 'pastMeets.takeBack' : 'pastMeets.leaveOut')}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} className="size-4 accent-primary" />
            {t('pastTop5.replace')}
          </label>

          {unsolved > 0 && <Alert tone="info">{t('pastTop5.unsolved', { count: unsolved })}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={confirmImport} disabled={ready.length === 0}>{t('pastTop5.import', { count: ready.length })}</Button>
            <Button variant="quiet" onClick={() => setLines([])}>{t('pastTop5.back')}</Button>
          </div>
        </div>
      )}
      {dialog}
    </Card>
  );
}
