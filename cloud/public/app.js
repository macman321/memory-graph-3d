// ?theme=light switches the look; dark is the default.
const graph = document.getElementById("graph");
if (new URLSearchParams(location.search).get("theme") === "light") {
  graph.setAttribute("theme", "light");
  document.body.classList.add("light");
}
