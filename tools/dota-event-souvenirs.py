"""What winners of the Dota 2 event build differently when they have a souvenir.

    python -I tools/dota-event-souvenirs.py <folder with the rows>

The rows are the runs themselves: the files rows-*.jsonl.gz of the release "dc-brain-rows" of
github.com/madonchik123/dc-build-brain, 1.8 GB on 2026-12-27. They are only needed for this count; its result is
tools/dota-event-souvenirs.json, which tools/dota-event.mjs reads. The count takes about a minute.

First the count learns on four fifths of the matches and tells how well it does on the rest: how many of the six items
(eight augments) it names a winner really had, by the usual build and by the one changed by the souvenirs.
"""
import collections
import glob
import gzip
import json
import math
import os
import statistics
import sys
from multiprocessing import Pool

LEVELS = {3: "low", 5: "high"}
WORKERS = 8
AUGMENT = "item_dark_carnival_affix_"
SOUVENIR = "item_dark_carnival_relic_"
# A difference counts when chance hardly makes it (Z), when it is worth telling (LEAST) and when enough winners had the
# souvenir (RUNS). SMOOTH winners of the usual kind are added to each souvenir, so few runs change little.
Z, LEAST, RUNS, SMOOTH = 4, 0.05, 100, 60
# Things fewer winners have are not looked at.
RARE = 0.02

Counter = collections.Counter


def cut(name, prefix):
    return name[len(prefix):] if name.startswith(prefix) else name


def winners(path):
    """(match, hero and level, items with their round, souvenirs, augments with their items) of every winner."""
    found = []
    with gzip.open(path, "rb") as rows:
        for line in rows:
            run = json.loads(line) if line.strip() else {}
            if run.get("winner") != 2 or run.get("difficulty") not in LEVELS:
                continue
            for player in run.get("players") or []:
                final = player.get("final") or {}
                held = [one for one in final.get("items", []) if one.get("slot") in range(6) and one.get("item")]
                since = {}
                for number, state in sorted(player.get("rounds", {}).items(), key=lambda one: int(one[0])):
                    for one in state.get("items", []):
                        if one.get("slot") in range(6) and one.get("item"):
                            since.setdefault(one["item"], int(number))
                augments = {}
                for one in final.get("items", []):
                    for socket in one.get("sockets", []):
                        if socket.get("augment"):
                            augments.setdefault(cut(socket["augment"], AUGMENT), cut(one["item"], "item_"))
                found.append((
                    run["match_id"],
                    (LEVELS[run["difficulty"]], cut(player["hero"], "npc_dota_hero_")),
                    {cut(one["item"], "item_"): since.get(one["item"]) for one in held},
                    sorted({cut(one["relic"], SOUVENIR) for one in final.get("relics", []) if one.get("relic")}),
                    augments,
                ))
    return found


def odds(share):
    share = min(max(share, 0.002), 0.998)
    return math.log(share / (1 - share))


def differences(count, has, with_souvenir, both):
    """(hero, souvenir) -> {thing: its share among the winners with the souvenir}, only what is surely different."""
    common = collections.defaultdict(list)
    for (hero, thing), number in has.items():
        if number >= RARE * count[hero]:
            common[hero].append(thing)
    found = collections.defaultdict(dict)
    for (hero, souvenir), number in with_souvenir.items():
        others = count[hero] - number
        if number < RUNS or others < RUNS:
            continue
        for thing in common[hero]:
            here = both[hero, souvenir, thing]
            usual = has[hero, thing] / count[hero]
            rest = (has[hero, thing] - here) / others
            share = (here + SMOOTH * rest) / (number + SMOOTH)
            error = math.sqrt(usual * (1 - usual) * (1 / number + 1 / others))
            if error > 0 and abs(here / number - rest) >= Z * error and abs(share - rest) >= LEAST:
                found[hero, souvenir][thing] = share
    return found, common


def tally(rows, which):
    count, has, with_souvenir, both = Counter(), Counter(), Counter(), Counter()
    for row in rows:
        hero, souvenirs, things = row[1], row[3], row[which]
        count[hero] += 1
        for thing in things:
            has[hero, thing] += 1
        for souvenir in souvenirs:
            with_souvenir[hero, souvenir] += 1
            for thing in things:
                both[hero, souvenir, thing] += 1
    return count, has, with_souvenir, both


