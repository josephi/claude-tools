import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, props, run, terminals, theme } from "herdr";
import { owningTerminal, parseReference, summarizeChecks, summarizeReview } from "./github.js";

const FIELDS = {
  pr: "title,state,isDraft,author,headRefName,baseRefName,additions,deletions,changedFiles,statusCheckRollup,reviewDecision",
  issue: "title,state,author,labels,assignees",
};

export default class GitHubCard extends View {
  init(_props, cx) {
    this.reference = parseReference(props()?.url);
    this.handle = cx.focus_handle();
    if (checking() || !this.reference) return;
    this.handle.focus();
    cx.spawn(async (cx) => {
      const { kind, url } = this.reference;
      try {
        const result = await exec("gh", [kind, "view", url, "--json", FIELDS[kind]], { timeout: 20000 });
        if (result.code !== 0) throw new Error(result.stderr.trim());
        this.item = JSON.parse(result.stdout);
      } catch (error) {
        this.error = String(error?.message ?? error).slice(0, 240);
      }
      cx.notify();
    });
  }

  leave() { closeOverlay(props().overlay); }

  button(t, id, label, action, primary = false) {
    return h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer().hover((s) => s.opacity(0.85))
      .on_click((_e, cx) => { action(cx); this.leave(); }).child(label);
  }

  facts(t) {
    const { item, reference } = this;
    const fact = (color, text) => h_flex().gap(8).items_center().child(div().size(7).rounded_full().flex_none().bg(color)).child(div().text_size(13).text_color(t.foreground).child(text));
    const state = item.isDraft ? "Draft" : item.state[0] + item.state.slice(1).toLowerCase();
    const by = item.author?.login ? ` by ${item.author.login}` : "";
    const color = { OPEN: t.done, MERGED: t.accent, CLOSED: t.blocked }[item.state] ?? t.dim;
    if (reference.kind === "issue") return [fact(color, `${state}${by}`), ...(item.labels.length ? [fact(t.dim, item.labels.map((label) => label.name).join(", "))] : [])];
    const checks = summarizeChecks(item.statusCheckRollup), review = summarizeReview(item.reviewDecision);
    return [
      fact(item.isDraft ? t.dim : color, `${state}${by}: ${item.headRefName} into ${item.baseRefName}`),
      fact(t[checks.tone], checks.text),
      fact(t[review.tone], review.text),
      fact(t.dim, `${item.changedFiles} files, +${item.additions} −${item.deletions}`),
    ];
  }

  render() {
    const t = theme(), { reference } = this;
    if (!reference) return div().p(18).bg(t.popover).text_color(t.muted).child("Not a pull request or issue link.");
    const owner = owningTerminal(terminals(), reference, props().terminal);
    return v_flex().id("bench-gh").size_full().p(18).gap(12).bg(t.popover)
      .track_focus(this.handle)
      .child(div().text_size(12).text_color(t.dim).child(`${reference.repo}#${reference.number}`))
      .child(div().text_size(15).font_semibold().text_color(t.foreground).child(this.item?.title ?? (this.error ? "GitHub did not answer" : "Loading…")))
      .child(v_flex().flex_1().min_h(0).gap(6).children(this.item ? this.facts(t) : this.error ? [div().text_size(12.5).text_color(t.working).child(this.error)] : []))
      .child(h_flex().gap(8).justify_end()
        .when(Boolean(owner), (el) => el.child(this.button(t, "gh-session", "Go to session", () => run("agent.focus", { terminal: owner }))))
        .when(reference.kind === "pr", (el) => el.child(this.button(t, "gh-review", "Review the diff", () =>
          run("tab.new", { mod: "bench-review", name: `Review #${reference.number}`, props: { pr: reference.url, terminal: owner } }))))
        .child(this.button(t, "gh-open", "Open in browser", (cx) => cx.open_url(reference.url), true)));
  }
}
