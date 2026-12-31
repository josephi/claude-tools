import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, exec, home, nextCommand, notify, run, theme, window } from "herdr";
import { age, fleetNodes, mergeAttention, safeUrl, sessionFor } from "./inbox.js";

const REFRESH_MS = 60000;
const CHECK_MS = 10000;
const EMPTY = { attention: [], status: null, sessions: [] };

export default class Inbox extends View {
  init(_props, cx) {
    this.data = EMPTY;
    this.loadedAt = 0;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(CHECK_MS, (cx) => {
      if (window()?.visible === false) return;
      if (Date.now() - this.loadedAt >= REFRESH_MS) this.refresh(cx);
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "refresh") this.refresh(cx);
        if (command === "next") this.next(cx);
      }
    });
  }

  async ask(command) {
    const result = await exec(`${home()}/.local/bin/bench-fleet`, [command, "--json"], { timeout: 45000 });
    if (result.code !== 0) throw new Error(result.stderr.trim().split("\n")[0] || `bench-fleet ${command} failed`);
    return JSON.parse(result.stdout);
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    this.loadedAt = Date.now();
    cx.spawn(async (cx) => {
      const [attention, status, sessions] = await Promise.allSettled([this.ask("attention"), this.ask("status"), this.ask("sessions")]);
      this.data = {
        attention: attention.status === "fulfilled" ? attention.value.items ?? [] : this.data.attention,
        status: status.status === "fulfilled" ? status.value : this.data.status,
        sessions: sessions.status === "fulfilled" ? sessions.value.sessions ?? [] : this.data.sessions,
      };
      const failed = [attention, status, sessions].find((r) => r.status === "rejected");
      this.problem = failed ? this.explain(failed.reason) : null;
      this.loading = false;
      cx.notify();
    });
  }

  explain(reason) {
    const text = String(reason?.message ?? reason);
    return /no such file|not found|os error 2/i.test(text) ? "bench-fleet is not installed." : text.slice(0, 160);
  }

  goTo(target, cx) {
    if (target?.address) run("agent.focus", { terminal: target.address });
    else if (safeUrl(target?.url)) cx.open_url(target.url);
    else notify({ title: "Not in this window", body: "This session runs in another app, such as Claude Desktop. Open it there or from claude.ai/code.", level: "info" });
  }

  open(item, cx) {
    if (item.kind === "pr" || item.kind === "finding") this.goTo({ url: item.url }, cx);
    else this.goTo({ address: item.address && this.live().has(item.address) ? item.address : null, url: item.url }, cx);
  }

  live() { return new Set(agents().map((agent) => agent.address)); }

  next(cx) {
    const { questions, pulls, finished } = mergeAttention(agents(), this.data.attention);
    const first = questions[0] ?? pulls[0] ?? finished[0];
    if (first) this.open(first, cx);
    else notify({ title: "Needs you", body: "Nothing is waiting for you.", level: "success" });
  }

  resume(cx) {
    if (this.resuming) return;
    this.resuming = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const result = await exec(`${home()}/.local/bin/bench-fleet`, ["resume", "--all"], { timeout: 120000 });
        if (result.code !== 0) throw new Error(result.stderr.trim());
      } catch (error) {
        notify({ title: "Resume", body: String(error?.message ?? error).slice(0, 200), level: "error" });
      }
      this.resuming = false;
      this.refresh(cx);
      cx.notify();
    });
  }

  heading(t, label, count, color) {
    return h_flex().h(28).px(14).mt(8).gap(7).flex_none().items_center().text_size(11.5).font_medium().text_color(color)
      .child(label).child(div().text_color(t.dim).child(String(count)));
  }

  row(t, item, color, now) {
    const session = item.kind === "pr" ? sessionFor(item, this.data.status, this.live()) : null;
    return h_flex().id(`inbox-${item.id}`).mx(8).px(8).py(7).gap(9).flex_none().items_start().rounded(8).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip([item.title, item.detail, item.reason].filter(Boolean).join("\n"))
      .on_click((_e, cx) => this.open(item, cx))
      .child(div().mt(5).size(7).rounded_full().flex_none().bg(color))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(13).text_color(t.foreground).child(item.title ?? ""))
        .child(div().truncate().text_size(11.5).text_color(t.muted).child(item.reason || item.detail || item.repo || "")))
      .child(div().flex_none().mt(2).text_size(11).text_color(t.dim).child(age(item.since, now)))
      .when(Boolean(session), (el) => el.child(h_flex().id(`inbox-session-${item.id}`).size(22).flex_none().items_center().justify_center().rounded(6)
        .text_color(t.accent).hover((s) => s.bg(t.selected)).tooltip("Go to the session that owns this")
        .on_click((_e, cx) => { cx.stop_propagation(); this.goTo(session, cx); })
        .child(svg("mods/workspace-chrome/chevron-right.svg").size(14))));
  }

  section(t, label, items, color, now) {
    return items.length ? [this.heading(t, label, items.length, color), ...items.map((item) => this.row(t, item, color, now))] : [];
  }

  fleetRow(t, { depth, epic, node }, at) {
    const name = epic ? epic.title ?? epic.id : node?.name ?? node?.title ?? "";
    const status = node?.status;
    const target = node?.address && this.live().has(node.address) ? { address: node.address } : { url: node?.url ?? epic?.url };
    return h_flex().id(`fleet-${at}`).mx(8).h(26).pl(8 + depth * 16).pr(8).gap(8).flex_none().items_center().rounded(7).cursor_pointer().text_size(12.5)
      .hover((s) => s.bg(t.hover)).tooltip([name, node?.role === "scrum" ? "scrum master" : epic ? "epic" : null, node?.place, node?.lane && `${node.lane} lane`, node?.pr && `PR #${node.pr.number}`].filter(Boolean).join(" · "))
      .on_click((_e, cx) => this.goTo(target, cx))
      .child(div().size(7).rounded_full().flex_none().bg(t[status] ?? t.idle))
      .child(div().flex_1().min_w(0).truncate().text_color(depth ? t.muted : t.foreground).child(name))
      .when(node?.place === "cloud", (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child("cloud")))
      .when(Boolean(node?.pr), (el) => el.child(div().flex_none().text_size(11).text_color({ pass: t.done, fail: t.blocked, pending: t.working }[node.pr.checks] ?? t.dim).child(`#${node.pr.number}`)));
  }

  resumeRow(t) {
    const stopped = this.data.sessions.filter((session) => session.state === "interrupted").length;
    const count = stopped || this.data.sessions.length;
    if (!count) return [];
    const text = `${count} ${count === 1 ? "session" : "sessions"} ${stopped ? "stopped mid-task" : "can be reopened"}`;
    return [h_flex().id("inbox-resume").mx(12).mt(10).px(12).h(38).gap(8).flex_none().items_center().rounded(8).cursor_pointer()
      .border_1().border_color(t.accent).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.resume(cx))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(text))
      .child(div().flex_none().text_size(12.5).font_semibold().text_color(t.accent).child(this.resuming ? "Resuming…" : "Resume"))];
  }

  render() {
    const t = theme(), now = Date.now();
    const { questions, pulls, findings, finished } = mergeAttention(agents(), this.data.attention);
    const waiting = questions.length + pulls.length;
    const fleet = fleetNodes(this.data.status);
    return v_flex().id("bench-inbox").size_full().min_h(0).bg(t.surface).text_color(t.foreground)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().text_size(13.5).font_semibold().child("Needs you"))
        .when(waiting > 0, (el) => el.child(h_flex().h(20).px(7).items_center().rounded(10).bg(t.accent).text_color(t.accent_foreground).text_size(11.5).font_semibold().child(String(waiting))))
        .child(div().id("inbox-refresh").px(6).py(3).rounded(6).text_size(11.5).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.refresh(cx)).child(this.loading ? "Updating…" : "Refresh")))
      .child(v_flex().id("inbox-list").flex_1().min_h(0).pb(10).overflow_y_scrollbar()
        .children(this.resumeRow(t))
        .when(waiting === 0, (el) => el.child(div().px(14).pt(14).text_size(12.5).text_color(t.muted).child("Nothing is waiting for you.")))
        .children(this.section(t, "Questions", questions, t.blocked, now))
        .children(this.section(t, "Pull requests", pulls, t.accent, now))
        .children(this.section(t, "Finished", finished, t.done, now))
        .children(this.section(t, "Findings to triage", findings, t.working, now))
        .when(fleet.length > 0, (el) => el.child(this.heading(t, "Fleet", fleet.length, t.muted)).children(fleet.map((row, i) => this.fleetRow(t, row, i)))))
      .when(Boolean(this.problem), (el) => el.child(div().flex_none().px(14).py(8).border_t(1).border_color(t.border).text_size(11.5).text_color(t.working).child(this.problem)));
  }
}
