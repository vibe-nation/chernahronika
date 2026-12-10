#!/usr/bin/env python3
"""Read and edit the timeline's events file (public/data/events.json).

Every change goes through the same steps: load, validate, sort by date, write
back with the project's JSON layout. Run `npx prettier --write
public/data/events.json` afterwards so the file matches the formatter.

  events.py list [--grep TEXT] [--category murder|attempt|accident|suicide]
  events.py check
  events.py add NEW.json          # a JSON array of new events
  events.py remove "Exact title" ["Another title" ...] [--match "Касамаков"] [--reason TEXT]
  events.py set-category murder|attempt|accident|suicide "Exact title" ["Another title" …]
  events.py set-victims "Exact title" "Име Фамилия – Прякор" ["Друго Име" ...]   # the nickname after „ – “ is optional
  events.py rename "Old title" "New title"

Options: --file PATH (default: <repo>/public/data/events.json)

`remove` moves each event into <repo>/tmp/removed-events.csv, and `add` refuses an
event whose title equals a removed title or contains that row's `match` text
(a surname or nickname, `;`-separated). To bring one back, delete its row.
"""

import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
DEFAULT_FILE = REPO / "public" / "data" / "events.json"
REMOVED_FILE = REPO / "tmp" / "removed-events.csv"
REMOVED_COLUMNS = ["date", "title", "match", "removed_on", "reason", "description", "event"]

# Each category draws with one line style (src/app/services/chart/event-styles.ts).
# `alert`, `accent` and `warning` are allowed as deliberate emphasis on any category.
STYLE_FOR = {"murder": "default", "attempt": "dashed", "accident": "muted", "suicide": "muted"}
EMPHASIS = {"alert", "accent", "warning"}
# The app no longer reads `context` (its filter was removed); older events still
# carry it, so it is kept in place and checked only when present. New events leave it out.
CONTEXTS = ["underworld", "business", "state", "sport", "witnesses", "other"]
# How a death happened, by the official version (EventCause in
# src/app/models/magnitsky-event.ts); shown in the chart's hover card. A
# `suicide` event always carries „самоубийство“, so the card says „(официална
# версия)“; an `accident` event (Нещастни случаи) one of the others.
CAUSES_FOR = {
    "accident": ["здравословни причини", "нещастен случай", "изчезване", "взрив"],
    "suicide": ["самоубийство"],
}
KEY_ORDER = ["title", "subtitle", "victims", "date", "style", "category", "cause", "context", "persons", "description", "comment", "sources"]
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# A victim is {"name": "Красимир Димитров", "nickname": "Къро"}: the name at
# least two words of Cyrillic letters, never with the nickname in it — the
# header search groups events on this string byte for byte — and the nickname
# optional, one or more Cyrillic words, spelled as the title spells it after
# the dash.
VICTIM = re.compile(r"^[А-Яа-яЁё\-]+( [А-Яа-яЁё\-]+)+$")
NICKNAME = re.compile(r"^[А-Яа-яЁё\-]+( [А-Яа-яЁё\-]+)*$")
# `namesake` („бизнесмен“) is only for a victim who shares an office-holder's
# name and whose middle name no source gives: the app joins it to the name on
# load („Николай Тодоров (бизнесмен)“, src/app/services/namesakes.ts), so the
# two get separate search entries, pages and portraits. Lower-case words.
NAMESAKE = re.compile(r"^[а-яё\-]+( [а-яё\-]+)*$")
VICTIM_KEYS = {"name", "nickname", "namesake"}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


# A victim object as json.dumps spreads it over three lines; `save` folds it
# back onto one, and prettier keeps an object on one line when it fits and the
# source has no newline after its brace.
VICTIM_OBJECT = re.compile(r'\{\n\s+("name": "[^"]*"(?:,\n\s+"(?:nickname|namesake)": "[^"]*")*)\n\s+\}')


def compact_victims(text):
    return VICTIM_OBJECT.sub(lambda m: "{ " + re.sub(r",\n\s+", ", ", m.group(1)) + " }", text)


def save(path, events):
    events = sorted(events, key=lambda e: e["date"])
    ordered = [{**{k: e[k] for k in KEY_ORDER if k in e}, **{k: v for k, v in e.items() if k not in KEY_ORDER}} for e in events]
    path.write_text(compact_victims(json.dumps(ordered, ensure_ascii=False, indent=2)) + "\n", encoding="utf-8")


