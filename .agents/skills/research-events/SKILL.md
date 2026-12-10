---
name: research-events
description: Research, verify and add Bulgarian killings, attempted killings and suspicious deaths as events on the chernahronika timeline (public/data/events.json) — убийства, опити за убийство, покушения, нещастни случаи, внезапни смърти, поръчкови убийства, мутри, ВИС, СИК, killed football bosses, „знакови убийства на прехода“. Use this skill whenever the user asks to search for, check, add, rename, recategorise or remove such an event, names a person who was killed or attacked („добави Ваньо Танов“, „опити за убийство на Алексей Петров“), asks "are there other cases" for a period or group, or wants the events list cleaned up — even if they never say "event" or "events.json".
---

# Research events for the chernahronika timeline

The chernahronika app (Черна хроника) draws the careers of Bulgarian office-holders (`public/data/roles.json`) on a time chart and lays the events in `public/data/events.json` over it as vertical lines, listed again in the chronicle column. The point of the events is to set the transition's killings and suspicious deaths against who held power at the time, so every event is a factual claim a reader will check against its sources. Getting the date and the sources right matters more than getting many events.

## Workflow

Run the commands from the repository root.

1. **Check what is already there** before searching, so you don't re-add or contradict an existing event:
   `python3 .agents/skills/research-events/scripts/events.py list --grep "Петров"`
   Also check `tmp/removed-events.csv`: events the user removed. Don't propose them again — `add` refuses them anyway.
2. **Research** (see "Researching" below). Search results are leads; dates and facts come from articles you actually opened.
3. **Report before writing when the user only asked to search.** Give a table of what you found (date, person, who they were, what happened, how well sourced) and a short "left out, and why" list. Add only when asked ("add them", "add first 3"). When the user directly asks to add a named case, research it and add it in the same turn.
4. **Write** new events as a JSON array to a scratch file and merge them with the script, then format:
   ```bash
   python3 .agents/skills/research-events/scripts/events.py add /path/to/new.json
   npx prettier --write public/data/events.json
   ```
   The script validates every field, refuses duplicate titles, sorts by date and prints the per-category counts, then lists every categorised event with no `victims` — check that each one on that list is a deliberate omission, not a forgotten key. Other commands: `remove "Exact title" --match "Прякор;Фамилия" --reason "…"` (moves the event into `removed-events.csv`; `add` then refuses any title that equals it or contains a `match` string — to bring one back, delete its row), `set-category murder|attempt|accident|suicide "Exact title" ["Another title" …]` (also sets the style and the `cause` the category needs), `set-victims "Exact title" "Име Фамилия – Прякор" […]` (the nickname after „ – “ is optional), `rename "Old" "New"`, `check`.
5. **Tell the user** what was added (date, title, group), what you were unsure about, and list the sources you used as markdown links.

## What belongs on the timeline

The user wants cases tied to **power and organised crime**: politicians and state officials (ministers, MPs, prosecutors, police, customs, ДАНС, presidential advisers), the underworld and the силови групировки (ВИС, ВИС-2, СИК, „Клуб 777“, „Килърите“, мутри, drug and smuggling bosses), witnesses in such cases, and owners or presidents of sports clubs and federations. A killing abroad counts if the person belongs here (Пантев in Aruba, Самоковеца in Amsterdam, Къро in Cape Town).

Leave out victims with no stated link to any of that — a priest, a dentist, an unnamed businessman, domestic killings, a random foreigner — and list them as "left out" so the user can decide. Events the user removed after they were added are in `tmp/removed-events.csv`; don't propose them again.

## Groups, line styles and titles

| `category` | Group (button label) | `style` | Title pattern |
|---|---|---|---|
| `murder` | Убийства | `default` (solid red) | „Убийството на Име Фамилия – Прякор“ |
| `attempt` | Опити за убийство | `dashed` (dashed red) | „Опит за убийство на Име Фамилия – Прякор“, „Втори опит за убийство на …“ |
| `accident` | Нещастни случаи | `muted` (grey) | „Смъртта на …“, „Изчезването на …“ |
| `suicide` | Самоубийства | `muted` (grey) | „Смъртта на …“ |

