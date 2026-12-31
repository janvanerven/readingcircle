import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Download, Upload } from 'lucide-react';
import type { BookResponse, ImportMeetRow, ImportMeetsResponse, UserResponse } from '@readingcircle/shared';
import { Alert, Button, Card, Input, Inset, Label, MailNote, SectionTitle, Select, TextLink, Textarea, buttonVariants, focusWithinRing, tableClass, useConfirm } from '@/components/ui';
import { api } from '@/lib/api';
import { parsePastMeets, type PastMeetLine } from '@/lib/pastMeets';
import { cn, downloadBlob, formatDate } from '@/lib/utils';

const TEMPLATE = 'date,host,book,author,location\n';
const FORMER = 'former';
const NEW_BOOK = 'new';
const MAX_ROWS = 500;

const key = (text: string) => text.trim().toLowerCase();

interface Lists {
  members: UserResponse[];
  books: BookResponse[];
}

/** Who and what the names in the list stand for. Empty means the reader still has to say so. */
interface Choices {
  hosts: Record<string, string>;
  books: Record<string, string>;
  authors: Record<string, string>;
  dates: Record<number, string>;
  leftOut: Record<number, boolean>;
}

/** Finds the members and books that carry the names in the list. What it cannot find is for the reader. */
function match(lines: PastMeetLine[], { members, books }: Lists): Choices {
  const choices: Choices = { hosts: {}, books: {}, authors: {}, dates: {}, leftOut: {} };
  for (const line of lines) {
    const host = key(line.host);
    choices.hosts[host] ||= members.find(m => key(m.username) === host)?.id
      ?? members.find(m => m.disabled && [host, `${host} (removed)`].includes(key(m.username)))?.id ?? '';
    const book = key(line.book);
    const sameTitle = books.filter(b => key(b.title) === book);
    choices.books[book] ||= (sameTitle.find(b => key(b.author) === key(line.author)) ?? (line.author ? undefined : sameTitle[0]))?.id ?? '';
    choices.authors[book] ||= line.author;
    choices.dates[line.row] = line.date;
  }
  // A title that is not on the list can be added to it
  for (const book of Object.keys(choices.books)) choices.books[book] ||= NEW_BOOK;
  return choices;
}

/**
 * Brings in the meets from before the app: paste or upload a list, say who and what the unknown
 * names are, look it over, and only then import.
 */
