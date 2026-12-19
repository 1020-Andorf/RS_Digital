"use strict";
for (const key of ["sim","wissen","pruefung"]) {
  const target=window.RS_PORTAL?.[key];
  if (!target) continue;
  const url=new URL(target,location.href);
  if (["https:","http:"].includes(url.protocol)) document.getElementById(key).href=url.href;
}