- **Attempt vs murder** is about the target: if the intended victim survived it is an attempt, even when others died (the bomb at Доктора killed his driver; the Несебър bomb aimed at Митьо Очите killed his wife and a close associate) — say who died in the description. Someone who survived and died of the wounds years later (Манол Велев) stays an attempt, with the death in the description.
- **Use „опит за убийство“, not „покушение“ or „атентат“** in titles and descriptions. „Покушение“ names the attack whatever the outcome; „опит за убийство“ says the victim survived, and is the legal term. Quotes and article titles keep their own wording.
- **Murder-suicides and killings investigated as such are murders** (the user moved both „Петрохан“ events there).
- **Suicide (самоубийства)** holds deaths whose official version is suicide (Ахмед Емин, Любомир Начев), even when relatives or the press dispute it — the doubts go in `comment`. A suspected or probable suicide the authorities name as their version counts (Владимир Димов).
- **Accident (нещастни случаи)** holds the other deaths that are not established killings: crashes (even with cut brakes — Георги Проданов), disappearances (Мето Илиенски), sudden deaths and heart attacks (Мишо Бирата, Ваньо Танов). A shooting by a drunk acquaintance is still a murder (Карамански).
- Several victims in one shooting: one event, titled by the main person or the place („Стрелбата в ресторант „Пчела““), with the others named in the description.
- Write names as the sources do, with an en dash before the nickname: „Константин Димитров – Самоковеца“. Bulgarian quotation marks „…“.
- **Don't name minors**; write „15-годишно момче“.

## Event fields

```json
{
  "title": "Убийството на Емил Кюлев",
  "subtitle": "Собственик на ДЗИ Банк и председател на Българската федерация по плуване",
  "victims": [{ "name": "Емил Кюлев" }],
  "date": "2005-10-26",
  "style": "default",
  "category": "murder",
  "description": "Банкерът Емил Кюлев — собственик на ДЗИ Банк и председател на Българската федерация по плуване (2003–2005) — е застрелян посред бял ден в джипа си на бул. „България“ в София.",
  "comment": "Убийството остава неразкрито. Медийни публикации го свързват с групата „Килърите“.",
  "sources": [
    {
      "name": "Emil Kyulev – Wikipedia",
      "media": "wikipedia",
      "link": ["https://en.wikipedia.org/wiki/Emil_Kyulev"],
      "quote": "Kyulev was assassinated in broad daylight while driving his SUV down Boulevard Bulgaria in Sofia on October 26, 2005."
    },
    { "name": "Големите поръчкови убийства у нас: 2002-2005", "media": "News.bg", "link": ["https://news.bg/bulgaria/golemite-porachkovi-ubiystva-u-nas-2002-2005.html"] }
  ]
}
```

