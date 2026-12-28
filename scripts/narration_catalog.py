"""Text coverage shared by the Kokoro generator and APK verifier."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "src" / "data"


def load(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


def legacy_texts():
    return dict.fromkeys(
        [item["text"] for name in ("sentences", "conversation", "prompts") for item in load(name)]
        + [text for lesson in load("connected") for text, _ in lesson["lines"]]
        + ["A little practice makes speaking feel easier."]
    )


def journey_texts():
    return [
        sentence["text"]
        for chapter in load("journey")["chapters"]
        for level in chapter["levels"]
        for sentence in level["sentences"]
    ]


def daily_texts():
    return [text for group in load("daily").values() for text in group]
