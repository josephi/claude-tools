import { View, div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, Textarea, TextareaState, v_virtual_list } from "gpui-base";
import { agents, checking, exec, pickFolder, props, setShared, settings, shared, theme, watchFolder, window, nextCommand } from "herdr";
import { parsePatch } from "./diff.js";
import { COMMENTS_KEY, formatReview, readComments, reviewKey, rowsWithComments, saveComment, withComments } from "./comments.js";
import { filePatch, gitReader, loadPullRequest, loadRepository } from "./git.js";
import { chooseTarget, rotate } from "./target.js";

const MODES = [{ id: "staged", label: "Staged" }, { id: "unstaged", label: "Not staged" }, { id: "branch", label: "Branch" }, { id: "pr", label: "Pull request" }];
const STATUS_COLOR = { A: "done", "?": "done", D: "blocked", R: "working", C: "working", M: "ansi6" };
const LIST_WIDTH = 260;
const FILE_ROW = 30;
const GUTTER_CHARS = 5;

export default class Review extends View {
  init(_props, cx) {
    const given = props() ?? {};
    this.folder = given.folder ?? null;
    this.pr = given.pr ?? null;
    this.terminal = given.terminal ?? null;
    this.mode = this.pr ? "pr" : null;
    this.files = { staged: [], unstaged: [], branch: [], pr: [] };
    this.rows = [];
    this.width = 900;
    this.loads = 0;
    this.handle = cx.focus_handle();
    this.text = TextareaState.new({ placeholder: "Tell Claude what to change here. Ctrl+Enter saves, Esc cancels.", rows: 3 });
    this.text.on("submit", (e, cx) => { if (e.secondary) this.save(cx); });
    this.reload(cx);
    if (checking()) return;
    this.listen(cx);
  }

  async close() {
    this.closed = true;
    this.watch?.cancel();
  }

