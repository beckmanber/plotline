// Start playback only after the controls and bundled fonts are ready.
$("systems").onclick = chooseProject;
$("logo").onclick = () => (overview ? chooseProject() : navigateGalaxy());
if (!systems.length) {
  $("logo").disabled = true;
  $("logo").title = film.title;
}
$("leave").onclick = leave;
$("gravity").onclick = gravityPanel;
if (overview) navigateGalaxy();
else document.title = `${film.title}, a plotline`;
Promise.all([document.fonts.load(`400 16px Plotline`), document.fonts.load(`700 16px Plotline`)]).finally(
  () => {
    resize();
    requestAnimationFrame(tick);
  },
);
