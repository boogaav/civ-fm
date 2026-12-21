const input = document.querySelector("input");
const vertical = document.querySelector("select");
const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const towns = [...document.querySelectorAll("[data-id]")].map(row => ({
  row, pin: document.querySelector('[data-pin="' + row.dataset.id + '"]'),
  names: [...row.querySelectorAll("strong, .area")].map(el => normalize(el.textContent))
}));
function filter() {
  const q = normalize(input.value);
  let matches = 0;
  for (const {row, pin, names} of towns) {
    const visible = names.some(name => name.includes(q)) && (vertical.value === "all" ||
      (row.dataset.verticals ?? "").split(" ").includes(vertical.value));
    row.hidden = !visible;
    pin.classList.toggle("filtered", !visible);
    if (visible) matches++;
  }
  const filtered = vertical.value !== "all" || q;
  document.querySelector('[role="status"]').textContent = !filtered ? "" :
    matches ? matches + (matches === 1 ? " destination" : " destinations") :
      "No destinations found. Try another town or area.";
}
document.querySelector(".filters").hidden = false;
vertical.addEventListener("change", filter);
input.addEventListener("input", filter);
window.addEventListener("pageshow", filter);
