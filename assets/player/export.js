// Encode local PNG and video downloads at fixed output sizes.
const download = (blob, ext) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${film.title}-plotline.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};
const sheet = (scale = 1) =>
  Object.assign(document.createElement("canvas"), { width: 1920 * scale, height: 1080 * scale });
$("image").onclick = () => {
  const c = sheet(2),
    g = c.getContext("2d");
  g.scale(2, 2);
  draw(g, 1920, 1080, clock, { view: camera, ambient, seconds: elapsed, orbit: ambient ? orbit : clock });
  c.toBlob((b) => download(b, "png"));
};
const format =
  window.MediaRecorder &&
  ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
$("video").hidden = !format || !canvas.captureStream;
$("video").onclick = () => {
  const c = sheet(),
    g = c.getContext("2d"),
    button = $("video"),
    chunks = [];
  const view = { ...camera };
  draw(g, 1920, 1080, 0, { view });
  const stream = c.captureStream(30);
  let rec;
  try {
    rec = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 12_000_000 });
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    openPanel("Video unavailable");
    $("info").append(
      node("p", "This browser could not start the video encoder. Try another browser or save an image."),
    );
    return;
  }
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.onstop = () => {
    stream.getTracks().forEach((track) => track.stop());
    download(new Blob(chunks, { type: format.split(";")[0] }), format.includes("mp4") ? "mp4" : "webm");
    button.disabled = false;
    button.textContent = "Save video";
  };
  button.disabled = true;
  seek(clock);
  rec.start(500);
  let begun;
  (function next() {
    begun ??= performance.now();
    const at = (performance.now() - begun) / 1000;
    draw(g, 1920, 1080, Math.min(LENGTH, at), { view });
    button.textContent = `Recording, ${Math.max(0, Math.ceil(LENGTH - at))}s left`;
    if (at < LENGTH + 0.5) requestAnimationFrame(next);
    else rec.stop();
  })();
};
