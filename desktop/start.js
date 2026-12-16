const $ = (id) => document.getElementById(id);

function projectButton({ name, path, place }) {
  const button = document.createElement("button");
  const title = document.createElement("span");
  const folder = document.createElement("small");
  title.textContent = name;
  folder.textContent = place;
  button.title = path;
  button.append(title, folder);
  button.onclick = () => plotline.open(path);
  const item = document.createElement("li");
  item.append(button);
  return item;
}

plotline.onState(({ project, reading, problem, live, recent }) => {
  $("title").textContent = project;
  $("back").hidden = !project && !reading;
  $("live").hidden = !project;
  $("live").setAttribute("aria-pressed", live);
  // The film covers this part of the window.
  document.querySelector("main").inert = !!project;

  $("planet").classList.toggle("reading", !!reading);
  $("planet").disabled = !!reading;
  $("prompt").textContent = reading ? `Reading ${reading}` : "Drop a project here";
  $("hint").textContent = reading ? "Large histories take a moment" : "or click to choose a folder";
  $("problem").textContent = problem;
  $("recent").hidden = !recent.length;
  $("recent")
    .querySelector("ul")
    .replaceChildren(...recent.map(projectButton));
});

$("planet").onclick = plotline.choose;
$("back").onclick = plotline.back;
$("live").onclick = plotline.live;

const over = (on) => $("planet").classList.toggle("over", on);
document.ondragover = (event) => {
  event.preventDefault();
  over(true);
};
document.ondragleave = (event) => {
  if (!event.relatedTarget) over(false);
};
document.ondrop = (event) => {
  event.preventDefault();
  over(false);
  const [file] = event.dataTransfer.files;
  if (file) plotline.openDropped(file);
};
