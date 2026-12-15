// Added to the film when it plays inside a room. The room page sends who is editing what.
const badge = node("div", "Connecting…");
badge.id = "team";
badge.setAttribute("role", "status");
document.querySelector("main").append(badge);

const copyInvite = node("button", "Copy invite");
copyInvite.hidden = true;
copyInvite.onclick = () => parent.postMessage("invite", location.origin);
$("actions").prepend(copyInvite);

function describeRoom(online) {
  if (!online) return "Reconnecting…";
  if (!presence.length) return "Live · No recent edits";
  const where = (group) => (group === "*" ? "other" : group || "root");
  return "Live · " + presence.map((p) => p.name + " / " + where(p.group)).join(" · ");
}
window.addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== location.origin || !Array.isArray(e.data?.people)) return;
  copyInvite.hidden = !e.data.canInvite;
  crewUpdate(e.data.people);
  badge.textContent = describeRoom(e.data.online);
  dirty = true;
});
setAmbient(true);
