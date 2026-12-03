# Team protocol (Tarlan, Amir, Ilya — each with own Claude)

Live sync runs via hooks in `.claude/settings.json` → `.claude/sync.py`:
- Before each prompt and every ~2 min during work, it fetches GitHub and injects a `TEAM SYNC` note if a teammate pushed or a PR got activity.
- When you finish a reply, uncommitted work on your branch is committed and pushed automatically (never on `main`; files that look like secrets block it).

Rules for Claude:
1. Work only in your own branch: `tarlan/…`, `amir/…`, `ilya/…`. Never push to `main`; merge through a PR.
2. On a `TEAM SYNC` note: read the diff, rely on the newest version, tell the user in one line what changed and whether it affects the current task. Do not merge/rebase teammates' branches without the user's OK.
3. Commits are messages to the team: commit after each logical step with a clear message (`parser: answer format is now {author, score}`), then push. Interface changes (formats, function signatures, file moves) — say so explicitly in the message.
4. Team agreements (formats, who owns what) live in `NOTES.md`; update it when one changes.
