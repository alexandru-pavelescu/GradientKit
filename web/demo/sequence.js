// The "Sequence" sample: the start screen, three questions and a scripted chat. Shared by the
// demo page and the embed, so the two cannot drift.
import { Conversation, Question, Input, Opening, Chat } from "../src/index.js";

// **The agent here is a script, not a model**: it works through these lines in order, whatever is
// typed, after a pause long enough to read as thinking. Swap `reply` for a real one to change that.
export const LINES = [
  "Nice. Do you already have a line for it, or just the feeling?",
  "Got it. Would you rather start from the chorus or the first verse?",
  "Then let\u2019s start there. Give me a first line, however rough.",
  "That works. What comes right after it?",
  "Good. I\u2019ll keep these together for you \u2014 keep going whenever you like.",
];
let said = 0;
/// Start the scripted agent from its first line again.
export function resetAgent() { said = 0; }
async function scriptedReply() {
  await new Promise(resolve => setTimeout(resolve, 900 + Math.random() * 600));
  return LINES[Math.min(said++, LINES.length - 1)];
}

export const conversation = new Conversation({
  questions: [
    new Question({
      id: "audio",
      ask: "Do you have any songs you\u2019re working on already?",
      height: 46,           // two lines at 18/23
      input: Input.choice([
        { title: "Yes! Import songs", detail: "Files, Google Drive, Youtube link", answer: "Imported", action: "import-music" },
        { title: "Not now", answer: "Not now" },
      ]),
    }),
    new Question({
      id: "artist",
      ask: "Ok! Should we define an artist name?",
      height: 23,           // one line
      input: Input.field({ placeholder: "Artist or band", skip: "Not now" }),
    }),
    new Question({
      id: "lyrics",
      ask: "Gotcha. Do you have lyrics somewhere you want to import, or are you starting from scratch?",
      height: 69,           // three lines
      input: Input.choice([
        { title: "Import lyrics", detail: "Files, Google Drive", answer: "Imported", action: "import-lyrics" },
        { title: "Starting from scratch", answer: "From scratch" },
      ]),
    }),
  ],
  // **No sign-off and no Done**: the questions hand over to a typed conversation.
  chat: new Chat({
    greeting: "That\u2019s the setup done. So, what are you writing about at the moment?",
    placeholder: "Message",
    reply: scriptedReply,
  }),
});

// The start screen the conversation opens from. The buttons are the host's: here every one of
// them simply begins.
export const opening = new Opening({
  title: "Sequence",
  subtitle: "Better writing",
  buttons: [
    { title: "Continue with Google", style: "primary", action: "google" },
    { title: "Continue with Apple", style: "secondary", action: "apple" },
    { title: "Old fashion login", style: "plain", action: "password" },
  ],
  greeting: { title: "Welcome", subtitle: "Let\u2019s help you get started" },
});