def check(rows, which, size, name):
    test = [row for row in rows if int(row[0]) // 7 % 5 == 0]
    count, has, with_souvenir, both = tally((row for row in rows if int(row[0]) // 7 % 5), which)
    found, common = differences(count, has, with_souvenir, both)
    usual = {hero: {one: odds(has[hero, one] / count[hero]) for one in common[hero]} for hero in count}
    runs, plain, changed = 0, 0, 0
    for row in test:
        hero, souvenirs, things = row[1], row[3], row[which]
        if not any((hero, one) in found for one in souvenirs):
            continue
        sums = dict(usual[hero])
        for souvenir in souvenirs:
            for thing, share in found.get((hero, souvenir), {}).items():
                sums[thing] += odds(share) - usual[hero][thing]
        best = lambda by: set(sorted(by, key=by.get)[-size:])
        runs += 1
        plain += len(best(usual[hero]) & things.keys())
        changed += len(best(sums) & things.keys())
    print(f"{name}: {runs} unseen winners, {plain / runs:.2f} of {size} right by the usual build, "
          f"{changed / runs:.2f} with their souvenirs")


def percent(share):
    return round(share * 100, 1)


def main():
    paths = sorted(glob.glob(os.path.join(sys.argv[1], "rows-*.jsonl.gz")))
    seen, rows = set(), []
    with Pool(WORKERS) as pool:
        for found in pool.imap(winners, paths, 4):
            # A match may be in two files.
            rows += [row for row in found if row[0] not in seen]
            seen.update(row[0] for row in found)
    print(f"{len(paths)} files, {len(seen)} won matches, {len(rows)} winners")
    check(rows, 2, 6, "Items")
    check(rows, 4, 8, "Augments")

    rounds, holders = collections.defaultdict(list), collections.defaultdict(Counter)
    own, owners = Counter(), Counter()
    for _, hero, items, souvenirs, augments in rows:
        for item, number in items.items():
            if number is not None:
                rounds[hero, item].append(number)
        for augment, item in augments.items():
            holders[hero, augment][item] += 1
            holders[augment][item] += 1
        for souvenir in souvenirs:
            owners[souvenir] += 1
            for augment in augments:
                if augment.startswith(f"relic_{souvenir}_"):
                    own[souvenir, augment] += 1

    hosts = lambda key: [item for item, _ in holders[key].most_common(3)]
    result = {"runs": len(seen), "low": {}, "high": {}, "own": {}}
    counted = {2: tally(rows, 2), 4: tally(rows, 4)}
    for which, name in ((2, "items"), (4, "augments")):
        count, has, with_souvenir, _ = counted[which]
        found, common = differences(*counted[which])
        for hero in sorted(count):
            level, key = hero
            told = {thing for (one, _), things in found.items() if one == hero for thing in things}
            into = result[level].setdefault(key, {"winners": count[hero], "souvenirs": {}})
            into[name] = {
                thing: [percent(has[hero, thing] / count[hero]),
                        round(statistics.median(rounds[hero, thing] or [0])) if which == 2 else hosts((hero, thing))]
                for thing in sorted(common[hero], key=lambda one: -has[hero, one])
                # Of the rest, only what the usual build may name.
                if thing in told or has[hero, thing] >= 0.1 * count[hero]
            }
        for (hero, souvenir), things in sorted(found.items()):
            level, key = hero
            one = result[level][key]["souvenirs"].setdefault(souvenir, {"winners": with_souvenir[hero, souvenir]})
            one[name] = {thing: percent(share) for thing, share in sorted(things.items(), key=lambda pair: -pair[1])}
    for (souvenir, augment), number in own.most_common():
        if number >= 20:
            result["own"].setdefault(souvenir, {})[augment] = [percent(number / owners[souvenir]), hosts(augment)]

    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dota-event-souvenirs.json")
    with open(path, "w", encoding="utf-8", newline="\n") as file:
        json.dump(result, file, separators=(",", ":"), sort_keys=False)
        file.write("\n")
    pairs = {level: sum(len(one["souvenirs"]) for one in result[level].values()) for level in ("low", "high")}
    print(f"{os.path.getsize(path) // 1024} KB; souvenirs that change something: {pairs}, "
          f"{len(result['own'])} have augments of their own")


if __name__ == "__main__":
    main()