export function PastMeetsSection() {
  const { t } = useTranslation();
  const [ask, dialog] = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [lines, setLines] = useState<PastMeetLine[]>([]);
  const [lists, setLists] = useState<Lists>({ members: [], books: [] });
  const [choices, setChoices] = useState<Choices>({ hosts: {}, books: {}, authors: {}, dates: {}, leftOut: {} });
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportMeetsResponse | null>(null);

  const check = async (input: string) => {
    setError('');
    setResult(null);
    const read = parsePastMeets(input).filter(line => line.host || line.book);
    if (read.length === 0) return setError(t('pastMeets.nothingFound'));
    if (read.length > MAX_ROWS) return setError(t('pastMeets.tooMany', { max: MAX_ROWS }));
    setChecking(true);
    try {
      const [members, books] = await Promise.all([api<UserResponse[]>('/users?includeDisabled=true'), api<BookResponse[]>('/books')]);
      const next = { members: members.filter(m => !m.isTemporary), books: [...books].sort((a, b) => a.title.localeCompare(b.title)) };
      setLists(next);
      setChoices(match(read, next));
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

  /** Why a line cannot be imported yet, or nothing. */
  const problemOf = (line: PastMeetLine): string => {
    if (!line.host) return t('pastMeets.noHost');
    if (!line.book) return t('pastMeets.noBook');
    if (!choices.hosts[key(line.host)]) return t('pastMeets.hostUnknown');
    const book = choices.books[key(line.book)];
    if (book === NEW_BOOK && !choices.authors[key(line.book)]?.trim()) return t('pastMeets.authorMissing');
    if (line.dateText && !choices.dates[line.row]) return t('pastMeets.dateUnclear', { text: line.dateText });
    return '';
  };

  const kept = lines.filter(line => !choices.leftOut[line.row]);
  const ready = kept.filter(line => !problemOf(line));
  const unsolved = kept.length - ready.length;

  // Names to sort out, each once, however often the list has them. They stay visible once chosen.
  const [unknownHosts, unknownBooks] = useMemo(() => {
    const found = match(lines, lists);
    const names = (field: 'host' | 'book', known: (name: string) => boolean) =>
      [...new Map(lines.filter(l => l[field] && !known(key(l[field]))).map(l => [key(l[field]), l[field]])).entries()];
    return [
      names('host', name => !!found.hosts[name]),
      names('book', name => found.books[name] !== NEW_BOOK),
    ];
  }, [lines, lists]);
  const oddDates = lines.filter(line => line.dateText && !line.date);

  const newHosts = new Set(ready.filter(l => choices.hosts[key(l.host)] === FORMER).map(l => key(l.host))).size;
  const newBooks = new Set(ready.filter(l => choices.books[key(l.book)] === NEW_BOOK).map(l => key(l.book))).size;
  const undated = ready.filter(line => !choices.dates[line.row]).length;

  const startOver = () => { setLines([]); setError(''); };

  const runImport = async () => {
    const sent = ready;
    const meets = sent.map((line): ImportMeetRow => {
      const host = choices.hosts[key(line.host)];
      const book = choices.books[key(line.book)];
      const date = choices.dates[line.row];
      return {
        ...(host === FORMER ? { host: line.host, formerHost: true } : { hostId: host }),
        ...(book === NEW_BOOK ? { book: line.book, author: choices.authors[key(line.book)] } : { bookId: book }),
        ...(date && { date: new Date(date).toISOString() }),
        ...(line.location && { location: line.location }),
        ...(line.sequence && { sequence: line.sequence }),
      };
    });
    const answer = await api<ImportMeetsResponse>('/meets/import', { method: 'POST', body: JSON.stringify({ meets }) });
    // The server counts what it was sent; the reader knows the lines of the list
    setResult({ ...answer, errors: answer.errors.map(e => ({ ...e, row: sent[e.row - 1]?.row ?? e.row })) });
    setLines([]);
    setText('');
  };

  const confirmImport = () => ask({
    title: t('pastMeets.confirmTitle', { count: ready.length }),
    body: <>
      <ul className="list-disc space-y-1 pl-5">
        <li>{t('pastMeets.confirmCompleted')}</li>
        {newBooks > 0 && <li>{t('pastMeets.confirmBooks', { count: newBooks })}</li>}
        {newHosts > 0 && <li>{t('pastMeets.confirmHosts', { count: newHosts })}</li>}
        {undated > 0 && <li>{t('pastMeets.confirmUndated', { count: undated })}</li>}
        {lines.length > ready.length && <li>{t('pastMeets.confirmLeftOut', { count: lines.length - ready.length })}</li>}
      </ul>
      <p>{t('pastMeets.confirmFinal')}</p>
      <MailNote sends={false}>{t('mail.none')}</MailNote>
    </>,
    confirmLabel: t('pastMeets.import', { count: ready.length }),
    keepLabel: t('pastMeets.keepChecking'),
    action: runImport,
  });

  const memberOptions = (
    <>
      <option value="">{t('pastMeets.chooseHost')}</option>
      <option value={FORMER}>{t('pastMeets.formerMember')}</option>
      {lists.members.map(m => <option key={m.id} value={m.id}>{m.username}</option>)}
    </>
  );

  return (
    <Card className="space-y-4">
      <div>
        <SectionTitle>{t('pastMeets.title')}</SectionTitle>
        <p className="mt-1 text-sm text-muted">{t('pastMeets.intro')}</p>
      </div>
      {error && <Alert>{error}</Alert>}

      {result && (
        <Alert tone="success">
          <p className="font-bold">{t('pastMeets.imported', { count: result.imported })}</p>
          {result.booksAdded > 0 && <p>{t('pastMeets.booksAdded', { count: result.booksAdded })}</p>}
          {result.errors.length > 0 && (
            <>
              <p className="mt-2 font-bold">{t('admin.skipped', { count: result.errors.length })}</p>
              <ul className="list-inside list-disc">
                {result.errors.map(e => <li key={e.row}>{t('admin.rowError', { row: e.row, error: e.error === 'already imported' ? t('pastMeets.already') : e.error })}</li>)}
              </ul>
            </>
          )}
          <TextLink to="/meets" className="mt-2 inline-block">{t('pastMeets.seeMeets')}</TextLink>
        </Alert>
      )}

      {lines.length === 0 ? (
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); void check(text); }}>
          <div>
            <Label htmlFor="past-meets">{t('pastMeets.pasteLabel')}</Label>
            <Textarea id="past-meets" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={t('pastMeets.placeholder')}
              aria-describedby="past-meets-hint" className="resize-y" />
            <p id="past-meets-hint" className="mt-1.5 text-xs text-muted">{t('pastMeets.columns')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" type="submit" busy={checking} disabled={!text.trim()}>{t('pastMeets.check')}</Button>
            <label className={cn(buttonVariants(), focusWithinRing)}>
              <Upload /> {t('pastMeets.chooseFile')}
              <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,text/csv" onChange={chooseFile} className="sr-only" />
            </label>
            <Button variant="quiet" onClick={() => downloadBlob(TEMPLATE, 'past-meets.csv', 'text/csv')}><Download /> {t('pastMeets.template')}</Button>
          </div>
          <p className="text-sm text-muted">{t('pastMeets.nothingYet')}</p>
        </form>
      ) : (
        <div className="space-y-5">
          {unknownHosts.length > 0 && (
            <Inset className="space-y-3">
              <SectionTitle as="h3">{t('pastMeets.whoTitle')}</SectionTitle>
              <p className="text-sm text-muted">{t('pastMeets.whoText')}</p>
              {unknownHosts.map(([id, name], i) => (
                <div key={id} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[12rem_1fr]">
                  <Label htmlFor={`past-host-${i}`} className="mb-0 break-words">{name}</Label>
                  <Select id={`past-host-${i}`} value={choices.hosts[id]} aria-invalid={!choices.hosts[id]}
                    onChange={e => setChoices({ ...choices, hosts: { ...choices.hosts, [id]: e.target.value } })}>{memberOptions}</Select>
                </div>
              ))}
            </Inset>
          )}

          {unknownBooks.length > 0 && (
            <Inset className="space-y-3">
              <SectionTitle as="h3">{t('pastMeets.booksTitle')}</SectionTitle>
              <p className="text-sm text-muted">{t('pastMeets.booksText')}</p>
              {unknownBooks.map(([id, name], i) => (
                <div key={id} className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[12rem_1fr_1fr]">
                  <Label htmlFor={`past-book-${i}`} className="mb-0 break-words">{name}</Label>
                  <Select id={`past-book-${i}`} value={choices.books[id]}
                    onChange={e => setChoices({ ...choices, books: { ...choices.books, [id]: e.target.value } })}>
                    <option value={NEW_BOOK}>{t('pastMeets.addBook')}</option>
                    {lists.books.map(b => <option key={b.id} value={b.id}>{b.title} — {b.author}</option>)}
                  </Select>
                  {choices.books[id] === NEW_BOOK && (
                    <Input value={choices.authors[id] ?? ''} aria-label={t('pastMeets.authorOf', { title: name })} placeholder={t('books.authorLabel')}
                      aria-invalid={!choices.authors[id]?.trim()} maxLength={200}
                      onChange={e => setChoices({ ...choices, authors: { ...choices.authors, [id]: e.target.value } })} />
                  )}
                </div>
              ))}
            </Inset>
          )}

          {oddDates.length > 0 && (
            <Inset className="space-y-3">
              <SectionTitle as="h3">{t('pastMeets.datesTitle')}</SectionTitle>
              <p className="text-sm text-muted">{t('pastMeets.datesText')}</p>
              {oddDates.map(line => (
                <div key={line.row} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[12rem_1fr]">
                  <Label htmlFor={`date-${line.row}`} className="mb-0 break-words">{line.dateText} <span className="font-normal text-muted">({line.book})</span></Label>
                  <Input id={`date-${line.row}`} type="datetime-local" value={choices.dates[line.row] ?? ''} aria-invalid={!choices.dates[line.row]}
                    onChange={e => setChoices({ ...choices, dates: { ...choices.dates, [line.row]: e.target.value } })} />
                </div>
              ))}
            </Inset>
          )}

          <div>
            <SectionTitle as="h3" className="mb-2">{t('pastMeets.overview', { count: lines.length })}</SectionTitle>
            <div className="max-h-[28rem] overflow-auto rounded-control border border-line">
              <table className={tableClass.table}>
                <thead>
                  <tr>
                    {['#', t('meetDetail.dateColumn'), t('admin.meetHost_column'), t('admin.meetBook_column'), t('pastMeets.state'), ''].map((head, i) => (
                      <th key={i} className={cn(tableClass.th, 'px-3')}>{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.map(line => {
                    const leftOut = !!choices.leftOut[line.row];
                    const problem = problemOf(line);
                    const host = choices.hosts[key(line.host)];
                    const book = lists.books.find(b => b.id === choices.books[key(line.book)]);
                    return (
                      <tr key={line.row} className={cn('last:*:border-b-0', leftOut && 'opacity-50')}>
                        <td className={cn(tableClass.td, 'px-3 text-muted')}>{line.row}</td>
                        <td className={cn(tableClass.td, 'px-3 whitespace-nowrap')}>{choices.dates[line.row] ? formatDate(new Date(choices.dates[line.row]!).toISOString()) : '—'}</td>
                        <td className={cn(tableClass.td, 'px-3')}>{lists.members.find(m => m.id === host)?.username ?? line.host}</td>
                        <td className={cn(tableClass.td, 'px-3 font-bold')}>{book?.title ?? line.book}</td>
                        <td className={cn(tableClass.td, 'px-3', problem && !leftOut && 'text-error')}>
                          {leftOut ? t('pastMeets.leftOut') : problem || <span className="flex items-center gap-1.5"><CheckCircle className="text-primary" aria-hidden="true" /> {t('pastMeets.ok')}</span>}
                        </td>
                        <td className={cn(tableClass.td, 'px-3 text-right')}>
                          <Button variant="quiet" aria-label={t(leftOut ? 'pastMeets.takeBackRow' : 'pastMeets.leaveOutRow', { row: line.row })}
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

          {unsolved > 0 && <Alert tone="info">{t('pastMeets.unsolved', { count: unsolved })}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={confirmImport} disabled={ready.length === 0}>{t('pastMeets.import', { count: ready.length })}</Button>
            <Button variant="quiet" onClick={startOver}>{t('pastMeets.back')}</Button>
          </div>
        </div>
      )}
      {dialog}
    </Card>
  );
}
