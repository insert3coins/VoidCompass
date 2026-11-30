/* Pilot's Handbook's page: the front page (right now, the shelves, bookmarks, recently read), a shelf, search results,
 * an article (read aloud if you like), bookmarks, and about these pages. It opens at what you're doing: main.js keeps
 * "right now", and a specific match (an engineer's workshop, a species) opens straight away, once. */
(function () {
  "use strict";
  const H = self.Handbook;
  const R = self.HandbookRender;
  const {el} = R;
  const $ = (id) => document.getElementById(id);
  const VOICES = {"The Watcher": "watcher", Aster: "aster", Axiom: "axiom", Meridian: "meridian", Lyra: "lyra", Nova: "nova"};
  const KIND_GROUPS = [["procedure", "Procedures"], ["guide", "Guides"], ["reference", "Reference"]];
  /** The pages each shelf's card names first, by title (others fill in if one isn't there). */
  const LEADS = {
    start: ["Start Here", "New Commander Roadmap", "Returning Commander Overview"], ships: ["Ships", "Ship Modules", "Frame Shift Drive"],
    engineering: ["Engineer Unlock Guide", "Engineering", "Engineers"], mining: ["How to Start Mining", "How to Laser Mine", "How to Core Mine"],
    exploration: ["Exploration", "Exobiology", "Detailed Surface Scanner"], missions: ["Missions", "Reading a Mission", "Mission Influence and BGS Effects"],
    powerplay: ["Powerplay", "Empire", "Archon Delaine"], carriers: ["Fleet Carriers", "Colonisation", "Trailblazers"],
    xeno: ["Thargoid", "Guardian", "Thargoid War History"], places: ["Lore and History", "Colonia", "Deciat"],
    game: ["Tools and Resources", "Game Reference", "Odyssey"],
  };

  let book = null;
  let settings = {};
  let now = [];          // what main.js keeps: [{key, why, ids, specific, since, at}]
  let marks = [];        // [{id, at}]
  let recent = [];       // [{id, at}]
  let opened = "";       // the right-now item the page last opened at
  let view = {name: "home"};
  const trail = [];      // the views before this one, for BACK
  let shownArticle = null;   // {id, node, sayings}
  let reading = null;        // {lit}
  let reader = null;
  let visible = true;

  const read = (path) => fetch(path).then((response) => {
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  });
  const keep = (key, value) => vc.storage.set(key, value).catch((error) => vc.warn(`Not kept (${key}):`, error));
  const plural = (count, word) => `${count.toLocaleString("en-GB")} ${word}${count === 1 ? "" : "s"}`;

  function button(label, data = {}, className = "ghost") {
    const node = el("button", className, label);
    node.type = "button";
    Object.assign(node.dataset, data);
    return node;
  }

  let toastTimer = 0;
  function toast(text) {
    const box = $("toast");
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
  }

  async function copy(text, what = "Address") {
    const ok = await vc.copy(text).catch(() => false);
    toast(ok ? `${what} copied: ${text}` : `Couldn't copy it. The address: ${text}`);
  }

  // -- right now ---------------------------------------------------------------------------------------------------------
  const live = () => now.filter((item) => item.ids?.some((id) => book.get(id)));
  const markOf = (item) => `${item.key}@${item.since ?? item.at}`;

  function fresh() {
    if (settings.open_to === false) return null;
    const item = live().find((each) => each.specific);
    return item && markOf(item) !== opened ? item : null;
  }

  function openItem(item) {
    opened = markOf(item);
    keep("opened", opened);
    const id = item.ids.find((each) => book.get(each));
    go({name: "article", id, why: item.why});
  }

  /** Opens at a fresh, specific "right now" (once each). True when it did. */
  function openToNow() {
    const item = fresh();
    if (!item || reading) return false;
    openItem(item);
    return true;
  }

  async function loadNow() {
    const kept = await vc.storage.get("now").catch(() => null);
    now = Array.isArray(kept) ? kept : [];
  }

  function banner() {
    const box = $("banner");
    const item = fresh();
    const target = item && item.ids.find((id) => book.get(id));
    if (!item || (view.name === "article" && view.id === target)) {
      box.hidden = true;
      return;
    }
    box.replaceChildren(el("span", "hb-chip hb-chip--now", "Right now"), el("span", "", ` ${item.why}: `),
      el("b", "", book.get(target).title), " ", button("OPEN IT", {now: "1"}, ""), " ", button("NOT NOW", {nownot: "1"}));
    box.hidden = false;
  }

  // -- moving about ------------------------------------------------------------------------------------------------------
  function go(next, {push = true} = {}) {
    stopReading();
    if (push && view) trail.push({...view, scroll: window.scrollY});
    view = next;
    draw();
  }

  function back() {
    stopReading();
    const previous = trail.pop();
    if (!previous) {
      if (view.name !== "home") { view = {name: "home"}; draw(); }
      return;
    }
    view = previous;
    draw(previous.scroll || 0);
  }

  function draw(scroll = 0) {
    $("back").hidden = trail.length === 0;
    const search = $("search");
    const wanted = view.name === "search" ? view.query : "";
    if (search.value !== wanted && document.activeElement !== search) search.value = wanted;
    const main = $("view");
    main.replaceChildren();
    main.dataset.view = view.name;
    shownArticle = null;
    ({home, shelf, search: results, article, marks: bookmarks, about}[view.name] || home)(main);
    if (view.name === "article" && view.h) {
      requestAnimationFrame(() => jump(view.h));
    } else {
      window.scrollTo(0, scroll);
    }
    banner();
  }

  function jump(id) {
    const target = document.getElementById(`s-${id}`);
    if (!target) return;
    target.scrollIntoView({block: "start"});
    target.classList.add("hb-flash");
    setTimeout(() => target.classList.remove("hb-flash"), 1600);
  }

  // -- the front page ----------------------------------------------------------------------------------------------------
  function home(main) {
    const items = live();
    if (items.length) {
      const section = el("section", "hb-now");
      section.append(el("h4", "", "Right now"));
      const row = el("div", "hb-now-cards");
      for (const item of items) {
        const card = el("div", `hb-now-card${item.specific ? " hb-now-card--sharp" : ""}`);
        card.append(el("span", "hb-label", item.why));
        const list = el("ul");
        for (const id of item.ids) {
          const found = book.get(id);
          if (!found) continue;
          const li = el("li");
          li.append(button(found.title, {open: id, why: item.why}, "hb-linkish"));
          if (found.kind === "procedure") li.append(el("span", "hb-chip", "Procedure"));
          list.append(li);
        }
        card.append(list);
        row.append(card);
      }
      section.append(row);
      main.append(section);
    }
    main.append(el("h4", "", "The shelves"));
    const shelves = el("div", "hb-shelves");
    for (const each of book.shelves) {
      const card = button("", {shelf: each.id}, "hb-shelf");
      const leads = (LEADS[each.id] || []).map((title) => book.byTitle(title)).filter((found) => found && found.shelf === each.id);
      const examples = [...new Set([...leads, ...book.onShelf(each.id)])].slice(0, 3).map((found) => found.title).join(" · ");
      card.append(el("b", "", each.title), el("span", "hb-count", plural(each.count, "page")), el("small", "", examples));
      shelves.append(card);
    }
    main.append(shelves);
    const two = el("div", "hb-two");
    two.append(listCard("Bookmarks", marks, "None yet: ☆ BOOKMARK on any page keeps it here."),
      listCard("Recently read", recent, "Nothing yet."));
    main.append(two);
    const about = el("p", "hb-about");
    about.append(`${plural(book.articles.length, "page")} from the `, el("b", "", book.source.name), `, written by its contributors, as it was on ${H.day(book.snapshot.exported)}. `,
      `${book.source.licence} · adapted for Void Compass. `, button("ABOUT THESE PAGES", {licence: "1"}, "ghost hb-small"));
    main.append(about);
  }

  function listCard(title, rows, empty) {
    const card = el("section", "vc-card hb-list-card");
    card.append(el("h4", "", title));
    const found = rows.map((row) => book.get(row.id)).filter(Boolean).slice(0, 8);
    if (!found.length) card.append(el("p", "vc-dim", empty));
    for (const each of found) card.append(row(each));
    if (title === "Bookmarks" && rows.length > 8) card.append(button(`ALL ${rows.length}`, {marks: "1"}, "ghost hb-small"));
    return card;
  }

  function row(article, snippet, words) {
    const node = button("", {open: article.id}, "hb-row");
    const head = el("span", "hb-row-head");
    head.append(words ? highlight(article.title, words) : el("b", "", article.title));
    if (article.kind === "procedure") head.append(el("span", "hb-chip", "Procedure"));
    node.append(head);
    const line = snippet ?? article.deck;
    if (line) node.append(words ? highlight(line, words, "small") : el("small", "", line));
    return node;
  }

  function highlight(text, words, tag = "b") {
    const node = el(tag);
    const pattern = new RegExp(`\\b(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[a-z0-9]*`, "gi");
    let at = 0;
    for (const match of String(text).matchAll(pattern)) {
      node.append(text.slice(at, match.index), el("mark", "", match[0]));
      at = match.index + match[0].length;
    }
    node.append(text.slice(at));
    return node;
  }

  // -- a shelf, search, bookmarks ----------------------------------------------------------------------------------------
  function shelf(main) {
    const found = book.shelf(view.shelf);
    if (!found) return home(main);
    main.append(el("h1", "hb-page-title", found.title), el("p", "vc-dim", plural(found.count, "page")));
    const rows = book.onShelf(found.id);
    for (const [kind, title] of KIND_GROUPS) {
      const group = rows.filter((each) => each.kind === kind);
      if (!group.length) continue;
      main.append(el("h4", "", `${title} · ${group.length}`));
      const list = el("div", "hb-rows");
      for (const each of group) list.append(row(each));
      main.append(list);
    }
  }

  function results(main) {
    const found = book.search(view.query);
    const words = H.tokens(view.query);
    main.append(el("p", "hb-found", found.length ? `${plural(found.length, "page")} for “${view.query.trim()}”` : `Nothing for “${view.query.trim()}”. Try fewer words, or another way of putting it.`));
    const list = el("div", "hb-rows");
    for (const hit of found) {
      const node = row(hit.article, hit.snippet, words);
      const where = el("span", "hb-where", book.shelf(hit.article.shelf)?.title || "");
      node.querySelector(".hb-row-head").append(where);
      list.append(node);
    }
    main.append(list);
  }

  function bookmarks(main) {
    main.append(el("h1", "hb-page-title", "Bookmarks"));
    const found = marks.map((mark) => book.get(mark.id)).filter(Boolean);
    if (!found.length) main.append(el("p", "vc-dim", "None yet: ☆ BOOKMARK on any page keeps it here, for this commander."));
    const list = el("div", "hb-rows");
    for (const each of found) {
      const line = el("div", "hb-mark-row");
      line.append(row(each), button("✕", {unmark: each.id}, "ghost hb-small"));
      line.lastChild.title = "Take this bookmark away";
      list.append(line);
    }
    main.append(list);
  }

  async function about(main) {
    const {source, snapshot} = book;
    main.append(el("h1", "hb-page-title", "About these pages"));
    const words = [
      [`The ${plural(book.articles.length, "page")} in Pilot's Handbook are the guides of the `, el("b", "", source.name),
        `, written by its contributors, as its public archive had them on ${H.day(snapshot.exported)}.`],
      ["They're adapted for Void Compass: drawn in its own style, with the site's templates, images, navigation boxes and anything it builds from its own data left out. ",
        "Where a page lost something, it says so and gives the page's address. Each page shows where it came from, its revision and its licence."],
      [`The Field Manual licenses its text under the ${source.licence_name} licence (${source.licence}), and these adapted pages are shared under it too.`],
      ["Pilot's Handbook isn't affiliated with, or endorsed by, the Field Manual. ", el("i", "", "Elite Dangerous"), " and its names belong to Frontier Developments plc."],
    ];
    for (const line of words) {
      const p = el("p", "hb-prose");
      p.append(...line);
      main.append(p);
    }
    const buttons = el("div", "hb-row-buttons");
    buttons.append(button("COPY THE FIELD MANUAL'S ADDRESS", {copy: source.site}), button("COPY THE ARCHIVE'S ADDRESS", {copy: source.archive}),
      button("COPY LICENCE ADDRESS", {copy: source.licence_url}));
    main.append(buttons);
    main.append(el("h4", "", "The licence"));
    const text = el("pre", "hb-pre hb-licence-text", "…");
    main.append(text);
    try {
      const response = await fetch(source.licence_file);
      text.textContent = response.ok ? await response.text() : `It's at ${source.licence_url}`;
    } catch {
      text.textContent = `It's at ${source.licence_url}`;
    }
  }

  // -- an article --------------------------------------------------------------------------------------------------------
  function article(main) {
    const data = book.get(view.id);
    if (!data) {
      main.append(el("p", "vc-dim", "That page isn't in the handbook."));
      return;
    }
    // A long article: its overview, one section, or all of it (view.part). A heading to go to opens its section.
    const split = R.parts(data);
    if (!split.split) view.part = "all";
    else if (view.part === undefined || view.part === "") {
      const at = R.sectionOf(split, view.h);
      view.part = at >= 0 ? at : "overview";
    }
    const {node, tools, sayings} = R.article(data, book, {why: view.why, split, part: view.part, words: view.words});
    const marked = marks.some((mark) => mark.id === data.id);
    const section = typeof view.part === "number";
    tools.append(button(marked ? "★ BOOKMARKED" : "☆ BOOKMARK", {bookmark: data.id}, marked ? "" : "ghost"),
      button(section ? "▶ READ THIS SECTION" : "▶ READ IT TO ME", {read: data.id}, ""), el("span", "hb-voice vc-dim", readerName()));
    if (split.split) {
      // A section's page has ALL ON ONE PAGE under its list of sections.
      if (view.part === "all") tools.append(button("SECTION BY SECTION", {part: "overview"}));
      else if (!section) tools.append(button("ALL ON ONE PAGE", {part: "all"}));
      const next = section ? split.sections[view.part + 1] : null;
      // Offered when a section has been read to the end.
      if (next) tools.append(Object.assign(button(`▶ READ ON: ${next.title}`, {readon: String(view.part + 1)}, ""), {hidden: true}));
    }
    main.append(node);
    shownArticle = {id: data.id, node, sayings, split: split.split ? split : null};
    recent = [{id: data.id, at: Date.now()}, ...recent.filter((each) => each.id !== data.id)].slice(0, 12);
    keep("recent", recent);
  }

  function readerName() {
    const name = settings.reader && settings.reader !== "Whoever is on watch" ? settings.reader : "whoever is on watch";
    return `Read by ${name}`;
  }

  function toggleMark(id) {
    const had = marks.some((mark) => mark.id === id);
    marks = had ? marks.filter((mark) => mark.id !== id) : [{id, at: Date.now()}, ...marks];
    keep("bookmarks", marks);
    toast(had ? "Bookmark taken away." : "Bookmarked.");
    if (view.name === "article") {
      const node = document.querySelector("[data-bookmark]");
      if (node) {
        node.textContent = had ? "☆ BOOKMARK" : "★ BOOKMARKED";
        node.classList.toggle("ghost", had);
      }
    } else {
      draw(window.scrollY);
    }
  }

  // -- reading aloud -----------------------------------------------------------------------------------------------------
  function startReading() {
    if (!shownArticle) return;
    const lines = [...shownArticle.node.querySelectorAll("[data-say]")]
      .map((node) => ({node, text: shownArticle.sayings.get(node)})).filter((line) => line.text);
    if (!lines.length) return;
    reading = {lit: null};
    setReadButton(true);
    reader.read(lines, {
      who: VOICES[settings.reader] || "",
      light(node) {
        if (!reading) return;
        reading.lit?.classList.remove("hb-reading");
        node.classList.add("hb-reading");
        reading.lit = node;
        const box = node.getBoundingClientRect();
        if (box.top < 70 || box.bottom > window.innerHeight - 20) node.scrollIntoView({block: "center", behavior: "smooth"});
      },
      end(why) {
        finishReading();
        const on = document.querySelector("[data-readon]");
        if (why === "done" && on) on.hidden = false;
        const voice = settings.reader && settings.reader !== "Whoever is on watch" ? `${settings.reader}'s voice` : "Your crew's voice";
        if (why === "silent") toast(`${voice} is off, or keeping quiet just now. The companion page's SETUP turns it on.`);
        else if (why === "hushed") toast("Your crew was hushed, so the reading stopped.");
        else if (why === "error") toast("It couldn't be read aloud (the plugin needs the speak permission).");
      },
    });
  }

  function finishReading() {
    if (!reading) return;
    reading.lit?.classList.remove("hb-reading");
    reading = null;
    setReadButton(false);
  }

  function stopReading() {
    if (!reading) return;
    reader.stop();
    finishReading();
  }

  function setReadButton(on) {
    const node = document.querySelector("[data-read]");
    if (node) node.textContent = on ? "■ STOP READING" : typeof view.part === "number" ? "▶ READ THIS SECTION" : "▶ READ IT TO ME";
  }

  // -- a section at a time -----------------------------------------------------------------------------------------------
  /** Another view of the article on screen: "overview", "all" or a section's index. BACK leaves the article (from a
   *  section: back to the overview it was opened from), rather than stepping back through every section read. */
  function openPart(value) {
    if (view.name !== "article") return;
    const part = value === "overview" || value === "all" ? value : Number(value);
    const fromOverview = view.part === "overview" && typeof part === "number";
    go({...view, part, h: ""}, {push: fromOverview});
  }

  /** A heading in the article on screen: in another section, that section opens at it. */
  function jumpTo(id) {
    const split = shownArticle?.split;
    if (split && view.part !== "all") {
      const at = R.sectionOf(split, id);
      if (at >= 0 && at !== view.part) {
        go({...view, part: at, h: id});
        return;
      }
    }
    jump(id);
  }

  // -- clicks and keys ---------------------------------------------------------------------------------------------------
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-id],[data-note],[data-url],[data-copy],[data-shelf],[data-open],[data-licence],[data-bookmark],[data-read],[data-unmark],[data-jump],[data-sort],[data-now],[data-nownot],[data-marks],[data-part],[data-readon]");
    if (!target) return;
    const data = target.dataset;
    if (target.tagName === "A") event.preventDefault();
    if (data.part) openPart(data.part);
    else if (data.readon) {
      openPart(data.readon);
      startReading();
    } else if (data.id) {
      if (view.name === "article" && view.id === data.id && data.h) jumpTo(data.h);
      else if (book.get(data.id)) go({name: "article", id: data.id, h: data.h || ""});
    } else if (data.note) {
      const note = document.getElementById(`note-${data.note}`);
      note?.scrollIntoView({block: "center"});
      note?.classList.add("hb-flash");
      setTimeout(() => note?.classList.remove("hb-flash"), 1600);
    } else if (data.url) copy(data.url);
    else if (data.copy) copy(data.copy);
    else if (data.shelf) go({name: "shelf", shelf: data.shelf});
    else if (data.open) {
      const item = data.why ? live().find((each) => each.why === data.why) : null;
      if (item?.specific) { opened = markOf(item); keep("opened", opened); }
      // From search results: the overview marks the sections with the words searched for.
      go({name: "article", id: data.open, why: data.why || "", words: view.name === "search" ? H.tokens(view.query) : undefined});
    } else if (data.licence) go({name: "about"});
    else if (data.bookmark) toggleMark(data.bookmark);
    else if (data.read) (reading ? stopReading : startReading)();
    else if (data.unmark) toggleMark(data.unmark);
    else if (data.jump) jump(data.jump);
    else if (data.sort) R.sortTable(target);
    else if (data.now) openToNow();
    else if (data.nownot) {
      const item = fresh();
      if (item) { opened = markOf(item); keep("opened", opened); }
      banner();
    } else if (data.marks) go({name: "marks"});
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if ((event.key === "Enter" || event.key === " ") && target.matches?.(".hb-ext, th[data-sort]")) {
      event.preventDefault();
      target.click();
    } else if (event.key === "/" && target !== $("search") && !target.matches?.("input, textarea")) {
      event.preventDefault();
      $("search").focus();
    } else if (event.altKey && event.key === "ArrowLeft") {
      event.preventDefault();
      back();
    } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
               && view.name === "article" && typeof view.part === "number" && shownArticle?.split && !target.matches?.("input, textarea, select")) {
      // A section's neighbours: left back to the overview from the first, right stops at the last.
      const next = view.part + (event.key === "ArrowRight" ? 1 : -1);
      if (next >= shownArticle.split.sections.length) return;
      event.preventDefault();
      openPart(next < 0 ? "overview" : String(next));
    }
  });
  document.addEventListener("mouseup", (event) => {
    if (event.button === 3) back();
  });

  let searchTimer = 0;
  $("search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const query = $("search").value;
      if (!query.trim()) {
        if (view.name === "search") back();
        return;
      }
      if (view.name === "search") {
        view.query = query;
        draw();
      } else {
        go({name: "search", query});
      }
    }, 90);
  });
  $("search").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      $("search").value = "";
      if (view.name === "search") back();
    } else if (event.key === "Enter") {
      const first = document.querySelector("#view .hb-row");
      if (first) first.click();
    }
  });
  $("home").addEventListener("click", () => { if (view.name !== "home") go({name: "home"}); });
  $("back").addEventListener("click", back);
  $("marks").addEventListener("click", () => { if (view.name !== "marks") go({name: "marks"}); });

  // -- shown again: open at what you're doing ----------------------------------------------------------------------------
  // The deck hides a plugin's page without telling it; the page notices it's no longer on screen, and back again.
  new IntersectionObserver((entries) => {
    const on = entries.some((entry) => entry.isIntersecting);
    if (on && !visible && book) loadNow().then(() => { if (!openToNow()) banner(); if (view.name === "home") draw(window.scrollY); });
    visible = on;
  }).observe($("seen"));

  // -- starting ----------------------------------------------------------------------------------------------------------
  async function start() {
    try {
      book = await H.open(read);
    } catch (error) {
      $("state").textContent = `The handbook's pages didn't load: ${error.message || error}`;
      return;
    }
    reader = self.HandbookReader.create(vc);
    settings = (await vc.settings.get().catch(() => ({}))) || {};
    marks = (await vc.storage.get("bookmarks").catch(() => null)) || [];
    recent = (await vc.storage.get("recent").catch(() => null)) || [];
    opened = (await vc.storage.get("opened").catch(() => null)) || "";
    await loadNow();
    $("state").hidden = true;
    if (!openToNow()) draw();
  }

  vc.on("settings", (next) => {
    settings = next || {};
    if (view.name === "article") {
      const node = document.querySelector(".hb-voice");
      if (node) node.textContent = readerName();
    }
  });
  vc.on("message", async (message) => {
    if (!message?.now || !book) return;
    await loadNow();
    if (visible && view.name === "home" && !reading && openToNow()) return;
    if (view.name === "home") draw(window.scrollY);
    else banner();
  });
  vc.on("commander", async () => {
    stopReading();
    trail.length = 0;
    marks = (await vc.storage.get("bookmarks").catch(() => null)) || [];
    recent = (await vc.storage.get("recent").catch(() => null)) || [];
    opened = (await vc.storage.get("opened").catch(() => null)) || "";
    await loadNow();
    view = {name: "home"};
    if (!openToNow()) draw();
  });

  start();
})();
