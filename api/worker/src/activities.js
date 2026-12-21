// Original editorial observations at destination scale. No launch coordinates,
// provider claims or live conditions. Keys reference reviewed locality UUIDs.
const coverage = new Map([
  ["1e47466d-b38f-4b5a-b474-3449a07643f9", {
    area: "My Hoa Lagoon",
    summary: "Kitesurfing around Phan Rang includes My Hoa Lagoon, roughly 16 km northeast of downtown. If you are comparing places to stay, check whether the address is in town or by the lagoon.",
    sources: [
      ["VnExpress", "https://e.vnexpress.net/news/sports/interest-in-kitesurfing-soars-in-sun-bathed-phan-rang-4003383.html"],
      ["VietnamPlus", "https://en.vietnamplus.vn/kitesurfers-from-12-countries-perform-in-ninh-thuan-tournament-post307647.vnp"]
    ]
  }],
  ["b75f3df5-7109-4b2f-9ffb-687691edec45", {
    area: "Mui Ne Beach",
    summary: "Kiteboarders ride along the beach at Mũi Né. When comparing meeting points, ask which stretch of beach to use. A town address alone won’t tell you where to meet.",
    sources: [
      ["Việt Nam News · beach report", "https://vietnamnews.vn/life-style/1691390/mui-ne-beach-bursts-with-colour-during-kiteboarding-season.html"],
      ["Việt Nam News · destination profile", "https://vietnamnews.vn/life-style/1783187/mui-ne-emerges-as-one-of-asia-s-top-kitesurfing-destinations.html"]
    ]
  }]
]);

export function activitiesFor(id) {
  const item = coverage.get(id);
  if (!item) return [];
  return [{
    vertical: "kitesurfing", scope: "destination", area: item.area,
    summary: item.summary, reviewed: "2026-12-21", retrieved: "2026-12-21",
    method: "editorial review", editor: "CIV.FM",
    sources: item.sources.map(([label, url]) => ({label, url}))
  }];
}
