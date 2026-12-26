#!/usr/bin/env python3
"""Build /kitesurfing: every kite spot we know on the civ.fm globe, with region,
month and water filters, as plain HTML.

Two layers:
  KNOWN  about 110 well-known spots, written by hand for CIV FM: typical windy
         months, water type and level. Typical seasons, not forecasts.
  OSM    every place tagged sport=kitesurfing in OpenStreetMap (ODbL): spots,
         schools and clubs, with no season data. Refresh with:
         curl -X POST https://overpass-api.de/api/interpreter --data-urlencode \\
           'data=[out:json][timeout:150];nwr["sport"~"kitesurfing"];out center tags;' -o sport/kitesurfing/osm_raw.json
Usage: python3 sport/kitesurfing/build.py   →  sport/kitesurfing/index.html and data.json
"""
import datetime as dt, html, json, math, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SITE = "https://civ.fm"
esc = lambda s: html.escape(str(s if s is not None else ""), quote=True)
W = {c["cca3"]: c for c in json.load(open(os.path.join(ROOT, "vendor", "world-countries.json")))}

# name, area, ISO3, lat, lng, windy months "from-to", water (flat|waves|mixed), level (all|beginner|advanced), note
KNOWN = [
 ("Tarifa", "Andalusia", "ESP", 36.03, -5.63, "4-10", "mixed", "all", "Europe's wind capital: Levante and Poniente winds through the Strait of Gibraltar."),
 ("Fuerteventura (Sotavento)", "Canary Islands", "ESP", 28.13, -14.24, "4-9", "flat", "all", "Huge tidal lagoon at Sotavento; strongest in July and August."),
 ("El Médano", "Tenerife", "ESP", 28.04, -16.54, "4-9", "waves", "advanced", "Trade winds and chop; busy with windsurfers."),
 ("Lanzarote (Famara)", "Canary Islands", "ESP", 29.12, -13.56, "4-9", "waves", "advanced", "Wave spot under the Famara cliffs."),
 ("Sant Pere Pescador", "Costa Brava", "ESP", 42.18, 3.11, "4-9", "mixed", "all", "Long sandy bay with thermal afternoon wind."),
 ("Leucate (La Franqui)", "Occitanie", "FRA", 42.93, 3.03, "3-10", "flat", "all", "Tramontane wind 300 days a year; home of the Mondial du Vent."),
 ("Hyères (Almanarre)", "Provence", "FRA", 43.05, 6.13, "3-10", "flat", "all", "Mistral spot on a narrow sand spit."),
 ("Wissant", "Hauts-de-France", "FRA", 50.89, 1.66, "3-10", "waves", "advanced", "Channel coast between two capes; strong tides."),
 ("Guincho", "Cascais", "PRT", 38.73, -9.47, "5-9", "waves", "advanced", "Powerful Nortada wind and Atlantic swell."),
 ("Lagoa de Óbidos", "Leiria", "PRT", 39.42, -9.22, "5-9", "flat", "beginner", "Shallow lagoon, a classic learning spot."),
 ("Viana do Castelo (Cabedelo)", "Minho", "PRT", 41.68, -8.83, "5-9", "mixed", "all", "Reliable summer Nortada in northern Portugal."),
 ("Alvor", "Algarve", "PRT", 37.12, -8.60, "5-9", "flat", "beginner", "Lagoon behind the dunes in the Algarve."),
 ("Lo Stagnone", "Sicily", "ITA", 37.87, 12.46, "4-10", "flat", "beginner", "Waist-deep lagoon near Marsala; one of Europe's best places to learn."),
 ("Porto Pollo", "Sardinia", "ITA", 41.19, 9.32, "4-10", "flat", "all", "Venturi wind between Sardinia and Corsica."),
 ("Lake Garda (Malcesine)", "Veneto", "ITA", 45.77, 10.81, "4-9", "flat", "advanced", "Thermal Ora and Pelèr winds; launch by boat."),
 ("Gizzeria", "Calabria", "ITA", 38.94, 16.18, "5-9", "flat", "all", "Daily thermal wind; hosts world cup racing."),
 ("Lefkada (Milos beach)", "Ionian Islands", "GRC", 38.83, 20.71, "5-9", "flat", "all", "Afternoon thermal wind, butter-flat inside the spit."),
 ("Paros (Pounda)", "Cyclades", "GRC", 37.03, 25.10, "6-9", "flat", "all", "Meltemi wind in the channel to Antiparos."),
 ("Naxos (Mikri Vigla)", "Cyclades", "GRC", 37.02, 25.37, "6-9", "mixed", "all", "Strong, steady Meltemi."),
 ("Rhodes (Prasonisi)", "Dodecanese", "GRC", 35.89, 27.76, "5-9", "mixed", "all", "Sand bar with flat water on one side and waves on the other."),
 ("Kos (Marmari)", "Dodecanese", "GRC", 36.89, 27.14, "5-9", "mixed", "all", "Reliable summer Meltemi."),
 ("Akyaka (Gökova)", "Muğla", "TUR", 37.03, 28.33, "5-10", "flat", "beginner", "Shallow bay with clockwork afternoon thermal wind."),
 ("Alaçatı", "İzmir", "TUR", 38.26, 26.38, "5-10", "flat", "all", "Shallow bay on the Çeşme peninsula."),
 ("Gökçeada", "Çanakkale", "TUR", 40.12, 25.95, "5-10", "flat", "all", "Turkey's windiest island."),
 ("Sankt Peter-Ording", "Schleswig-Holstein", "DEU", 54.30, 8.60, "4-10", "mixed", "all", "Vast North Sea beach; hosts the Kitesurf World Cup."),
 ("Fehmarn", "Schleswig-Holstein", "DEU", 54.42, 11.19, "4-10", "flat", "all", "Many spots around one Baltic island; works in most wind directions."),
 ("Rügen (Wiek)", "Mecklenburg-Vorpommern", "DEU", 54.61, 13.28, "4-10", "flat", "beginner", "Shallow lagoons (Bodden) ideal for learning."),
 ("Brouwersdam", "Zeeland", "NLD", 51.76, 3.85, "3-10", "mixed", "all", "The Netherlands' best-known spot, on the North Sea dam."),
 ("Workum", "Friesland", "NLD", 52.97, 5.41, "3-10", "flat", "beginner", "Shallow IJsselmeer spot."),
 ("Scheveningen", "The Hague", "NLD", 52.10, 4.26, "3-10", "waves", "advanced", "City beach with North Sea waves."),
 ("Klitmøller (Cold Hawaii)", "Jutland", "DNK", 57.04, 8.49, "4-10", "waves", "advanced", "North Sea wave spot."),
 ("Rømø", "Jutland", "DNK", 55.14, 8.47, "4-10", "flat", "all", "Enormous drivable beach in the Wadden Sea."),
 ("Hel Peninsula (Chałupy)", "Pomerania", "POL", 54.76, 18.50, "5-9", "flat", "beginner", "35 km sand spit with a shallow bay."),
 ("Camber Sands", "East Sussex", "GBR", 50.93, 0.80, "4-10", "mixed", "all", "Wide tidal beach on the Channel."),
 ("Hayling Island", "Hampshire", "GBR", 50.78, -0.98, "4-10", "mixed", "all", "Where kitesurfing started in the UK."),
 ("Tiree", "Scotland", "GBR", 56.50, -6.88, "4-10", "waves", "advanced", "Hebridean island known as the Hawaii of the north."),
 ("Achill Island (Keel)", "Mayo", "IRL", 53.97, -10.08, "4-10", "mixed", "all", "Atlantic beach and a flat lake side by side."),
 ("Neusiedler See (Podersdorf)", "Burgenland", "AUT", 47.86, 16.83, "4-10", "flat", "beginner", "Shallow steppe lake near Vienna."),
 ("Lake Silvaplana", "Engadin", "CHE", 46.45, 9.79, "6-9", "flat", "advanced", "Alpine lake with the Maloja thermal wind."),
 ("Bol (Zlatni Rat)", "Brač", "HRV", 43.26, 16.63, "5-9", "mixed", "all", "Maestral thermal wind in the channel."),
 ("Neretva (Ušće)", "Dalmatia", "HRV", 43.02, 17.44, "5-9", "flat", "beginner", "River-mouth sandbanks with thermal wind."),
 ("Ulcinj (Velika Plaža)", "Montenegro coast", "MNE", 41.89, 19.30, "5-9", "flat", "beginner", "13 km sandy beach with afternoon thermal."),
 ("Zatoka", "Odesa region", "UKR", 46.07, 30.46, "5-9", "flat", "beginner", "Black Sea sand spit and estuary; check the security situation."),
 ("Dakhla", "Western Sahara", "MAR", 23.90, -15.80, "3-10", "flat", "all", "45 km lagoon in the desert, wind nearly every day."),
 ("Essaouira", "Marrakesh-Safi", "MAR", 31.50, -9.77, "4-9", "mixed", "all", "The windy city: strong Alizé trade wind."),
 ("El Gouna", "Red Sea", "EGY", 27.40, 33.68, "4-10", "flat", "beginner", "Shallow warm lagoons; year-round riding."),
 ("Soma Bay", "Red Sea", "EGY", 26.85, 33.99, "4-10", "flat", "all", "Reliable Red Sea wind and reef-protected water."),
 ("Dahab (Blue Lagoon)", "Sinai", "EGY", 28.55, 34.52, "4-10", "flat", "all", "Lagoon inside the reef."),
 ("Ras Sudr", "Sinai", "EGY", 29.59, 32.71, "4-10", "flat", "beginner", "Flat, shallow and windy, two hours from Cairo."),
 ("Djerba", "Medenine", "TUN", 33.78, 11.05, "4-10", "flat", "beginner", "Huge shallow lagoon."),
 ("Sal (Kite Beach)", "Cabo Verde", "CPV", 16.63, -22.90, "11-5", "waves", "advanced", "Winter trade winds; home of world-champion wave riders."),
 ("Boa Vista", "Cabo Verde", "CPV", 16.10, -22.92, "11-5", "mixed", "all", "Winter trades and empty beaches."),
 ("Zanzibar (Paje)", "Zanzibar", "TZA", -6.27, 39.54, "6-9", "flat", "beginner", "Tidal lagoon inside the reef. A second season runs December to February."),
 ("Diani Beach", "Kwale", "KEN", -4.30, 39.58, "12-3", "flat", "all", "Kaskazi wind December to March; Kusi June to September."),
 ("Watamu / Che Shale", "Kilifi", "KEN", -3.10, 40.14, "12-3", "flat", "all", "Quiet bay north of Malindi."),
 ("Cape Town (Bloubergstrand)", "Western Cape", "ZAF", -33.81, 18.47, "11-3", "waves", "advanced", "The Cape Doctor: strong south-easter and Table Mountain views."),
 ("Langebaan", "Western Cape", "ZAF", -33.09, 18.03, "11-3", "flat", "all", "Flat lagoon an hour from Cape Town."),
 ("Le Morne", "Mauritius", "MUS", -20.46, 57.31, "5-10", "mixed", "all", "Lagoon for learning and the One Eye wave for experts."),
 ("Rodrigues", "Rodrigues", "MUS", -19.75, 63.43, "5-10", "flat", "all", "Enormous lagoon, very few people."),
 ("Madagascar (Sakalava Bay)", "Diana", "MDG", -12.27, 49.39, "4-11", "flat", "all", "Varatraz wind blows 30 knots for months."),
 ("Cumbuco", "Ceará", "BRA", -3.62, -38.73, "7-1", "mixed", "all", "The start of Brazil's downwinder coast; lagoons nearby."),
 ("Jericoacoara / Preá", "Ceará", "BRA", -2.81, -40.42, "7-1", "mixed", "all", "Strong, steady trade wind every day in season."),
 ("Ilha do Guajiru", "Ceará", "BRA", -3.06, -39.57, "7-1", "flat", "all", "Tidal flat-water lagoon."),
 ("Barra Grande", "Piauí", "BRA", -2.90, -41.41, "7-1", "flat", "all", "Quiet village with flat water at low tide."),
 ("Atins", "Maranhão", "BRA", -2.57, -42.74, "7-1", "flat", "all", "River mouth beside the Lençóis dunes."),
 ("São Miguel do Gostoso", "Rio Grande do Norte", "BRA", -5.12, -35.63, "8-2", "mixed", "all", "Steady side-shore wind and waves."),
 ("Florianópolis (Lagoa da Conceição)", "Santa Catarina", "BRA", -27.60, -48.46, "9-3", "flat", "all", "Lagoon riding in southern Brazil."),
 ("Cabarete", "Puerto Plata", "DOM", 19.75, -70.41, "6-8", "mixed", "all", "Thermal trade wind every afternoon. Also good December to March."),
 ("Las Terrenas", "Samaná", "DOM", 19.32, -69.54, "12-3", "flat", "beginner", "Quieter alternative to Cabarete."),
 ("Aruba (Fisherman's Huts)", "Aruba", "ABW", 12.58, -70.05, "1-8", "flat", "beginner", "Shallow, warm and windy most of the year."),
 ("Bonaire (Atlantis)", "Bonaire", "BES", 12.03, -68.26, "1-8", "flat", "all", "Steady trades on the leeward coast."),
 ("Los Roques", "Federal Dependencies", "VEN", 11.86, -66.75, "1-6", "flat", "all", "Coral atoll with turquoise flats."),
 ("Isla de Coche", "Nueva Esparta", "VEN", 10.79, -63.99, "1-6", "flat", "all", "Mirror-flat water next to Margarita."),
 ("Lake Calima", "Valle del Cauca", "COL", 3.89, -76.49, "1-12", "flat", "all", "Mountain lake that is windy all year."),
 ("Cabo de la Vela", "La Guajira", "COL", 12.20, -72.17, "12-8", "flat", "all", "Desert bay with strong trade wind."),
 ("Paracas", "Ica", "PER", -13.83, -76.25, "1-12", "flat", "all", "Desert bay with daily thermal wind."),
 ("Máncora", "Piura", "PER", -4.10, -81.05, "4-11", "waves", "advanced", "Warm-water wave riding."),
 ("Pacasmayo", "La Libertad", "PER", -7.40, -79.57, "4-11", "waves", "advanced", "One of the longest left-hand waves in the world."),
 ("Matanzas", "O'Higgins", "CHL", -33.96, -71.87, "9-4", "waves", "advanced", "Cold water, strong wind, big waves."),
 ("Cuesta del Viento", "San Juan", "ARG", -30.18, -69.07, "10-4", "flat", "advanced", "Andean reservoir where it blows 30 knots every afternoon."),
 ("La Ventana", "Baja California Sur", "MEX", 24.05, -109.99, "11-3", "mixed", "all", "El Norte thermal wind all winter."),
 ("Los Barriles", "Baja California Sur", "MEX", 23.68, -109.70, "11-3", "mixed", "all", "Winter wind on the Sea of Cortez."),
 ("Isla Blanca", "Quintana Roo", "MEX", 21.40, -86.80, "11-5", "flat", "beginner", "Knee-deep lagoon north of Cancún."),
 ("El Cuyo", "Yucatán", "MEX", 21.52, -87.68, "2-6", "flat", "all", "Quiet fishing village with thermal wind."),
 ("Punta Chame", "Panamá Oeste", "PAN", 8.65, -79.70, "12-4", "flat", "all", "Dry-season trades close to Panama City."),
 ("Bahía Salinas", "Guanacaste", "CRI", 11.05, -85.70, "12-4", "mixed", "all", "Papagayo wind at 20 to 30 knots."),
 ("Lake Arenal", "Guanacaste", "CRI", 10.53, -84.93, "12-4", "flat", "advanced", "Gusty lake wind under the volcano."),
 ("Hood River", "Oregon", "USA", 45.72, -121.52, "6-9", "mixed", "advanced", "Columbia River Gorge: strong wind against the current."),
 ("Cape Hatteras", "North Carolina", "USA", 35.27, -75.54, "4-10", "flat", "all", "Miles of waist-deep sound; the US east-coast capital."),
 ("South Padre Island", "Texas", "USA", 26.13, -97.17, "3-11", "flat", "beginner", "Shallow Laguna Madre; windiest in spring."),
 ("Maui (Kite Beach)", "Hawaii", "USA", 20.90, -156.45, "5-9", "waves", "advanced", "Where the sport was born; summer trade winds."),
 ("San Francisco (Crissy Field)", "California", "USA", 37.81, -122.45, "4-9", "mixed", "advanced", "Riding under the Golden Gate; cold, strong currents."),
 ("Florida Keys (Islamorada)", "Florida", "USA", 24.92, -80.63, "11-4", "flat", "all", "Winter fronts over shallow flats."),
 ("Squamish", "British Columbia", "CAN", 49.69, -123.17, "5-9", "flat", "advanced", "Thermal wind funnelling down Howe Sound."),
 ("Îles de la Madeleine", "Québec", "CAN", 47.40, -61.85, "6-10", "flat", "all", "Lagoons on every side, so every wind direction works."),
 ("Antigua (Jabberwock)", "Antigua", "ATG", 17.16, -61.82, "12-7", "flat", "all", "Steady Caribbean trades."),
 ("Union Island (Kite Beach)", "Grenadines", "VCT", 12.59, -61.41, "12-6", "flat", "all", "Reef-protected flat water."),
 ("Turks and Caicos (Long Bay)", "Providenciales", "TCA", 21.77, -72.14, "11-7", "flat", "beginner", "Three miles of waist-deep water."),
 ("Mũi Né", "Bình Thuận", "VNM", 10.95, 108.29, "11-3", "waves", "all", "Asia's best-known spot: 20+ knots most winter days."),
 ("Phan Rang (Mỹ Hòa)", "Ninh Thuận", "VNM", 11.69, 109.18, "11-3", "flat", "all", "Reef lagoon with the strongest wind in Vietnam."),
 ("Boracay (Bulabog)", "Aklan", "PHL", 11.96, 121.93, "11-3", "flat", "all", "Amihan monsoon over a reef lagoon."),
 ("Kalpitiya", "North Western", "LKA", 8.23, 79.76, "5-9", "flat", "all", "Lagoons and sand spits. A second season runs December to February."),
 ("Mannar", "Northern", "LKA", 9.00, 79.85, "5-9", "flat", "all", "Remote flat-water sandbanks."),
 ("Hua Hin", "Prachuap Khiri Khan", "THA", 12.55, 99.96, "11-4", "mixed", "beginner", "Gentle thermal wind close to Bangkok."),
 ("Koh Phangan", "Surat Thani", "THA", 9.70, 99.98, "1-4", "flat", "beginner", "Shallow, light-wind learning spot."),
 ("Bali (Sanur)", "Bali", "IDN", -8.69, 115.27, "5-10", "mixed", "all", "Dry-season trades inside the reef."),
 ("Lombok (Kaliantan)", "West Nusa Tenggara", "IDN", -8.87, 116.53, "5-10", "flat", "all", "Quiet lagoon in the south-east."),
 ("Okinawa", "Okinawa", "JPN", 26.33, 127.80, "10-3", "flat", "all", "Winter monsoon over coral lagoons."),
 ("Hainan (Boao)", "Hainan", "CHN", 19.16, 110.59, "10-3", "mixed", "all", "North-east monsoon on China's tropical island."),
 ("Penghu", "Taiwan Strait", "TWN", 23.57, 119.58, "10-3", "flat", "advanced", "Very strong winter monsoon."),
 ("Masirah Island", "Ash Sharqiyah", "OMN", 20.47, 58.80, "5-9", "mixed", "all", "Summer Khareef wind at 25 knots and more."),
 ("Dubai (Kite Beach)", "Dubai", "ARE", 25.16, 55.20, "10-5", "flat", "beginner", "City beach with afternoon sea breeze."),
 ("Perth (Safety Bay)", "Western Australia", "AUS", -32.31, 115.72, "11-3", "flat", "all", "The Fremantle Doctor sea breeze every summer afternoon."),
 ("Lancelin", "Western Australia", "AUS", -31.02, 115.33, "11-3", "mixed", "all", "Start of the famous Lancelin Ocean Classic."),
 ("Melbourne (St Kilda)", "Victoria", "AUS", -37.87, 144.97, "11-3", "flat", "all", "City bay riding on summer sea breezes."),
 ("Cairns (Yorkeys Knob)", "Queensland", "AUS", -16.81, 145.72, "5-10", "flat", "all", "Winter trade winds; stinger season runs November to May."),
 ("Aitutaki", "Cook Islands", "COK", -18.86, -159.78, "5-10", "flat", "all", "Turquoise lagoon in the South Pacific trades."),
 ("New Caledonia (Nouméa)", "South Province", "NCL", -22.30, 166.44, "9-3", "flat", "all", "The world's largest lagoon and steady trades."),
 ("Fiji (Nananu-i-Ra)", "Ra", "FJI", -17.30, 178.22, "5-10", "flat", "all", "Trade winds between the main islands."),
 ("Nelson (Tahunanui)", "Nelson", "NZL", -41.28, 173.24, "11-3", "flat", "all", "Reliable summer sea breeze."),
]

