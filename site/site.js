const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const press = (buttons, on) =>
  buttons.forEach((b) => b.setAttribute("aria-pressed", String(on(b.dataset.k))));
const nameOf = (button) => button.textContent.trim().replace(/\s+/g, " ");
// A screen reader reads a status again only when its text changes.
const say = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};

// The animations move until the reader pauses them or asks for less motion.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let paused;
const show = (img, file = img.dataset.f) => {
  img.dataset.f = file;
  img.src = `${paused ? "t" : "a"}/${file}.webp`;
};
const setPaused = (on) => {
  paused = on;
  document.documentElement.classList.toggle("paused", on);
  $$("img[data-f]").forEach((img) => show(img));
  $$(".pause").forEach((b) =>
    b.setAttribute("aria-label", on ? "Play the animations" : "Pause the animations"),
  );
};
setPaused(calm.matches);
$$("picture source").forEach((s) => s.remove());
calm.addEventListener("change", () => setPaused(calm.matches));
$$(".pause").forEach((b) => b.addEventListener("click", () => setPaused(!paused)));

// The bar gets a plate for each section.
{
  const sections = $$(".p");
  const plates = $$(".rack b");
  const total = $(".rack .kg span");
  let shown = -1;
  const load = () => {
    const line = innerHeight * 0.55;
    const n = sections.filter((s) => s.getBoundingClientRect().top < line).length;
    if (n === shown) return;
    // Plates go on from the collar outward and come off from the end of the bar, one after another.
    plates.forEach((p, i) => {
      const turn = n > shown ? i - shown : shown - 1 - i;
      // A plate that is still moving turns around at once.
      p.style.transitionDelay = p.getAnimations().length ? "0ms" : `${Math.max(0, turn) * 60}ms`;
      p.classList.toggle("off", i >= n);
    });
    shown = n;
    total.textContent = plates.slice(0, n).reduce((kg, p) => kg + 2 * Number(p.textContent), 20);
  };
  addEventListener("scroll", load, { passive: true });
  addEventListener("resize", load);
  load();
  requestAnimationFrame(() => $(".rack").classList.add("ready"));
}

// Next weight: 10 reps in every set add 2.5 kg.
{
  const el = $("#next");
  const reps = [10, 10, 10];
  const steps = $$(".step", el);
  const draw = () => {
    const all = reps.every((r) => r === 10);
    steps.forEach((s, i) => {
      const [less, more] = $$("button", s);
      say($("output", s), String(reps[i]));
      less.setAttribute("aria-disabled", String(reps[i] <= 6));
      more.setAttribute("aria-disabled", String(reps[i] >= 10));
    });
    $(".kg span", el).textContent = all ? "62.5" : "60";
    $(".w1", el).classList.toggle("off", !all);
    say(
      $(".result p", el),
      all
        ? "You reached 10 on every set, so try 62.5\u00a0kg for 6 reps."
        : "You didn’t reach 10 on every set, so stay at 60\u00a0kg and try one more rep.",
    );
  };
  steps.forEach((s, i) =>
    $$("button", s).forEach((b, j) =>
      b.addEventListener("click", () => {
        reps[i] = Math.min(10, Math.max(6, reps[i] + (j ? 1 : -1)));
        draw();
      }),
    ),
  );
}

// Exercises
{
  const el = $("#library");
  const chips = $$(".chip", el);
  const img = $(".anim", el);
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      const id = c.dataset.k;
      press(chips, (k) => k === id);
      show(img, id);
      img.alt = `${nameOf(c)}, with the working muscles in red and orange`;
      $$("ol", el).forEach((o) => o.classList.toggle("off", o.dataset.k !== id));
    }),
  );
}

