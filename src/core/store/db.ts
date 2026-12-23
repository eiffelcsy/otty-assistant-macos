import { chmodSync, mkdirSync } from 'fs'
import { dirname } from 'path'
import { openFile, type Db } from './sqlite'

// Otty's local database (D-3): `userData/otty.db`. Saved chats live here, and so will the things Otty learns
// about the user (issue #17) and intent feedback (D-1). One file, so "forget everything" is one place.
// Encrypted with a key the Keychain holds (D-101), through libsql, which is a Node-API module: nothing to rebuild for Electron.

/**
 * Schema migrations, applied in order. `PRAGMA user_version` is the number already applied.
 * Never edit a shipped migration; add a new one.
 */
const MIGRATIONS: string[] = [
  // v1. Allowed values (roles, origins, statuses) are checked in TypeScript, not with CHECK constraints:
  // SQLite can't alter a CHECK, so a new value would mean rebuilding the table.
  `
  create table chats(
    -- A number for the search index to point at: FTS5 finds rows by rowid in O(log n), and an
    -- INTEGER PRIMARY KEY never changes, even on VACUUM.
    num integer primary key,
    id text not null unique,
    title text not null,
    app text,
    created_at integer not null,
    updated_at integer not null,
    -- Pinned chats are never forgotten by the "Keep chats for" setting.
    pinned integer not null default 0,
    -- 0 = "Don't learn from this chat" (D-10): no memories or habit counts come from it.
    learn integer not null default 1
  );
  create index chats_updated on chats(updated_at desc);

  -- Messages as the UI shows them. The JSON is a ChatMessage with pictures emptied; role, id and time are
  -- columns so later features (date filters, sync) can query them without parsing.
  create table messages(
    chat_id text not null references chats(id) on delete cascade,
    seq integer not null,
    id text not null,
    -- 'user' | 'assistant' today.
    role text not null,
    json text not null,
    -- When the message was sent or answered (ms since epoch).
    created_at integer not null,
    primary key (chat_id, seq)
  );

  -- What the model sees, so a reopened chat can carry on. Pictures replaced by a note.
  create table llm_history(
    chat_id text not null references chats(id) on delete cascade,
    seq integer not null,
    json text not null,
    primary key (chat_id, seq)
  );

  -- One row per chat (rowid = chats.num): every searchable field, folded (NFKC, lower case) the way
  -- store/search.ts folds queries. Trigram finds terms of 3+ characters; shorter ones fall back to instr().
  create virtual table chat_search using fts5(text, tokenize = 'trigram');

  -- Things Otty has learned about the user (issue #17, D-10). Saved as Otty learns them, shown under the answer
  -- with an Undo, and listed in Settings where every one can be edited, paused or deleted. Kept apart from chats:
  -- "Forget all chats" leaves these, and forgetting the chat a memory came from only drops the link.
  create table memories(
    id integer primary key,
    -- One plain sentence, written to be shown back to the user: "Is learning Spanish".
    text text not null,
    -- For grouping in Settings: 'about' (who they are), 'preference' (how they like answers), 'habit' (how they
    -- work: apps, languages), 'person' (people they mention), 'goal' (what they're working towards).
    kind text not null default 'about',
    -- How Otty learned it: 'told' ("remember that…"), 'inferred' (from what they said, by the model),
    -- 'observed' (counted on-device: apps, languages, quick actions), 'settings' (typed there).
    origin text not null,
    -- 'active' (sent when relevant), 'paused' (kept, never sent), 'pending' (waiting for the user, e.g. an
    -- unanswered suggestion).
    status text not null default 'active',
    -- 0–1. Told and typed memories are 1; a weak inference is only sent when it matches the question.
    confidence real not null default 1,
    -- The language it was said in, or null for any.
    language text,
    source_chat_id text references chats(id) on delete set null,
    source_message_id text,
    created_at integer not null,
    updated_at integer not null,
    -- For short-lived facts ("travelling to Japan next week"): forgotten after this time. Null = keep.
    expires_at integer,
    -- Retrieval bookkeeping: once the list is too long to send whole, pick the relevant and recently useful ones.
    last_used_at integer,
    use_count integer not null default 0
  );
  create virtual table memories_fts using fts5(text, content = 'memories', content_rowid = 'id', tokenize = 'trigram');
  insert into memories_fts(memories_fts, rank) values ('secure-delete', 1);
  create trigger memories_ai after insert on memories begin
    insert into memories_fts(rowid, text) values (new.id, new.text);
  end;
  create trigger memories_ad after delete on memories begin
    insert into memories_fts(memories_fts, rowid, text) values ('delete', old.id, old.text);
  end;
  create trigger memories_au after update of text on memories begin
    insert into memories_fts(memories_fts, rowid, text) values ('delete', old.id, old.text);
    insert into memories_fts(rowid, text) values (new.id, new.text);
  end;

  -- Per-day counts kept on the Mac: D-10's habits (apps used, answer languages, quick actions) and a future
  -- usage meter (web searches, tokens). Only counts, never content. Day = local date as YYYYMMDD.
  create table counters(
    kind text not null,
    key text not null,
    day integer not null,
    count integer not null default 0,
    primary key (kind, key, day)
  ) without rowid;

  -- D-1: which intent Otty guessed and which the user picked, for retraining on-device. Nothing leaves the Mac.
  -- The embedding (Float32 bytes) is what retraining needs, so the capture's text is never kept here, and
  -- forgetting the chat forgets its feedback.
  create table intent_feedback(
    id integer primary key,
    chat_id text references chats(id) on delete cascade,
    message_id text,
    app text,
    predicted text,
    chosen text,
    probs_json text,
    -- Which classifier made the guess (encoder + head version), so old rows can be weighed or dropped.
    model text,
    embedding blob,
    created_at integer not null
  );
  `,
  // v2. D-10's habits: each one has a stable key, so a count going up refreshes it instead of adding another.
  // Deleting a habit records its key, or the same counts would write it straight back.
  `
  alter table memories add column habit text;
  create unique index memories_habit on memories(habit) where habit is not null;
  create table memory_optouts(
    key text primary key,
    created_at integer not null
  ) without rowid;
  `,
  // v3. D-22's background work. Jobs hold no chat text beyond their brief, and the steps go as soon as one finishes,
  // because the report is what's kept. Allowed statuses are checked in TypeScript.
  `
  create table jobs(
    id text primary key,
    title text not null,
    brief text not null,
    status text not null,
    seed_urls text not null default '[]',
    denied_urls text not null default '[]',
    -- Links, so "why did this happen?" can be answered: the chat that asked and the chat with the report.
    source_thread text,
    result_thread text,
    language text not null default 'en',
    rounds integer not null default 0,
    lookups integer not null default 0,
    worked_ms integer not null default 0,
    -- The address it's asking about. Saved, because no promise can wait until tomorrow.
    wait_url text,
    error text,
    partial integer not null default 0,
    created_at integer not null,
    updated_at integer not null,
    seen_at integer
  );
  create table job_steps(
    job_id text not null references jobs(id) on delete cascade,
    seq integer not null,
    json text not null,
    primary key (job_id, seq)
  ) without rowid;
  `,
  // v4. D-27: jobs that wait for a time. `ran_late` is kept so the row can say why it started after it was due.
  `
  alter table jobs add column due_at integer;
  alter table jobs add column ran_late integer not null default 0;
  create index jobs_due on jobs(due_at) where status = 'scheduled';
  `,
  // v5. D-30: tokens a job used, so the next job's card can say what one usually costs.
  `
  alter table jobs add column tokens integer not null default 0;
  `,
  // v6. D-31: what left the Mac. Where each request went and why, in words built from names and counts, never the
  // text that was sent. No foreign key: a row is written before its chat is, and is cleared with it by hand.
  `
  create table sent(
    id integer primary key,
    at integer not null,
    -- 'question' | 'job' | 'title' | 'explain' | 'check' | 'search' | 'page'
    kind text not null,
    service text not null,
    host text not null,
    -- 1 = a model on this Mac, so nothing left.
    local integer not null default 0,
    chat_id text,
    -- Rows that show as one: an answer's rounds, a job's requests.
    grp text,
    what text not null default ''
  );
  create index sent_at on sent(at);
  create index sent_chat on sent(chat_id) where chat_id is not null;
  `,
  // v7. D-34: repeating jobs. A series is a scheduled row with a \`repeat\` (JSON); each run is a job of its own,
  // linked back by \`series_id\`, so every report is kept and Cancel ends only what's to come.
  `
  alter table jobs add column repeat text;
  alter table jobs add column series_id text;
  `,
  // v8. D-42: calls a job has made that change something, so a job resumed after a restart can't make one twice.
  `
  create table claims(
    job_id text not null references jobs(id) on delete cascade,
    call_id text not null,
    at integer not null,
    primary key (job_id, call_id)
  ) without rowid;
  `,
  // v9. D-46: the action ledger. Every change Otty makes, written before it runs: what, why (the chat and answer, or
  // the job) and how to undo it. No foreign keys: like \`sent\`, it's cleared with its chat by hand.
  `
  create table actions(
    id integer primary key,
    at integer not null,
    tool text not null,
    chat_id text,
    answer_id text,
    job_id text,
    summary text not null,
    -- 'memory' | 'job' | 'none'
    undo text not null,
    ref text,
    undo_label text,
    -- 'running' | 'done' | 'failed' | 'denied'
    status text not null,
    undone_at integer
  );
  create index actions_at on actions(at);
  create index actions_chat on actions(chat_id, answer_id) where chat_id is not null;
  `,
  // v10. D-63: the user's latest steering note on a look-up, in their own typed words. It can only narrow the job.
  `
  alter table jobs add column note text;
  `,
  // v11. Pebbles, step 1: a chart or drawing the user kept from an answer. Text only, cleared with its chat by hand.
  `
  create table pebbles(
    chat_id text not null,
    answer_id text not null,
    idx integer not null,
    -- 'chart' | 'deck' | 'diagram' | 'picture'
    kind text not null,
    title text not null,
    -- the fence language: 'mermaid' | 'svg' | 'slides'
    drawing text not null,
    code text not null,
    kept integer not null,
    primary key (answer_id, idx)
  ) without rowid;
  create index pebbles_chat on pebbles(chat_id);
  `,
  // v12. D-73: Otty's own calendar. Kept whatever "Remember my chats" says; "Forget all chats" leaves it.
  `
  create table events(
    id text primary key,
    title text not null,
    start integer not null,
    "end" integer not null,
    all_day integer not null,
    notes text,
    -- 'you' | 'otty'
    made_by text not null,
    chat_id text,
    answer_id text,
    created integer not null,
    updated integer not null
  ) without rowid;
  create index events_start on events(start);
  `,
  // v13. D-77: the Pouch. A kept Pebble outlives its chat, keeping the chat's title as a name; shelves are names.
  `
  alter table pebbles add column chat_title text;
  alter table pebbles add column chat_at integer;
  alter table pebbles add column shelf text;
  alter table pebbles add column chat_gone integer not null default 0;
  `,
  // v14. D-87: what the user said to each page a look-up asked about, in order, so its card in the chat can show the
  // receipts whichever window the question was answered from.
  `
  alter table jobs add column decisions text not null default '[]';
  `,
  // v15. ROADMAP 1.4 to 1.6: one kind of run. The log says what happened and what caused it; the costs say what each
  // request used. A job keeps who asked for it (`parent_id`, `cause`), what it may use (`scope`, JSON, narrowed in
  // code only) and what a second look found.
  `
  create table run_events(
    id integer primary key,
    at integer not null,
    -- 'asked' | 'timer' | 'wake' | 'finished' | 'failed' | 'stopped' | 'waiting' | 'answered' | 'delegated'
    kind text not null,
    run_id text,
    -- 'chat' | 'job' | 'series' | 'recipe' | 'goal' | 'morning' | 'nudge'
    run_kind text,
    -- The event that led to this one, so any row can be walked back to what the user did.
    cause integer,
    chat_id text,
    detail text not null default ''
  );
  create index run_events_run on run_events(run_id);
  create index run_events_at on run_events(at);
  create table run_costs(
    id integer primary key,
    at integer not null,
    run_id text not null,
    model text not null,
    cached integer not null default 0,
    written integer not null default 0,
    uncached integer not null default 0,
    output integer not null default 0
  );
  create index run_costs_run on run_costs(run_id);
  alter table jobs add column parent_id text;
  alter table jobs add column cause integer;
  alter table jobs add column scope text;
  alter table jobs add column checked text;
  `,
  // v16. ROADMAP 4.2: Otty docs, slides and sheets. Every change is a version, proposed until the user takes it.
  `
  create table docs(
    id text primary key,
    -- 'doc' | 'slides' | 'sheet'
    kind text not null,
    title text not null,
    chat_id text,
    -- The version on show: the last one the user made or accepted.
    current integer not null default 0,
    created_at integer not null,
    updated_at integer not null
  );
  create table doc_versions(
    doc_id text not null references docs(id) on delete cascade,
    n integer not null,
    base integer not null default 0,
    content text not null,
    -- 'user' | 'otty'
    made_by text not null,
    -- 'current' | 'proposed' | 'accepted' | 'rejected'
    status text not null,
    note text not null default '',
    at integer not null,
    primary key (doc_id, n)
  ) without rowid;
  `,
  // v17. ROADMAP 2.8 and 2.11: recipes and goals. A recipe's scope is what its card listed, and nothing else.
  `
  create table recipes(
    id text primary key,
    title text not null,
    brief text not null,
    trigger text not null,
    scope text not null,
    place text not null,
    goal_id text,
    -- 'on' | 'paused'
    state text not null default 'on',
    paused_why text not null default '',
    misses integer not null default 0,
    memory text not null default '',
    next_at integer,
    last_at integer,
    created_at integer not null,
    updated_at integer not null
  );
  create table goals(
    id text primary key,
    title text not null,
    why text not null default '',
    -- 'active' | 'paused' | 'done' | 'dropped'
    state text not null default 'active',
    due_at integer,
    review_at integer,
    chat_id text,
    created_at integer not null,
    updated_at integer not null
  );
  create table goal_steps(
    id text primary key,
    goal_id text not null references goals(id) on delete cascade,
    n integer not null,
    title text not null,
    -- 'user' | 'otty'
    who text not null default 'user',
    due_at integer,
    done_at integer,
    note text not null default ''
  );
  create index goal_steps_goal on goal_steps(goal_id, n);
  `,
  // v18. ROADMAP 2.7: what Otty changed in the user's folders, with the copy it kept of what was there before.
  `
  create table file_changes(
    id text primary key,
    at integer not null,
    folder text not null,
    -- 'create' | 'change' | 'move' | 'trash'
    kind text not null,
    path text not null,
    from_path text,
    kept text,
    -- The file as Otty left it, so Undo can tell whether the user has changed it since.
    hash text,
    undone_at integer
  );
  `,
  // v19. ROADMAP 2.10: recall. Each passage of a chat, with its meaning as numbers. Rebuilt from messages at any time.
  `
  create table passages(
    id integer primary key,
    chat_id text not null references chats(id) on delete cascade,
    message_id text not null,
    n integer not null,
    at integer not null,
    lang text not null,
    model text not null,
    vector blob not null
  );
  create index passages_chat on passages(chat_id);
  `,
  // v20. ROADMAP 2.1 and 2.12: what Otty offered by itself, why, and what became of it, so what was turned down or
  // undone isn't offered again.
  `
  create table offers(
    id integer primary key,
    at integer not null,
    kind text not null,
    key text not null,
    title text not null,
    because text not null default '[]',
    -- 'shown' | 'taken' | 'later' | 'less' | 'undone'
    outcome text not null default 'shown',
    outcome_at integer
  );
  create index offers_kind on offers(kind, key);
  `,
  // v21. ROADMAP 5.6 and 4.11: the phrasebook, and the writing mistakes that keep coming back (counts and the pair
  // only, never the sentence).
  `
  create table phrases(
    id text primary key,
    term text not null,
    lang text not null,
    meaning text not null,
    example text not null default '',
    source text not null default '',
    due_at integer not null,
    days real not null default 0,
    ease real not null default 2.5,
    seen integer not null default 0,
    knew integer not null default 0,
    created_at integer not null
  );
  create unique index phrases_term on phrases(term, lang);
  create table slips(
    id integer primary key,
    lang text not null,
    was text not null,
    now text not null,
    kind text not null default '',
    count integer not null default 1,
    last_at integer not null
  );
  create unique index slips_pair on slips(lang, was, now);
  `,
  // v22. ROADMAP 5.3: the den. Keepsakes and what's been done together; nothing that can run out or be lost.
  `
  create table keepsakes(
    id text primary key,
    at integer not null,
    kind text not null,
    title text not null,
    body text not null default '',
    ref text
  );
  create table promises(
    id text primary key,
    text text not null,
    at integer not null,
    due_at integer,
    kept_at integer,
    dropped_at integer
  );
  `,
  // v23. ROADMAP 3.2 and 5.1: know-how by app and version, and routines the user showed Otty. Controls only, never
  // typed words.
  `
  create table knowhow(
    id integer primary key,
    app text not null,
    version text not null default '',
    task text not null,
    steps text not null,
    source text not null default '',
    worked integer not null default 0,
    failed integer not null default 0,
    at integer not null
  );
  create index knowhow_app on knowhow(app);
  create table routines(
    id text primary key,
    title text not null,
    app text not null default '',
    steps text not null,
    created_at integer not null,
    last_at integer
  );
  `,
  // v24. ROADMAP 5.2: features the user asked Otty to build. Removing one takes its versions and data with it.
  `
  create table features(
    id text primary key,
    name text not null,
    icon text not null,
    version integer not null default 1,
    -- 'on' | 'off' | 'broken'
    state text not null default 'on',
    created_at integer not null,
    updated_at integer not null
  );
  create table feature_versions(
    feature_id text not null references features(id) on delete cascade,
    n integer not null,
    manifest text not null,
    code text not null,
    asked text not null default '',
    at integer not null,
    primary key (feature_id, n)
  ) without rowid;
  create table feature_data(
    feature_id text not null references features(id) on delete cascade,
    key text not null,
    value text not null,
    primary key (feature_id, key)
  ) without rowid;
  `,
  // v25. ROADMAP 2.3, 3.4, 3.7: what a chat has read (`taint`), checklists ticked off a kept Pebble, and why each
  // change was made: the event that led to it and the moment the user agreed.
  `
  alter table chats add column taint text;
  alter table pebbles add column state text;
  alter table actions add column cause integer;
  alter table actions add column agreed text;
  alter table actions add column because text;
  -- The memories, actions and pages it rests on, as JSON, so Rewind can follow it both ways.
  alter table memories add column because text;
  `
]