def region(iso):
    c = W.get(iso, {}); reg, sub = c.get("region"), c.get("subregion") or ""
    if reg == "Europe": return "europe"
    if sub == "North America": return "na"
    if reg == "Americas": return "latam"
    if reg == "Africa" or sub == "Western Asia": return "mea"
    if reg == "Asia": return "asia"
    return "oceania"
REGIONS = [("europe", "Europe"), ("na", "US & Canada"), ("latam", "Latin America & Caribbean"), ("asia", "Asia"), ("oceania", "Oceania"), ("mea", "Africa & Middle East")]
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
WATER = {"flat": ("#2aa5b8", "Flat water"), "waves": ("#2f6fdf", "Waves"), "mixed": ("#7a5cd6", "Flat and waves")}
slug = lambda s: re.sub(r"[^a-z0-9]+", "-", s.lower().replace("ũ", "u").replace("é", "e")).strip("-")

def months(rng):  # "11-3" → [11, 12, 1, 2, 3]
    a, b = map(int, rng.split("-"))
    return list(range(a, b + 1)) if a <= b else list(range(a, 13)) + list(range(1, b + 1))
assert months("11-3") == [11, 12, 1, 2, 3] and months("4-10") == [4, 5, 6, 7, 8, 9, 10] and len(months("1-12")) == 12