def problems_of(e):
    out = []
    title = e.get("title")
    if not isinstance(title, str) or not title.strip():
        out.append("missing title")
    if not isinstance(e.get("date"), str) or not DATE.match(e["date"]):
        out.append(f"date must be YYYY-MM-DD, got {e.get('date')!r}")
    cat = e.get("category")
    # A milestone (Живков's fall, EU accession) has no category and
    # is drawn with an emphasis style; the filters cannot hide it.
    milestone = "category" not in e and e.get("style") in EMPHASIS
    if milestone:
        pass
    elif cat not in STYLE_FOR:
        out.append(f"category must be one of {sorted(STYLE_FOR)}, got {cat!r}")
    elif e.get("style") not in (STYLE_FOR[cat], *EMPHASIS):
        out.append(f"style {e.get('style')!r} does not match category {cat!r} (expected {STYLE_FOR[cat]!r})")
    cause = e.get("cause")
    if cat == "suicide" and cause != "самоубийство":
        out.append(f"a suicide event must have cause 'самоубийство', got {cause!r}")
    elif cause is not None and cause not in CAUSES_FOR.get(cat, []):
        out.append(f"cause on a {cat!r} event must be one of {CAUSES_FOR.get(cat, [])}, got {cause!r}")
    ctx = e.get("context")
    if ctx is None:
        pass
    elif not isinstance(ctx, list) or not 1 <= len(ctx) <= 2 or not all(c in CONTEXTS for c in ctx) or len(set(ctx)) != len(ctx):
        out.append(f"context must be one or two of {CONTEXTS}, got {ctx!r}")
    sources = e.get("sources")
    if not isinstance(sources, list) or not sources:
        out.append("needs at least one source")
    else:
        for i, s in enumerate(sources):
            if not s.get("name"):
                out.append(f"source {i}: missing name")
            link = s.get("link")
            if not isinstance(link, list) or not link or not all(isinstance(u, str) and u.startswith("http") for u in link):
                out.append(f"source {i}: link must be a non-empty array of URLs")
            if "date" in s and not DATE.match(str(s["date"])):
                out.append(f"source {i}: date must be YYYY-MM-DD")
    for field in ("subtitle", "description", "comment"):
        if field in e and not isinstance(e[field], str):
            out.append(f"{field} must be a string")
    if "victims" in e:
        victims = e["victims"]
        if not isinstance(victims, list) or not victims or not all(isinstance(v, dict) for v in victims):
            out.append(f'victims must be a non-empty array of {{"name": …, "nickname": …}} objects, got {victims!r}')
        else:
            for v in victims:
                if set(v) - VICTIM_KEYS or "name" not in v:
                    out.append(f"victim {v!r} must have a name and at most a nickname and a namesake")
                if not isinstance(v.get("name"), str) or not VICTIM.match(v["name"]):
                    out.append(f"victim name {v.get('name')!r} must be a full name without the nickname (two or more Cyrillic words)")
                if "nickname" in v and (not isinstance(v["nickname"], str) or not NICKNAME.match(v["nickname"])):
                    out.append(f"nickname {v['nickname']!r} must be one or more Cyrillic words")
                if "namesake" in v and (not isinstance(v["namesake"], str) or not NAMESAKE.match(v["namesake"])):
                    out.append(f"namesake {v['namesake']!r} must be one or more lower-case Cyrillic words („бизнесмен“)")
            names = [v.get("name") for v in victims]
            if len(set(names)) != len(names):
                out.append("victims lists a name twice")
    return out


def parse_victim(text):
    """„Красимир Димитров – Къро“ -> {"name": …, "nickname": …}; no dash, no nickname.
    „Николай Тодоров (бизнесмен)“ -> {"name": "Николай Тодоров", "namesake": "бизнесмен"}."""
    name, sep, nickname = text.partition(" – ")
    victim = {"name": name.strip()}
    m = re.match(r"^(.*?)\s*\(([^()]+)\)$", victim["name"])
    if m:
        victim = {"name": m.group(1), "namesake": m.group(2).strip()}
    if sep:
        victim["nickname"] = nickname.strip()
    return victim


