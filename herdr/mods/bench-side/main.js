// Agents list of Herdr's sheet-side mod (Apache-2.0) with pets from Herdr Pets (MIT). See NOTICE.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, layout, openOverlay, props, terminals, theme } from "herdr";
import { AgentList, groupedBySpace } from "./agents.js";
import { PetOverlay, isPetOverlay } from "./overlays.js";
import { followSessionNames } from "./names.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, toggleSidebar } from "./sidebar.js";

export default class BenchSide extends View {
  init(_props, cx) {
    if (isPetOverlay(props())) this.overlay = new PetOverlay(props(), cx);
    else {
      this.list = new AgentList(cx, !checking());
      followSessionNames(cx);
    }
  }

  title(t) {
    const shown = this.list.pets.shownAgents(agents(), terminals());
    const blocked = groupedBySpace() ? shown.filter((a) => a.status === "blocked").length : 0;
    return h_flex().gap(6).items_center().child("Agents")
      .when(shown.length > 0, (el) => el.child(div().text_color(t.dim).opacity(0.8).child(String(shown.length))))
      .when(blocked > 0, (el) => el.child(div().text_color(t.blocked).child(`${blocked} ${blocked === 1 ? "needs" : "need"} you`)));
  }

  sortButton(t) {
    const grouped = groupedBySpace();
    return h_flex().id("bench-agent-sort").size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip(`Sort agents: ${grouped ? "Grouped by space" : "Priority"}`)
      .on_click(() => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
      .child(svg(`mods/workspace-chrome/${grouped ? "layers" : "clock"}.svg`).size(15).flex_none());
  }

  render() {
    const t = theme();
    if (this.overlay) return this.overlay.render(t);
    const narrow = !expanded(findNode(layout(), SIDEBAR.id)?.size?.px ?? DEFAULT_SIDEBAR_WIDTH);
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, (el) => el.child(h_flex().h(30).flex_none().px(8).mx(8).mt(6).items_center().justify_between()
        .text_size(11.5).font_medium().text_color(t.dim).child(this.title(t)).child(this.list.pets.beside(t, this.sortButton(t)))))
      .when(!narrow && agents().length === 0, (el) => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .child("Agents show up here once they report their status.")))
      .map((el) => this.list.pets.hiddenNote(el, t, narrow))
      .child(v_flex().id("bench-agents").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").children(this.list.rows(t, narrow)))
      .when(narrow, (el) => el.child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("bench-agents-expand").text_color(t.dim).hover((s) => s.text_color(t.foreground)).tooltip("Expand sidebar")
          .on_click(toggleSidebar).child("»"))));
  }
}