export const SCHEMA_VERSION = MIGRATIONS.length

/** The chat search index, as created by v1. `clear()` rebuilds it from scratch rather than deleting row by row. */
export const CHAT_SEARCH_DDL = "create virtual table chat_search using fts5(text, tokenize = 'trigram')"

/** Opens (creating if needed) and migrates the database. `:memory:` works for tests and as a fallback. */
export function openDatabase(file: string, key: string | null = null): Db {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = openFile(file, key)
  if (file !== ':memory:') chmodSync(file, 0o600)
  db.exec(`
    -- Only takes effect on a new, empty file: lets pruning hand pages back with a cheap incremental_vacuum.
    pragma auto_vacuum = incremental;
    -- WAL + normal sync: a write is a sub-millisecond append, and a crash of Otty (not of the Mac) loses nothing.
    pragma journal_mode = wal;
    pragma synchronous = normal;
    pragma foreign_keys = on;
    pragma busy_timeout = 2000;
    pragma temp_store = memory;
    -- A page read again isn't decrypted again (D-101).
    pragma cache_size = -16000;
    -- Deleted chats are overwritten with zeros, not just unlinked.
    pragma secure_delete = on;
  `)
  migrate(db)
  return db
}

/** After deleting: return free pages to the OS and fold the WAL back in, so nothing deleted lingers in either. */
export function compact(db: Db): void {
  db.exec('pragma incremental_vacuum; pragma wal_checkpoint(truncate);')
}

/** On quit: let SQLite refresh its query planner statistics (cheap, and only where they're stale). */
export function closeDatabase(db: Db): void {
  try {
    // Folded in now: libsql's close leaves the write-ahead log behind.
    db.exec('pragma optimize; pragma wal_checkpoint(truncate);')
  } finally {
    db.close()
  }
}

function migrate(db: Db): void {
  const { user_version: from } = db.prepare('pragma user_version').get() as { user_version: number }
  if (from > MIGRATIONS.length) throw new Error(`otty.db is from a newer Otty (schema ${from})`)
  for (let v = from; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v])
      db.exec(`pragma user_version = ${v + 1}`)
    })
  }
}

/** Runs `fn` in a transaction, rolling back if it throws. */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('begin')
  try {
    const out = fn()
    db.exec('commit')
    return out
  } catch (err) {
    db.exec('rollback')
    throw err
  }
}
