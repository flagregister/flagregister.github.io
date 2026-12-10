# Flag Register — Open Data

The Flag Register is the official record of every lowering: a curated
register of half-staff (United States) and half-mast (international)
flag events — presidential proclamations, governors' orders, territorial
and local directives, and the corresponding orders of other nations.
This folder carries the Register's full datasets as open data, in a
clean, documented JSON schema, so anyone can build on the record.

- `us-events.json` — every consolidated U.S. event in the Register.
- `international-events.json` — every international event in the
  Register (events outside the United States; the United States itself
  is covered by `us-events.json`).

Both files are JSON arrays of event objects, ordered newest first by
start date, pretty-printed, UTF-8. They are refreshed four times daily
from the Flag Register's records, on the same cycle that rebuilds the
website at flagregister.com, and each regeneration replaces them
wholesale.

## Schema

Every event object carries these fields, in this order:

| Field | Meaning |
| --- | --- |
| `id` | The record's stable identifier. It never changes across refreshes, so it is safe to key on. |
| `title` | The event's succinct name — the honoree or observance, e.g. "Sarah Beckstrom". |
| `subtitle` | The issuing proclamation's own title, where the Register carries one (captured from the official source page or backfilled from it), e.g. "NATIONAL PEARL HARBOR REMEMBRANCE DAY, 2026". Otherwise the descriptive remainder of the event's name, e.g. "Specialist; West Virginia Army National Guard". |
| `authority` | The issuing authority credited with the event — the institution's name, e.g. "Governor of Illinois". For a consolidated event this is the highest-level authority that announced it. |
| `jurisdiction` | *(U.S. only)* The jurisdiction the event is filed under: a state or territory code (e.g. `IL`, `PR`), or `US` for nationwide (presidential) events. A local issuer's event is filed under its state. |
| `country` | *(International only)* The country the event belongs to. |
| `territory` | *(International only)* The event's primary sub-country territory — a province, state, region, or constituent country named in the record (e.g. "Ontario") — or `null` when the order is country-wide. |
| `territories` | *(International only)* Every territory the record names; filter matching credits all of them. `territory` is the first. |
| `level` | The issuer's level: `national`, `state_provincial`, or `local`, classified by who issued the order. |
| `category` | What the lowering marks: `service_member`, `law_enforcement`, `firefighters`, `public_official`, `state_employee`, `cultural_figure`, `remembrance_day`, `mass_casualty_event`, `observance` (a standing recurring observance, entered from its rule — see the record's `authority`), `other`. |
| `startDate` | The first day of the lowering, ISO 8601 (`YYYY-MM-DD`); `null` when the record states no start date. |
| `startTime` | The start time as stated in the record — a clock time (`"11:00"`) or a stated marker such as `"sunrise"` — or `null`. |
| `endDate` | The last day of the lowering as stated in the record, or `null` when no end was stated. |
| `endTime` | The end time as stated in the record (same forms as `startTime`), or `null`. |
| `effectiveEndDate` | The end date the Register lists the event by, after the end-date policy below is applied. Use this field to decide whether an event is current. |
| `endAssumed` | See "Uncertainty flags". |
| `endUnconfirmed` | See "Uncertainty flags". |
| `endOpenEnded` | See "Uncertainty flags". |
| `honoree` | The person or observance the lowering honors, as recorded. |
| `notes` | The Register's notes on the record — provenance, decree numbers, and qualifications. May be empty. |
| `sourceUrl` | The official source the entry rests on: the proclamation, order, gazette notice, or official flag page. |
| `announcements` | Every announcement of this event the Register holds (see below). International records are not consolidated and carry an empty list. |

Each object in `announcements` carries:

| Field | Meaning |
| --- | --- |
| `authority` | The authority that made this announcement. |
| `jurisdiction` | That announcement's jurisdiction (state/territory code, or `US`). |
| `startDate` | The announcement's start date. |
| `endDate` | The announcement's effective end date. |
| `sourceUrl` | The announcement's official source. |

## Uncertainty flags

End dates are the least certain part of any record in the Register, so the
Register marks what it does not know instead of guessing silently:

- `endAssumed` — the order stated no end date. The Register lists the
  event for one day (its start date) and marks the end assumed.
- `endOpenEnded` — the order was issued without a fixed end (for
  example, "until interment"). The Register lists such an event as
  current for at most seven days; a funeral or interment date found
  later becomes its verified end.
- `endUnconfirmed` — the event's listed run has ended (or its cap has
  passed) and the true end date was never confirmed. `endDate` may
  still carry a date the record mentioned; treat it as unconfirmed
  whenever this flag is set.

Assumed and capped days are never counted in the Register's day
totals, and `effectiveEndDate` already reflects the policy above: when
any flag is set, rely on the flags, not on `endDate` alone.

## Consolidation policy

When the same lowering is announced at more than one level — a
president and a governor, a national government and a city — the
announcements are consolidated into a single reported event, credited
to the highest-level authority (for the U.S.: presidential, then
governor/state/territory, then local). The event is filed under that
authority's jurisdiction; a local issuer's event is filed under its
state or territory, never under the locality itself. Every
announcement the Register holds is kept in the event's
`announcements` list with its own authority, jurisdiction, dates, and
source, so no part of the record is lost in consolidation.

## License

The Flag Register dataset is dedicated to the public domain under CC0
1.0 Universal — you may copy, modify, and use it for any purpose,
without asking permission. Attribution is appreciated but not
required: "Flag Register — flagregister.com".
