# Learnings

Written by Kaizen after every turn. Newest last.
Date | result | what it tried | what it learned | idea for later

- 2026-12-30 | shipped | Relief map: country borders show again in Satellite view | learned: The Carto styles (dark-matter/positron nolabels) now use source "protomaps", source-layer "boundaries", and filter kind_detail==2. Layer ids such as boundary_country_inner did not change. Anything that hard-codes Carto source or layer names breaks without an error. I checked the fix by running the same lookup in Node against the live style, not by clicking through a headless browser. /relief/ is s | idea: Speed up /relief/ on phones: add <link rel="preconnect"> for unpkg.com, basemaps.cartocdn.com, tiles.basemaps.cartocdn.com and s3.amazonaws.com (the DEM tiles). Also try pixelRatio: Math.min(devicePixelRatio, 2) in the map options, because a 3x phone renders 3D terrain at full density. A small check
