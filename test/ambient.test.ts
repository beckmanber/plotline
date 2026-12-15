import assert from "node:assert/strict";
import { playerSource } from "../src/page.ts";
import test from "node:test";
import vm from "node:vm";

// Exercise the real player clock without a browser, display or additional packages.
const source = await playerSource();
const film = {
  title: "tiny",
  commits: [100, 100, 200],
  groups: [{ name: "src", path: "src" }],
  files: [
    {
      path: "src/main",
      group: 0,
      sizes: [
        [0, 2],
        [1, 3],
        [2, 6],
      ],
      moves: [{ commit: 1, from: "main", to: "src/main" }],
    },
  ],
  chapters: [
    { commit: 0, text: "Start" },
    { commit: 2, text: "End" },
  ],
};
function setup(reduce = false, multiple = false) {
  const noop = () => {};
  const el = {
    style: {},
    dataset: {},
    classList: { contains: noop, remove: noop },
    addEventListener(this: any, type: string, fn: Function) {
      this[type] = fn;
    },
    setAttribute: noop,
    getContext: noop,
    replaceChildren: noop,
    prepend: noop,
  };
  const nodes = new Map();
  function getElementById(id: string) {
    if (!nodes.has(id))
      nodes.set(id, {
        ...el,
        textContent: id === "film" ? JSON.stringify(multiple ? { systems: [film, film] } : film) : "",
      });
    return nodes.get(id);
  }
  const context = vm.createContext({
    window: { location: { hash: multiple ? "#system-1" : "", replace: noop } },
    matchMedia: () => ({ matches: reduce, addEventListener: noop }),
    document: {
      body: el,
      getElementById,
      createElement: () => ({ ...el }),
      addEventListener: noop,
      fonts: { load: noop },
    },
    ResizeObserver: class {
      observe() {}
    },
    devicePixelRatio: 1,
    requestAnimationFrame: noop,
    clearTimeout: noop,
    setTimeout: noop,
  });
  vm.runInContext(source, context);
  return (code: string) => vm.runInContext(code, context);
}

test("ambient motion never rewinds history, even after several minutes", () => {
  const run = setup();
  run("for(let i=0; i<21600; i++) tick(i*16)");
  assert.ok(run("ambient && !playing && clock===LENGTH && orbit>LENGTH && elapsed>300"));
  assert.equal(run("position(clock).index"), 2);
  run("seek(0)");
  assert.ok(run("!ambient && !playing && clock===0"));
  run('$("ambient").onclick()');
  assert.ok(run("ambient && clock===LENGTH"));
  run('$("play").onclick()');
  assert.ok(run("!ambient && playing && clock===0"));
});

test("reduced motion starts paused and distinguishes same-second renames", () => {
  const run = setup(true);
  assert.ok(run("!playing && !ambient"));
  assert.equal(run("snapshot(position(0).index).entries[0].path"), "main");
  assert.equal(run("snapshot(position(instant(1)).index).entries[0].path"), "src/main");
  run('$("ambient").onclick(); tick(0); tick(100)');
  assert.ok(run("clock===LENGTH && orbit===LENGTH && elapsed===0"));
});

test("a full orbit crosses both poles and preserves the latest commit", () => {
  const run = setup();
  run("setAmbient(true); turn(camera,0,Math.PI/2)");
  assert.ok(run("Math.abs(rotate(camera.matrix,0,0,1)[1]-1)<1e-9"));
  run("turn(camera,0,3*Math.PI/2)");
  assert.ok(run("camera.matrix.every((v,i)=>Math.abs(v-identity[i])<1e-9)"));
  assert.ok(run("ambient && clock===LENGTH"));
});

