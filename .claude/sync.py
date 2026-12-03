#!/usr/bin/env python3
"""Team live-sync hook for Claude Code (Tarlan, Amir, Ilya).

  sync.py prompt  - UserPromptSubmit: fetch, tell Claude what teammates pushed.
  sync.py tool    - PostToolUse: same, at most once per THROTTLE seconds.
  sync.py stop    - Stop: commit + push our own work so teammates see it.

State lives in .git/ (never committed). Never fails the session: errors -> silent.
"""
import json, os, subprocess, sys, time

THROTTLE = 120  # ponytail: polling, not push; GitHub webhooks if 2 min is too slow
PROTECTED = {"main", "master", "HEAD"}
SECRET_HINTS = (".env", "config.local.json", ".pem", ".key", "secret", "credential")


def git(*args):
    r = subprocess.run(["git", *args], capture_output=True, text=True, timeout=30)
    return r.stdout.strip() if r.returncode == 0 else ""


def gitdir():
    return git("rev-parse", "--git-dir")


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def save(path, data):
    with open(path, "w") as f:
        json.dump(data, f)


def remote_refs():
    out = git("for-each-ref", "--format=%(refname:short) %(objectname)", "refs/remotes/origin")
    refs = dict(line.split() for line in out.splitlines() if line)
    refs.pop("origin", None)
    refs.pop("origin/HEAD", None)
    return refs


def me():
    return git("config", "user.name")


def describe(ref, old, new, author_me):
    base = old if old and git("cat-file", "-t", old) else "origin/main"
    rng = f"{base}..{new}"
    log = git("log", "--format=%h %an: %s", "-n", "10", rng)
    lines = [l for l in log.splitlines() if not (author_me and f" {author_me}:" in l)]
    if not lines:
        return ""
    files = git("diff", "--stat=100", "--stat-count=15", base, new).splitlines()
    return f"- {ref} ({'new branch' if not old else 'updated'}):\n  " + "\n  ".join(lines) + \
           ("\n  files: " + "; ".join(f.strip() for f in files[:-1]) if files else "")


def pr_updates(state):
    try:
        r = subprocess.run(["gh", "pr", "list", "--state", "all", "--limit", "20",
                            "--json", "number,title,author,updatedAt,state"],
                           capture_output=True, text=True, timeout=20)
        prs = json.loads(r.stdout) if r.returncode == 0 else []
    except Exception:
        return []
    seen, out = state.get("prs", {}), []
    for p in prs:
        key = str(p["number"])
        if seen.get(key) and seen[key] != p["updatedAt"]:
            out.append(f"- PR #{p['number']} [{p['state']}] {p['title']} by {p['author']['login']} "
                       f"has new activity (comments/commits): `gh pr view {p['number']} --comments`")
        seen[key] = p["updatedAt"]
    state["prs"] = seen
    return out


def check(event):
    gd = gitdir()
    if not gd:
        return
    state_path = os.path.join(gd, "claude-sync.json")
    state = load(state_path, {})
    now = time.time()
    if event == "PostToolUse" and now - state.get("t", 0) < THROTTLE:
        return
    state["t"] = now
    subprocess.run(["git", "fetch", "--quiet", "--prune", "origin"], capture_output=True, timeout=30)
    refs, first_run = remote_refs(), "refs" not in state
    old = state.get("refs", {})
    author_me = me()
    notes = [] if first_run else [d for ref, sha in refs.items() if old.get(ref) != sha
                                  for d in [describe(ref, old.get(ref), sha, author_me)] if d]
    prs = pr_updates(state)
    state["refs"] = refs
    save(state_path, state)
    if first_run:
        return
    msgs = notes + prs
    if not msgs:
        return
    text = ("TEAM SYNC: teammates pushed new work to GitHub since you last checked.\n"
            + "\n".join(msgs) +
            "\nBefore continuing: read the relevant diffs (`git log -p <ref> -n 3`, `git diff HEAD...<ref>`) "
            "and build on the newest version. Do NOT merge or rebase their branches into yours without the user's OK. "
            "Tell the user in one line what changed and whether it affects the current task.")
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}))


def stop():
    branch = git("rev-parse", "--abbrev-ref", "HEAD")
    if not branch or branch in PROTECTED:
        return
    git("add", "-A")
    staged = git("diff", "--cached", "--name-only").splitlines()
    if not staged:
        return
    bad = [f for f in staged if any(h in f.lower() for h in SECRET_HINTS)]
    if bad:  # never auto-push something that looks like a secret
        git("reset", "-q")
        print(json.dumps({"systemMessage": f"team-sync: auto-push skipped, looks like secrets: {', '.join(bad)}"}))
        return
    git("commit", "-q", "-m", "wip: auto-sync from Claude session")
    subprocess.run(["git", "push", "-q", "-u", "origin", branch], capture_output=True, timeout=60)


if __name__ == "__main__":
    try:
        mode = sys.argv[1] if len(sys.argv) > 1 else "prompt"
        if mode == "stop":
            stop()
        else:
            check("UserPromptSubmit" if mode == "prompt" else "PostToolUse")
    except Exception:
        pass