- `date` is **the day of the attack or the discovery**, not the day of death in hospital (Юри Галев was shot on 20 June and died on 30 June: date 2010-06-20, death in the description). A disappearance is dated to the day the person was last seen.
- `victims`: whom it happened to — the dead, or the target of an attempt — one object per person: `{ "name": "Красимир Димитров", "nickname": "Къро" }`. `name` is the full name **without the nickname**; `nickname` is optional and spelled exactly as the title spells it after „ – “ („Жоро Италианеца“, „Митьо Очите“). The title keeps the whole phrase „Красимир Димитров – Къро“ — the field repeats it, it does not replace it. The name is the key the header search groups events by: picking a name lights every event that carries it, so spell a person the same way in every one of their events (Алексей Петров's three), nickname included. Fill it from the description for a shooting whose title names nobody (Арт Деко, Петрохан; Карбида's three with their nicknames). Never list the accused, the instigator or anyone else the sources name on the other side — Красимир Каменов is charged with ordering the murder of Любомир Иванов, so he is named in that event's `comment`, not its `victims`. Two people may share a nickname (both Къро) and stay two names. Leave it out only when no victim is named anywhere, or the event is not about a victim (ЕС, КТБ).
  **A victim who only shares a name with an office-holder must be told apart.** The search files a victim and a `roles.json` row with the same name under one person, and a victim takes the portrait of the `persons.json` entry with exactly that name, so the namesake gets the official's face and career. `check` lists every victim whose name equals a `roles.json` row. When it is the same person (Луканов, Начев, Гешев), leave it. When it is a namesake (the Petrohan victim Ивайло Иванов vs the police commissar), add the middle name: `{ "name": "Ивайло Валентинов Иванов", "nickname": "Ивей" }`. Any full name that differs is enough, even one that contains the official's: доц. Цветан Цветанов (killed 1994) is `{ "name": "Цветан Цветанов Георгиев" }` — first name, patronymic, surname — while the title keeps „доц. Цветан Цветанов“, as the press calls him. Don't put the nickname into `name`: `check` rejects it. Find the middle name in an obituary, court record or funeral report. If it is only derivable from the father's first name (Валентин → Валентинов), tell the user before using it. When no source gives a middle name, add a `namesake` qualifier instead, lower-case and taken from the subtitle: `{ "name": "Николай Тодоров", "namesake": "бизнесмен" }` (the 2003 businessman, not the historian who chaired the VII ВНС). The app shows him as „Николай Тодоров (бизнесмен)“ with a page, search entry and pill of his own; `set-victims "…" "Николай Тодоров (бизнесмен)"` writes it. Never invent a middle name to avoid this.