test("drag, pinch and reset leave paused history untouched", () => {
  const run = setup();
  run(`
    seek(0);
    screenArea={x:0,y:0,w:800,h:600};
    canvas.setPointerCapture=()=>{};
    canvas.onpointerdown({button:0,pointerId:1,offsetX:300,offsetY:300});
    canvas.onpointermove({pointerId:1,offsetX:600,offsetY:300});
  `);
  assert.ok(run("moved && Math.abs(rotate(camera.matrix,0,0,1)[0]-1)<1e-9"));
  run(`
    canvas.onpointerdown({button:0,pointerId:2,offsetX:400,offsetY:300});
    canvas.onpointermove({pointerId:2,offsetX:200,offsetY:300});
    canvas.onpointerup({pointerId:1});
    canvas.onpointerup({pointerId:2});
  `);
  assert.ok(run("camera.zoom===2 && !pointers.size && clock===0"));
  run("resetView()");
  assert.ok(run("camera.matrix===identity && camera.zoom===1 && !camera.panX && clock===0"));
});

test("the frontmost object takes precedence at overlapping coordinates", () => {
  const run = setup();
  assert.equal(run("hitAt([{t:1,x:5,y:5,r:4},{g:2,x:5,y:5,r:10}],5,5).g"), 2);
});

test("a shipment stays visible across commits and clears after arrival", () => {
  const run = setup();
  assert.equal(run("journeys(instant(1)-.001).length"), 0);
  assert.equal(run("journeys(instant(1)+.9)[0].ids.length"), 1);
  assert.equal(run("journeys(instant(1)+duration+.001).length"), 0);
});

test("ambient hides the scrubber until playback resumes", () => {
  const run = setup();
  run("setAmbient(true)");
  assert.ok(run('$("timeline").hidden'));
  run('$("play").onclick()');
  assert.ok(run('!$("timeline").hidden && playing'));
});

test("the saucer crosses behind a planet and shares the camera projection", () => {
  const run = setup();
  run(`
    const area={x:0,y:0,w:800,h:600};
    function pass(time) {
      const bodies=[{g:{id:0},x:400,y:300,r:65,room:100}];
      const visitor=project(bodies,area,camera,time);
      return visitor.z-bodies[0].z;
    }
  `);
  assert.ok(run("pass(0)>0"));
  assert.ok(run("pass(course.length/course.speed/2)<0"));
  assert.ok(run("Math.abs(pass(course.length/course.speed)-pass(0))<.001"));
  run("turn(camera,Math.PI,0)");
  assert.ok(run("pass(0)<0"));
});

test("landing keeps the film paused and subfolders only expose matching files", () => {
  const run = setup();
  run("seek(LENGTH); land(0)");
  assert.ok(run("!playing && landing.id===0 && clock===LENGTH"));
  assert.equal(run('folderParts(stateAt(2).worlds[0],"src")[0][1][0].path'), "src/main");
  assert.equal(run('folderParts(stateAt(2).worlds[0],"src/sub").length'), 0);
  run("leave()");
  assert.ok(run("!landing && clock===LENGTH"));
});
test("a moving teammate keeps a departure planet and expired editors disappear", () => {
  const run = setup();
  run('crewUpdate([{name:"A",group:"tests"}]);crewUpdate([{name:"A",group:"src"}])');
  assert.equal(run("presence[0].from"), "tests");
  run("crewUpdate([])");
  assert.equal(run("presence.length"), 0);
});

test("cursor zoom keeps its world point anchored and zooming all the way out recenters", () => {
  const run = setup();
  run(`screenArea={x:15,y:112,w:920,h:540};
    zoomBy(1.7,733,235);
    const aimX=(733-15)/920-.5,aimY=(235-112)/540-.5;
    const worldX=(aimX-camera.panX)/camera.zoom, worldY=(aimY-camera.panY)/camera.zoom;
    zoomBy(1.6,733,235);`);
  assert.ok(
    run(
      "Math.abs(worldX*camera.zoom+camera.panX-aimX)<1e-10 && Math.abs(worldY*camera.zoom+camera.panY-aimY)<1e-10",
    ),
  );
  run("zoomBy(.01,20,605)");
  assert.ok(run("camera.zoom===1 && camera.panX===0 && camera.panY===0"));
});

test("pinch translates the old focal point to the new midpoint exactly once", () => {
  const run = setup();
  run("screenArea={x:0,y:100,w:800,h:600}; zoomBy(2,300,300,60,20)");
  assert.ok(run("Math.abs(400+(300-400)*camera.zoom+camera.panX*800-360)<1e-8"));
  assert.ok(run("Math.abs(400+(300-400)*camera.zoom+camera.panY*600-320)<1e-8"));
});

