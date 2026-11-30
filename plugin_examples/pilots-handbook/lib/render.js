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

  /** The notes, or only those numbered in `only` (a section's own). */
  function notes(ctx, only = null) {
    const section = el("section", "hb-notes");
    section.id = "hb-notes";
    const list = el("ol");
    for (const [number, words] of ctx.article.notes) {
      if (only && !only.has(Number(number))) continue;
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

  // -- a section at a time (5.8.7) ---------------------------------------------------------------------------------------
  // A long article opens on an overview (what comes before its first section, its key facts, and a card for each
  // section); each section is then a page of its own, with the sections down the side and PREV/NEXT. Short articles and
  // step-by-step procedures (followed top to bottom) stay one page, and ALL ON ONE PAGE is always there.
  const SPLIT_SECTIONS = 3;
  const SPLIT_WORDS = 500;
  const countWords = (blocks) => H.lines(blocks, {tables: true}).reduce((sum, line) => sum + (line.text.match(/\S+/g) || []).length, 0);

  /** An article cut at its second-level headings: {intro, sections: [{id, title, blocks, words}], words, split}. */
  function parts(data) {
    const intro = [];
    const sections = [];
    for (const block of data.b || []) {
      if (block.h === 2) sections.push({id: block.id || `part-${sections.length + 1}`, title: H.runsText(block.c), blocks: [block]});
      else (sections.length ? sections[sections.length - 1].blocks : intro).push(block);
    }
    for (const section of sections) section.words = countWords(section.blocks);
    const words = countWords(intro) + sections.reduce((sum, section) => sum + section.words, 0);
    const split = data.kind !== "procedure" && sections.length >= SPLIT_SECTIONS && words >= SPLIT_WORDS;
    return {intro, sections, words, split};
  }

  /** The section a heading (or anything with that id) is in, or -1. */
  function sectionOf(split, id) {
    if (!id) return -1;
    const needle = `"id":${JSON.stringify(id)}`;
    return split.sections.findIndex((section) => section.id === id || JSON.stringify(section.blocks).includes(needle));
  }

  /** The footnote numbers some blocks cite. */
  function cited(list) {
    const out = new Set();
    for (const match of JSON.stringify(list || []).matchAll(/"n":(\d+)/g)) out.add(Number(match[1]));
    return out;
  }

  const minutes = (words) => `${Math.max(1, Math.round(words / 200))} min`;
  const clip = (text, size) => (text.length <= size ? text : `${text.slice(0, size).replace(/\s+\S*$/, "")}…`);

  function partButton(className, part, ...children) {
    const node = el("button", className);
    node.type = "button";
    node.dataset.part = String(part);
    node.append(...children);
    return node;
  }

  /** The overview's cards, one a section. Sections with every word you searched for are marked, leaving out the words
   *  in the article's own title (they found the article, and most of its sections say them). */
  function sectionCards(split, words, title) {
    const nav = el("nav", "hb-parts");
    nav.append(el("h4", "", `In this article · ${split.sections.length} sections`));
    const grid = el("div", "hb-part-cards");
    const named = new Set(H.tokens(title));
    const wanted = (words || []).filter((word) => !named.has(word)).map((word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"));
    split.sections.forEach((section, index) => {
      const said = H.lines(section.blocks.slice(1), {tables: true});
      const first = said.find((line) => line.kind === "p" || line.kind === "li") || said[0];
      const meta = el("span", "hb-part-meta", minutes(section.words));
      const card = partButton("hb-part-card", index, el("span", "hb-part-n", String(index + 1).padStart(2, "0")), el("b", "", section.title));
      if (first?.text) card.append(el("small", "", clip(H.speakable(first.text), 150)));
      const text = said.map((line) => line.text).join(" ");
      if (wanted.length && wanted.every((pattern) => pattern.test(text))) {
        card.classList.add("hb-part-card--hit");
        meta.append(" · ", el("span", "hb-chip hb-chip--now", "Matches your search"));
      }
      card.append(meta);
      grid.append(card);
    });
    nav.append(grid);
    return nav;
  }

  /** The sections down the side of a section's page. */
  function rail(split, part) {
    const nav = el("nav", "hb-rail");
    nav.append(el("h4", "", "Sections"));
    nav.append(partButton("hb-rail-item", "overview", el("span", "hb-rail-n", "·"), el("span", "", "Overview")));
    split.sections.forEach((section, index) => {
      const item = partButton(`hb-rail-item${index === part ? " on" : ""}`, index, el("span", "hb-rail-n", String(index + 1)), el("span", "", section.title));
      if (index === part) item.setAttribute("aria-current", "page");
      nav.append(item);
    });
    nav.append(partButton("ghost hb-small hb-rail-all", "all", "ALL ON ONE PAGE"));
    return nav;
  }

  /** PREV and NEXT at the foot of a section. */
  function pager(split, part) {
    const nav = el("nav", "hb-pager");
    const previous = split.sections[part - 1];
    const next = split.sections[part + 1];
    nav.append(partButton("ghost hb-pager-prev", previous ? part - 1 : "overview", el("small", "", previous ? "PREVIOUS" : "BACK TO"),
      el("b", "", `◀ ${previous ? previous.title : "Overview"}`)));
    if (next) nav.append(partButton("hb-pager-next", part + 1, el("small", "", "NEXT"), el("b", "", `${next.title} ▶`)));
    return nav;
  }

  /** The article, or one view of it: {node, tools, sayings (element -> words, for reading aloud)}. `book` names the
   *  shelf. options.split (from parts) and options.part ("overview", a section's index, or "all") pick the view;
   *  options.words marks the sections a search found. */
  function article(data, book, options = {}) {
    const ctx = {article: data, sayings: new Map(), contents: [], facts: [], notesHere: false};
    const split = options.split?.split ? options.split : null;
    const part = split ? options.part : "all";
    const section = typeof part === "number" ? split.sections[part] : null;
    const node = el("article", `hb-article hb-article--${section ? "section" : part}`);
    const crumbs = el("div", "hb-crumbs");
    if (options.why) crumbs.append(el("span", "hb-chip hb-chip--now", `Right now · ${options.why}`));
    const shelf = book.shelf(data.shelf);
    if (shelf) {
      const back = el("button", "ghost hb-small", shelf.title);
      back.type = "button";
      back.dataset.shelf = shelf.id;
      crumbs.append(back);
    }
    if (section) crumbs.append(partButton("ghost hb-small", "overview", data.title));
    crumbs.append(el("span", "hb-chip", book.kind(data)));
    node.append(crumbs);
    if (section) {
      node.append(el("p", "hb-section-of", `${data.title} · section ${part + 1} of ${split.sections.length} · ${minutes(section.words)}`));
      const title = say(el("h1", "hb-title"), section.title, ctx.sayings);
      runs(section.blocks[0].c, title);
      title.id = `s-${section.id}`;
      node.append(title);
    } else {
      node.append(say(el("h1", "hb-title", data.title), data.title, ctx.sayings));
      if (data.deck) node.append(say(el("p", "hb-deck", data.deck), data.deck, ctx.sayings));
    }
    node.append(credit(data, book.source));
    const tools = el("div", "hb-tools");
    node.append(tools);
    if (!section) {
      const state = status(data.status);
      if (state) node.append(state);
      const gap = partial(data);
      if (gap) node.append(gap);
    }
    const layout = el("div", "hb-layout");
    const body = el("div", "hb-body");
    if (section) {
      blocks(section.blocks.slice(1), ctx, body);
      const own = cited(section.blocks);
      if (own.size && !ctx.notesHere) body.append(el("h4", "hb-notes-head", "Notes"), notes(ctx, own));
      body.append(pager(split, part));
    } else if (part === "overview") {
      blocks(split.intro, ctx, body);
      const own = cited(split.intro);
      if (own.size) body.append(notes(ctx, own));
      body.append(sectionCards(split, options.words, data.title));
    } else {
      blocks(data.b, ctx, body);
      if (data.notes.length && !ctx.notesHere) body.append(notes(ctx));
    }
    const side = el("aside", "hb-side");
    for (const box of ctx.facts) side.append(box);
    if (part === "all" && ctx.contents.length >= 4) {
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
    if (section) {
      layout.classList.add("hb-layout--rail");
      layout.append(rail(split, part));
    }
    layout.append(body);
    if (side.childElementCount) layout.append(side);
    else layout.classList.add("hb-layout--one");
    node.append(layout);
    node.append(licence(data, book.source));
    return {node, tools, sayings: ctx.sayings};
  }

  root.HandbookRender = {el, runs, article, parts, sectionOf, sortTable, STATES};
})(self);
