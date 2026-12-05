# AI Office collector

Runs on the server next to [Hermes Agent](https://github.com/NousResearch/hermes-agent)
and feeds the office with a **sanitised, read-only** status snapshot. No inbound port is opened.

Two modes. **Isolated mode is the default** and what `deploy/install.sh` installs.

### Isolated mode (default)

```
 Hermes data dir                 /run/ai-office-metrics            /run/agent-office
 gateway_state.json ─┐ systemd                                      snapshot.json
 <profile>/cron/...  ─┘ LoadCredential ─► office-status ─► projection ─► exporter ─► relay ──wss──► worker
                        (root copies     no network,     (allow-listed   no network,  outbound
                         two files)      no Hermes dir    fields only)   no Hermes    only
 systemctl is-active ───────────────────────┘
```

| Process | Sees Hermes data | Network | Runs as |
|---|---|---|---|
| `office-status` (timer, 10 s) | only the two files systemd copies in as credentials | **none** | system user `ai-office-status`, no capabilities |
| `exporter` | **no** (`/opt/hermes-platform` inaccessible) | **none** | `DynamicUser`, no capabilities |
| `relay` | **no** | outbound only | `DynamicUser`, no capabilities |
| `quota-probe` (optional, `--with-quota`) | no, runs `hermes usage --json` | none of its own | root (Docker socket), fixed argv |

By default session databases are not projected, so the office shows `idle`/`error`/`offline`,
failed cron jobs and host/service state, but **no `working` status and no token usage**.
The optional session projection
([`office-status.d/session-projection.conf.example`](deploy/office-status.d/session-projection.conf.example))
adds them: the network-less projection reads a private copy of `state.db` and writes only
derived facts to `sessions/<agent>.json`; the exporter stays isolated.

### Full mode (`deploy/full-mode/`, opt-in)

The exporter additionally reads each profile's `state.db` (a private copy, never the original)
to show `working` with the current activity line and today's token usage. To do that it needs
`CAP_DAC_READ_SEARCH`; it still has no network and an allow-listed filesystem view, and known
secret files are made inaccessible. Choose it only if you want those two features.

So in both modes the code that talks to the internet cannot read Hermes data, and the code
that reads Hermes data cannot reach the internet.

## What leaves the server

Only the fields of the protocol `Snapshot` (`packages/protocol/src/schema.ts`): agent status, a
short activity line, the status reason as a code (unit/platform names and states as params), timestamps, model name, today's and the last 7 days' token counters, cron job names/schedules/last
result, host RAM/disk/load, service up/down and quota percentages, plus what the owner wrote in
the config for each agent (`summary`, `chat_url`, `project`). The description is sent as written: the
config parser rejects one that looks like a handle, e-mail, phone number or secret instead of redacting it.
**Never read or sent**: message texts, prompts, session titles, cron job prompts or scripts, chat/user
ids, plan names. The one free-text field that comes from Hermes (`last_activity_description`, a short
machine-written line) passes through `sanitize.clean_text`: control/bidi characters removed,
secret-, key-, e-mail-, handle-, phone- and id-like strings redacted, length clamped. This is
**best-effort** regex redaction, not a guarantee.

## Status rules

Hermes profiles (`source = "hermes"`), first match wins:

| # | Condition | Status | Activity / reason |
|---|---|---|---|
| 1 | `gateway_state.json` missing, not `running`, or `updated_at` older than 180 s | `offline` | reason `gateway_missing` / `gateway_stopped` / `gateway_stale` |
| 2 | the profile's platform (`telegram` / `<profile>:telegram`) is not `connected` | `error` | reason `platform_down` (`platform`, `state` from `PLATFORM_STATES`, else `unknown`), or `platform_missing` (`platform`) |
| 3 | *(full mode only)* latest session (ignoring `exclude_sources`) is open and active within 120 s | `working` | activity = `last_activity_description`, else none (session titles are never read) |
| 4 | otherwise | `idle` | — |

The collector's own reasons are never sent as text: `Agent.reason` carries a code from
`ReasonCode` in the protocol schema (mirrored in `protocol.REASON_CODES`) and short params clamped
to `REASON_PARAM_MAX` UTF-16 units; the web app translates them. `activity` holds only Hermes' own
description. A missing `state.db` (full mode) gives `offline` with `state_db_missing`; an
exception while reading one agent gives `error` with `collector_error` (`error` = class name).

Systemd agents (`source = "systemd"`), worst unit wins: `failed` → `error` (reason `unit_failed`,
`unit`); anything other than `active` → `offline` (`unit_down`, `unit`, `state` from `UNIT_STATES`,
else `unknown`; no units at all →
`no_units`); all `active` → `idle`. A live process says nothing about whether it is
*working*, so bots are never shown as working.

`waiting_you` (approval pending) is **not derived** in this version: Hermes v0.21.6 keeps pending
approvals in memory and `runtime/active_sessions.json` carries no approval state. It will come
from the Hermes API event stream in the control phase.

Usage today (full mode only) = rows of `session_model_usage` whose `last_seen` is after local midnight. A session
spanning midnight is counted fully in the new day — good enough for a quota-oriented meter.
Usage for the week (agent card) = the same rows after local midnight six days earlier (today plus the 6 days
before it), summed in the same pass.

## Full mode: why the exporter reads a private copy of `state.db`

A read-only SQLite connection to a WAL database must still create/map the `-shm` file next to
it; without write access there SQLite fails with `SQLITE_READONLY_DIRECTORY`, and `immutable=1`
would hide recent writes that live in the WAL. The exporter therefore copies `state.db`
(only after it changes, i.e. after a checkpoint) and `state.db-wal` into
`/run/agent-office/.work/` (mode 0700, tmpfs) and queries the copy. Hermes is never written to.
Measured on a 1 vCPU / 2 GB VPS: ~0.15 s per snapshot, ~26 MB RSS, ~23 MB tmpfs.

## Usage

```sh
python -m ai_office_collector once   --config config.toml --pretty   # print one snapshot
python -m ai_office_collector export --config config.toml            # loop, writes snapshot.json
OFFICE_WORKER_URL=wss://<worker>/api/collector COLLECTOR_TOKEN=... \
python -m ai_office_collector relay  --snapshot /run/agent-office/snapshot.json
hermes usage --json | python -m ai_office_collector quota --output quota.json
```

Configuration: see [`config.example.toml`](config.example.toml). Deployment: [`DEPLOY.md`](DEPLOY.md).

## Development

```sh
python3 -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/pytest -q                 # synthetic fixtures only, no server data
.venv/bin/ruff check src tests && .venv/bin/ruff format --check src tests
UPDATE_GOLDEN=1 .venv/bin/pytest tests/test_snapshot.py   # refresh tests/golden/*.json
```

`tests/golden/snapshot.json` (and `snapshot-max.json`, every field at its limit) is the cross-language contract: it is also validated against the zod
schema on the TypeScript side.

The exporter is stdlib-only (runs on the system `python3`). Only the relay needs `websockets`.
Commands from the worker are **always rejected** in this version (`relay.ALLOWED_ACTIONS` is empty).
