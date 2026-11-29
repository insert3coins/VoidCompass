/* Pilot's Handbook: an article's blocks drawn as the page's own elements. Words only ever go in as text (never as HTML),
 * links inside the handbook open its pages, and links out of it copy their address (a plugin opens nothing outside). */
(function (root) {
  "use strict";
  const H = root.Handbook;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  /** Words the reader says for this element, kept beside the page (data-say marks the elements, in reading order). */
  function say(node, text, sayings) {
    const words = H.speakable(text);
    if (!words) return node;
    node.dataset.say = String(sayings.size);
    sayings.set(node, words);
    return node;
  }

  const STATES = {
    "verified": ["Checked in the game", "ok"], "partially verified": ["Partly checked in the game", "ok"],
    "needs review": ["Not checked yet", "warn"], "draft": ["Still being written", "dim"],
    "upcoming content": ["Not in the game yet", "soon"], "upcoming": ["Not in the game yet", "soon"],
    "historical": ["About the game as it was", "dim"], "legacy only": ["Legacy only", "dim"],
  };
  const MODES = {live: "Live", legacy: "Legacy", both: "Live and Legacy"};

  // -- words in a line ---------------------------------------------------------------------------------------------------
  function runs(list, target) {
    const out = target || document.createDocumentFragment();
    for (const run of list || []) {
      if (typeof run === "string") {
        out.append(run);
        continue;
      }
      let node;
      if ("n" in run) {
        node = el("sup", "hb-fn");
        const link = el("a", "", `[${run.n}]`);
        link.href = `#note-${run.n}`;
        link.dataset.note = run.n;
        node.append(link);
        out.append(node);
        continue;
      }
      if ("br" in run) {
        out.append(el("br"));
        continue;
      }
      if ("code" in run) {
        out.append(el("code", "", run.code));
        continue;
      }
      if (run.a) {
        node = el("a", "hb-link", run.t);
        node.href = `#${run.a}`;
        node.dataset.id = run.a;
        if (run.h) node.dataset.h = run.h;
      } else if (run.x) {
        node = el("span", "hb-ext", run.t);
        node.dataset.url = run.x;
        node.tabIndex = 0;
        node.setAttribute("role", "link");
        node.title = `Copy the address: ${run.x}`;
      } else {
        node = document.createTextNode(run.t);
      }
      if (run.i) {
        const wrap = el("i");
        wrap.append(node);
        node = wrap;
      }
      if (run.b) {
        const wrap = el("b");
        wrap.append(node);
        node = wrap;
      }
      out.append(node);
    }
    return out;
  }

  // -- blocks ------------------------------------------------------------------------------------------------------------
  function blocks(list, ctx, parent) {
    for (const block of list || []) {
      const node = one(block, ctx);
      if (node) parent.append(node);
    }
    return parent;
  }

  function one(block, ctx) {
    if (block.p) return say(runs(block.p, el("p")), H.runsText(block.p), ctx.sayings);
    if (block.h) {
      const level = Math.min(Math.max(block.h, 2), 5);
      const node = el(level <= 4 ? `h${level}` : "h5", `hb-h hb-h${level}`);
      runs(block.c, node);
      if (block.id) node.id = `s-${block.id}`;
      if (level === 2) ctx.contents.push({id: block.id, text: H.runsText(block.c)});
      return say(node, H.runsText(block.c), ctx.sayings);
    }
    if (block.ul || block.ol) {
      const list = el(block.ol ? "ol" : "ul", "hb-list");
      (block.ul || block.ol).forEach((item, index) => {
        const li = el("li");
        const words = H.runsText(item.c);
        if (words.trim()) li.append(say(runs(item.c, el("span", "hb-li")), block.ol ? `${index + 1}. ${words}` : words, ctx.sayings));
        if (item.b?.length) blocks(item.b, ctx, li);
        list.append(li);
      });
      return list;
    }
    if (block.dl) {
      const list = el("dl", "hb-dl");
      for (const [term, defs] of block.dl) {
        if (H.runsText(term).trim()) list.append(say(runs(term, el("dt")), H.runsText(term), ctx.sayings));
        for (const each of defs) list.append(say(runs(each, el("dd")), H.runsText(each), ctx.sayings));
      }
      return list;
    }
    if (block.box) {
      const box = el("section", `hb-box hb-box--${block.box}`);
      box.append(say(el("header", "hb-box-label", block.label), `${block.label}.`, ctx.sayings));
      blocks(block.b, ctx, box);
      return box;
    }
    if (block.step !== undefined) {
      const step = el("section", "hb-step");
      const head = el("header", "hb-step-head");
      if (block.step) head.append(el("span", "hb-step-n", block.step));
      const title = runs(block.title, el("h3", "hb-step-title"));
      head.append(title);
      say(title, `${block.step ? `Step ${block.step}. ` : ""}${H.runsText(block.title)}`, ctx.sayings);
      step.append(head);
      blocks(block.b, ctx, step);
      return step;
    }
    if (block.table) return table(block.table, ctx);
    if (block.facts) return facts(block, ctx);
    if (block.pre !== undefined) return el("pre", "hb-pre", block.pre);
    if (block.quote) return blocks(block.quote, ctx, el("blockquote", "hb-quote"));
    if (block.see) {
      const nav = el("nav", "hb-see");
      nav.append(el("h4", "", "See also"));
      const row = el("div", "hb-see-links");
      for (const link of block.see) row.append(runs([link]));
      nav.append(row);
      return nav;
    }
    if (block.main) {
      const line = el("p", "hb-main", "The main page for this: ");
      runs(block.main, line);
      return line;
    }
    if (block.cards) {
      const grid = el("div", "hb-cards");
      for (const card of block.cards) {
        const box = el("div", "hb-card");
        const name = el("b", "", "");
        name.append(runs(card.url ? [{t: card.name, x: card.url}] : [card.name]));
        box.append(name);
        if (card.full) box.append(el("small", "hb-card-full", card.full));
        if (card.text) box.append(runs(card.text, el("p")));
        if (card.tags?.length) {
          const tags = el("div", "hb-tags");
          for (const tag of card.tags) tags.append(el("span", "hb-chip", tag));
          box.append(tags);
        }
        grid.append(box);
      }
      return grid;
    }
    if (block.notes) {
      ctx.notesHere = true;
      return notes(ctx);
    }
    if (block.hr) return el("hr");
    return null;
  }

  function table(data, ctx) {
    const wrap = el("div", "hb-table");
    const node = el("table");
    if (data.cap) node.append(runs(data.cap, el("caption")));
    const head = data.rows.length > 1 && data.rows[0].every((cell) => cell.h);
    const thead = head ? el("thead") : null;
    const tbody = el("tbody");
    data.rows.forEach((row, index) => {
      const tr = el("tr");
      for (const cell of row) {
        const td = el(cell.h ? "th" : "td");
        if (cell.cs) td.colSpan = cell.cs;
        if (cell.rs) td.rowSpan = cell.rs;
        if (cell.c) runs(cell.c, td);
        else blocks(cell.b, ctx, td);
        tr.append(td);
      }
      (head && index === 0 ? thead : tbody).append(tr);
    });
    if (thead) node.append(thead);
    node.append(tbody);
    const simple = data.rows.every((row) => row.every((cell) => !cell.cs && !cell.rs));
    if (data.sort && head && simple) {
      node.classList.add("hb-sortable");
      thead.querySelectorAll("th").forEach((th, column) => {
        th.tabIndex = 0;
        th.title = "Sort by this";
        th.dataset.sort = column;
      });
    }
    wrap.append(node);
    return wrap;
  }

  /** A sortable table's rows, by the column you clicked (again: the other way). */
  function sortTable(th) {
    const tableNode = th.closest("table");
    const column = Number(th.dataset.sort);
    const down = th.dataset.dir !== "up";
    tableNode.querySelectorAll("th[data-sort]").forEach((each) => { delete each.dataset.dir; });
    th.dataset.dir = down ? "up" : "down";
    const body = tableNode.tBodies[0];
    const rows = [...body.rows];
    const key = (row) => (row.cells[column]?.textContent || "").trim();
    rows.sort((a, b) => key(a).localeCompare(key(b), "en-GB", {numeric: true, sensitivity: "base"}) * (down ? 1 : -1));
    body.append(...rows);
  }

  function facts(block, ctx) {
    const box = el("aside", "hb-facts");
    box.append(el("h4", "", block.title || "At a glance"));
    const list = el("dl");
    for (const [label, value] of block.facts) {
      if (label) list.append(el("dt", "", label));
      list.append(runs(value, el("dd")));
    }
    box.append(list);
    ctx.facts.push(box);
    return null;
  }

  function notes(ctx) {
    const section = el("section", "hb-notes");
    section.id = "hb-notes";
    const list = el("ol");
    for (const [number, words] of ctx.article.notes) {
      const li = el("li");
      li.id = `note-${number}`;
      li.value = number;
      runs(words, li);
      list.append(li);
    }
    section.append(list);
    return section;
  }

  // -- the credit, every article -------------------------------------------------------------------------------------------
  function credit(article, source) {
    const line = el("p", "hb-credit");
    line.append("From the ", el("b", "", source.name), " · ");
    line.append(runs([{t: source.licence, x: source.licence_url}]), " · adapted for Void Compass · revision ");
    line.append(`${article.src.rev} of ${H.day(article.src.at)} · `);
    const copy = el("button", "ghost hb-small", "COPY ITS LINK");
    copy.type = "button";
    copy.dataset.copy = article.src.url;
    line.append(copy);
    return line;
  }

  function licence(article, source) {
    const foot = el("footer", "hb-licence");
    const words = el("p");
    words.append(`“${article.title}” is adapted from the `, el("b", "", source.name), `, written by its contributors: revision ${article.src.rev} of `,
      el("span", "hb-url", article.src.url), `, ${H.day(article.src.at)}. It is licensed under ${source.licence_name} (${source.licence}), and so is this version. `,
      "Pilot's Handbook draws it in its own style and leaves out the site's templates, images and anything the site builds from its own data. ",
      "Pilot's Handbook isn't affiliated with, or endorsed by, the Field Manual.");
    foot.append(words);
    const row = el("div", "hb-licence-buttons");
    for (const [label, data] of [["COPY PAGE ADDRESS", {copy: article.src.url}], ["COPY LICENCE ADDRESS", {copy: source.licence_url}], ["THE LICENCE", {licence: "1"}]]) {
      const button = el("button", "ghost hb-small", label);
      button.type = "button";
      Object.assign(button.dataset, data);
      row.append(button);
    }
    foot.append(row);
    return foot;
  }

  function status(state) {
    if (!state?.state) return null;
    const [label, tone] = STATES[state.state.toLowerCase()] || [state.state, "dim"];
    const box = el("div", "hb-status");
    const chip = el("span", `hb-chip hb-chip--${tone}`, label + (state.reviewed ? ` · reviewed ${H.day(state.reviewed)}` : ""));
    box.append(chip);
    if (state.doubt) {
      const doubt = el("p", "hb-doubt");
      doubt.append(el("b", "", "Not certain: "), state.doubt);
      box.append(doubt);
    }
    const rows = [["Game", MODES[(state.mode || "").toLowerCase()] || state.mode], ["Version", state.version], ["Sources", state.quality]].filter(([, value]) => value);
    if (rows.length) {
      const more = el("details", "hb-checked");
      more.append(el("summary", "", "How it was checked"));
      const list = el("dl");
      for (const [key, value] of rows) list.append(el("dt", "", key), el("dd", "", value));
      more.append(list);
      box.append(more);
    }
    return box;
  }

  function partial(article) {
    if (!article.gen?.length) return null;
    const box = el("div", "hb-partial");
    box.append(el("b", "", article.gen.includes("lists") ? "Part of this page isn't here. " : "This page's data box isn't here. "),
      article.gen.includes("lists")
        ? "The Field Manual builds some of it from its own data, on its own site. The whole page is at "
        : "The Field Manual builds it from its own data, on its own site. The whole page is at ",
      el("span", "hb-url", article.src.url), " ");
    const copy = el("button", "ghost hb-small", "COPY ITS LINK");
    copy.type = "button";
    copy.dataset.copy = article.src.url;
    box.append(copy);
    return box;
  }

  /** The whole article: {node, sayings (element -> words, for reading aloud)}. `book` names the shelf. */
  function article(data, book, options = {}) {
    const ctx = {article: data, sayings: new Map(), contents: [], facts: [], notesHere: false};
    const node = el("article", "hb-article");
    const crumbs = el("div", "hb-crumbs");
    if (options.why) crumbs.append(el("span", "hb-chip hb-chip--now", `Right now · ${options.why}`));
    const shelf = book.shelf(data.shelf);
    if (shelf) {
      const back = el("button", "ghost hb-small", shelf.title);
      back.type = "button";
      back.dataset.shelf = shelf.id;
      crumbs.append(back);
    }
    crumbs.append(el("span", "hb-chip", book.kind(data)));
    node.append(crumbs);
    node.append(say(el("h1", "hb-title", data.title), data.title, ctx.sayings));
    if (data.deck) node.append(say(el("p", "hb-deck", data.deck), data.deck, ctx.sayings));
    node.append(credit(data, book.source));
    const tools = el("div", "hb-tools");
    node.append(tools);
    const state = status(data.status);
    if (state) node.append(state);
    const gap = partial(data);
    if (gap) node.append(gap);
    const layout = el("div", "hb-layout");
    const body = el("div", "hb-body");
    blocks(data.b, ctx, body);
    if (data.notes.length && !ctx.notesHere) body.append(notes(ctx));
    const side = el("aside", "hb-side");
    for (const box of ctx.facts) side.append(box);
    if (ctx.contents.length >= 4) {
      const contents = el("nav", "hb-contents");
      contents.append(el("h4", "", "On this page"));
      for (const entry of ctx.contents) {
        const link = el("a", "", entry.text);
        link.href = `#s-${entry.id}`;
        link.dataset.jump = entry.id;
        contents.append(link);
      }
      side.append(contents);
    }
    layout.append(body);
    if (side.childElementCount) layout.append(side);
    else layout.classList.add("hb-layout--one");
    node.append(layout);
    node.append(licence(data, book.source));
    return {node, tools, sayings: ctx.sayings};
  }

  root.HandbookRender = {el, runs, article, sortTable, STATES};
})(self);