  listen(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") this.handle.focus();
        if (command === "send") this.send(cx);
        if (command === "refresh") this.reload(cx);
        if (command === "next-file") this.step(1, cx);
        if (command === "previous-file") this.step(-1, cx);
        cx.notify();
      }
    });
  }

  follow(cx) {
    cx.spawn(async (cx) => {
      while (!this.closed && this.root) {
        this.watch = watchFolder(this.root);
        await this.watch;
        await cx.sleep(400);
        if (window()?.visible !== false) this.reload(cx);
        else this.stale = true;
      }
    });
  }

  fail(error, cx) {
    this.error = String(error?.message ?? error);
    cx.notify();
  }

  reload(cx) {
    const load = ++this.loads;
    this.stale = false;
    cx.spawn(async (cx) => {
      try {
        if (this.folder) {
          const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: this.folder });
          if (top.code !== 0 && !this.pr) throw new Error("This folder is not a git repository. Choose the one to review.");
          const root = top.code === 0 ? top.stdout.trim() : null;
          const first = root && !this.root && !this.pr;
          this.root = root;
          if (first && !checking()) this.follow(cx);
        }
        if (this.root) {
          const repository = await loadRepository(gitReader(exec, this.root));
          if (load !== this.loads) return;
          Object.assign(this.files, repository.files);
          this.branch = repository.branch;
          this.base = repository.base;
        }
        if (this.pr) this.files.pr = await loadPullRequest(exec, this.pr);
        if (load !== this.loads) return;
        this.mode ??= MODES.find((mode) => this.files[mode.id].length)?.id ?? "staged";
        this.error = null;
        const files = this.files[this.mode];
        await this.open(files.find((f) => f.path === this.file?.path) ?? files[0] ?? null, cx);
      } catch (error) {
        if (load === this.loads) this.fail(error, cx);
      }
      cx.notify();
    });
  }

  async open(file, cx) {
    this.file = file;
    if (!file) { this.rows = []; return; }
    const load = this.loads;
    const patch = await filePatch(gitReader(exec, this.root), this.mode, file, this.base);
    if (load !== this.loads || this.file !== file) return;
    this.rows = parsePatch(patch);
    cx.notify();
  }

  pick(file, cx) {
    this.editing = null;
    cx.spawn(async (cx) => {
      try { await this.open(file, cx); this.error = null; } catch (error) { this.fail(error, cx); }
    });
  }

  step(by, cx) {
    const files = this.files[this.mode] ?? [];
    if (files.length) this.pick(files[(files.indexOf(this.file) + by + files.length) % files.length], cx);
  }

  key() { return reviewKey(this.pr && this.mode === "pr" ? this.pr : this.root, this.mode); }

  comments() { return readComments(shared(COMMENTS_KEY), this.key()); }

  store(list) { setShared(COMMENTS_KEY, withComments(shared(COMMENTS_KEY), this.key(), list)); }

  edit(row, cx) {
    if (row.kind === "comment") this.editing = row.comment;
    else if (row.side) this.editing = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, path: this.file.path, side: row.side, line: row.line, quote: row.quote, text: "" };
    else return;
    this.text.set_value(this.editing.text);
    this.text.focus();
    this.sent = null;
    cx.notify();
  }

  finish(cx) {
    this.editing = null;
    this.handle.focus();
    cx.notify();
  }

  save(cx) {
    if (!this.editing) return;
    this.store(saveComment(this.comments(), { ...this.editing, text: this.text.value() }));
    this.finish(cx);
  }

  remove(cx) {
    this.store(this.comments().filter((c) => c.id !== this.editing.id));
    this.finish(cx);
  }

  subject() {
    if (this.mode === "pr") return this.pr;
    const what = { staged: "the staged changes", unstaged: "the changes not staged yet", branch: `the commits since ${this.base?.name}` }[this.mode];
    return `${what} on ${this.branch} in ${this.root}`;
  }

  message() { return formatReview(this.comments(), { subject: this.subject() }); }

  send(cx) {
    const target = chooseTarget(agents(), this.terminal);
    const sending = this.comments();
    if (!target || !sending.length || this.busy) return;
    const key = this.key(), text = this.message();
    this.busy = true;
    this.sent = null;
    cx.spawn(async (cx) => {
      try {
        const result = await exec("hc", ["send", target.address, text], { timeout: 90000 });
        if (result.code !== 0) throw new Error((result.stderr || result.stdout).trim());
        const done = new Set(sending.map((c) => c.id));
        const left = readComments(shared(COMMENTS_KEY), key).filter((c) => !done.has(c.id));
        setShared(COMMENTS_KEY, withComments(shared(COMMENTS_KEY), key, left));
        this.sent = { ok: true, text: `Sent to ${target.name}.` };
      } catch (error) {
        this.sent = { ok: false, text: `Not confirmed, so your comments are kept. Check the session before sending again. ${String(error?.message ?? error).slice(0, 200)}` };
      }
      this.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  button(t, id, label, action, { primary = false, enabled = true } = {}) {
    return h_flex().id(id).h(28).px(11).flex_none().items_center().rounded(7).text_size(12).font_medium()
      .border_1().border_color(primary && enabled ? t.solid : t.input)
      .bg(primary && enabled ? t.solid : t.raised).text_color(!enabled ? t.dim : primary ? t.solid_foreground : t.foreground)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click(action)).child(label);
  }

  header(t) {
    return h_flex().h(42).flex_none().px(12).gap(6).items_center().border_b(1).border_color(t.border)
      .children(MODES.filter((mode) => mode.id === "pr" ? this.pr : this.root).map((mode) => {
        const on = mode.id === this.mode;
        return h_flex().id(`mode-${mode.id}`).h(27).px(10).gap(6).flex_none().items_center().rounded(7).cursor_pointer().text_size(12.5)
          .bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.mode = mode.id; this.sent = null; this.pick(this.files[mode.id][0] ?? null, cx); })
          .child(mode.label).child(div().text_size(11).text_color(t.dim).child(String(this.files[mode.id].length)));
      }))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).px(6).child(this.mode === "pr" ? this.pr : this.root ? `${this.branch} · ${this.root}` : ""))
      .child(this.button(t, "review-refresh", "Refresh", (_e, cx) => this.reload(cx)));
  }

  fileRow(t, file, counts) {
    const slash = file.path.lastIndexOf("/") + 1;
    return h_flex().id(`file-${file.path}`).w_full().h(FILE_ROW).px(9).gap(7).flex_none().items_center().rounded(7).cursor_pointer().text_size(12.5)
      .tooltip(file.oldPath ? `${file.oldPath} → ${file.path}` : file.path)
      .when(this.file?.path === file.path, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .child(div().w(11).flex_none().text_size(11).text_color(t[STATUS_COLOR[file.status]] ?? t.muted).child(file.status === "?" ? "A" : file.status))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().child(div().flex_none().max_w(150).truncate().child(file.path.slice(slash)))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(file.path.slice(0, Math.max(0, slash - 1)))))
      .when(counts.has(file.path), (el) => el.child(div().px(5).rounded(5).bg(t.accent).text_color(t.accent_foreground).text_size(10.5).child(String(counts.get(file.path)))))
      .when(file.added > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.done).child(`+${file.added}`)))
      .when(file.deleted > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.blocked).child(`−${file.deleted}`)));
  }

  fileList(t, comments) {
    const counts = new Map();
    for (const c of comments) counts.set(c.path, (counts.get(c.path) ?? 0) + 1);
    const files = this.files[this.mode] ?? [];
    return div().w(LIST_WIDTH).h_full().flex_none().relative().border_r(1).border_color(t.border)
      .child(div().size_full().p(6).child(v_virtual_list("review-files", files.length, FILE_ROW, (i) => files[i].path,
        (range) => files.slice(range.start, range.end).map((file) => this.fileRow(t, file, counts))).size_full()
        .on_item_click((path, cx) => this.pick(files.find((file) => file.path === path), cx))))
      .child(Scrollbar.vertical("review-files").absolute().inset_0());
  }

  line(t, row, height, gutter) {
    const base = h_flex().w_full().h(height).flex_none();
    if (row.kind === "hunk") return base.px(12).bg(t.raised).text_color(t.dim).child(div().truncate().child(row.text));
    if (row.kind === "note") return base.px(12).text_color(t.dim).child(row.text);
    if (row.kind === "comment") return base.pl(gutter * 2 + 14).cursor_pointer()
      .child(h_flex().size_full().px(10).gap(8).items_center().bg(t.selected).border_l(3).border_color(row.stale ? t.working : t.accent).text_color(t.foreground)
        .child(div().flex_1().min_w(0).truncate().child(row.text))
        .when(row.first && row.stale, (el) => el.child(div().flex_none().text_size(11).text_color(t.working).child(`line ${row.comment.line} changed`))));
    const number = (value) => div().w(gutter).flex_none().text_right().text_color(t.dim).child(value === undefined ? "" : String(value));
    const sign = { add: "+", del: "-", same: " " }[row.kind];
    const chosen = this.editing && !this.editing.text && this.editing.side === row.side && this.editing.line === row.line;
    return base.gap(6).cursor_pointer().hover((s) => s.bg(t.hover))
      .when(row.kind === "add", (el) => el.bg(`${t.done}1c`)).when(row.kind === "del", (el) => el.bg(`${t.blocked}20`))
      .when(Boolean(chosen), (el) => el.bg(t.selected))
      .child(number(row.kind === "add" ? undefined : row.kind === "del" ? row.line : row.old)).child(number(row.kind === "del" ? undefined : row.line))
      .child(div().w(10).flex_none().text_color(row.kind === "add" ? t.done : row.kind === "del" ? t.blocked : t.dim).child(sign))
      .child(div().flex_1().min_w(0).whitespace_nowrap().child(row.text));
  }

  diff(t, comments) {
    const size = Math.min(settings().font_size ?? 14, 16.5), height = Math.ceil(size * 1.6), char = size * 0.62, gutter = Math.ceil(GUTTER_CHARS * char);
    const columns = Math.floor((this.width - LIST_WIDTH - gutter * 2 - 50) / char);
    const rows = this.file ? rowsWithComments(this.rows, comments.filter((c) => c.path === this.file.path), columns) : [];
    const longest = rows.reduce((max, row) => Math.max(max, row.text.length), 0);
    const empty = this.error ?? (this.mode === null ? "Loading changes…" : "Nothing changed here.");
    return v_flex().flex_1().min_w(0).h_full()
      .when(Boolean(this.file), (el) => el.child(h_flex().h(30).flex_none().px(12).items_center().border_b(1).border_color(t.border).text_size(12.5).text_color(t.muted)
        .child(div().truncate().child(this.file.oldPath ? `${this.file.oldPath} → ${this.file.path}` : this.file.path))))
      .when(!this.file || Boolean(this.error), (el) => el.child(v_flex().p(16).gap(12).items_start().text_color(this.error ? t.working : t.dim).child(empty)
        .when(Boolean(this.error) && !this.root && !this.pr, (el) => el.child(this.button(t, "review-folder", "Choose a repository", (_e, cx) => this.choose(cx), { primary: true })))))
      .when(Boolean(this.file) && !this.error, (el) => el.child(div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
        .child(div().id("review-diff-x").size_full().overflow_x_scrollbar()
          .child(div().w_full().min_w(Math.max(300, longest * char + gutter * 2 + 40)).h_full()
            .child(v_virtual_list("review-diff", rows.length, height, (i) => String(i),
              (range) => rows.slice(range.start, range.end).map((row) => this.line(t, row, height, gutter))).size_full()
              .on_item_click((key, cx) => this.edit(rows[Number(key)], cx)))))
        .child(Scrollbar.vertical("review-diff").viewport_from_layout().absolute().inset_0())));
  }

  choose(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Review" });
      if (folder) { this.folder = folder; this.mode = null; this.error = null; this.reload(cx); }
    });
  }

  editor(t, comments) {
    const c = this.editing;
    const known = comments.some((x) => x.id === c.id);
    return v_flex().flex_none().p(12).gap(8).border_t(2).border_color(t.accent).bg(t.surface)
      .child(h_flex().gap(8).text_size(12).text_color(t.muted).child(div().flex_none().text_color(t.accent).child(`${c.path}:${c.line}`)).child(div().min_w(0).truncate().text_color(t.dim).child(c.quote.trim())))
      .child(div().id("review-text").h(76).p(8).rounded(8).border_1().border_color(t.input).bg(t.background).cursor_text().text_size(13).text_color(t.foreground).child(Textarea.new(this.text).size_full()))
      .child(h_flex().gap(8).justify_end()
        .when(known, (el) => el.child(this.button(t, "review-delete", "Delete", (_e, cx) => this.remove(cx))))
        .child(this.button(t, "review-cancel", "Cancel", (_e, cx) => this.finish(cx)))
        .child(this.button(t, "review-save", known ? "Save" : "Add comment", (_e, cx) => this.save(cx), { primary: true })));
  }

  footer(t, comments) {
    const target = chooseTarget(agents(), this.terminal);
    const hint = comments.length ? `${comments.length} ${comments.length === 1 ? "comment" : "comments"} ready` : "Click a line to comment on it.";
    const several = agents().length > 1;
    return h_flex().h(46).flex_none().px(12).gap(8).items_center().border_t(1).border_color(t.border).text_size(12.5)
      .child(div().flex_1().min_w(0).truncate().text_color(this.sent ? (this.sent.ok ? t.done : t.blocked) : t.muted).tooltip(this.sent?.text ?? hint).child(this.sent?.text ?? hint))
      .child(h_flex().id("review-target").h(28).px(10).max_w(280).items_center().rounded(7).text_color(target ? t.foreground : t.dim).bg(t.surface)
        .when(several, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Click to send to another session")
          .on_click((_e, cx) => { this.terminal = rotate(agents(), target?.address); cx.notify(); }))
        .child(div().truncate().child(target ? `To ${target.name}` : "No session here")))
      .child(this.button(t, "review-copy", "Copy", (_e, cx) => { cx.write_to_clipboard(this.message()); this.sent = { ok: true, text: "Copied." }; cx.notify(); }, { enabled: comments.length > 0 }))
      .child(this.button(t, "review-send", this.busy ? "Sending…" : "Send to Claude", (_e, cx) => this.send(cx), { primary: true, enabled: comments.length > 0 && Boolean(target) && !this.busy }));
  }

  render() {
    const t = theme();
    const comments = this.mode ? this.comments() : [];
    return v_flex().id("bench-review").size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_size_change((size, cx) => { this.width = size.width / (settings().zoom ?? 1); cx.notify(); })
      .on_key_down((e, cx) => {
        if (!this.editing && e.key === "down") this.step(1, cx);
        else if (!this.editing && e.key === "up") this.step(-1, cx);
        else if (!this.editing) return;
        else if (e.key === "escape") this.finish(cx);
        else if (e.keystroke === "ctrl-enter" || e.keystroke === "cmd-enter") this.save(cx);
        else return;
        cx.stop_propagation();
      })
      .child(this.header(t))
      .child(h_flex().flex_1().min_h(0).items_start().child(this.fileList(t, comments)).child(this.diff(t, comments)))
      .when(Boolean(this.editing), (el) => el.child(this.editor(t, comments)))
      .child(this.footer(t, comments));
  }
}
