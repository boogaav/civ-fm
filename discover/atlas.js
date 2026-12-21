const input = document.querySelector("input");
const towns = [...document.querySelectorAll("[data-id]")].map(row => ({
  row, pin: document.querySelector('[data-pin="' + row.dataset.id + '"]'),
  name: row.querySelector("strong").textContent.toLowerCase()
}));
function filter() {
  const q = input.value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  let matches = 0;
  for (const {row, pin, name} of towns) {
    const visible = name.includes(q);
    row.hidden = !visible;
    pin.classList.toggle("filtered", !visible);
    if (visible) matches++;
  }
  document.querySelector('[role="status"]').textContent = !q ? "" :
    matches ? matches + (matches === 1 ? " town" : " towns") : "No towns found. Try a different name.";
}
input.parentElement.hidden = false;
input.addEventListener("input", filter);
window.addEventListener("pageshow", filter);
