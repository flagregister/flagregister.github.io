# Flag Register — flagregister.com

The public register of half-staff / half-mast flag events. The official record of every flag lowering — and why.

This site is **generated** — do not edit the HTML, `assets/data.js`, or `feeds/`
by hand. The generator lives in the Flag Register project workspace at
`~/workspace/flag-daily/site/generate.py` with its templates and data snapshots
alongside it.

## Regenerating

1. Refresh the data snapshots from the Flag Register Space store (artifact
   slug `flag-daily`):
   - `site-getevents-snapshot.json` ← the Space's `getevents` action
     (U.S. consolidated events, announcements, past-year tallies).
   - `site-intl-snapshot.json` ← the Space's `listinternationalevents` action
     (international collection; each record's level is the first-line
     `Level: national|state_provincial|local` tag in its notes).
2. Run: `python3 ~/workspace/flag-daily/site/generate.py ~/workspace/flagregister-site`
3. Commit and push to `main`. GitHub Pages serves the repo root.

## Notes

- Sections (Current / Upcoming 30 days / Recent 30 days / Past Year) are
  classified against the generation date in America/Chicago, mirroring the
  Flag Register Space. Recent is most-recent-first.
- Past Year tallies credit each authority's own announcements (including
  echoes of higher-level orders), per the project's standing rule; drill-downs
  list the consolidated events credited to that authority.
- End dates the data marks assumed or unconfirmed are rendered with those
  markers — never as verified dates.
- No CNAME yet: flagregister.com is not registered. When it is, add the CNAME
  file and DNS records.