// Swimming and water polo. Each sport keeps its own routine.
{
  const PARTS = {
    easy: [1, 200, "m"],
    back: [4, 50, "m"],
    breast: [4, 50, "m"],
    fly: [4, 25, "m"],
    kick: [6, 50, "m"],
    egg: [6, 30, "s"],
    jump: [5, 5, "jumps"],
    sprint: [10, 15, "m"],
    headup: [8, 25, "m"],
  };
  const el = $("#swim");
  const tabs = $$(".tabs button", el);
  const groups = $$(".parts .chips", el);
  const list = $(".lanes", el);
  const img = $(".anim", el);
  const routines = { swim: ["easy", "kick"], polo: ["egg", "sprint"] };
  const last = { swim: "easy", polo: "egg" };
  let sport = "swim";
  const name = (k) => nameOf($(`.chip[data-k="${k}"]`, el));
  const total = (parts) => {
    const sum = { m: 0, s: 0, jumps: 0 };
    parts.forEach((k) => (sum[PARTS[k][2]] += PARTS[k][0] * PARTS[k][1]));
    const said = [
      sum.m && `${sum.m.toLocaleString("en-US")} m`,
      sum.s && `${sum.s / 60} min`,
      sum.jumps && `${sum.jumps} jumps`,
    ].filter(Boolean);
    const end = said.pop() ?? "";
    return said.length ? `${said.join(", ")} and ${end}` : end;
  };
  const draw = (added) => {
    const parts = routines[sport];
    press(tabs, (k) => k === sport);
    groups.forEach((g) => g.classList.toggle("off", g.dataset.sport !== sport));
    press($$(".chip", el), (k) => routines.swim.includes(k) || routines.polo.includes(k));
    list.innerHTML =
      parts
        .map((k) => {
          const [n, each, unit] = PARTS[k];
          return `<li${k === added ? ' class="new"' : ""}><h3>${name(k)}</h3><span>${n > 1 ? `${n} × ` : ""}${each} ${unit}</span></li>`;
        })
        .join("") || "<li>Add a part to start.</li>";
    say($(".total span", el), total(parts) || "Add a part to start.");
    $(".total span", el).classList.toggle("unseen", !parts.length);
    if (img.dataset.f !== `swim-${last[sport]}`) show(img, `swim-${last[sport]}`);
    img.alt = `Drawing of ${name(last[sport]).toLowerCase()}`;
  };
  tabs.forEach((b) =>
    b.addEventListener("click", () => {
      sport = b.dataset.k;
      draw();
    }),
  );
  $$(".chip", el).forEach((c) =>
    c.addEventListener("click", () => {
      const k = c.dataset.k;
      const added = !routines[sport].includes(k);
      routines[sport] = added ? [...routines[sport], k] : routines[sport].filter((p) => p !== k);
      last[sport] = k;
      draw(added && k);
    }),
  );
}

// Both figures are copies of the one in the page, so each muscle in them can be tapped.
const figure = (el, chips) => {
  const svg = $(".fig", el);
  const chipOf = (path) => chips.find((c) => c.dataset.k === path.dataset.m);
  svg.replaceChildren(...$$("#body path").map((p) => p.cloneNode()));
  svg.addEventListener("click", (e) => chipOf(e.target)?.click());
  const muscles = $$("[data-m]", svg);
  muscles.forEach((p) => chipOf(p) && (p.dataset.tap = ""));
  return [svg, muscles];
};

// What trains the painful muscle is left out. What it helps with is 10% lighter, rounded down to
// 2.5 kg.
{
  const LIFTS = {
    "barbell-back-squat": [80, ["quads", "glutes"], ["lowerback"]],
    "barbell-bench-press": [62.5, ["chest"], ["triceps", "shoulders"]],
    "lat-pulldown": [55, ["lats"], ["biceps"]],
    "dumbbell-lateral-raise": [8, ["shoulders"], []],
  };
  const el = $("#hurts");
  const chips = $$(".chip", el);
  const rows = $$(".lifts li", el);
  const [svg] = figure(el, chips);
  let hurt = "shoulders";
  const draw = () => {
    press(chips, (k) => k === hurt);
    svg.style.cssText = hurt ? `--${hurt}: var(--red)` : "";
    svg.setAttribute(
      "aria-label",
      `Front and back of the body${hurt ? ", with the painful muscle in red" : ""}`,
    );
    rows.forEach((li) => {
      const [kg, trains, helps] = LIFTS[li.dataset.k];
      const out = trains.includes(hurt);
      const less = helps.includes(hurt);
      const today = less ? `${Math.floor((kg * 0.9) / 2.5) * 2.5} kg today` : `${kg} kg`;
      li.className = out ? "out" : less ? "less" : "";
      say($("span", li), out ? "Not today" : today);
    });
  };
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      hurt = hurt === c.dataset.k ? null : c.dataset.k;
      draw();
    }),
  );
  draw();
}

// Sets of each muscle this week. The colors are in the style of the figure in index.html, so change
// both together. As in the app, the color changes at 4, 7 and 10 sets.
{
  const GOAL = 10;
  const SETS = {
    chest: 6,
    lats: 6,
    shoulders: 4.5,
    biceps: 7.5,
    triceps: 6,
    abdominal: 0,
    glutes: 6,
    quads: 9,
    hamstrings: 1.5,
    calves: 0,
  };
  const el = $("#progress");
  const chips = $$(".chip", el);
  const [svg, muscles] = figure(el, chips);
  const select = (k) => {
    press(chips, (id) => id === k);
    muscles.forEach((p) => p.classList.toggle("sel", p.dataset.m === k));
    // The outline has to lie above the muscles around it.
    muscles.filter((p) => p.dataset.m === k).forEach((p) => svg.append(p));
  };
  chips.forEach((c) =>
    c.addEventListener("click", () => {
      select(c.dataset.k);
      say($(".got", el), `${nameOf(c)} got ${SETS[c.dataset.k]} of ${GOAL} sets.`);
    }),
  );
  select("chest");
}

// SparkyFitness
$(".switch").addEventListener("click", (e) => {
  const on = e.currentTarget.getAttribute("aria-checked") !== "true";
  e.currentTarget.setAttribute("aria-checked", String(on));
  $(".saved").classList.toggle("both", on);
  $$(".saved span").forEach((s) => say(s, on ? "On this phone and your server" : "On this phone"));
});
