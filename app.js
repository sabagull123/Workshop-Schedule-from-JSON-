"use strict";

const DATA_URL = "./workshops.json";
const TIMEOUT_MS = 8000;

const $ = (id) => document.getElementById(id);
const ui = {
  controls: $("controls"), filters: $("filters"), topic: $("topic"), status: $("status"), loading: $("loading"),
  error: $("error"), errorMessage: $("error-message"), retry: $("retry"),
  empty: $("empty"), emptyTitle: $("empty-title"), emptyMessage: $("empty-message"),
  clear: $("clear"), results: $("results"),
};

let schedule = null;
let activeDay = "all";
let activeTopic = "all";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function validate(data) {
  const isText = (v) => typeof v === "string" && v.trim() !== "";
  const isTime = (v) => isText(v) && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const daysOk = Array.isArray(data?.days) && data.days.every((d) =>
    isText(d?.id) && isText(d.label) && /^\d{4}-\d{2}-\d{2}$/.test(d.date));
  const ids = daysOk ? new Set(data.days.map((d) => d.id)) : new Set();
  const workshopsOk = Array.isArray(data?.workshops) && data.workshops.every((w) =>
    ids.has(w?.day) && isText(w.title) && isText(w.topic) && isTime(w.time) &&
    isTime(w.end) && isText(w.level) && isText(w.format) && isText(w.description));
  if (!daysOk || !workshopsOk) throw new Error("invalid-data");
  return data;
}

function describeError(error) {
  if (location.protocol === "file:") return "Browsers block data files on pages opened directly from disk. Start a local server (see the README), then open the address it gives you.";
  if (error.name === "AbortError") return "The request took too long. Check your connection, then select Retry.";
  if (error.status) return `The server answered with error ${error.status} for the schedule file. Select Retry. If it keeps failing, check that workshops.json exists.`;
  if (error.name === "SyntaxError" || error.message === "invalid-data") return "The schedule file has a formatting problem. Fix workshops.json, then select Retry.";
  return "The schedule file couldn't be reached. Check your connection, then select Retry.";
}

async function fetchSchedule() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(DATA_URL, { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw Object.assign(new Error("http"), { status: response.status });
    return validate(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

async function load({ fromRetry = false } = {}) {
  ui.error.hidden = ui.empty.hidden = ui.controls.hidden = true;
  ui.results.replaceChildren();
  ui.status.textContent = "";
  ui.loading.hidden = false;
  // The Retry button is now hidden, so keep keyboard focus somewhere sensible.
  if (fromRetry) $("schedule").focus();

  try {
    schedule = await fetchSchedule();
    activeDay = activeTopic = "all";
    ui.loading.hidden = true;
    renderFilters();
    render();
    if (fromRetry) ui.filters.querySelector("button").focus();
  } catch (error) {
    ui.loading.hidden = true;
    ui.errorMessage.textContent = describeError(error);
    ui.error.hidden = false;
    if (fromRetry) ui.retry.focus();
  }
}

function setDay(id) {
  activeDay = id;
  render();
}

function renderFilters() {
  const options = [{ id: "all", label: "All" }, ...schedule.days];
  ui.filters.replaceChildren(...options.map(({ id, label }) => {
    const button = el("button",
      "min-h-11 min-w-20 rounded-md border border-muted bg-white px-4 py-2 font-bold hover:bg-tint aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white", label);
    button.type = "button";
    button.dataset.day = id;
    button.addEventListener("click", () => setDay(id));
    return button;
  }));
  const topics = [...new Set(schedule.workshops.map((w) => w.topic))].sort();
  ui.topic.replaceChildren(new Option("All topics", "all"), ...topics.map((t) => new Option(t, t)));
  ui.controls.hidden = false;
}

function formatDate(iso) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`));
}

function timeElement(day, time, className) {
  const node = el("time", className, time);
  node.dateTime = `${day.date}T${time}Z`;
  return node;
}

function renderWorkshop(day, w) {
  const item = el("li", "grid gap-x-8 gap-y-2 border-t border-line py-6 sm:grid-cols-[8rem_1fr]");

  const when = el("p", "flex items-baseline gap-2 sm:block");
  when.append(
    timeElement(day, w.time, "font-display text-3xl font-bold tabular-nums sm:block"),
  );
  const until = el("span", "text-base text-muted", "to ");
  until.append(timeElement(day, w.end, "tabular-nums"));
  when.append(until);

  const body = el("div");
  const meta = el("p", "mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-base");
  meta.append(el("span", "rounded bg-tint px-3 py-1 font-bold text-accent", w.topic), el("span", "text-muted", `Level: ${w.level}`), el("span", "text-muted", `Format: ${w.format}`));
  body.append(
    el("h4", "font-display text-2xl font-bold leading-tight", w.title),
    el("p", "mt-2 max-w-prose", w.description),
    meta,
  );

  item.append(when, body);
  return item;
}

function renderDay(day, workshops) {
  const section = el("section");
  const heading = el("h3", "mb-3 font-display text-3xl font-bold", day.label);
  heading.id = `day-${day.id}`;
  heading.append(el("span", "block font-sans sm:ml-3 sm:inline text-base font-normal text-muted", formatDate(day.date)));
  section.setAttribute("aria-labelledby", heading.id);

  const list = el("ol", "rounded-lg border border-line bg-white px-5 sm:px-8 [&>li:first-child]:border-t-0");
  list.append(...workshops.map((w) => renderWorkshop(day, w)));
  section.append(heading, list);
  return section;
}

function render() {
  for (const button of ui.filters.children) {
    button.setAttribute("aria-pressed", String(button.dataset.day === activeDay));
  }
  ui.topic.value = activeTopic;

  const groups = schedule.days
    .filter((day) => activeDay === "all" || day.id === activeDay)
    .map((day) => ({
      day,
      workshops: schedule.workshops
        .filter((w) => w.day === day.id && (activeTopic === "all" || w.topic === activeTopic))
        .sort((a, b) => a.time.localeCompare(b.time)),
    }))
    .filter((group) => group.workshops.length > 0);

  const count = groups.reduce((sum, g) => sum + g.workshops.length, 0);
  const where = activeDay === "all" ? "across all days" : `on ${schedule.days.find((d) => d.id === activeDay).label}`;
  const about = activeTopic === "all" ? "" : ` for ${activeTopic}`;
  ui.status.textContent = `${count} ${count === 1 ? "session" : "sessions"} ${where}${about}`;

  ui.results.replaceChildren(...groups.map((g) => renderDay(g.day, g.workshops)));

  ui.empty.hidden = count > 0;
  if (count === 0) {
    const filtered = activeDay !== "all" || activeTopic !== "all";
    ui.emptyTitle.textContent = filtered ? "No sessions match these filters" : "No sessions published yet";
    ui.emptyMessage.textContent = filtered ? "Choose another day or topic, or clear the filters." : "Check back once the programme is published.";
    ui.clear.hidden = !filtered;
  }
}

ui.retry.addEventListener("click", () => load({ fromRetry: true }));
ui.topic.addEventListener("change", () => {
  activeTopic = ui.topic.value;
  render();
});
ui.clear.addEventListener("click", () => {
  activeTopic = "all";
  setDay("all");
  ui.filters.querySelector("button").focus(); // this button is about to be hidden
});

load();
