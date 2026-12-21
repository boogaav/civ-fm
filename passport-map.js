/* PassportMap — dependency-free globe component (vanilla twin of @booga/passport-map).
 *
 *   new PassportMap(container, {
 *     passport: "UKR",
 *     modes: ["visa", "tax"],
 *     showHeader: true,
 *     dataBaseUrl: "https://passport.booga.me/data/",   // optional override
 *     onSelectCountry: (iso3, requirement) => {},
 *   })
 *
 * Requires maplibre-gl to be loaded on the page.
 */
(function () {
  // Country shapes and the visa matrix are served from this site's own
  // vendor/ folder (see vendor/README.md), resolved next to this script so
  // the component works from any page depth. They used to load from
  // raw.githubusercontent.com, which some ISPs and countries block outright —
  // the page then died with "Failed to fetch".
  const HERE = new URL(".", document.currentScript.src).href;
  const DEFAULT_DATA = HERE + "vendor/";
  const SHAPES_URL = HERE + "vendor/countries.geo.json";
  const TAX_URL = "https://api.worldbank.org/v2/country/all/indicator/GC.TAX.TOTL.GD.ZS?format=json&per_page=500&mrnev=1";

  // tables and colours live in passport-data.js, shared with the globe
  const { CATS, OPEN_CATS, NATURALIZATION, IMM_APPROACH, IMMIGRATION, CIT_BUCKETS, citBucket, classify } = window.PASSPORT_DATA;
  const MODE_LABEL = { visa: "Visa", tax: "Tax", citizenship: "Citizenship", immigration: "Immigration" };
  const TAX_RAMP = [[5, "#30d158"], [12, "#ffd60a"], [20, "#ff9f0a"], [30, "#ff453a"]];
  // two passports travelling together: who can enter without a pre-arranged visa
  const PAIR = {
    both: ["#30d158", "Both of you, no visa"],
    you: ["#ff9f0a", "Only you"],
    partner: ["#bf5af2", "Only your partner"],
    neither: ["#ff453a", "Both need a visa"],
  };

  async function getJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  }

  class PassportMap {
    constructor(container, opts = {}) {
      this.el = typeof container === "string" ? document.querySelector(container) : container;
      this.passport = opts.passport || "UKR";
      this.partner = opts.partner || "";
      this.modes = opts.modes || ["visa"];
      this.mode = this.modes[0];
      this.showHeader = opts.showHeader !== false;
      this.dataBaseUrl = opts.dataBaseUrl || DEFAULT_DATA;
      this.onSelectCountry = opts.onSelectCountry || null;
      this.onReady = opts.onReady || null;
      this._init().catch((e) => this._status(`Data unreachable — ${e.message}`));
    }

    /* ---------- boot ---------- */

    async _init() {
      this.el.classList.add("pm");
      this.el.innerHTML = `
        ${this.showHeader ? `<div class="pm-header"><span class="pm-title">Passport</span><span class="pm-sub">where a passport can take you</span></div>` : ""}
        <div class="pm-controls">
          <select class="pm-passport" aria-label="Passport"></select>
          <select class="pm-passport pm-partner" aria-label="Partner's passport"></select>
          ${this.modes.length > 1 ? `<div class="pm-modes">${this.modes.map((m) => `<button data-mode="${m}">${MODE_LABEL[m] || m}</button>`).join("")}</div>` : ""}
        </div>
        <div class="pm-map"></div>
        <div class="pm-panel">
          <div class="pm-status">Loading world…</div>
          <div class="pm-detail"></div>
          <div class="pm-summary"></div>
          <div class="pm-legend"></div>
        </div>`;

      // data first (shapes drive both the map and the picker)
      const [shapes, csv] = await Promise.all([
        getJSON(SHAPES_URL),
        fetch(this.dataBaseUrl + "passport-index-tidy-iso3.csv").then((r) => {
          if (!r.ok) throw new Error(`visa data ${r.status}`);
          return r.text();
        }),
      ]);
      this.shapes = shapes;
      this.names = {};
      for (const f of shapes.features) this.names[f.id] = f.properties.name;

      this.visa = {}; // passport → {dest: requirement}
      for (const line of csv.split("\n").slice(1)) {
        const [p, d, req] = line.trim().split(",");
        if (!p || !d) continue;
        (this.visa[p] ??= {})[d] = req;
      }

      this._buildPicker();
      this._bindModes();
      await this._buildMap();
      this.render();
      if (this.onReady) this.onReady(this);
    }

    _buildPicker() {
      const sel = this.el.querySelector(".pm-passport"), par = this.el.querySelector(".pm-partner");
      const isos = Object.keys(this.visa).filter((c) => this.names[c]).sort((a, b) => this.names[a].localeCompare(this.names[b]));
      const opts = (cur) => isos.map((c) => `<option value="${c}"${c === cur ? " selected" : ""}>${this.names[c]}</option>`).join("");
      sel.innerHTML = opts(this.passport);
      par.innerHTML = `<option value="">+ Partner's passport</option>` + opts(this.partner);
      sel.addEventListener("change", () => { this.passport = sel.value; this.render(); });
      par.addEventListener("change", () => {
        this.partner = par.value;
        if (this.partner) this.mode = "visa"; // the pair view is a visa view
        this.render();
      });
    }

    _bindModes() {
      this.el.querySelectorAll(".pm-modes button").forEach((b) =>
        b.addEventListener("click", () => {
          this.mode = b.dataset.mode;
          this.render();
        })
      );
    }

    async _buildMap() {
      const map = new maplibregl.Map({
        container: this.el.querySelector(".pm-map"),
        style: "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json",
        center: [20, 30],
        zoom: 1.4,
        attributionControl: { compact: true },
      });
      this.map = map;
      await new Promise((res) => map.on("style.load", res));
      map.setProjection({ type: "globe" });
      new ResizeObserver(() => map.resize()).observe(this.el.querySelector(".pm-map"));

      map.addSource("pm", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "pm",
        type: "fill",
        source: "pm",
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.72 },
      });
      map.addLayer({
        id: "pm-line",
        type: "line",
        source: "pm",
        paint: { "line-color": "#0b0b0d", "line-width": 0.5, "line-opacity": 0.6 },
      });

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      map.on("mousemove", "pm", (e) => {
        const p = e.features[0].properties;
        map.getCanvas().style.cursor = "pointer";
        popup.setLngLat(e.lngLat).setHTML(`<b>${p.name}</b><br>${p.detail}`).addTo(map);
      });
      map.on("mouseleave", "pm", () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
      if (typeof addSunShade === "function") addSunShade(map, 0.3);
      map.on("click", "pm", (e) => {
        const p = e.features[0].properties;
        // touch has no hover, and on phones the popup would open under the
        // controls — so a tap pins the country's detail into the card
        this.el.querySelector(".pm-detail").innerHTML = `<b>${p.name}</b><br>${p.detail}`;
        if (this.onSelectCountry) this.onSelectCountry(p.iso3, p.req);
      });
    }

    _status(msg) {
      const s = this.el.querySelector(".pm-status");
      if (s) s.textContent = msg;
    }

    /* ---------- rendering ---------- */

    async render() {
      this._status("");
      this.el.querySelector(".pm-detail").innerHTML = "";
      this.el.querySelectorAll(".pm-modes button").forEach((b) =>
        b.classList.toggle("active", b.dataset.mode === this.mode)
      );
      if (this.mode === "tax") return this._renderTax();
      if (this.mode === "citizenship") return this._renderCitizenship();
      if (this.mode === "immigration") return this._renderImmigration();
      if (this.partner && this.partner !== this.passport) return this._renderPair();
      this._renderVisa();
    }

    // open for one person: visa-free, on arrival, eTA, or their own country
    _open(passport, dest) {
      if (dest === passport) return { open: true, label: "home country" };
      const req = (this.visa[passport] || {})[dest];
      if (req == null) return null;
      const info = classify(req);
      return { open: OPEN_CATS.includes(info.cat), label: info.label };
    }

    _renderPair() {
      const counts = {}, features = [];
      const you = this.names[this.passport], them = this.names[this.partner];
      for (const f of this.shapes.features) {
        const a = this._open(this.passport, f.id), b = this._open(this.partner, f.id);
        if (!a || !b) continue;
        const k = a.open && b.open ? "both" : a.open ? "you" : b.open ? "partner" : "neither";
        counts[k] = (counts[k] || 0) + 1;
        features.push({ ...f, properties: { name: f.properties.name, iso3: f.id, req: `pair:${k}`, color: PAIR[k][0],
          detail: `<b style="color:${PAIR[k][0]}">${PAIR[k][1]}</b><br><span style="opacity:.6">${you}</span> ${a.label}<br><span style="opacity:.6">${them}</span> ${b.label}` } });
      }
      this.map.getSource("pm").setData({ type: "FeatureCollection", features });
      this.el.querySelector(".pm-summary").innerHTML =
        `<b>${you}</b> + <b>${them}</b> passports: <b>${counts.both || 0}</b> destinations you can both enter without a pre-arranged visa` +
        `<br><span style="opacity:.75">Only you: ${counts.you || 0} · only your partner: ${counts.partner || 0} · both need a visa: ${counts.neither || 0}</span>`;
      this.el.querySelector(".pm-legend").innerHTML = Object.entries(PAIR)
        .filter(([k]) => counts[k])
        .map(([k, [col, label]]) => `<span class="pm-key"><i style="background:${col}"></i>${label} · ${counts[k]}</span>`)
        .join("");
    }

    _renderImmigration() {
      const counts = {};
      const features = [];
      for (const f of this.shapes.features) {
        const rec = IMMIGRATION.data[f.id];
        if (!rec) continue;
        const [approach, who, why] = rec;
        const [color, label] = IMM_APPROACH[approach];
        counts[approach] = (counts[approach] || 0) + 1;
        features.push({
          ...f,
          properties: {
            name: f.properties.name,
            iso3: f.id,
            req: `immigration:${approach}`,
            detail: `<b style="color:${color}">${label}</b><br><span style="opacity:.6">Attracts</span> ${who}<br><span style="opacity:.6">Why</span> ${why}`,
            color,
          },
        });
      }
      this.map.getSource("pm").setData({ type: "FeatureCollection", features });
      const own = IMMIGRATION.data[this.passport];
      this.el.querySelector(".pm-summary").innerHTML =
        `Who each country's immigration system is built to attract — tap a country for who and why` +
        (own ? `<br><span style="opacity:.75">${this.names[this.passport]} itself: ${IMM_APPROACH[own[0]][1]}</span>` : "");
      this.el.querySelector(".pm-legend").innerHTML =
        Object.entries(IMM_APPROACH).filter(([k]) => counts[k])
          .map(([k, [col, label]]) => `<span class="pm-key"><i style="background:${col}"></i>${label} · ${counts[k]}</span>`)
          .join("") +
        `<span class="pm-key" style="flex-basis:100%;opacity:.7">Curated ${IMMIGRATION.updated} · dominant approach only, most countries run several routes · verify locally</span>`;
    }

    _renderCitizenship() {
      const counts = {};
      const features = [];
      for (const f of this.shapes.features) {
        const rec = NATURALIZATION.data[f.id];
        if (!rec) continue;
        const [years, note, dual] = rec;
        const [, color, label] = citBucket(years);
        counts[label] = (counts[label] || 0) + 1;
        const dualText = dual === "yes" ? "dual citizenship allowed" : dual === "no" ? "must renounce other citizenship" : "dual citizenship restricted";
        features.push({
          ...f,
          properties: {
            name: f.properties.name,
            iso3: f.id,
            req: `citizenship:${years}`,
            detail: `${years >= 99 ? "No practical route" : `<b>${years} years</b> of residence`}<br>${note}<br><span style="opacity:.7">${dualText}</span>`,
            color,
          },
        });
      }
      this.map.getSource("pm").setData({ type: "FeatureCollection", features });
      const own = NATURALIZATION.data[this.passport];
      this.el.querySelector(".pm-summary").innerHTML =
        `Years of residence before you can apply for citizenship — standard route` +
        (own ? `<br><span style="opacity:.75">${this.names[this.passport]} itself: ${own[0] >= 99 ? "no practical route" : own[0] + " years"}</span>` : "");
      this.el.querySelector(".pm-legend").innerHTML =
        CIT_BUCKETS.filter(([, , label]) => counts[label])
          .map(([, col, label]) => `<span class="pm-key"><i style="background:${col}"></i>${label} · ${counts[label]}</span>`)
          .join("") +
        `<span class="pm-key" style="flex-basis:100%;opacity:.7">Curated ${NATURALIZATION.updated} · spouses, descent and investment routes are faster · verify locally</span>`;
    }

    _renderVisa() {
      const reqs = this.visa[this.passport] || {};
      const counts = {};
      const features = [];
      for (const f of this.shapes.features) {
        let req = reqs[f.id];
        let info;
        if (f.id === this.passport) info = classify("-1");
        else if (req == null) continue;
        else info = classify(req);
        counts[info.cat] = (counts[info.cat] || 0) + 1;
        features.push({
          ...f,
          properties: {
            name: f.properties.name,
            iso3: f.id,
            req: req ?? "-1",
            detail: info.label,
            color: CATS[info.cat].color,
          },
        });
      }
      this.map.getSource("pm").setData({ type: "FeatureCollection", features });

      const open = OPEN_CATS.reduce((n, c) => n + (counts[c] || 0), 0);
      const total = features.length - 1;
      this.el.querySelector(".pm-summary").innerHTML =
        `<b>${this.names[this.passport]}</b> passport — <b>${open}</b> of ${total} destinations without a pre-arranged visa`;
      this.el.querySelector(".pm-legend").innerHTML = Object.entries(CATS)
        .filter(([cat]) => counts[cat])
        .map(([cat, c]) => `<span class="pm-key"><i style="background:${c.color}"></i>${c.label} · ${counts[cat]}</span>`)
        .join("");
    }

    async _renderTax() {
      if (!this.tax) {
        this._status("Loading tax data…");
        const data = await getJSON(TAX_URL);
        this.tax = {};
        for (const r of data[1] || []) {
          if (r.countryiso3code && r.value != null)
            this.tax[r.countryiso3code] = { value: r.value, year: r.date };
        }
        this._status("");
      }
      const ramp = TAX_RAMP;
      const color = (v) => {
        let c = ramp[0][1];
        for (const [stop, col] of ramp) if (v >= stop) c = col;
        return c;
      };
      const features = [];
      for (const f of this.shapes.features) {
        const t = this.tax[f.id];
        if (!t) continue;
        features.push({
          ...f,
          properties: {
            name: f.properties.name,
            iso3: f.id,
            req: `tax:${t.value}`,
            detail: `Tax revenue ${t.value.toFixed(1)}% of GDP (${t.year})`,
            color: color(t.value),
          },
        });
      }
      this.map.getSource("pm").setData({ type: "FeatureCollection", features });
      this.el.querySelector(".pm-summary").innerHTML =
        `Tax revenue, % of GDP — World Bank`;
      this.el.querySelector(".pm-legend").innerHTML = TAX_RAMP
        .map(([stop, col]) => `<span class="pm-key"><i style="background:${col}"></i>${stop}%+</span>`)
        .join("");
    }
  }

  window.PassportMap = PassportMap;
})();