test("random edge zoom, pan and camera rotations always retain a visible planet", () => {
  const run = setup();
  assert.ok(
    run(`(()=>{
    const rng=random(17);
    for(const [w,h] of [[390,714],[1440,710]]) {
      screenArea={x:0,y:85,w,h};
      for(let i=0;i<1200;i++) {
        zoomBy(.6+rng()*1.7,w*Math.round(rng()),85+h*Math.round(rng()),w*(rng()-.5),h*(rng()-.5));
        turn(camera,rng()-.5,rng()-.5);
        const bodies=[0,1].map(id=>({g:{id},x:w*(id?.88:.12),y:85+h*(id?.84:.16),r:32,room:54}));
        project(bodies,screenArea,camera);
        if(!bodies.some(p=>p.x>=0&&p.x<=w&&p.y>=85&&p.y<=85+h)) return false;
      }
    }
    return true;
  })()`),
  );
});

test("Safari gestures and wheel events use local coordinates and settle without drift", () => {
  const run = setup();
  run(`screenArea={x:0,y:100,w:800,h:600};
    canvas.getBoundingClientRect=()=>({left:40,top:25,width:800,height:800});
    const gesture={preventDefault(){},clientX:640,clientY:275};
    canvas.gesturestart(gesture);
    canvas.gesturechange({...gesture,scale:2});
    canvas.gestureend();`);
  assert.ok(run("camera.zoom===2 && camera.panX===-.25 && camera.panY===.25"));
  run(`resetView();canvas.wheel({...gesture,deltaY:-150,timeStamp:101});
    for(let frame=0;frame<60;frame++) stepWheel(1/60)`);
  assert.ok(run("!wheelGoal && camera.zoom>1 && Math.abs(camera.panX+(camera.zoom-1)*.25)<1e-10"));
  run(`canvas.wheel({...gesture,deltaY:1000,timeStamp:200});
    for(let frame=0;frame<60;frame++) stepWheel(1/60)`);
  assert.ok(run("camera.zoom===1 && !camera.panX && !camera.panY"));
});

test("zooming out never leaves a project, but the logo returns to the catalogue", () => {
  const run = setup(false, true);
  run(`screenArea={x:0,y:100,w:800,h:600};
    canvas.getBoundingClientRect=()=>({left:0,top:0});
    for(let i=0;i<8;i++) canvas.wheel({preventDefault(){},clientX:400,clientY:300,deltaY:700,timeStamp:500*i})`);
  assert.ok(run("!overview && camera.zoom===1"));
  run('$("logo").onclick()');
  assert.ok(run('overview && $("timeline").hidden && $("name").textContent==="Galaxy"'));
});
test("UHD image export has twice the linear resolution of the movie", () => {
  const run = setup();
  assert.ok(
    run("sheet(2).width===3840 && sheet(2).height===2160 && sheet().width===1920 && sheet().height===1080"),
  );
});

test("galaxy pages fit every system exactly once without overlapping touch targets", () => {
  const run = setup();
  assert.ok(
    run(`(()=>{
    for(const [w,h] of [[320,568],[390,844],[844,390],[1440,900],[3840,2160]]) {
      for(const total of [1,2,7,10,50,100,501]) {
        const seen=[];
        const n=systemPage(w,h,total,0).pages;
        for(let page=0;page<n;page++) {
          const {items,cw,ch}=systemPage(w,h,total,page);
          for(const a of items) {
            if(a.x-a.r<0||a.x+a.r>w||a.y-a.r<0||a.y+a.r>h) return false;
            if(items.some(b=>a!==b&&Math.abs(a.x-b.x)<cw-6&&Math.abs(a.y-b.y)<ch-6)) return false;
            seen.push(a.id);
          }
        }
        if(seen.length!==total||seen.some((id,i)=>id!==i)) return false;
      }
    }
    return true;
  })()`),
  );
});
