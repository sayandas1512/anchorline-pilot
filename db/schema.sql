-- Anchorline pilot schema (Neon Postgres). Idempotent: safe to run more than once.

create table if not exists news_items (
  id            text primary key,              -- e.g. alpaca-123, sec-0000320193-26-000101
  source        text not null,                 -- trust key, e.g. "SEC 8-K filing"
  url           text not null,
  headline      text not null,
  summary       text not null default '',
  symbols       text[] not null default '{}',
  published_at  timestamptz not null,
  fetched_at    timestamptz not null default now()
);
create index if not exists news_items_published on news_items (published_at desc);

create table if not exists decisions (
  id            bigserial primary key,
  news_id       text not null references news_items(id),
  symbol        text,
  verdict       text not null,                 -- traded | rejected | watch
  reason        text not null,                 -- why traded / why rejected
  confidence    numeric,
  trust         numeric,
  score         numeric,
  bar           numeric,
  rules_version int,
  created_at    timestamptz not null default now()
);
create index if not exists decisions_created on decisions (created_at desc);
create unique index if not exists decisions_news_symbol on decisions (news_id, coalesce(symbol, ''));

create table if not exists trades (
  id                 bigserial primary key,
  news_id            text not null references news_items(id),
  symbol             text not null,
  event_type         text not null,
  source             text not null,
  reason             text not null,
  risk               text not null default '',
  confidence         numeric not null,
  score              numeric not null,
  qty                numeric not null,
  status             text not null,            -- pending | open | closing | closed | cancelled
  entry_order_id     text,
  entry_client_id    text unique,
  entry_price        numeric,
  entry_at           timestamptz,
  entry_date         date,                     -- New York trading date of the fill
  stop_price         numeric,
  target_price       numeric,
  exit_by_date       date,                     -- last trading day the position may be held
  exit_order_id      text,
  exit_client_id     text,
  exit_price         numeric,
  exit_at            timestamptz,
  exit_reason        text,
  pnl                numeric,
  pnl_pct            numeric,
  lesson             text,
  rules_version      int,
  created_at         timestamptz not null default now()
);
create index if not exists trades_status on trades (status);

create table if not exists source_trust (
  kind     text not null,                     -- source | event
  key      text not null,
  alpha    numeric not null,
  beta     numeric not null,
  trades   int not null default 0,
  wins     int not null default 0,
  losses   int not null default 0,
  sum_ret  numeric not null default 0,
  primary key (kind, key)
);

create table if not exists learning_events (
  id         bigserial primary key,
  trade_id   bigint references trades(id),
  kind       text not null,
  key        text not null,
  before     numeric not null,
  after      numeric not null,
  text       text not null,
  created_at timestamptz not null default now()
);

create table if not exists rules_versions (
  version     serial primary key,
  rules       jsonb not null,
  summary     text not null,
  email_id    bigint,
  created_at  timestamptz not null default now()
);

create table if not exists emails (
  id              bigserial primary key,
  message_id      text unique,
  direction       text not null,               -- in | out
  from_addr       text,
  to_addr         text,
  subject         text,
  body            text,
  authenticated   boolean,
  classification  text,                        -- rule_change | question | report_request | other | suspicious | report
  action_taken    text,
  received_at     timestamptz not null default now()
);

create table if not exists equity_snapshots (
  ts              timestamptz primary key default now(),
  equity          numeric not null,
  cash            numeric not null,
  positions_value numeric not null
);

create table if not exists llm_costs (
  id             bigserial primary key,
  ts             timestamptz not null default now(),
  purpose        text not null,
  model          text not null,
  input_tokens   int not null,
  output_tokens  int not null,
  usd            numeric not null
);

create table if not exists runs (
  id          bigserial primary key,
  day         date not null,
  phase       text not null,
  status      text not null,
  detail      text,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);
create unique index if not exists runs_once on runs (day, phase) where phase like 'once:%';

create table if not exists kv (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists families (
  id        text primary key,                  -- '01'..'14'
  name      text not null,
  contact   text not null,
  units     numeric not null                   -- units of the fund; 1 unit = $1 at start
);

insert into families (id, name, contact, units) values
 ('01','Family 01','Point of contact 01',9000), ('02','Family 02','Point of contact 02',8500),
 ('03','Family 03','Point of contact 03',8000), ('04','Family 04','Point of contact 04',7500),
 ('05','Family 05','Point of contact 05',7500), ('06','Family 06','Point of contact 06',7000),
 ('07','Family 07','Point of contact 07',7000), ('08','Family 08','Point of contact 08',7000),
 ('09','Family 09','Point of contact 09',6500), ('10','Family 10','Point of contact 10',6500),
 ('11','Family 11','Point of contact 11',6500), ('12','Family 12','Point of contact 12',6000),
 ('13','Family 13','Point of contact 13',6000), ('14','Family 14','Point of contact 14',7000)
on conflict (id) do nothing;

alter table trades add column if not exists stop_order_id text;
alter table trades add column if not exists news_url text;
alter table trades add column if not exists headline text;
