import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { BookOpen, Plus, Search, CheckCircle, ArrowUpDown } from 'lucide-react';
import { BookCover } from '@/components/BookCover';
import { BookLookupField } from '@/components/import/BookLookupField';
import type { BookResponse, CreateBookRequest } from '@readingcircle/shared';
import { BOOK_TYPES } from '@readingcircle/shared';
import { Alert, Button, Card, EmptyState, Input, Label, LinkRow, Loading, PageTitle, RowList, SectionTitle, Select, Textarea } from '@/components/ui';

type FilterValue = 'all' | 'read' | 'unread';
type SortValue = 'title' | 'author' | 'year' | 'recent' | 'voted-down';

const emptyBook: CreateBookRequest = { title: '', author: '', year: '', country: '', originalLanguage: '', type: '', introduction: '' };

export function BooksPage() {
  const { t } = useTranslation();
  const [books, setBooks] = useState<BookResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterValue>('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [sort, setSort] = useState<SortValue>('title');
  const [showAdd, setShowAdd] = useState(false);
  const [newBook, setNewBook] = useState<CreateBookRequest>({ ...emptyBook });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await api<BookResponse[]>('/books');
        if (!cancelled) setBooks(data);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const filterOptions = useMemo(() => {
    const collate = (a: string, b: string) => a.localeCompare(b);
    const types = ([...new Set(books.map(b => b.type).filter(Boolean))] as string[]).sort(collate);
    const countries = ([...new Set(books.map(b => b.country).filter(Boolean))] as string[]).sort(collate);
    const languages = ([...new Set(books.map(b => b.originalLanguage).filter(Boolean))] as string[]).sort(collate);
    return { types, countries, languages };
  }, [books]);

  const displayedBooks = useMemo(() => {
    let result = books.filter(b =>
      b.title.toLowerCase().includes(search.toLowerCase()) ||
      b.author.toLowerCase().includes(search.toLowerCase())
    );

    if (filter === 'read') result = result.filter(b => b.isRead);
    if (filter === 'unread') result = result.filter(b => !b.isRead);
    if (typeFilter !== 'all') result = result.filter(b => b.type === typeFilter);
    if (countryFilter !== 'all') result = result.filter(b => b.country === countryFilter);
    if (languageFilter !== 'all') result = result.filter(b => b.originalLanguage === languageFilter);

    if (sort === 'title') {
      result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === 'author') {
      result = [...result].sort((a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title));
    } else if (sort === 'year') {
      result = [...result].sort((a, b) => {
        if (!a.year && !b.year) return a.title.localeCompare(b.title);
        if (!a.year) return 1;
        if (!b.year) return -1;
        return a.year.localeCompare(b.year) || a.title.localeCompare(b.title);
      });
    } else if (sort === 'recent') {
      result = [...result].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (sort === 'voted-down') {
      result = [...result].sort((a, b) => b.candidateCount - a.candidateCount || a.title.localeCompare(b.title));
    }

    return result;
  }, [books, search, filter, typeFilter, countryFilter, languageFilter, sort]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const book = await api<BookResponse>('/books', {
        method: 'POST',
        body: JSON.stringify(newBook),
      });
      setBooks([book, ...books]);
      setNewBook({ ...emptyBook });
      setShowAdd(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add book');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Loading>{t('common.loading')}</Loading>;
  }
  if (loadError) {
    return <Alert>{t('common.loadError')}</Alert>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageTitle>{t('books.title')}</PageTitle>
        <Button variant="primary"
          onClick={() => setShowAdd(!showAdd)}
        >
          <Plus />
          {t('books.addBook')}
        </Button>
      </div>

      {/* Add book form */}
      {showAdd && (
        <Card as="form" onSubmit={handleAdd} className="space-y-4">
          <SectionTitle as="h3">{t('books.addNewBook')}</SectionTitle>
          {error && (
            <Alert>{error}</Alert>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <BookLookupField
              id="add-book-title"
              title={newBook.title}
              author={newBook.author}
              onTitleChange={title => setNewBook({ ...newBook, title })}
              onPick={result => setNewBook(book => ({
                ...book,
                title: result.title,
                author: book.author || result.author,
                year: book.year || result.year || '',
                originalLanguage: book.originalLanguage || result.originalLanguage || '',
              }))}
            />
            <div>
              <Label htmlFor="add-book-author">{t('books.authorLabel')} *</Label>
              <Input
                id="add-book-author"
                type="text"
                value={newBook.author}
                onChange={e => setNewBook({ ...newBook, author: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <Label htmlFor="add-book-year">{t('books.yearLabel')}</Label>
              <Input
                id="add-book-year"
                type="text"
                value={newBook.year || ''}
                onChange={e => setNewBook({ ...newBook, year: e.target.value })}
                maxLength={30}
                placeholder="e.g. 1984"
              />
            </div>
            <div>
              <Label htmlFor="add-book-country">{t('books.countryLabel')}</Label>
              <Input
                id="add-book-country"
                type="text"
                value={newBook.country || ''}
                onChange={e => setNewBook({ ...newBook, country: e.target.value })}
                maxLength={50}
              />
            </div>
            <div>
              <Label htmlFor="add-book-language">{t('books.originalLanguageLabel')}</Label>
              <Input
                id="add-book-language"
                type="text"
                value={newBook.originalLanguage || ''}
                onChange={e => setNewBook({ ...newBook, originalLanguage: e.target.value })}
                maxLength={50}
              />
            </div>
            <div>
              <Label htmlFor="add-book-type">{t('books.typeLabel')}</Label>
              <Select
                id="add-book-type"
                value={newBook.type || ''}
                onChange={e => setNewBook({ ...newBook, type: e.target.value })}
              >
                <option value="">--</option>
                {BOOK_TYPES.map(bt => <option key={bt} value={bt}>{bt}</option>)}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="add-book-introduction">{t('books.introductionLabel')}</Label>
            <Textarea
              id="add-book-introduction"
              value={newBook.introduction || ''}
              onChange={e => setNewBook({ ...newBook, introduction: e.target.value })}
              rows={3}
            />
          </div>
          <div className="flex gap-3">
            <Button variant="primary"
              type="submit"
              disabled={saving}
            >
              {saving ? t('books.adding') : t('books.addBook')}
            </Button>
            <Button variant="quiet"
              onClick={() => setShowAdd(false)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </Card>
      )}

      {/* Search + filters */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <Input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('books.searchPlaceholder')}
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={filter}
              onChange={e => setFilter(e.target.value as FilterValue)}
              className="w-auto"
            >
              <option value="all">{t('books.allBooks')}</option>
              <option value="read">{t('books.read')}</option>
              <option value="unread">{t('books.unread')}</option>
            </Select>
            <Select
              value={sort}
              onChange={e => setSort(e.target.value as SortValue)}
              className="w-auto"
            >
              <option value="title">{t('books.sortTitle')}</option>
              <option value="author">{t('books.sortAuthor')}</option>
              <option value="year">{t('books.sortYear')}</option>
              <option value="recent">{t('books.sortRecent')}</option>
              <option value="voted-down">{t('books.sortNominated')}</option>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {filterOptions.types.length > 0 && (
            <Select
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="w-auto"
            >
              <option value="all">{t('books.allTypes')}</option>
              {filterOptions.types.map(tp => <option key={tp} value={tp}>{tp}</option>)}
            </Select>
          )}
          {filterOptions.countries.length > 0 && (
            <Select
              value={countryFilter}
              onChange={e => setCountryFilter(e.target.value)}
              className="w-auto"
            >
              <option value="all">{t('books.allCountries')}</option>
              {filterOptions.countries.map(c => <option key={c} value={c}>{c}</option>)}
            </Select>
          )}
          {filterOptions.languages.length > 0 && (
            <Select
              value={languageFilter}
              onChange={e => setLanguageFilter(e.target.value)}
              className="w-auto"
            >
              <option value="all">{t('books.allLanguages')}</option>
              {filterOptions.languages.map(l => <option key={l} value={l}>{l}</option>)}
            </Select>
          )}
        </div>
        <p className="text-sm text-muted">{t('books.count', { count: displayedBooks.length })}</p>
      </div>

      {/* Book list */}
      {displayedBooks.length === 0 ? (
        <EmptyState icon={BookOpen} scene={books.length === 0 ? 'terrace' : undefined}>
          {books.length === 0 ? t('books.noBooksYet') : t('books.noMatchingBooks')}
        </EmptyState>
      ) : (
        <RowList>
          {displayedBooks.map(book => (
            <LinkRow
              key={book.id}
              to={`/books/${book.id}`}
              className={book.isRead ? 'py-4 border-l-accent' : 'py-4'}
            >
              <div className="flex items-start gap-4">
                <BookCover coverUrl={book.coverUrl} title={book.title} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <SectionTitle as="h3">{book.title}</SectionTitle>
                    {book.isRead && (
                      <CheckCircle className="text-primary" />
                    )}
                  </div>
                  <p className="text-sm text-muted mt-0.5">{t('common.by')} {book.author}</p>
                  {(book.year || book.country || book.originalLanguage || book.type || book.candidateCount > 0) && (
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-1.5 text-xs text-muted">
                      {[book.year, book.country, book.originalLanguage].filter(Boolean).map((val, i, arr) => (
                        <span key={i}>
                          {val}{i < arr.length - 1 && <span className="ml-1.5">·</span>}
                        </span>
                      ))}
                      {[book.year, book.country, book.originalLanguage].some(Boolean) && book.type && <span>·</span>}
                      {book.type && (
                        <span className="inline-flex items-center gap-1 text-primary font-bold">
                          <span className="size-1.5 rounded-full bg-primary inline-block" />
                          {book.type}
                        </span>
                      )}
                      {(book.year || book.country || book.originalLanguage || book.type) && book.candidateCount > 0 && <span>·</span>}
                      {book.candidateCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <ArrowUpDown />
                          {t('books.nominated', { count: book.candidateCount })}
                        </span>
                      )}
                    </div>
                  )}
                  {book.introduction && (
                    <p className="text-sm text-ink mt-2 line-clamp-2">{book.introduction}</p>
                  )}
                  <p className="text-xs text-muted mt-2">{t('books.addedBy', { name: book.addedByUsername })}</p>
                </div>
              </div>
            </LinkRow>
          ))}
        </RowList>
      )}
    </div>
  );
}
