const input = document.querySelector("input");
const vertical = document.querySelector("select");
const towns = [...document.querySelectorAll("[data-id]")].map(row => ({
  row, pin: document.querySelector('[data-pin="' + row.dataset.id + '"]'),
  name: row.querySelector("strong").textContent.toLowerCase()
}));
function filter() {
  const q = input.value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  let matches = 0;
  for (const {row, pin, name} of towns) {
    const visible = name.includes(q) && (vertical.value === "all" ||
      (row.dataset.verticals ?? "").split(" ").includes(vertical.value));
    row.hidden = !visible;
    pin.classList.toggle("filtered", !visible);
    if (visible) matches++;
  }
  document.querySelector('[role="status"]').textContent =
    vertical.value === "kitesurfing" && !matches ?
      "No verified kite listings match. Choose All towns to explore the coast." : !q ? "" :
    matches ? matches + (matches === 1 ? " town" : " towns") : "No towns found. Try a different name.";
}
document.querySelector(".filters").hidden = false;
vertical.addEventListener("change", filter);
input.addEventListener("input", filter);
window.addEventListener("pageshow", filter);
