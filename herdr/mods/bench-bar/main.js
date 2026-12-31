import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, home, nextCommand, openOverlay, props, run, setShared, shared, spaces, theme, window } from "herdr";
import { CLAUDE, NEARLY_OUT, isReady, limitsAreOld, modelName, prState, segments, shortNumber, sortPrs, until, usageColor } from "./summary.js";

const DATA = "bench.bar";
const REFRESH_MS = 60000;
const CHECK_MS = 10000;
const DETAILS = { worktrees: "Open worktrees", prs: "PRs waiting to merge", usage: "Claude usage" };
const claudeMark = (size) => svg("icons/claude.svg").size(size).flex_none().text_color(CLAUDE.coral);
const SIZE = { worktrees: [520, 360], prs: [560, 420], usage: [440, 410] };

export default class BenchBar extends View {
  init(_props, cx) {
    this.detail = DETAILS[props()?.detail] ? props().detail : null;
    this.loadedAt = 0;
    if (checking() || this.detail) return;
    this.refresh(cx);
    cx.timer.every(CHECK_MS, (cx) => {
      if (window()?.visible !== false && Date.now() - this.loadedAt >= REFRESH_MS) this.refresh(cx);
    });
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (DETAILS[command]) this.open(command);
      }
    });
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    this.loadedAt = Date.now();
    cx.spawn(async (cx) => {
      try {
        const result = await exec(`${home()}/.local/bin/bench-fleet`, ["bar", "--json"], { timeout: 45000 });
        if (result.code !== 0) throw new Error(result.stderr.trim().split("\n")[0]);
        setShared(DATA, JSON.parse(result.stdout));
        this.problem = null;
      } catch (error) {
        const text = String(error?.message ?? error);
        this.problem = /no such file|not found|os error 2/i.test(text) ? "bench-fleet is not installed" : text.slice(0, 120);
      }
      this.loading = false;
      cx.notify();
    });
  }

  open(detail) {
    const [width, height] = SIZE[detail];
    openOverlay({ mod: "bench-bar", kind: "dialog", width, height, props: { detail } });
  }

  close() { closeOverlay(props().overlay); }

  segment(t, detail, ...content) {
    return h_flex().id(`bar-${detail}`).h(22).px(8).gap(7).flex_none().items_center().rounded(6).cursor_pointer()
      .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(`Show ${DETAILS[detail].toLowerCase()}`)
      .on_click(() => this.open(detail)).children(content);
  }

  meter(used, width, height = 5) {
    return div().w(width).h(height).flex_none().rounded_full().bg(CLAUDE.track)
      .child(div().h(height).w(Math.max(2, (width * Math.min(100, used)) / 100)).rounded_full().bg(usageColor(used)));
  }

  bar(t, data) {
    const root = h_flex().size_full().px(6).gap(6).items_center().text_size(12);
    if (!data) return root.child(div().px(8).text_color(this.problem ? t.working : t.dim).child(this.problem ?? "Loading"));
    const { worktrees, prs, usage } = segments(data);
    const readyColor = data.prs.some(isReady) ? t.accent : t.dim;
    return root
      .child(this.segment(t, "worktrees", div().size(7).rounded(2).bg(t.ring ?? t.done), worktrees))
      .child(this.segment(t, "prs", div().size(7).rounded_full().bg(readyColor), prs))
      .when(Boolean(data.failed?.length), (el) => el.child(div().px(8).text_color(t.working).child(`PRs not read: ${(data.failed ?? []).join(", ")}`)))
      .child(div().flex_1())
      .when(Boolean(this.problem), (el) => el.child(div().px(8).text_color(t.working).child(this.problem ?? "")))
      .child(this.segment(t, "usage", claudeMark(14), ...(usage.length
        ? usage.map(([label, window]) => h_flex().gap(6).items_center().child(label).child(this.meter(window.used, 54))
          .child(div().text_color(window.used >= NEARLY_OUT ? usageColor(window.used) : CLAUDE.ivory).child(`${Math.round(window.used)}%`)))
        : ["Claude usage"])));
  }

  line(t, id, title, note, action, color) {
    const row = h_flex().id(id).px(10).py(7).gap(9).flex_none().items_start().rounded(8)
      .child(div().mt(5).size(7).rounded_full().flex_none().bg(color))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(13).text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11.5).text_color(t.muted).child(note)));
    return action ? row.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action) : row;
  }

  worktreeLines(t, data) {
    if (!data.worktrees.length) return [this.empty(t, "No worktrees are open.")];
    return data.worktrees.map((tree) => this.line(t, `tree-${tree.path}`, tree.branch ?? "no branch",
      [tree.repo, tree.changed ? `${tree.changed} uncommitted` : "clean", tree.lastCommit && `last commit ${tree.lastCommit.slice(0, 10)}`].filter(Boolean).join(", "),
      () => { this.showFolder(tree.path); this.close(); }, tree.changed ? t.working : t.done));
  }

  showFolder(path) {
    const open = spaces().find((space) => space.folder === path);
    if (open) run("space.select", { id: open.id });
    else run("tab.new", { folder: path, name: path.split("/").at(-1) });
  }

  prLines(t, data) {
    if (!data.prs.length) return [this.empty(t, "No PRs are waiting.")];
    return sortPrs(data.prs).map((pr) => this.line(t, `pr-${pr.url}`, `#${pr.number} ${pr.title}`, `${pr.repo}, ${prState(pr)}`,
      (_e, cx) => { if (pr.url.startsWith("https://github.com/")) cx.open_url(pr.url); }, pr.checks === "fail" ? t.blocked : isReady(pr) ? t.accent : t.dim));
  }

  usageLines(t, data) {
    const now = Date.now();
    const { limits, models } = data.usage;
    const windows = [["5-hour limit", limits?.five_hour], ["Weekly limit", limits?.seven_day]].filter(([, window]) => window);
    const label = (text) => div().px(10).pt(10).pb(4).text_size(11.5).font_medium().text_color(t.dim).child(text);
    return [
      label("Your plan, all models together"),
      ...(windows.length ? windows.map(([name, window]) => v_flex().px(10).py(5).gap(5).flex_none()
        .child(h_flex().justify_between().text_size(13).child(name).child(div().text_color(window.used >= NEARLY_OUT ? usageColor(window.used) : CLAUDE.ivory).child(`${Math.round(window.used)}%`)))
        .child(this.meter(window.used, 400, 6))
        .child(div().text_size(11.5).text_color(t.muted).child(until(window.resetsAt, now)))) : [this.empty(t, "Shows after a Claude Code session with the bench status line has run.")]),
      ...(limitsAreOld(limits, now) ? [this.empty(t, "Last seen more than 6 hours ago.")] : []),
      label("New tokens on this computer, without cache reads"),
      h_flex().px(10).pb(2).text_size(11).text_color(t.dim).child(div().flex_1().child("Model")).child(div().w(80).text_right().child("5 hours")).child(div().w(80).text_right().child("7 days")),
      ...models.map((row) => h_flex().px(10).py(4).text_size(13).flex_none().child(div().flex_1().child(modelName(row.model)))
        .child(div().w(80).text_right().text_color(t.muted).child(shortNumber(row.fiveHours))).child(div().w(80).text_right().child(shortNumber(row.week)))),
    ];
  }

  empty(t, text) { return div().px(10).py(8).text_size(12.5).text_color(t.muted).child(text); }

  render() {
    const t = theme();
    const data = shared(DATA);
    if (!this.detail) return this.bar(t, data);
    const lines = !data ? [this.empty(t, "Loading")] : { worktrees: () => this.worktreeLines(t, data), prs: () => this.prLines(t, data), usage: () => this.usageLines(t, data) }[this.detail]();
    return v_flex().size_full().p(8).text_color(t.foreground)
      .child(h_flex().h(34).px(10).flex_none().items_center().gap(8).text_size(14).font_semibold()
        .when(this.detail === "usage", (el) => el.child(claudeMark(16))).child(DETAILS[this.detail]))
      .child(v_flex().id("bar-details").flex_1().min_h(0).overflow_y_scrollbar().children(lines));
  }
}