- `subtitle`: who the person in the title was, as a short caption with no name and no full stop — „Главен редактор на Frognews“, „Бос на ВИС-2“, „Бивш министър-председател“. Indefinite form („Главен редактор“, not „Главният редактор“). Shown under the title in the chart's hover card. Take it from the description, not from memory. For a shooting with several victims, describe them as a group if the description does („Подземни босове от Благоевград“); otherwise leave it out.
- `cause`: how the death happened, by the official version. Always `самоубийство` on a `suicide` event (the hover card shows „Самоубийство (официална версия)“); on an `accident` event one of `здравословни причини`, `нещастен случай`, `изчезване` or `взрив`; never on murders or attempts. The chart's hover card shows it under the subtitle. Disputes about it go in `comment`.
- `description`: one or two sentences in Bulgarian — who the person was (role, group, club) and what happened, where. Facts only.
- `comment`: what is uncertain or disputed — investigation status, convictions or acquittals, versions of the motive with who claims them, disagreements between sources. If the date rests on a single source, say so: „Датата е само по една хронология и не е потвърдена от друг източник.“
- `sources[]`: `name` is the article's own title, `media` the outlet as readers know it (Капитал, Дневник, 24 часа, Труд, БНТ, bTV, Свободна Европа, Mediapool, News.bg, Novinite, Crimes.bg, `wikipedia`), `link` is always an array (mirrors after the first), `date` is the publication date when known.
- **The first source is the primary link** — the detail card shows `sources[0]` as the event's main source. Put a national public-media report there whenever one exists: БТА (`bta.bg`), БНР (`bnr.bg`, including Радио Пловдив and the other regional stations) or БНТ (`bntnews.bg`), in that order of preference. They are the national news agency and public broadcasters, held to editorial standards that private sites, aggregators and YouTube channels are not, so readers can trust them most. Search them for each case (restrict the search to `bta.bg`, `bnr.bg` and `bntnews.bg`) before settling on another outlet as primary. Prefer their report from the day itself; a later piece from them still beats a private outlet's report. Only when none of the three covers the case does another source (a contemporaneous Капитал, Дневник or Mediapool report, then Wikipedia) go first. An official institution's own publication (prosecution, МВР, БНБ, court) may stay ahead of them, since it is the primary act itself.
- **The primary source is in Bulgarian.** The three publish English versions too (`bta.bg/en/...`, `bnr.bg/en/...`, English-titled `bntnews.bg/news/...` pages), and search often returns those first — look for the Bulgarian report of the same case (`bta.bg/bg/...`, a Cyrillic title) and put it ahead. Every English-language source (English Wikipedia, Novinite.com, RFE/RL's English site, CPJ, an English public-media page) goes after all the Bulgarian ones, whatever the outlet; when no Bulgarian source can be found at all, say so to the user.
- `quote` only when you read that exact sentence in the fetched article — never from a search-result summary, never reconstructed. Check each one against the page text itself (download the page, strip the tags, match the sentence as a substring): a tool that summarises a page can cut a sentence off, and filling in the rest from memory is how „община Котел“ got into a quote that says „община Сунгурларе“. A quote identical to `name` is not shown, so pick a sentence that adds something (the date, the place).
- `persons` (optional) only with names that match `roles.json` / `persons.json` byte for byte; it shows their portrait. Most victims aren't office-holders, so usually leave it out.
- Two events may share a date — links carry the title — but titles must be unique. Renaming an event changes its shared link, so rename only when asked.

## Researching

**Search in Bulgarian.** Put nicknames in quotes („"Патерицата" убит 1998“) and try the event word that the press uses (убит, застрелян, взривен, прострелян, намерен мъртъв, изчезна).

**Start broad sweeps from the round-ups.** For a period or a group, read the round-ups below first and keep searches for single-case checks.

**Search summaries are not sources.** They have invented details (placed Филипов's shooting "between Боровец and Бели Искър"), mixed people up (a Russian "Александр Петров" for Алексей Петров; "Николай Попов" a Russian MP), and garbled dates. Open the article and take the date and facts from its text.

**Two independent sources for the date.** Copies of one text are one source. Prefer a report from the day itself (Капитал and Дневник have dated URLs, e.g. `capital.bg/.../1996/11/25/...`) over later round-ups. When sources disagree, pick the contemporaneous one and record the other in `comment`.

**Known-bad dates.** The round-up „Групировките през 90-те и някои от най-изтъкнатите убийства след 1990 година“ is copied on Бгспомен, Zonabul, Брадва and Alarmanews, and it is wrong more than once: Илия Павлов 3 July (actually 7 March 2003), Бай Миле 20 July (30 July 2004), Клюна 30 October (30 July 2005), Данчо Марков 1995 (21 November 1996). Crimes.bg's 2013 analysis gives Кюлев 10 October (26 October 2005). Treat any date found only there as unconfirmed. Later round-ups also drift on facts: Фокус (2005) and НДТ (2008) give three dead in the Несебър bomb where Mediapool on the day gives two; Novinite (2005) names Клюна's third victim Николай Добрев where Crimes.bg and Mediapool name Милен Върбанов – Цайко.

**When a page won't open,** look for it in the Wayback Machine: `https://archive.org/wayback/available?url=<page URL>` returns the closest snapshot as JSON, and `https://web.archive.org/web/<page URL>` opens the latest one. The archive rate-limits (HTTP 429), so space the requests out and retry after a pause. If a snapshot shows the article, read it there, cite the original link first and add the `web.archive.org/web/<timestamp>/…` copy as a mirror in `link`. If there is no snapshot, cite the page by title and link if search shows it covers the case, but take facts and quotes only from pages you actually read. Don't work around a site's bot protection.

**Site notes.** corruptionbg.com is gone; its list lives on at corruptionbg.eu (below). `svobodnaevropa.bg` redirects to `bulgaria.rferl.org` — cite the redirect URL. Older БНР posts (`bnr.bg/post/100…`–`1010…`) redirect to `old-news.bnr.bg`: the article date is in its „публикувано на дд.мм.гг“ line, not in the page header (that shows today's date), and the URL to cite is the one with its slug, from `og:url`. `capital.bg` and Mediapool's article pages (`mediapool.bg/…-newsNNNNN.html`) answer HTTP 403 to scripted fetches, agent fetch tools included — that is bot protection, so read them through the Wayback Machine (Mediapool's `/bulgaria/` chronicles do open). The archive can answer 429 for ten minutes and more; don't stall on it: keep such a source by title and link and leave out its `quote` unless you read the sentence this session.

**Good starting points:**
- [Crimes.bg — Черната хроника на публични убийства 1993–2006 (Част 1)](https://crimes.bg/analizi/chernata-hronika-na-publichni-ubiystva-v-balgariya-1993-2006g-chast-1/32425) — the most complete list, with addresses.
- [Novinite.bg — Студени досиета: знаковите убийства от 2000-та досега](https://www.novinite.bg/articles/292078/Studeni-dosieta-Znakovite-ubijstva-ot-2000-ta-dosega-HRONOLOGIYa) — up to date, with investigation status.
- [News.bg — Големите поръчкови убийства 2002–2005](https://news.bg/bulgaria/golemite-porachkovi-ubiystva-u-nas-2002-2005.html) and [Novinite — Ganglike Murders 2002–2005](https://www.novinite.com/articles/51612/Ganglike+Murders+in+Bulgaria+2002-2005), both compiled in August 2005.
- [Mediapool — Хроника на убийствата през последните 10 години](https://www.mediapool.bg/bulgaria/hronika-na-ubiystvata-prez-poslednite-10-godini/) (October 2005) — a line on who each victim was, full names with nicknames.
- [Агенция „Фокус“ — Убийства, взривове, атентати 1995–2005](https://www.omda.bg/public/bulg/news/mafia/Hronika_2.htm) (on omda.bg) — ages, places and what МВР said at the time.
- [НДТ — Хроника на показните убийства 1993–2008](https://web.archive.org/web/20161024174437/http://www.ndt1.com/article.php/20080407202610546) (archive copy) — nicknames the others leave out.
- [CorruptionBG — Поръчковите убийства](https://corruptionbg.eu/%D0%BF%D0%BE%D1%80%D1%8A%D1%87%D0%BA%D0%BE%D0%B2%D0%B8%D1%82%D0%B5-%D1%83%D0%B1%D0%B8%D0%B9%D1%81%D1%82%D0%B2%D0%B0/) and [Crimes.bg — Показните убийства 1995–2000](https://crimes.bg/analizi/pokaznite-ubiystva-v-balgariya-1995-2000/43279) — the 1990s case by case; CorruptionBG often gives the hour.
- Помислете, series „ГОЛЕМИТЕ УБИЙСТВА: Прякор – дд.мм.гггг“ — Анна Заркова's case histories, one article per case, with the trial outcome.
- News.bg's archive reaches back to 2004, with the date in each article's header (`news.bg/crime/...`) — a report from the day, or the day after.
- [Свободна Европа — групировките през 90-те](https://bulgaria.rferl.org/a/silovi-grupirovki-mutri-90-te-godini-vis-sik/32559412.html) — ВИС/СИК people with dates and places.
- Football bosses: [Мениджър](https://manager.bg/%D0%BE%D0%B1%D1%89%D0%B5%D1%81%D1%82%D0%B2%D0%BE/opasno-li-e-da-si-futbolen-bos-v-balgaria-16-dushi-v-chernata-hronika-ot-nachaloto-na-prehoda) and [A-specto](https://a-specto.bg/sport/dalgata-hronologiya-na-ubitite-futbolni-bosove-v-balgariya).
- БТА, БНР and БНТ for single cases first (see the primary-link rule under the fields above), then Mediapool, Дневник and bTV; English and Bulgarian Wikipedia for exact dates of well-known people. Their online archives are thin before the mid-2000s, so for 1990s cases look for their later retrospectives and anniversary pieces — БТА's „От архивите“ series (`bta.bg/bg/ot-arhivite/...`) dates a case on its anniversary; the rest is behind a paywall, so quote only its free first paragraph. Some БНТ news pages carry no `datePublished`; read the date from the article's `дд.мм.гггг` stamp, not from the sidebar lists, which are stamped with today's date.

**Fresh cases** (days or weeks old) change fast: give the facts as reported on a date, put the open questions in `comment` („Разследването тече…“), and tell the user to expect updates.
