import type { DatabaseSync } from 'node:sqlite'
import { strings } from '../shared/strings'

// Applied in order on open; a database's `user_version` is how many of them it has seen. Append only, never edit.
// A new kind of stored JSON gets one too, even an empty one: older builds then refuse the file instead of dropping what
// they cannot parse.
const MIGRATIONS = [
  `create table entries (bot_id text not null, seq integer not null, data text not null, primary key (bot_id, seq)) strict;
   create table kv (key text primary key, value text not null) strict;`,
  `alter table entries rename column bot_id to transcript_id;
   create table tasks (id text primary key, bot_id text not null, data text not null) strict;
   create index tasks_by_bot on tasks (bot_id);`,
  'select 1; -- entries of kind task-result',
  'select 1; -- bot flows, and the flow a task or routine follows',
  `create table usage (at integer not null, run_id text not null, transcript_id text not null, bot_id text not null,
     model text not null, input integer not null, cached integer not null, output integer not null) strict;
   create index usage_by_time on usage (at);`,
  'create table deleted (transcript_id text not null, seq integer not null, primary key (transcript_id, seq)) strict;',
  'select 1; -- bot mini apps, and the mini app a task changes',
  'select 1; -- bot skills, and entries of kind skill-answer',
  'select 1; -- bot duties, and entries of kind duty-answer',
  'create table task_processes (task_id text primary key, data text not null) strict;',
  `create table chat_text (
     id integer primary key,
     transcript_id text not null,
     seq integer not null,
     kind text not null,
     at integer not null,
     text text not null,
     unique (transcript_id, seq)
   ) strict;
   create index chat_text_by_at on chat_text (at desc, seq desc);
   create index chat_text_by_transcript on chat_text (transcript_id, at desc, seq desc);
   create virtual table chat_text_fts using fts5(
     text, content='chat_text', content_rowid='id', tokenize='trigram'
   );
   create trigger chat_text_ai after insert on chat_text begin
     insert into chat_text_fts(rowid, text) values (new.id, new.text);
   end;
   create trigger chat_text_ad after delete on chat_text begin
     insert into chat_text_fts(chat_text_fts, rowid, text) values ('delete', old.id, old.text);
   end;
   create trigger entries_to_chat_text after insert on entries
   when case when json_valid(new.data) then json_extract(new.data, '$.kind') in ('user', 'bot', 'from-bot', 'routine', 'task-result') end
     and not exists (select 1 from tasks where tasks.id = new.transcript_id)
   begin
     insert into chat_text (transcript_id, seq, kind, at, text) values (
       new.transcript_id,
       new.seq,
       json_extract(new.data, '$.kind'),
       coalesce(json_extract(new.data, '$.at'), 0),
       case json_extract(new.data, '$.kind')
         when 'task-result' then coalesce(json_extract(new.data, '$.title'), '') || char(10) || coalesce(json_extract(new.data, '$.text'), '')
         else coalesce(json_extract(new.data, '$.text'), '') end
     );
   end;
   create trigger entries_out_of_chat_text after delete on entries begin
     delete from chat_text where transcript_id = old.transcript_id and seq = old.seq;
   end;
   create trigger deleted_out_of_chat_text after insert on deleted begin
     delete from chat_text where transcript_id = new.transcript_id and seq = new.seq;
   end;
   insert into chat_text (transcript_id, seq, kind, at, text)
   select
     transcript_id,
     seq,
     json_extract(data, '$.kind'),
     coalesce(json_extract(data, '$.at'), 0),
     case json_extract(data, '$.kind')
       when 'task-result' then coalesce(json_extract(data, '$.title'), '') || char(10) || coalesce(json_extract(data, '$.text'), '')
       else coalesce(json_extract(data, '$.text'), '') end
   from entries
   where case when json_valid(data) then json_extract(data, '$.kind') in ('user', 'bot', 'from-bot', 'routine', 'task-result') end
     and not exists (select 1 from tasks where tasks.id = entries.transcript_id)
     and not exists (select 1 from deleted where deleted.transcript_id = entries.transcript_id and deleted.seq = entries.seq);`,
  'alter table tasks add column pending_result text;',
]

export function migrate(db: DatabaseSync) {
  const version = checkVersion(db)
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < version) continue
    db.exec('begin')
    try {
      db.exec(sql)
      db.exec(`pragma user_version = ${index + 1}`)
      db.exec('commit')
    } catch (error) {
      db.exec('rollback')
      throw error
    }
  }
}

export function checkVersion(db: DatabaseSync): number {
  const version = Number(db.prepare('pragma user_version').get()?.user_version)
  if (version > MIGRATIONS.length) throw new Error(strings().harness.store.newerVersion)
  return version
}