spots = []
for name, area, iso, lat, lng, rng, water, level, note in KNOWN:
    assert iso in W, iso
    assert -90 <= lat <= 90 and -180 <= lng <= 180 and water in WATER
    m = months(rng)
    spots.append({"slug": slug(name), "name": name, "area": area, "country": W[iso]["name"]["common"], "iso3": iso, "flag": W[iso].get("flag", ""),
                  "lat": lat, "lng": lng, "months": m, "season": f"{MON[m[0] - 1]}–{MON[m[-1] - 1]}" if len(m) < 12 else "All year",
                  "water": water, "level": level, "note": note, "region": region(iso), "color": WATER[water][0]})
assert len({s["slug"] for s in spots}) == len(spots), "duplicate spot"

def km(a, b):
    p = math.pi / 180
    h = math.sin((b[0] - a[0]) * p / 2) ** 2 + math.cos(a[0] * p) * math.cos(b[0] * p) * math.sin((b[1] - a[1]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))

# OpenStreetMap layer: keep places to ride or learn, drop gear shops and anything next to a known spot
osm = []
for e in json.load(open(os.path.join(HERE, "osm_raw.json")))["elements"]:
    t = e.get("tags", {})
    lat, lng = e.get("lat") or (e.get("center") or {}).get("lat"), e.get("lon") or (e.get("center") or {}).get("lon")
    if lat is None or t.get("shop") or t.get("leisure") == "fitness_centre": continue
    if any(km((lat, lng), (s["lat"], s["lng"])) < 4 for s in spots): continue
    kind = "school" if t.get("amenity") == "surf_school" or "school" in (t.get("name", "").lower()) or t.get("leisure") == "sports_centre" else "club" if t.get("club") else "spot"
    osm.append([round(lng, 4), round(lat, 4), (t.get("name") or t.get("name:en") or "")[:60], kind])

