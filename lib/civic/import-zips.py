"""Rebuild the bundled indexes using Python 3 (no API key or packages).

Source: GeoNames https://www.geonames.org/ under CC BY 4.0
https://creativecommons.org/licenses/by/4.0/
Only the 50 states + DC are retained. ZIP locations are approximate.
"""
import io
import json
from pathlib import Path
import sys
import urllib.request
from zipfile import ZipFile

SOURCE = "https://download.geonames.org/export/zip/US.zip"
DATA = Path(__file__).resolve().parents[2] / "data"
if len(sys.argv) > 1:
    archive = Path(sys.argv[1]).read_bytes()
else:
    with urllib.request.urlopen(SOURCE, timeout=30) as response:
        archive = response.read()
with ZipFile(io.BytesIO(archive)) as zips:
    lines = zips.read("US.txt").decode().splitlines()

states = {}
places = {}
for line in lines:
    country, zipcode, city, _, state, *_, lat, lng, accuracy = line.split("\t")
    if country != "US" or not state or state in {"MH", "AA", "AE", "AP", "PR", "AS", "GU", "VI", "MP", "FM", "PW"}:
        continue
    assert len(zipcode) == 5 and zipcode.isnumeric() and len(state) == 2
    prefix, suffix = zipcode[:3], zipcode[3:]
    states.setdefault(prefix, ["--"] * 100)[int(suffix)] = state
    places.setdefault(prefix, []).append([suffix, city, float(lat), float(lng)])

assert len({s for block in states.values() for s in block if s != "--"}) == 51
assert sum(map(len, places.values())) > 39000
for name, data in [
    ("zip-states", {k: "".join(v) for k, v in states.items()}),
    ("zip-places", {k: sorted(v) for k, v in places.items()}),
]:
    rows = (f'  "{k}": ' + json.dumps(value, separators=(",", ":")) for k, value in sorted(data.items()))
    (DATA / f"{name}.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")
