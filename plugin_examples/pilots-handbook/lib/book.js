/* Pilot's Handbook: the book itself. Loads the articles and their index, finds things, and turns an article's blocks
 * into plain words (for snippets and for reading aloud). The page, main.js and Node's tests all load it. */
(function (root) {
  "use strict";

  // -- words: the same rules the index was made with (tools' tokens() and stem()) -----------------------------------------
  const STOP = new Set(`a an and are as at be been but by can do does for from has have how i if in into is it its may more
    most must no not of on once or our out over so such than that the their them then there these they this those through
    to too under up us was we were what when where which while who why will with without would you your yours`.split(/\s+/));

  const fold = (text) => String(text ?? "").normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase();

  function stem(word) {
    if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
    if (word.length > 4 && /(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
    if (word.length > 3 && word.endsWith("s") && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
    return word;
  }

  function tokens(text) {
    const words = fold(text).replace(/'s /g, " ").match(/[a-z0-9]+/g) || [];
    return words.filter((word) => !STOP.has(word) && (word.length > 1 || /^\d+$/.test(word))).map(stem);
  }

  // -- an article's words ----------------------------------------------------------------------------------------------
  /** The words of some runs: footnote numbers left out unless `notes`. */
  function runsText(runs, notes = false) {
    let out = "";
    for (const run of runs || []) {
      if (typeof run === "string") out += run;
      else if ("t" in run) out += run.t;
      else if ("code" in run) out += run.code;
      else if ("br" in run) out += " ";
      else if ("n" in run && notes) out += `[${run.n}]`;
    }
    return out;
  }

  /** Every line of words in some blocks, in reading order ({text, kind}); tables and facts only when asked. */
  function lines(blocks, options = {}, out = []) {
    for (const block of blocks || []) {
      if (block.p) out.push({text: runsText(block.p), kind: "p"});
      else if (block.h) out.push({text: runsText(block.c), kind: "h"});
      else if (block.ul || block.ol) {
        (block.ul || block.ol).forEach((item, index) => {
          const words = runsText(item.c);
          if (words.trim()) out.push({text: block.ol ? `${index + 1}. ${words}` : words, kind: "li"});
          lines(item.b, options, out);
        });
      } else if (block.dl) {
        for (const [term, defs] of block.dl) {
          if (runsText(term).trim()) out.push({text: runsText(term), kind: "dt"});
          for (const each of defs) out.push({text: runsText(each), kind: "dd"});
        }
      } else if (block.box) {
        out.push({text: block.label, kind: "label"});
        lines(block.b, options, out);
      } else if (block.step !== undefined) {
        out.push({text: `${block.step ? `Step ${block.step}. ` : ""}${runsText(block.title)}`, kind: "h"});
        lines(block.b, options, out);
      } else if (block.quote) lines(block.quote, options, out);
      else if (block.table && options.tables) {
        for (const row of block.table.rows) out.push({text: row.map((cell) => cell.c ? runsText(cell.c) : lines(cell.b, options).map((each) => each.text).join(" ")).join(" · "), kind: "row"});
      } else if (block.facts && options.tables) {
        for (const [label, value] of block.facts) out.push({text: `${label}: ${runsText(value)}`, kind: "fact"});
      } else if (block.cards && options.tables) {
        for (const card of block.cards) out.push({text: `${card.name}${card.full ? ` (${card.full})` : ""}: ${runsText(card.text)}`, kind: "card"});
      }
    }
    return out;
  }

  /** Words as a crewmate should say them. */
  function speakable(text) {
    return String(text || "")
      .replace(/\[\d+\]/g, "")
      .replace(/(\d)\s*Ls\b/g, "$1 light seconds").replace(/(\d)\s*ly\b/g, "$1 light years").replace(/(\d)\s*kly\b/g, "$1 thousand light years")
      .replace(/(\d)\s*×\s*/g, "$1 times ").replace(/\s*[—–]\s*/g, ", ").replace(/\s*→\s*/g, " to ")
      .replace(/\be\.g\./gi, "for example").replace(/\bi\.e\./gi, "that is").replace(/\bvs\.?\b/gi, "versus")
      .replace(/\bCMDR\b/g, "Commander").replace(/\bCMDRs\b/g, "Commanders")
      .replace(/\s+/g, " ").trim();
  }

  /** Lines into pieces a crewmate can say in one go: whole sentences, no longer than `max` characters. */
  function pieces(text, max = 420) {
    text = speakable(text);
    if (!text) return [];
    if (text.length <= max) return [text];
    const sentences = text.match(/[^.!?;:]+[.!?;:]+["')\]]*\s*|[^.!?;:]+$/g) || [text];
    const out = [];
    let current = "";
    for (let sentence of sentences) {
      sentence = sentence.trim();
      while (sentence.length > max) {
        const cut = sentence.lastIndexOf(" ", max) > max / 2 ? sentence.lastIndexOf(" ", max) : max;
        if (current) { out.push(current); current = ""; }
        out.push(sentence.slice(0, cut).trim());
        sentence = sentence.slice(cut).trim();
      }
      if (!sentence) continue;
      if (current && current.length + 1 + sentence.length > max) { out.push(current); current = sentence; }
      else current = current ? `${current} ${sentence}` : sentence;
    }
    if (current) out.push(current);
    return out;
  }

  // -- the book --------------------------------------------------------------------------------------------------------
  const KINDS = {procedure: "Procedure", guide: "Guide", reference: "Reference"};

  /** The handbook, loaded: `read(path)` answers a path like "data/articles.json" with its parsed JSON. */
  async function open(read) {
    const [articles, search, source, snapshot] = await Promise.all([
      read("data/articles.json"), read("data/search.json"), read("data/source.json"), read("data/snapshot.json")]);
    return new Book(articles.articles, search, source, snapshot);
  }

  class Book {
    constructor(articles, search, source, snapshot) {
      this.articles = articles;
      this.source = source;
      this.snapshot = snapshot;
      this.byId = new Map(articles.map((article) => [article.id, article]));
      this.index = search.index;
      this.order = search.ids.map((id) => this.byId.get(id));
      this.vocabulary = Object.keys(search.index).sort();
      this.titles = new Map();
      for (const article of articles) {
        this.titles.set(fold(article.title), article.id);
        for (const alias of article.aliases || []) if (!this.titles.has(fold(alias))) this.titles.set(fold(alias), article.id);
      }
      this.shelves = snapshot.shelves.filter((shelf) => shelf.count);
      this.plainCache = new Map();
    }

    get(id) { return this.byId.get(id) || null; }

    byTitle(title) { return this.get(this.titles.get(fold(title).trim())); }

    shelf(id) { return this.shelves.find((shelf) => shelf.id === id) || null; }

    /** A shelf's articles: procedures, then guides, then the rest, each by title. */
    onShelf(id) {
      const rank = {procedure: 0, guide: 1, reference: 2};
      return this.articles.filter((article) => article.shelf === id)
        .sort((a, b) => rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title, "en-GB"));
    }

    kind(article) { return KINDS[article.kind] || "Reference"; }

    plain(article) {
      if (!this.plainCache.has(article.id)) this.plainCache.set(article.id, lines(article.b, {tables: true}).map((line) => line.text).join("\n"));
      return this.plainCache.get(article.id);
    }

    /** Words in the index that start with `prefix` (the vocabulary is sorted). */
    startingWith(prefix, limit = 80) {
      let low = 0, high = this.vocabulary.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (this.vocabulary[middle] < prefix) low = middle + 1; else high = middle;
      }
      const out = [];
      for (let at = low; at < this.vocabulary.length && out.length < limit && this.vocabulary[at].startsWith(prefix); at++) out.push(this.vocabulary[at]);
      return out;
    }

    /** Articles for what you typed, best first: [{article, score, snippet}]. The word still being typed matches as a prefix. */
    search(query, limit = 40) {
      const words = tokens(query);
      if (!words.length) return [];
      const typing = !/\s$/.test(query);
      const hits = words.map((word, position) => {
        const found = new Map();
        const add = (key, factor) => {
          const postings = this.index[key] || [];
          for (let at = 0; at < postings.length; at += 2) {
            const weight = postings[at + 1] * factor;
            if (!(found.get(postings[at]) >= weight)) found.set(postings[at], weight);
          }
        };
        add(word, 1);
        // The word still being typed, and any longer word ("unlock" finds "unlocking"), match as a prefix too.
        const last = typing && position === words.length - 1;
        if ((last && word.length >= 2) || word.length >= 4) {
          for (const key of this.startingWith(word)) if (key !== word) add(key, last ? 0.6 : 0.55);
        }
        return found;
      });
      const scores = new Map();
      hits.forEach((found) => found.forEach((weight, doc) => {
        const row = scores.get(doc) || {score: 0, matched: 0};
        row.score += weight;
        row.matched += 1;
        scores.set(doc, row);
      }));
      const plain = (text) => fold(text).replace(/[^a-z0-9]+/g, " ").trim();
      const wanted = plain(query);
      const rows = [];
      scores.forEach((row, doc) => {
        const article = this.order[doc];
        if (!article) return;
        let score = row.score * (row.matched === words.length ? 1 : 0.25 * row.matched / words.length);
        const title = plain(article.title);
        if (title === wanted) score += 120;
        else if (title.startsWith(wanted)) score += 45;
        else if (title.includes(wanted)) score += 25;
        const named = tokens(article.title);
        if (words.every((word) => named.some((each) => each.startsWith(word)))) score += 30;
        if ((article.aliases || []).some((alias) => plain(alias).includes(wanted))) score += 15;
        rows.push({article, score});
      });
      rows.sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title, "en-GB"));
      return rows.slice(0, limit).map((row) => ({...row, snippet: this.snippet(row.article, words)}));
    }

    /** A line of the article around the first of these words, for a search result. */
    snippet(article, words, width = 170) {
      const text = this.plain(article);
      const pattern = new RegExp(`\\b(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "i");
      const at = text.toLowerCase().search(pattern);
      if (at < 0) return article.deck || text.slice(0, width);
      const start = Math.max(0, text.lastIndexOf("\n", at) + 1, at - Math.floor(width / 3));
      let end = text.indexOf("\n", at);
      end = end < 0 ? text.length : end;
      end = Math.min(end, start + width);
      return (start > 0 && text[start - 1] !== "\n" ? "…" : "") + text.slice(start, end).trim() + (end < text.length && text[end] !== "\n" ? "…" : "");
    }
  }

  // -- dates ------------------------------------------------------------------------------------------------------------
  function day(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value || "") : date.toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
  }

  root.Handbook = {STOP, fold, stem, tokens, runsText, lines, speakable, pieces, open, Book, day};
})(typeof self !== "undefined" ? self : globalThis);
