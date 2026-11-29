"""What a companion says back to the commander's reply (5.8.7; Nyx Evera's Conversational Expansion for Nova).

After a line that invites a reply, a reply said to her within its window gets one answer: the line's own answer to
what was said, if one fits; else a short shared answer that suits it (thanks, an acknowledgement, "that's
interesting", or honest uncertainty); else nothing. No generative AI: a reply is matched by the phrases each answer
expects, on the reply's words with contractions spelled out ("let's" is "let us").

kind() never pretends to understand: a question, a refusal or anything upset gets silence (no shared answer is
true of them), and only a reply with no real words in it gets the "not sure I understood" answer.
"""
import re

_CONTRACTIONS = (
    (r"\bcan'?t\b", "cannot"), (r"\bwon'?t\b", "will not"), (r"\blet'?s\b", "let us"), (r"n't\b", " not"),
    (r"'re\b", " are"), (r"'ve\b", " have"), (r"'ll\b", " will"), (r"'d\b", " would"), (r"'m\b", " am"),
    (r"\b(it|that|there|what|where|who|how|here|she|he)'s\b", r"\1 is"),
)


def normal(text):
    """A reply as the phrases are matched against: lower case, contractions spelled out, no punctuation but "?"."""
    said = str(text or "").replace("’", "'").replace("‘", "'").lower()
    for pattern, replacement in _CONTRACTIONS:
        said = re.sub(pattern, replacement, said)
    said = re.sub(r"[^\w?' ]+", " ", said).replace("'", "")
    return " ".join(said.split())


def matched(rows, text):
    """The first row ({"match", "her"}) whose phrases are in the reply: its answer, else None."""
    said = normal(text)
    for row in rows or ():
        if said and row["match"].search(said):
            return row["her"]
    return None


_THANKS = re.compile(r"\b(thank you|thanks|thank|cheers|much obliged|appreciate (it|that|you))\b")
_UPSET = re.compile(r"\b(no|nope|nah|not|never|do not|stop|shut up|be quiet|hate|wrong|stupid|annoying|annoyed|angry|"
                    r"sad|upset|leave me|go away|help me|emergency|dying|damn|hell|ugh)\b")
_QUESTION = re.compile(r"\?\s*$|^(what|why|how|where|when|who|which|whose|can|could|do|does|did|is|are|was|were|will|"
                       r"would|should|have|has|may|might|shall)\b")
_ACK = re.compile(r"^(ok|okay|alright|all right|right|sure|yes|yeah|yep|yup|i see|got it|understood|indeed|true|fair|"
                  r"fair enough|cool|nice|good|great|fine|ah|oh|wow|hm+|mm+|mhm|noted|roger|copy that|makes sense|"
                  r"agreed|of course|absolutely|definitely|quite|really|exactly|same|me too|so do i)\b")
_NOISE = re.compile(r"^(uh+|um+|er+|erm+|huh|eh|hmm+|mm+|blank audio|inaudible|static|noise|music|silence|mumbl\w*)$")


def kind(text):
    """Which shared answer suits a reply: "thanks", "ack", "observation", "unsure", or None for silence."""
    raw = str(text or "").strip()
    bracketed = re.fullmatch(r"[\[(*].*[\])*]", raw)
    said = normal(raw)
    if not said or bracketed or _NOISE.match(said) or not re.search(r"[a-z]{2,}", said):
        return "unsure"
    if _UPSET.search(said):
        return None
    if _THANKS.search(said):
        return "thanks"
    if _QUESTION.search(said):
        return None
    words = said.split()
    if _ACK.match(said) and len(words) <= 5:
        return "ack"
    return "observation" if len(words) >= 3 else "ack"
