// In-page events only. No storage, raw query text, visitor ID or network calls.
(() => {
  const emit = detail => document.dispatchEvent(new CustomEvent("civ:discovery", {detail}));
  const town = document.body.dataset.town;
  const spot = document.body.dataset.spot;
  emit(spot ? {event: "spot_view", id: spot} : town ? {event: "town_view", id: town} : {event: "directory_view"});
  document.addEventListener("click", e => {
    const link = e.target.closest('a[href*="?locality="]');
    if (!link) return;
    const id = new URL(link.getAttribute("href"), location.href).searchParams.get("locality");
    emit({event: "globe_open", id, origin: link.hasAttribute("data-pin") ? "map" : spot ? "spot" : town ? "town" : "list"});
  });
  document.querySelector("select")?.addEventListener("change", e => {
    emit({event: "vertical_select", vertical: e.target.value});
  });
  document.querySelector("input[type=search]")?.addEventListener("change", () => {
    emit({event: "search", matches: document.querySelectorAll("[data-id]:not([hidden])").length});
  });
})();
