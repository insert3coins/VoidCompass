/* Pilot's Handbook: an article read aloud by a crewmate (vc.narrate). A crewmate says up to 600 characters at a time, one
 * line a second, so it goes a sentence or two at a time: the next once the voice says this one has finished. Its own
 * line is the one that *starts* with its words (a companion's thought may be said between two). STOP sends nothing more,
 * so the line being said finishes. */
(function (root) {
  "use strict";
  const H = root.Handbook;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const same = (a, b) => {
    const left = H.fold(a).replace(/\s+/g, " ").trim();
    const right = H.fold(b).replace(/\s+/g, " ").trim();
    return left === right || (left.length > 20 && (left.startsWith(right.slice(0, 40)) || right.startsWith(left.slice(0, 40))));
  };
  /** About how long a line takes to say, for when the voice's own events don't come. */
  const estimate = (text) => 700 + (String(text).split(/\s+/).length / 2.6) * 1000;

  function create(vc) {
    let run = 0;
    const waiting = new Set();
    vc.on("voice", (voice) => {
      for (const waiter of [...waiting]) waiter(voice || {});
    });

    function wait(test, ms) {
      return new Promise((done) => {
        const waiter = (voice) => {
          if (!test(voice)) return;
          waiting.delete(waiter);
          clearTimeout(timer);
          done(voice);
        };
        const timer = setTimeout(() => {
          waiting.delete(waiter);
          done(null);
        }, ms);
        waiting.add(waiter);
      });
    }

    /** Reads `lines` ([{node, text}]) from `from`: `light(node)` as each begins; `end(why, detail)` once ("done",
     *  "stopped", "silent", "hushed" or "error"). `who` is a crewmate's id, or "" for whoever is on watch. */
    async function read(lines, {who = "", from = 0, light = () => {}, end = () => {}} = {}) {
      const mine = ++run;
      let last = 0;
      for (let index = from; index < lines.length; index++) {
        for (const piece of H.pieces(lines[index].text)) {
          if (mine !== run) return;
          light(lines[index].node, index);
          const gap = 1100 - (Date.now() - last);
          if (gap > 0) await sleep(gap);
          if (mine !== run) return;
          const started = wait((voice) => voice.state === "started" && same(voice.text || "", piece), 25000);
          let answer;
          try {
            answer = await vc.narrate(piece, who ? {as: who} : {});
          } catch (error) {
            if (mine === run) { run++; end("error", error); }
            return;
          }
          last = Date.now();
          if (!answer?.spoken) {
            if (mine === run) { run++; end("silent", answer); }
            return;
          }
          const begun = await started;
          if (mine !== run) return;
          if (!begun) {
            await sleep(estimate(piece));
            continue;
          }
          const ended = await wait((voice) => ["finished", "stopped", "hushed"].includes(voice.state), estimate(piece) + 10000);
          if (mine !== run) return;
          if (ended && ended.state !== "finished") {
            run++;
            end(ended.state === "hushed" ? "hushed" : "stopped");
            return;
          }
        }
      }
      if (mine === run) { run++; end("done"); }
    }

    return {read, stop() { run++; }};
  }

  root.HandbookReader = {create, estimate};
})(self);