today = dt.date.today()
now = today.month
in_season = [s for s in spots if now in s["months"]]
cards = "".join(
    f'<article class="card" id="s-{s["slug"]}" data-s="{s["slug"]}" data-r="{s["region"]}" data-m=",{",".join(map(str, s["months"]))}," data-w="{s["water"]}" style="--c:{s["color"]}">'
    f'<h3>{esc(s["name"])}</h3><div class="d">{s["season"]}</div><div class="w">{esc(s["area"])}, {esc(s["country"])} {s["flag"]}</div>'
    f'<div class="g">{WATER[s["water"]][1]} · {"all levels" if s["level"] == "all" else s["level"]}</div><p>{esc(s["note"])}</p>'
    f'<div class="g"><a href="/passport/#{s["iso3"]}">Visa</a> · <a href="/plan/#{s["iso3"]}">Safety</a> · <a href="/?ch=earth&c={s["iso3"]}">Wind now</a></div></article>'
    for s in sorted(spots, key=lambda s: (now not in s["months"], s["country"], s["name"])))
title = f"Kitesurfing spots around the world: map and season by month"
desc = f"{len(spots)} well-known kitesurfing spots with their windy months, water type and level, plus {len(osm)} more kite locations from OpenStreetMap, on one globe. Filter by region, month and water."
ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList", "name": title, "numberOfItems": len(spots),
                 "itemListElement": [{"@type": "ListItem", "position": i + 1, "item": {"@type": "TouristAttraction", "name": f"{s['name']} kitesurfing spot", "description": f"{s['note']} Windy season: {s['season']}.",
                   "geo": {"@type": "GeoCoordinates", "latitude": s["lat"], "longitude": s["lng"]}, "address": {"@type": "PostalAddress", "addressRegion": s["area"], "addressCountry": W[s["iso3"]]["cca2"]}}} for i, s in enumerate(spots)]}, ensure_ascii=False)

