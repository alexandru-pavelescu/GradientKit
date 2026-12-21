// The demo's words. **Nothing here is fixed copy**: every load draws a different made-up product —
// its name, its line, its greeting, three of its questions and the agent's script — so the kit is
// seen carrying more than the one screen it was designed around.
import { Conversation, Question, Input, Opening, Chat } from "../src/index.js";

const choice = (ask, a, b) => ({ ask, kind: "choice", a, b });
const field = (ask, placeholder, skip = "Not now") => ({ ask, kind: "field", placeholder, skip });
// A card: title, the pill it leaves behind, and an optional second line.
const card = (title, answer, detail = null) => ({ title, answer, detail });

const GREETINGS = ["Welcome", "Hello", "Hi there", "Good to see you", "You made it"];
const GREETING_LINES = [
  "Let\u2019s help you get started",
  "Let\u2019s get you set up",
  "A few quick things first",
  "This will only take a moment",
];
const BUTTONS = [
  ["Continue with Google", "Continue with Apple", "Old fashion login"],
  ["Continue with Apple", "Continue with Google", "Use email instead"],
  ["Get started", "I already have an account", "Look around first"],
];

export const PRODUCTS = [
  {
    name: "Sequence",
    lines: ["Better writing", "Songs, line by line", "Write it down first"],
    questions: [
      choice("Do you have any songs you\u2019re working on already?",
             card("Yes! Import songs", "Imported", "Files, Google Drive, Youtube link"), card("Not now", "Not now")),
      field("Should we define an artist name?", "Artist or band"),
      field("And an album name to keep them together?", "Album"),
      choice("Do you have lyrics somewhere you want to import, or are you starting from scratch?",
             card("Import lyrics", "Imported", "Files, Google Drive"), card("Starting from scratch", "From scratch")),
      choice("Do you usually start from the words or from the music?",
             card("The words", "Words"), card("The music", "Music", "A riff, a loop, a hum")),
    ],
    chat: "That\u2019s the setup done. So, what are you writing about at the moment?",
    // Said instead when the questionnaire is skipped: nothing was set up, so nothing is referred to.
    direct: "Hi. What are you writing about at the moment?",
    replies: [
      "Nice. Do you already have a line for it, or just the feeling?",
      "Got it. Would you rather start from the chorus or the first verse?",
      "Then let\u2019s start there. Give me a first line, however rough.",
      "That works. What comes right after it?",
      "Good. I\u2019ll keep these together for you \u2014 keep going whenever you like.",
    ],
  },
  {
    name: "Tempo",
    lines: ["Find your pace", "Run a little further", "Miles, not minutes"],
    questions: [
      choice("Have you been running lately, or is this a fresh start?",
             card("Running already", "Running", "A few times a week"), card("Fresh start", "Fresh start")),
      field("Is there a race or a distance you have in mind?", "10k, a half, a park loop"),
      choice("When do you like to head out?",
             card("Early", "Early", "Before the day starts"), card("After work", "Evenings")),
      field("What should we call you on the leaderboard?", "A name"),
      choice("Shall we bring in your runs from your watch?",
             card("Connect a watch", "Connected", "Apple Watch, Garmin, Coros"), card("Not now", "Not now")),
    ],
    chat: "You\u2019re set. How did your last run feel?",
    // Said instead when the questionnaire is skipped: nothing was set up, so nothing is referred to.
    direct: "Hi. How did your last run feel?",
    replies: [
      "That\u2019s useful. Was it the legs or the breathing that gave out first?",
      "Then we\u2019ll keep the next one easy. How many days can you spare this week?",
      "Good, that\u2019s enough. Do you prefer a route you know or somewhere new?",
      "Noted. I\u2019ll put the long one at the weekend.",
      "That\u2019s the week sketched out. Tell me how the first one goes.",
    ],
  },
  {
    name: "Ladle",
    lines: ["Dinner, sorted", "Cook what you have", "Less thinking, more eating"],
    questions: [
      choice("Who are you cooking for most nights?",
             card("Just me", "Just me"), card("A full table", "A table", "Family, flatmates, guests")),
      field("Anything you never want to see on a plate?", "Coriander, mushrooms\u2026", "Nothing"),
      choice("How long do you want dinner to take?",
             card("Twenty minutes", "20 min", "Weeknight speed"), card("As long as it needs", "No rush")),
      choice("Shall we start from what is already in your kitchen?",
             card("Scan my fridge", "Scanned", "Camera, or type it in"), card("Start from recipes", "Recipes")),
      field("What is the one dish you already make well?", "Your signature"),
    ],
    chat: "Kitchen\u2019s ready. What are you in the mood for tonight?",
    // Said instead when the questionnaire is skipped: nothing was set up, so nothing is referred to.
    direct: "Hi. What are you in the mood for tonight?",
    replies: [
      "Good choice. Do you have anything fresh that needs using up?",
      "Then that goes in first. Something on the side, or one pan and done?",
      "One more thing: how hot do you like it?",
      "Right. I\u2019d start the onions now \u2014 want the steps one at a time?",
      "That\u2019s dinner. Tell me how it turns out.",
    ],
  },
  {
    name: "Verso",
    lines: ["Read more, slowly", "One chapter tonight", "Your shelf, in order"],
    questions: [
      choice("Are you in the middle of a book right now?",
             card("Yes, add it", "Added", "Scan the cover or search"), card("Between books", "Between")),
      field("Which book would you press into a friend\u2019s hands?", "A title"),
      choice("Where does most of your reading happen?",
             card("In bed", "In bed"), card("On the way somewhere", "In transit", "Trains, queues, waiting rooms")),
      choice("Paper, screen or someone reading it to you?",
             card("Paper", "Paper"), card("Screen or audio", "Digital")),
      field("How many pages feels like a good evening?", "Twenty, fifty\u2026", "No idea"),
    ],
    chat: "Your shelf is ready. What was the last book you could not put down?",
    // Said instead when the questionnaire is skipped: nothing was set up, so nothing is referred to.
    direct: "Hi. What was the last book you could not put down?",
    replies: [
      "I can see why. Was it the story or the way it was written?",
      "Then I have a few in mind. Something long to live in, or short and sharp?",
      "Noted. Do you mind if it is a little sad?",
      "Good. I\u2019ll put three on your shelf and you can pick by the first page.",
      "They\u2019re there now. Tell me which one you open.",
    ],
  },
  {
    name: "Fern",
    lines: ["Keep them alive", "Water on time", "Greener by spring"],
    questions: [
      choice("Do you already have plants at home?",
             card("Yes, add them", "Added", "Take a photo of each"), card("Not yet", "Not yet")),
      choice("How much light does your place get?",
             card("Plenty", "Bright", "Sun for most of the day"), card("Not much", "Shady")),
      field("Which room should we start with?", "Kitchen, bedroom\u2026", "Skip"),
      choice("Be honest: do you forget to water?",
             card("All the time", "Often"), card("Hardly ever", "Rarely")),
      field("Is there a plant you have always wanted?", "A monstera, a lemon tree\u2026", "Surprise me"),
    ],
    chat: "All planted. Which one are you most worried about?",
    // Said instead when the questionnaire is skipped: nothing was set up, so nothing is referred to.
    direct: "Hi. Which of your plants are you most worried about?",
    replies: [
      "That one is tougher than it looks. Are its leaves drooping or going yellow?",
      "Then it is probably the watering. When did it last get a drink?",
      "Let\u2019s leave it a few days. Is it sitting near a radiator or a window?",
      "Move it a step back from there, if you can.",
      "Good. I\u2019ll check in on it with you at the weekend.",
    ],
  },
  {
    name: "Parla",
    lines: ["Ten minutes a day", "Speak sooner", "Small talk first"],
    questions: [
      field("Which language are you here for?", "Italian, Japanese\u2026", "Not sure yet"),
      choice("Have you learned any of it before?",
             card("A little", "A little", "School, a trip, a song"), card("Starting from zero", "From zero")),
      choice("What do you want it for?",
             card("Travel", "Travel", "Ordering, asking, getting lost"), card("Someone I know", "Someone")),
      choice("How much time can you give it each day?",
             card("Ten minutes", "10 min"), card("As much as it takes", "A lot")),
      field("What is the first thing you want to be able to say?", "A phrase", "Skip"),
    ],
    chat: "Ready when you are. Tell me about your day \u2014 in any language you like.",
    // Said instead when the questionnaire is skipped: nothing was set up, so nothing is referred to.
    direct: "Hi. Tell me about your day \u2014 in any language you like.",
    replies: [
      "I followed that. Shall I show you how the first part would sound?",
      "Good. Try saying it back, slowly.",
      "Close \u2014 the ending is softer than you think. Once more?",
      "That\u2019s it. Want a second sentence to go with it?",
      "You have two now. We\u2019ll use both again tomorrow.",
    ],
  },
];

