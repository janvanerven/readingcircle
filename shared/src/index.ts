// Shared types for Reading Circle

export interface UserResponse {
  id: string;
  username: string;
  email: string;
  isAdmin: boolean;
  isTemporary: boolean;
  locale: string;
  createdAt: string;
  disabled?: boolean; // removed member; only sent to admins
}

export interface BookResponse {
  id: string;
  title: string;
  author: string;
  year: string | null;
  country: string | null;
  originalLanguage: string | null;
  type: string | null;
  introduction: string | null;
  coverUrl: string | null;
  addedBy: string;
  addedByUsername: string;
  createdAt: string;
  updatedAt: string;
  isRead: boolean;
  candidateCount: number;
}

export interface BookDetailResponse extends BookResponse {
  userHasRead: boolean;
  selectedInMeets: MeetSummary[];
  candidateInMeets: MeetSummary[];
  comments: BookCommentResponse[];
}

export interface BookCommentResponse {
  id: string;
  bookId: string;
  userId: string;
  username: string;
  content: string;
  createdAt: string;
  /** Set when the author changed the text afterwards. */
  updatedAt: string | null;
}

export interface MeetSummary {
  id: string;
  /** English wording; clients build their own from hostUsername and selectedBookTitle. */
  label: string;
  hostUsername: string;
  selectedBookTitle: string | null;
  phase: MeetPhase;
  selectedDate: string | null;
}

export type MeetPhase = 'draft' | 'voting' | 'reading' | 'completed' | 'cancelled';

export interface MeetResponse {
  id: string;
  hostId: string;
  hostUsername: string;
  phase: MeetPhase;
  selectedBookId: string | null;
  selectedBookTitle: string | null;
  selectedDate: string | null;
  location: string | null;
  description: string | null;
  votingPointsRevealed: boolean;
  label: string;
  createdAt: string;
  updatedAt: string;
  /** What the reader still has to do in this meet. Only in the list of meets. */
  todo?: VotingTask[];
}

/** The two things a member does while a meet is being voted on. */
export type VotingTask = 'books' | 'dates';

export interface PendingVoterResponse {
  userId: string;
  username: string;
  tasks: VotingTask[];
}

export interface VotingRemindersResponse {
  /** Members who have not finished voting, and what is left for each of them. */
  pending: PendingVoterResponse[];
  /** When the automatic reminder goes out. Null when it is off, already sent, or cannot be sent. */
  automaticAt: string | null;
  /** The last reminder of this vote, automatic or by the host. */
  lastSentAt: string | null;
}

export interface SendReminderResponse {
  sent: number;
  failed: number;
}

export interface MyVoteResponse {
  candidateId: string;
  points: number;
}

export interface MeetDetailResponse extends MeetResponse {
  candidates: CandidateResponse[];
  dateOptions: DateOptionResponse[];
  top5Entries: Top5EntryResponse[];
  voteStatus: VoteStatusResponse[];
  myVotes: MyVoteResponse[];
  /** Whether the app can send email at all, and how many members an announcement reaches. */
  emailEnabled: boolean;
  emailRecipients: number;
  /** The members already got the email that says voting is open; it goes out once per meet. */
  votingAnnounced: boolean;
  /** How many days into a vote the automatic reminder goes out; null when none will. */
  reminderDays: number | null;
  /** Only while voting. */
  reminders: VotingRemindersResponse | null;
}

export interface CandidateResponse {
  id: string;
  meetId: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookCoverUrl: string | null;
  motivation: string | null;
  addedBy: string;
  addedByUsername: string;
  alreadySelectedInMeet: boolean;
  points?: number; // only visible after reveal
  readByUsers: { id: string; username: string }[];
}

export interface DateOptionResponse {
  id: string;
  meetId: string;
  dateTime: string;
  votes: DateVoteResponse[];
}

export interface DateVoteResponse {
  userId: string;
  username: string;
  availability: AvailabilityStatus;
}

export type AvailabilityStatus = 'available' | 'not_available' | 'maybe' | 'no_response';

