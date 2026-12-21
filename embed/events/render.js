// One list renderer for the prebuilt (no-JavaScript) widget and the live one.
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const day = new Intl.DateTimeFormat("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
export const range = (start, end) => day.formatRange(new Date(start), new Date(end));

export function item(o) {
  const off = o.status === "cancelled";
  const name = o.officialUrl && !off
    ? `<a href="${esc(o.officialUrl)}" target="_blank" rel="noopener">${esc(o.name)}</a>` : esc(o.name);
  return `<li${off ? ' class="off"' : ""}>
<time datetime="${o.start}">${esc(range(o.start, o.end))}</time>
<div><strong>${name}</strong>${off ? ' <b class="tag bad">Cancelled</b>' : o.certainty === "confirmed" ? "" : ' <b class="tag">Dates not confirmed</b>'}
<span>${esc(o.place.name)}, ${esc(o.place.locality ? o.place.locality + ", " : "")}${esc(o.place.countryName)}${o.distanceKm === undefined ? "" : " · " + o.distanceKm + " km"} · <a href="${esc(o.evidence[0].url)}" target="_blank" rel="noopener">${esc(o.evidence[0].label ?? "source")}</a></span></div>
</li>`;
}
export const list = rows => rows.map(item).join("\n");
