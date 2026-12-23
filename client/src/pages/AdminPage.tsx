import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Shield } from 'lucide-react';
import { BOOK_TYPES, parseCsv } from '@readingcircle/shared';
import { useAuth } from '@/lib/auth';
import { ImportJobCard } from '@/components/import/ImportJobCard';
import { BackupSection } from './admin/BackupSection';
import { CoversSection } from './admin/CoversSection';
import { CsvImportSection } from './admin/CsvImportSection';
import { MembersSection } from './admin/MembersSection';
import { PageTitle } from '@/components/ui';

const BOOK_CSV_HEADERS = ['title', 'author', 'year', 'country', 'originalLanguage', 'type', 'introduction'] as const;
const MEET_CSV_HEADERS = ['sequence', 'host', 'book'] as const;

type BookRow = Record<(typeof BOOK_CSV_HEADERS)[number], string>;
type MeetRow = Record<(typeof MEET_CSV_HEADERS)[number], string>;

/** Reads the named columns from a CSV file. The parser lower-cases the column names. */
function parseRows<Header extends string>(text: string, headers: readonly Header[]): Record<Header, string>[] {
  return parseCsv(text).map(row =>
    Object.fromEntries(headers.map(h => [h, row[h.toLowerCase()] || ''])) as Record<Header, string>);
}

export function AdminPage() {
  const { user } = useAuth();
  const { t } = useTranslation();

  if (!user?.isAdmin) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="space-y-6">
      <PageTitle className="flex items-center gap-3">
        <Shield className="size-6" />
        {t('admin.title')}
      </PageTitle>

      <CsvImportSection<BookRow>
        title={t('admin.bulkImport')}
        description={t('admin.bulkImportDesc', { types: BOOK_TYPES.join(', ') })}
        templateHeaders={BOOK_CSV_HEADERS}
        templateName="books_template.csv"
        parse={text => parseRows(text, BOOK_CSV_HEADERS)}
        showRowNumbers
        columns={[
          { key: 'title', header: t('admin.title_column'), required: true, tone: 'strong' },
          { key: 'author', header: t('admin.author_column'), required: true, tone: 'strong' },
          { key: 'year', header: t('admin.year_column') },
          { key: 'country', header: t('admin.country_column') },
          { key: 'originalLanguage', header: t('admin.language_column') },
          {
            key: 'type',
            header: t('admin.type_column'),
            isInvalid: row => !!row.type && !(BOOK_TYPES as readonly string[]).includes(row.type),
          },
        ]}
        noValidRowsMessage={t('admin.noValidRows')}
        endpoint="/books/import"
        bodyKey="books"
        importLabel={count => t('admin.importBooks', { count })}
        importedLabel={count => t('admin.imported', { count })}
      />

      <ImportJobCard />

      <CsvImportSection<MeetRow>
        title={t('admin.meetsImport')}
        description={t('admin.meetsImportDesc')}
        templateHeaders={MEET_CSV_HEADERS}
        templateName="meets_template.csv"
        parse={text => parseRows(text, MEET_CSV_HEADERS)}
        columns={[
          { key: 'sequence', header: t('admin.meetSequence_column'), required: true, tone: 'lighter' },
          { key: 'host', header: t('admin.meetHost_column'), required: true, tone: 'strong' },
          { key: 'book', header: t('admin.meetBook_column'), required: true, tone: 'strong' },
        ]}
        noValidRowsMessage={t('admin.meetsNoValidRows')}
        endpoint="/meets/import"
        bodyKey="meets"
        importLabel={count => t('admin.importMeets', { count })}
        importedLabel={count => t('admin.meetsImported', { count })}
      />

      <BackupSection />
      <CoversSection />
      <MembersSection />
    </div>
  );
}