page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{SITE}/sport/kitesurfing/">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{SITE}/sport/kitesurfing/">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🪁</text></svg>">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="/sun.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<script type="application/ld+json">{ld}</script>
<style>
:root {{ --bg:#fff; --surface:#f7f7f8; --ink:#0d0d0d; --body:#353740; --muted:#6e6e80; --faint:#acacbe; --rule:#ececf1; --sans:"Inter",-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",sans-serif; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font-family:var(--sans); font-size:16px; line-height:1.55; -webkit-font-smoothing:antialiased; }}
a {{ color:inherit; }}
.bar {{ display:flex; justify-content:space-between; align-items:center; max-width:1100px; margin:0 auto; padding:20px 16px; }}
.bar a {{ text-decoration:none; }} .bar b {{ font-weight:600; }} .bar nav {{ display:flex; gap:22px; font-size:14px; color:var(--muted); }}
main {{ max-width:1100px; margin:0 auto; padding:8px 16px 80px; }}
h1 {{ font-size:clamp(30px,5.4vw,48px); line-height:1.08; letter-spacing:-.03em; font-weight:600; margin:14px 0 10px; }}
h2 {{ font-size:25px; letter-spacing:-.02em; font-weight:600; margin:44px 0 6px; }}
.lede {{ font-size:18px; color:var(--body); max-width:760px; margin:0 0 20px; }}
.sub {{ color:var(--muted); margin:0 0 14px; max-width:760px; }}
.stage {{ position:relative; }}
#map {{ height:600px; border-radius:14px; overflow:hidden; border:1px solid var(--rule); background:#e9ecef; }}
.now {{ position:absolute; left:12px; right:12px; bottom:12px; background:rgba(255,255,255,.92); backdrop-filter:blur(12px); border:1px solid var(--rule); border-radius:14px; padding:10px 14px; box-shadow:0 6px 24px rgba(0,0,0,.08); font-size:15px; }}
.now b {{ display:block; }} .now span {{ color:var(--muted); font-size:13px; }}
.filters {{ display:flex; gap:6px; flex-wrap:wrap; margin:0 0 10px; }}
.filters button {{ font:500 13px var(--sans); border:1px solid var(--rule); background:#fff; border-radius:999px; padding:6px 13px; cursor:pointer; }}
.filters button small {{ color:var(--faint); }} .filters button.on {{ background:var(--ink); color:#fff; border-color:var(--ink); }} .filters button.on small {{ color:#ccc; }}
.filters i {{ display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; }}
.cards {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:12px; }}
.card {{ border:1px solid var(--rule); border-radius:14px; padding:14px 16px; background:#fff; cursor:pointer; border-left:4px solid var(--c); }}
.card[hidden] {{ display:none; }} .card:hover, .card.on {{ border-color:var(--ink); border-left-color:var(--c); box-shadow:0 2px 14px rgba(0,0,0,.06); }}
.card h3 {{ margin:0 0 2px; font-size:17px; }} .card .d {{ font-weight:600; font-size:14px; }} .card .w {{ color:var(--muted); font-size:14px; }}
.card .g {{ color:var(--muted); font-size:12.5px; margin-top:4px; }} .card p {{ margin:6px 0 0; font-size:14px; color:var(--body); }}
.faq h3 {{ margin:18px 0 0; font-size:17px; }} .faq p {{ margin:4px 0 0; color:var(--body); max-width:760px; }}
footer {{ max-width:1100px; margin:0 auto; padding:24px 16px 48px; color:var(--muted); font-size:13px; border-top:1px solid var(--rule); line-height:1.6; }}
@media (max-width:720px) {{ #map {{ height:460px; }} }}
</style>
</head>
<body>
<header class="bar"><a href="/"><b>CIV FM</b></a><nav><a href="/sport/">Sport</a><a href="/sport/kitesurfing/">Kitesurfing</a><a href="/music/festivals/">Festivals</a><a href="/globe/">Globe</a></nav></header>
<main>
<h1>Kitesurfing spots around the world</h1>
<p class="lede">{len(spots)} well-known spots with the months the wind blows, the kind of water and who they suit, plus {len(osm)} more kite beaches, schools and clubs mapped in OpenStreetMap. {len(in_season)} of the known spots are in season this month.</p>
<div class="filters" id="fRegion"><button class="on" data-r="">Everywhere</button>{''.join(f'<button data-r="{k}">{n} <small>{sum(s["region"] == k for s in spots)}</small></button>' for k, n in REGIONS)}</div>
<div class="filters" id="fMonth"><button class="on" data-m="0">Any month</button>{''.join(f'<button data-m="{i + 1}">{m}{" · now" if i + 1 == now else ""}</button>' for i, m in enumerate(MON))}</div>
<div class="filters" id="fWater"><button class="on" data-w="">Any water</button>{''.join(f'<button data-w="{k}"><i style="background:{c}"></i>{n}</button>' for k, (c, n) in WATER.items())}<button data-osm="1" class="on" id="fOsm"><i style="background:#9a9aa5"></i>OpenStreetMap places</button></div>
<div class="stage"><div id="map"></div><div class="now"><b id="nName">Tap a spot on the globe or a card</b><span id="nInfo">Coloured dots are known spots with a season; small grey dots come from OpenStreetMap.</span></div></div>
<h2>Known spots</h2>
<p class="sub" id="count"></p>
<div class="cards">{cards}</div>
<h2>Questions</h2>
<div class="faq">
<h3>Where can you kitesurf in {today.strftime('%B')}?</h3><p>In season this month: {esc(', '.join(f"{s['name']} ({s['country']})" for s in in_season[:14]))}{' and more' if len(in_season) > 14 else ''}.</p>
<h3>Where is the best place to learn kitesurfing?</h3><p>Shallow flat-water lagoons with steady wind: {esc(', '.join(f"{s['name']} ({s['country']})" for s in spots if s['level'] == 'beginner')[:520])}.</p>
<h3>Where is it windy all year?</h3><p>{esc(', '.join(f"{s['name']} ({s['country']})" for s in spots if len(s['months']) >= 10))} have ten or more windy months.</p>
<h3>How reliable are the seasons?</h3><p>They are the typical windy months for each spot, written for CIV FM from general knowledge of the sport, not forecasts or measurements. Wind varies year to year: check a forecast and local schools before you travel.</p>
</div>
</main>
<footer>Known spots and seasons: compiled by CIV FM, typical conditions only. Other places: © OpenStreetMap contributors (ODbL), everything tagged sport=kitesurfing. Kitesurfing is dangerous: respect local rules, launch zones and your own level. Built {today.isoformat()}. <a href="/music/festivals/">Music festivals</a> · <a href="/">CIV FM globe</a></footer>
<script>
const map = new maplibregl.Map({{ container: "map", style: "https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json", center: [10, 25], zoom: 1.5, attributionControl: false, cooperativeGestures: true }});
map.on("style.load", () => map.setProjection({{ type: "globe" }}));
map.addControl(new maplibregl.AttributionControl({{ compact: true }}), "top-right");
let ALL = [];
const F = {{ r: "", m: "0", w: "", osm: true }};
const ok = (s) => (!F.r || s.region === F.r) && (F.m === "0" || s.months.includes(+F.m)) && (!F.w || s.water === F.w);
map.on("load", async () => {{
  const D = await fetch("data.json").then((r) => r.json()); ALL = D.spots;
  addSunShade(map, 0.16);
  map.addSource("osm", {{ type: "geojson", data: {{ type: "FeatureCollection", features: D.osm.map(([x, y, n, k]) => ({{ type: "Feature", geometry: {{ type: "Point", coordinates: [x, y] }}, properties: {{ n, k }} }})) }} }});
  map.addLayer({{ id: "osm", type: "circle", source: "osm", paint: {{ "circle-radius": 3.5, "circle-color": "#9a9aa5", "circle-opacity": .8, "circle-stroke-color": "#fff", "circle-stroke-width": 1 }} }});
  map.addSource("s", {{ type: "geojson", data: {{ type: "FeatureCollection", features: ALL.map((s) => ({{ type: "Feature", geometry: {{ type: "Point", coordinates: [s.lng, s.lat] }}, properties: {{ slug: s.slug, color: s.color }} }})) }} }});
  map.addLayer({{ id: "s", type: "circle", source: "s", paint: {{ "circle-radius": 7, "circle-color": ["get", "color"], "circle-opacity": .9, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 }} }});
  for (const id of ["s", "osm"]) {{ map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer")); map.on("mouseleave", id, () => (map.getCanvas().style.cursor = "")); }}
  map.on("click", "s", (e) => select(e.features[0].properties.slug, "map"));
  map.on("click", "osm", (e) => {{ const p = e.features[0].properties; say(p.n || "Unnamed kite place", `OpenStreetMap · ${{p.k}} · no season data`); }});
  apply();
}});
const say = (a, b) => {{ document.getElementById("nName").textContent = a; document.getElementById("nInfo").textContent = b; }};
function select(slug, from) {{
  const s = ALL.find((x) => x.slug === slug); if (!s) return;
  document.querySelectorAll(".card.on").forEach((e) => e.classList.remove("on"));
  document.getElementById("s-" + slug)?.classList.add("on");
  say(`${{s.name}}, ${{s.country}}`, `${{s.season}} · ${{s.water}} water · ${{s.level === "all" ? "all levels" : s.level}} · ${{s.note}}`);
  map.setPaintProperty("s", "circle-radius", ["case", ["==", ["get", "slug"], slug], 12, 7]);
  if (from !== "map") {{ map.easeTo({{ center: [s.lng, s.lat], zoom: Math.max(map.getZoom(), 3), duration: 700, padding: {{ bottom: 110 }} }}); document.getElementById("map").scrollIntoView({{ behavior: "smooth", block: "center" }}); }}
}}
// filters narrow the globe and the cards together
function apply() {{
  const vis = ALL.filter(ok), set = new Set(vis.map((s) => s.slug));
  document.querySelectorAll(".card").forEach((c) => (c.hidden = !set.has(c.dataset.s)));
  if (!map.getLayer("s")) return;
  map.setFilter("s", ["in", ["get", "slug"], ["literal", [...set]]]);
  map.setLayoutProperty("osm", "visibility", F.osm ? "visible" : "none");
  document.getElementById("count").textContent = `${{vis.length}} spot${{vis.length === 1 ? "" : "s"}} shown${{F.m !== "0" ? ", in season that month" : ""}}`;
  if (F.r && vis.length) {{ const b = new maplibregl.LngLatBounds(); vis.forEach((s) => b.extend([s.lng, s.lat])); map.fitBounds(b, {{ padding: {{ top: 60, left: 60, right: 60, bottom: 130 }}, maxZoom: 4.5, duration: 800 }}); }}
  else if (!F.r) map.easeTo({{ center: [10, 25], zoom: 1.5, duration: 800 }});
}}
const bind = (sel, key, attr) => document.querySelectorAll(sel + " button:not(#fOsm)").forEach((b) => (b.onclick = () => {{
  document.querySelectorAll(sel + " button:not(#fOsm)").forEach((x) => x.classList.toggle("on", x === b)); F[key] = b.dataset[attr]; apply();
}}));
bind("#fRegion", "r", "r"); bind("#fMonth", "m", "m"); bind("#fWater", "w", "w");
document.getElementById("fOsm").onclick = (e) => {{ F.osm = !F.osm; e.currentTarget.classList.toggle("on", F.osm); apply(); }};
document.querySelectorAll(".card").forEach((c) => (c.onclick = (e) => {{ if (e.target.tagName !== "A") select(c.dataset.s, "card"); }}));
</script>
<script src="https://booga-sdk.boogaav.workers.dev/v1.js" data-app="civfm" defer></script>
<script src="/track.js" defer></script>
<script src="/contact.js" defer></script>
</body></html>
"""
open(os.path.join(HERE, "index.html"), "w").write(page)
json.dump({"category": "sport", "subcategory": "kitesurfing", "spots": spots, "osm": osm}, open(os.path.join(HERE, "data.json"), "w"), ensure_ascii=False, separators=(",", ":"))
print(f"kitesurfing: {len(spots)} known spots ({len(in_season)} in season now), {len(osm)} OpenStreetMap places")

# Old addresses keep working: a page that points browsers and search engines at the new one.
def moved(old_dir, new_url):
    os.makedirs(old_dir, exist_ok=True)
    open(os.path.join(old_dir, "index.html"), "w").write(f'<!doctype html><html lang="en"><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="{new_url}"><meta http-equiv="refresh" content="0;url={new_url}"><p><a href="{new_url}">This page moved to {new_url}</a></p></html>\n')
moved(os.path.join(ROOT, "kitesurfing"), SITE + "/sport/kitesurfing/")
