# Immigration routes

One file per country: `data/<ISO3>.json`. Every route links to the government page that proves it.

```json
{
  "iso": "DEU",
  "authority": { "name": "Federal Office for Migration and Refugees", "url": "https://www.bamf.de/..." },
  "hosts": { "make-it-in-germany.com": "Federal Government portal, named as such in its imprint" },
  "routes": [
    {
      "type": "work",
      "name": "EU Blue Card",
      "who": "Graduates with a job offer that meets the salary minimum",
      "needs": ["A recognised degree", "A job offer of at least 6 months"],
      "stay": "Up to 4 years, renewable",
      "leads": "yes",
      "url": "https://www.make-it-in-germany.com/en/visa-residence/types/eu-blue-card",
      "proof": "EU Blue Card",
      "status": "open"
    }
  ]
}
```

Rules
- `type`: free, work, talent, jobseeker, remote, study, youth, business, invest, family, ancestry, retire, protection, permanent, citizenship.
- `name`: the English name. `local`: the official name on the page, when it is in another language.
- `who` (max 110 characters) and `needs` (1 to 4 items, max 90 each): plain words, only facts stated on the linked page.
- `stay`: length of the first permit, or `null` if the page does not say.
- `leads`: can this route lead to permanent residence? `yes`, `no`, or `null` if the page does not say.
- `status`: `open`, `paused` or `closed`. A paused route stays in the list; a closed one is only kept if many people still look for it.
- `url`: the government page about that route, never a law firm, agency, blog or Wikipedia. Not the home page.
- `proof`: 2 to 12 words copied exactly from that page, in the page's own language, that show the page is about this route.
- `hosts`: official sites whose address does not look governmental, with the reason we trust them.
- `seen`: optional date. Set it only when the page refuses the script and you opened it in a normal browser and compared every field.
- Money amounts and quotas change every year: leave them out unless the page states them, and then add the year.

Check: `python3 immigration/check.py` (all) or `python3 immigration/check.py DEU FRA`. It writes the result into `immigration/checked.json`:
`ok` the page opened and has the phrase, `blocked` the site refuses automatic visits, `missing` the phrase is not in the page source, `dead` the page does not exist (the site hides the route).
A site that is busy keeps its last good check for 60 days, with the date of that check.