def check_all(events):
    errors = []
    for e in events:
        for p in problems_of(e):
            errors.append(f"{e.get('date')} {e.get('title')}: {p}")
    for title, n in Counter(e.get("title") for e in events).items():
        if n > 1:
            errors.append(f"duplicate title ({n}x): {title}")
    return errors


def report(events):
    counts = Counter(e.get("category") for e in events)
    same_day = sorted(d for d, n in Counter(e["date"] for e in events).items() if n > 1)
    print(f"{len(events)} events — " + ", ".join(f"{k}: {counts.get(k, 0)}" for k in STYLE_FOR))
    if same_day:
        print("same-day dates (fine, the link carries the title):", ", ".join(same_day))
    # Not an error — a victim can be unnamed — but every omission is listed, so
    # a new event that simply forgot the key is seen here rather than missed
    # by the search.
    unnamed = [f"{e['date']} {e['title']}" for e in events if e.get("category") in STYLE_FOR and "victims" not in e]
    if unnamed:
        print(f"no victims named ({len(unnamed)}): " + "; ".join(unnamed))
    clashes = name_clashes(events)
    if clashes:
        print(f"victims named like an office-holder ({len(clashes)}) — fine if it is the same person, otherwise add the middle name (or a namesake if no source gives one):")
        for line in clashes:
            print("  " + line)
    stale = stale_namesakes(events)
    if stale:
        print(f"namesakes that no longer share an office-holder's name ({len(stale)}) — drop the namesake:")
        for line in stale:
            print("  " + line)


# The app files a victim under the same name as an office-holder: the header
# search groups roles.json rows and victims on the exact name, and a victim's
# portrait is the persons.json entry with exactly that name (toVictimPills in
# src/app/services/person-pill.ts). A namesake therefore merges with the
# office-holder and wears their face; any difference in the name keeps them
# apart, so the middle name does it (Ивайло Валентинов Иванов; Цветан Цветанов
# Георгиев, whose first two names are the minister's). When no source gives the
# middle name, a `namesake` qualifier does the same in the app (the 2003
# businessman Николай Тодоров (бизнесмен) vs the historian).
# Only roles.json names are checked: persons.json also carries the victims' own
# portraits (Дечо Василев, Ивайло Калушев), so a match there is usually the
# same person, while a roles.json row is an office-holder.
ROLES_FILE = REPO / "public" / "data" / "roles.json"


def office_holder_names():
    names = set()
    if ROLES_FILE.exists():
        for group in load(ROLES_FILE):
            if group.get("name") == "Народно събрание":
                continue
            names.update(i["name"] for i in group.get("items", []) if isinstance(i, dict) and i.get("name"))
    return names


def stale_namesakes(events):
    key = lambda n: " ".join(n.split()).lower()
    holders = {key(n) for n in office_holder_names()}
    return [
        f"{e['date']} {e['title']}: {v['name']} ({v['namesake']})"
        for e in events
        for v in e.get("victims") or []
        if isinstance(v, dict) and v.get("namesake") and key(v.get("name", "")) not in holders
    ]


def name_clashes(events):
    key = lambda n: " ".join(n.split()).lower()
    holders = {key(n): n for n in office_holder_names()}
    out = []
    for e in events:
        for v in e.get("victims") or []:
            name = v.get("name", "") if isinstance(v, dict) else ""
            if key(name) in holders and not v.get("namesake"):
                out.append(f"{e['date']} {e['title']}: {name} ~ {holders[key(name)]}")
    return out


def load_removed():
    if not REMOVED_FILE.exists():
        return []
    with REMOVED_FILE.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def append_removed(rows):
    new_file = not REMOVED_FILE.exists()
    with REMOVED_FILE.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=REMOVED_COLUMNS)
        if new_file:
            w.writeheader()
        w.writerows(rows)


def removed_match(e, removed):
    """The removed-events.csv row that blocks this event, if any."""
    title = e.get("title", "")
    for row in removed:
        if title == row["title"] or any(m.strip() and m.strip() in title for m in row["match"].split(";")):
            return row
    return None


