# Who can own land

One line per country: can a private foreigner own land there? Files: `data/<region>.json`, keyed by ISO3.

```json
{
  "PHL": {
    "own": "lease",
    "rule": "The constitution (Article XII) bars foreigners from owning land. Investors with an approved project can lease private land for up to 99 years.",
    "url": "https://www.wto.org/english/news_e/news_docs/G487_e.pdf",
    "proof": "by extending the maximum lease period of private lands to foreign investors",
    "source": "Philippine government report to the WTO, G/487, para 2.8 (Republic Act 12252)"
  }
}
```

The question is always the same: **a private person, foreign, not resident, not from a neighbouring bloc (EU, GCC, CARICOM...), no local spouse or ancestry, buying in their own name.**
- `own`
  - `yes`: can own land on the same terms as citizens, or with only small exceptions (border strips, military zones, farmland size, a formality that is never refused). Say the exception in `rule`.
  - `limits`: can own some land, but needs a permit that can be refused, reciprocity, a minimum value, a special zone, living there first, or cannot buy ordinary farmland AND ordinary plots freely.
  - `lease`: cannot own land, can hold a long lease or use right. The rule or the linked page must show that right. Includes countries where the state owns all land and grants it.
  - `no`: cannot own (or nobody can), and the source shows no general long lease right.
- `rule`: one or two plain sentences, at most 170 characters: the answer, then the main exception (EU citizens, farmland, flats, lease length). Only facts on the linked page.
- `url`: official page or law text: the country's own government, parliament, gazette, land registry or embassy first; then constituteproject.org (constitution text), the US Library of Congress (loc.gov), trade.gov or another government's or intergovernmental body's report. Never a law firm, estate agent, blog, news site or Wikipedia. Not a home page.
- `proof`: 3 to 14 words copied exactly from that page, in the page's language, that state the rule itself (not just the title).
- `source`: name of the law and article, or of the report and its year, at most 90 characters.
- `hosts`: optional on an entry, {"domain": "why it is official"} when the address does not look governmental.
- `seen`: optional date, only when the page refuses the script and a person read it in a browser.
- No usable official source: leave the country out. An empty country is grey on the map; a wrong one costs somebody money.

Check: `python3 land/check.py [ISO3 ...] [--offline]`. Without a list it writes `land/checked.json`.
