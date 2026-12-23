"""The web page for listening to the results."""

from html import escape
from itertools import groupby

STYLE = """
body { font: 16px/1.5 system-ui, sans-serif; max-width: 46rem; margin: 2rem auto; padding: 0 1rem; color: #1d1d1f; background: #fff; }
h2 { margin-top: 2.5rem; border-bottom: 1px solid #ccc; }
h3 { margin-bottom: .25rem; }
label { display: grid; grid-template-columns: 9rem 1fr; align-items: center; margin: .5rem 0; }
audio { width: 100%; }
.credit { color: #555; font-size: .875rem; }
@media (max-width: 32rem) { label { grid-template-columns: 1fr; } }
"""


def _words(name: str) -> str:
    return escape(name.replace("-", " "))


def _player(label: str, path: str) -> str:
    return f'<label>{label}<audio controls preload="none" src="{escape(path)}"></audio></label>'


def listening_page(results: list[dict]) -> str:
    """One pair of players for each version the model made. Audio paths are relative to the page."""
    sections = []
    made = [row for row in results if row["version"] != "drums"]
    for clip, rows in groupby(made, key=lambda row: row["clip"]):
        sections.append(f"<h2>{_words(clip)}</h2>")
        for row in rows:
            path = f"{clip}/{row['version']}"
            sections += [
                f"<h3>{_words(row['version'])}</h3>",
                _player("Together", f"{path}.flac"),
                _player("The model alone", f"{path}-alone.flac"),
            ]
    body = "\n".join(sections)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Jam partner listening test</title>
<style>{STYLE}</style>
</head>
<body>
<h1>Jam partner listening test</h1>
<p class="credit">Drums from the Groove MIDI Dataset, Google, CC BY 4.0. Accompaniment by Magenta RealTime 3, Google, CC BY 4.0.</p>
{body}
</body>
</html>
"""