/// A seeded generator, so a load can be reproduced (`?seed=`) and a screenshot repeated.
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/// Draw one product's worth of words. `random` is `Math.random` unless a seeded one is given.
///
/// Returns the `opening`, the `conversation` (three of the product's questions, in a drawn order,
/// handing over to its chat), the same conversation with the questionnaire left out
/// (`chatOnly`), and `reset()` to put the scripted agent back on its first line.
///
/// `except` is the product showing now: a redraw always lands on a different one, or pressing the
/// button would sometimes appear to do nothing.
export function draw(random = Math.random, except = null) {
  const pick = list => list[Math.floor(random() * list.length)];
  const shuffled = list => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const product = pick(PRODUCTS.filter(candidate => candidate.name !== except));
  const buttons = pick(BUTTONS);
  const opening = new Opening({
    title: product.name,
    subtitle: pick(product.lines),
    buttons: buttons.map((title, index) => ({ title, style: ["primary", "secondary", "plain"][index], action: title })),
    greeting: { title: pick(GREETINGS), subtitle: pick(GREETING_LINES) },
  });

  const questions = shuffled(product.questions).slice(0, 3).map((entry, index) => new Question({
    id: `q${index}`,
    ask: entry.ask,
    input: entry.kind === "field"
      ? Input.field({ placeholder: entry.placeholder, skip: entry.skip })
      : Input.choice([entry.a, entry.b].map(c => ({ title: c.title, detail: c.detail, answer: c.answer }))),
  }));

  // **The agent is a script, not a model**: it works through the product's lines in order,
  // whatever is typed, after a pause long enough to read as thinking.
  let said = 0;
  const reply = async () => {
    await new Promise(resolve => setTimeout(resolve, 900 + random() * 600));
    return product.replies[Math.min(said++, product.replies.length - 1)];
  };
  const chat = greeting => new Chat({ greeting, placeholder: "Message", reply });

  return {
    product: product.name,
    opening,
    conversation: new Conversation({ questions, chat: chat(product.chat) }),
    chatOnly: new Conversation({ questions: [], chat: chat(product.direct) }),
    reset() { said = 0; },
  };
}

/// Give each question the height its text occupies at the size the demo sets it in.
///
/// **The transcript is laid out from declared heights**, and the heights the design declares are
/// for 22px type. Words that change on every load cannot have theirs written down, so they are
/// measured: the same font, the same 340-wide column the transcript sets them in.
export function fitHeights(questions, { size = 18, line = 23, width = 340 } = {}) {
  const probe = document.createElement("p");
  probe.style.cssText = `position:absolute;visibility:hidden;left:-9999px;top:0;margin:0;width:${width}px;`
    + `font:400 ${size}px/${line}px -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,"Segoe UI",Roboto,sans-serif;`;
  document.body.append(probe);
  for (const question of questions) {
    probe.textContent = question.ask;
    question.height = probe.offsetHeight || line;
  }
  probe.remove();
  return questions;
}