def find(events, title):
    hits = [e for e in events if e["title"] == title]
    if not hits:
        close = [e["title"] for e in events if title.lower() in e["title"].lower()]
        sys.exit(f"no event titled {title!r}" + (f"; did you mean: {close}" if close else ""))
    return hits[0]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--file", type=Path, default=DEFAULT_FILE)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("list")
    p.add_argument("--grep")
    p.add_argument("--category", choices=sorted(STYLE_FOR))
    sub.add_parser("check")
    p = sub.add_parser("add")
    p.add_argument("new", type=Path)
    p = sub.add_parser("remove")
    p.add_argument("titles", nargs="+")
    p.add_argument("--match", default="", help="surname or nickname that blocks re-adding, ;-separated")
    p.add_argument("--reason", default="")
    p = sub.add_parser("set-category")
    p.add_argument("category", choices=sorted(STYLE_FOR))
    p.add_argument("titles", nargs="+")
    p = sub.add_parser("set-victims")
    p.add_argument("title")
    p.add_argument("victims", nargs="+", help='"Име Фамилия – Прякор" or "Име Фамилия"; replaces the list')
    p = sub.add_parser("rename")
    p.add_argument("old")
    p.add_argument("new")
    args = ap.parse_args()

    events = load(args.file)

    if args.cmd == "list":
        for e in events:
            if args.category and e.get("category") != args.category:
                continue
            line = f"{e['date']}  {e.get('category', '?'):8}  {e['title']}"
            if args.grep and args.grep.lower() not in json.dumps(e, ensure_ascii=False).lower():
                continue
            print(line)
        return

    if args.cmd == "check":
        errors = check_all(events)
        print("\n".join(errors) if errors else "ok")
        report(events)
        sys.exit(1 if errors else 0)

    if args.cmd == "add":
        new = load(args.new)
        if isinstance(new, dict):
            new = [new]
        for e in new:
            e.setdefault("style", STYLE_FOR.get(str(e.get("category")), "default"))
        errors = [f"{e.get('title')}: {p}" for e in new for p in problems_of(e)]
        existing = {e["title"] for e in events}
        errors += [f"title already exists: {e['title']}" for e in new if e.get("title") in existing]
        removed = load_removed()
        for e in new:
            row = removed_match(e, removed)
            if row:
                errors.append(f"removed by the user ({row['removed_on'] or 'earlier'}): {e.get('title')} matches {row['title']!r} in removed-events.csv")
        if errors:
            sys.exit("not added:\n" + "\n".join(errors))
        events += new
        for e in new:
            print(f"added {e['date']} [{e.get('category', '?')}] {e['title']}")

    removed_rows = []
    if args.cmd == "remove":
        for title in args.titles:
            e = find(events, title)
            events.remove(e)
            removed_rows.append({
                "date": e["date"], "title": title, "match": args.match, "removed_on": date.today().isoformat(),
                "reason": args.reason, "description": e.get("description", ""), "event": json.dumps(e, ensure_ascii=False),
            })
            print(f"removed {e['date']} {title} (moved to removed-events.csv)")

    elif args.cmd == "set-category":
        for title in args.titles:
            e = find(events, title)
            e["category"] = args.category
            if e.get("style") not in EMPHASIS:
                e["style"] = STYLE_FOR[args.category]
            # The cause follows the category: a suicide always says so, and a
            # cause the new category does not allow is dropped rather than left
            # for `check` to refuse.
            if args.category == "suicide":
                e["cause"] = "самоубийство"
            elif e.get("cause") not in CAUSES_FOR.get(args.category, []):
                e.pop("cause", None)
            print(f"{e['date']} {title} -> {args.category} ({e['style']})")

    elif args.cmd == "set-victims":
        e = find(events, args.title)
        e["victims"] = [parse_victim(v) for v in args.victims]
        print(f"{e['date']} {args.title} -> {', '.join(args.victims)}")

    elif args.cmd == "rename":
        e = find(events, args.old)
        if any(x["title"] == args.new for x in events):
            sys.exit(f"title already exists: {args.new}")
        e["title"] = args.new
        print(f"{e['date']} renamed -> {args.new}")

    errors = check_all(events)
    if errors:
        sys.exit("refusing to write, the file would be invalid:\n" + "\n".join(errors))
    save(args.file, events)
    if removed_rows:
        append_removed(removed_rows)
    report(events)
    print("now run: npx prettier --write public/data/events.json")


if __name__ == "__main__":
    main()