export interface VoteStatusResponse {
  userId: string;
  username: string;
  hasVoted: boolean;
}

export interface Top5EntryResponse {
  id: string;
  meetId: string;
  userId: string;
  username: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  rank: number;
}

export interface AggregatedRankingResponse {
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookCoverUrl: string | null;
  totalPoints: number;
  appearances: number;
}

export interface LatestTop5Response {
  meetId: string;
  meetLabel: string;
  hostUsername: string;
  selectedBookTitle: string | null;
  userTop5s: {
    userId: string;
    username: string;
    entries: { bookId: string; bookTitle: string; bookAuthor: string; rank: number }[];
  }[];
}

export interface MemberSummaryResponse {
  id: string;
  username: string;
  isAdmin: boolean;
  hostCount: number;
  readBookCount: number;
}

export interface MemberProfileResponse {
  id: string;
  username: string;
  isAdmin: boolean;
  createdAt: string;
  hostCount: number;
  readBooks: ReadBookResponse[];
}

export interface ReadBookResponse {
  id: string;
  title: string;
  author: string;
}

/** Profile pictures by member id. Each value goes into avatarUrl(). */
export type AvatarsResponse = Record<string, string>;

export const avatarUrl = (avatarId: string) => `/api/avatars/${avatarId}`;

export const AVATAR_MAX_BYTES = 300 * 1024;

// === Technical Admin ===

export type SettingSource = 'app' | 'environment' | 'none';

export interface TechnicalEmailSettings {
  source: SettingSource;
  /** Whether the environment names a mail server to fall back to. */
  environmentAvailable: boolean;
  host: string;
  port: number;
  /** TLS from the first byte (port 465). Otherwise the connection starts plain and upgrades. */
  secure: boolean;
  user: string;
  /** The password itself is never sent back. */
  hasPassword: boolean;
  from: string;
}

export interface TechnicalGeneralSettings {
  /** The address used in links in emails. */
  appUrl: string;
  timeZone: string;
  remindersEnabled: boolean;
  reminderDays: number;
}

export interface TechnicalStatusResponse {
  sessionExpiresAt: string;
  /** The code sign-in before this one. */
  previousSignIn: { at: string; ip: string } | null;
  email: TechnicalEmailSettings;
  general: TechnicalGeneralSettings;
}

export interface UpdateEmailSettingsRequest {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  /** Left out to keep the saved one. */
  password?: string;
  from: string;
}

export const REMINDER_DAYS = { min: 1, max: 14, default: 3 };

// === Importing past meets ===

export interface ImportMeetRow {
  sequence?: number | string;
  /** The host: a member's id, or a name. */
  hostId?: string;
  host?: string;
  /** Keep an unknown host as a former member instead of refusing the row. */
  formerHost?: boolean;
  /** The book: its id, or a title. With an author, an unknown book is added to the reading list. */
  bookId?: string;
  book?: string;
  author?: string;
  date?: string;
  location?: string;
}

export interface ImportMeetsResponse {
  imported: number;
  booksAdded: number;
  hostsAdded: number;
  errors: { row: number; error: string }[];
}

/** One member's Top 5 for one past meet. */
export interface ImportTop5Row {
  meetId: string;
  /** The member's id, or the name of someone without an account. */
  userId?: string;
  member?: string;
  /** Keep an unknown name as a former member instead of refusing the row. */
  formerMember?: boolean;
  entries: { bookId: string; rank: number }[];
}

export interface ImportTop5Response {
  imported: number;
  membersAdded: number;
  errors: { row: number; error: string }[];
}

export interface InvitationResponse {
  id: string;
  email: string;
  invitedBy: string;
  invitedByUsername: string;
  expiresAt: string;
  used: boolean;
  createdAt: string;
}

// Request types
export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  token: string;
  username: string;
  password: string;
}

export interface SetupRequest {
  username: string;
  password: string;
  email: string;
}

