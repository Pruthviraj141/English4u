"""Join official English CC0 and detailed exports for a manually curated ID list.

Usage: python scripts/prepare_corpus.py CC0.tsv.bz2 detailed.tsv.bz2 selected.tsv
The selection TSV has sentence ID, topic, difficulty and communication intent.
The JSON is printed to stdout. Review every selection before committing it.
"""
import bz2
import csv
import json
import re
import sys


def rows(path):
    opener = bz2.open if path.endswith(".bz2") else open
    with opener(path, "rt", encoding="utf-8", newline="") as source:
        yield from csv.reader(source, delimiter="\t", quoting=csv.QUOTE_NONE)


def main():
    cc0_path, detailed_path, selection_path = sys.argv[1:]
    selection = list(rows(selection_path))
    wanted = {item[0] for item in selection}
    cc0 = {r[0]: r[2] for r in rows(cc0_path) if r[0] in wanted and r[1] == "eng"}
    owners = {r[0]: r for r in rows(detailed_path) if r[0] in wanted and r[1] == "eng"}
    result = []
    for sid, topic, difficulty, intent in selection:
        text = cc0[sid]
        verified = owners[sid]
        if verified[2] != text or verified[3] in {"", "\\N"}:
            raise ValueError(f"Could not verify text and contributor for {sid}")
        count = len(re.findall(r"[^\W_]+(?:['’.][^\W_]+)*", text))
        if not 4 <= count <= 28:
            raise ValueError(f"Unexpected length for {sid}")
        result.append(dict(id=f"tatoeba-{sid}", text=text, topic=topic,
                           difficulty=difficulty, length="short" if count <= 8 else "medium" if count <= 15 else "long",
                           wordCount=count, tags=[intent], source="corpus", sourceId=sid,
                           sourceUrl=f"https://tatoeba.org/en/sentences/show/{sid}",
                           license="CC0 1.0", contributor=verified[3]))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
