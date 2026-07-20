const KEY = "enabled";
const toggle = document.getElementById("toggle");

chrome.storage.sync.get({ [KEY]: true }, (state) => {
  toggle.checked = state[KEY];
});

toggle.addEventListener("change", () => {
  chrome.storage.sync.set({ [KEY]: toggle.checked });
});
