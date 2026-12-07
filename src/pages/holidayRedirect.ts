// Single-source redirect shim: keeps holiday.html, holiday.html?embed=1 and holiday.html?tab=fund working without duplicating index.html markup.
const qs = window.location.search || "";
const hash = window.location.hash || "";
window.location.replace(`./index.html${qs}${hash}`);
