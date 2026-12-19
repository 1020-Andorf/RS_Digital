"use strict";

for (const key of ["sim", "wissen", "pruefung"]) {
  const element = document.getElementById(key);
  const target = window.RS_PORTAL?.[key];

  if (!target) {
    element.removeAttribute("href");
    element.setAttribute("aria-disabled", "true");
    element.style.opacity = "0.65";
    element.querySelector("p").textContent =
      "Online-Version folgt.";
    continue;
  }

  const url = new URL(target, location.href);
  if (["https:", "http:"].includes(url.protocol)) {
    element.href = url.href;
  }
}

if (!["localhost", "127.0.0.1"]
    .includes(location.hostname)) {
  document.querySelector("aside p").textContent =
    "Interne Online-Vorschau. Die Module verwenden noch ihre bisherigen Anmeldungen.";
}