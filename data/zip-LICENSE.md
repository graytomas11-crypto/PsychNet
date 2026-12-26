# Postal data attribution

The files `zip-states.json` and `zip-places.json` adapt the [GeoNames United States postal data](https://download.geonames.org/export/zip/US.zip) from [GeoNames](https://www.geonames.org/) under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). See the [publisher’s notes](https://download.geonames.org/export/zip/readme.txt).

PsychNet filtered the data to US states and DC and reorganized it into prefix indexes. The data represents approximate locations and can have omissions or errors. Postal areas can span legislative districts. Confirm the office independently using your full address.

Rebuild both indexes from the project root using `python3 lib/civic/import-zips.py`. An optional first argument selects a local copy of the GeoNames US ZIP archive.
