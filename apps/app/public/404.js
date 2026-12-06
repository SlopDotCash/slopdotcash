const host = location.hostname.toLowerCase().replace(/\.$/u, "");
if (host === "slop.tech" || host === "www.slop.tech") {
  document.querySelector(".not-found-brand span").textContent = "slop.tech";
}