export interface CreateBookRequest {
  title: string;
  author: string;
  year?: string;
  country?: string;
  originalLanguage?: string;
  type?: string;
  introduction?: string;
}

export interface CreateMeetRequest {
  location?: string;
  description?: string;
}

export interface UpdateMeetRequest {
  hostId?: string;
  location?: string;
  description?: string;
  selectedDate?: string | null;
}

export interface AddCandidateRequest {
  bookId: string;
  motivation?: string;
}

export interface SubmitVotesRequest {
  votes: { candidateId: string; points: number }[];
}

export interface SubmitDateVoteRequest {
  votes: { dateOptionId: string; availability: AvailabilityStatus }[];
}

export interface SubmitTop5Request {
  entries: { bookId: string; rank: number }[];
}

export const USERNAME_REQUIREMENTS = {
  minLength: 2,
  maxLength: 30,
  pattern: /^[a-zA-Z0-9][a-zA-Z0-9 _-]*[a-zA-Z0-9]$|^[a-zA-Z0-9]$/,
  description: 'Username must be 2-30 characters: letters, numbers, spaces, hyphens, underscores. Must start and end with a letter or number.',
};

export const PASSWORD_REQUIREMENTS = {
  minLength: 8,
  maxLength: 72,
  requireUppercase: true,
  requireLowercase: true,
  requireNumber: true,
  requireSpecial: true,
  description: 'Password must be 8-72 characters and include uppercase, lowercase, number, and special character (!@#$%^&*)',
};

export const VOTING_POINTS_TOTAL = 15;

export const BOOK_TYPES = ['Novel', 'Play', 'Story collection', 'Poem collection', 'Epic'] as const;
export type BookType = typeof BOOK_TYPES[number];

// === Book lookup and import jobs ===

/** How well a lookup result matches the requested title (and author, if given). */
export type LookupConfidence = 'exact' | 'close' | 'weak';

export interface BookLookupResult {
  title: string;
  author: string;
  year: string | null;
  originalLanguage: string | null;
  coverUrl: string | null;
  /** Open Library work key, e.g. "/works/OL45804W" */
  sourceKey: string;
  confidence: LookupConfidence;
}

/** Book fields as supplied in a CSV row or edited during review. Only title is required on input. */
export interface ImportBookFields {
  title: string;
  author: string;
  year: string | null;
  country: string | null;
  originalLanguage: string | null;
  type: string | null;
  introduction: string | null;
  coverUrl: string | null;
}

export type ImportJobStatus = 'pending' | 'running' | 'review' | 'committed' | 'cancelled' | 'failed';

export type ImportRowStatus =
  | 'pending'      // not looked up yet
  | 'matched'      // confident match (or input was already complete); will be imported
  | 'ambiguous'    // candidates found but none confident; needs a human choice
  | 'not_found'    // no candidates; needs manual author before it can be imported
  | 'duplicate'    // same normalized title+author already exists; will not be imported
  | 'skipped'      // excluded by the admin
  | 'imported'     // written to books on commit
  | 'error';       // lookup or insert failed; see message

export interface ImportJobRow {
  id: string;
  position: number;
  /** What the admin uploaded, unchanged. */
  input: Partial<ImportBookFields> & { title: string };
  /** What will be written on commit: input merged with the chosen lookup result and any manual edits. */
  resolved: ImportBookFields;
  status: ImportRowStatus;
  confidence: LookupConfidence | null;
  /** Up to 3 alternatives from the lookup, best first. */
  candidates: BookLookupResult[];
  message: string | null;
}

export interface ImportJobSummary {
  id: string;
  status: ImportJobStatus;
  total: number;
  processed: number;
  createdAt: string;
  updatedAt: string;
  /** Row counts per status. */
  counts: Partial<Record<ImportRowStatus, number>>;
}

export interface ImportJob extends ImportJobSummary {
  rows: ImportJobRow[];
}

export interface ImportJobCommitResult {
  imported: number;
  skipped: number;
  errors: { row: number; error: string }[];
}

export * from './csv';
