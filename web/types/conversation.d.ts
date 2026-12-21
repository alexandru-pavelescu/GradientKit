import type { GradientPalette } from "./moving-gradient.js";

export class Choice<Action = unknown> {
  constructor(fields: ChoiceFields<Action>);
  title: string;
  detail: string | null;
  answer: string;
  action: Action | null;
}
export interface ChoiceFields<Action = unknown> {
  title: string; detail?: string | null; answer: string; action?: Action | null;
}

export type QuestionInput<Action = unknown> =
  | { kind: "choice"; choices: Choice<Action>[] }
  | { kind: "field"; placeholder: string; skip: string };

export const Input: {
  choice<Action = unknown>(choices: (Choice<Action> | ChoiceFields<Action>)[]): QuestionInput<Action>;
  field(fields: { placeholder: string; skip: string }): QuestionInput<never>;
};

export class Question<Action = unknown> {
  static twoLineHeight: number;
  constructor(fields: { id: string; ask: string; height?: number; input: QuestionInput<Action> });
  id: string;
  ask: string;
  height: number;
  input: QuestionInput<Action>;
}

export class Answer {
  constructor(fields: { id: string; text: string });
  id: string;
  text: string;
}

export interface ChatLine { role: "agent" | "user"; text: string; }
export class Chat {
  constructor(fields: {
    greeting: string; placeholder?: string;
    reply?: ((text: string, messages: ChatLine[]) => string | Promise<string>) | null;
    front?: Pose; rising?: Pose; calm?: { background?: number; rising?: number };
  });
  greeting: string;
  placeholder: string;
  reply: ((text: string, messages: ChatLine[]) => string | Promise<string>) | null;
  front: Pose;
  rising: Pose;
  calm: { background: number; rising: number };
}

export interface OpeningButton<Action = unknown> {
  title: string; style?: "primary" | "secondary" | "plain"; action?: Action | null;
}
export class Opening<Action = unknown> {
  constructor(fields: {
    title: string; subtitle?: string; buttons?: OpeningButton<Action>[];
    greeting?: { title: string; subtitle?: string } | null;
  });
  title: string;
  subtitle: string;
  buttons: Required<OpeningButton<Action>>[];
  greeting: { title: string; subtitle?: string } | null;
  static risingRest: { zoom: number; rise: number };
  static handoverDelay: number;
}

export class Pose {
  constructor(zoom: number, rise: number);
  zoom: number;
  rise: number;
}

export interface MotionFields {
  front: Pose[]; rising: Pose[]; liveY: number[]; entryGap?: number; signOffGap?: number;
}
export class Motion {
  constructor(fields: MotionFields);
  front: Pose[];
  rising: Pose[];
  liveY: number[];
  entryGap: number;
  signOffGap: number;
  pose(curve: Pose[], progress: number): Pose;
  value(curve: number[], progress: number): number;
  static figma: Motion;
}

export interface ConversationFields<Action = unknown> {
  questions: Question<Action>[]; signOff?: string; chat?: Chat | null; motion?: Motion;
}
export class Conversation<Action = unknown> {
  constructor(fields: ConversationFields<Action>);
  questions: Question<Action>[];
  signOff: string;
  chat: Chat | null;
  motion: Motion;
  readonly stepCount: number;
  progress(step: number): number;
  isSignOff(step: number): boolean;
  question(step: number): Question<Action> | null;
  entryY(index: number, step: number): number;
  static entryOpacity(y: number): number;
}

export class Spring {
  static gentle: Spring;
  constructor(fields?: { mass?: number; stiffness?: number; damping?: number });
  readonly omega: number;
  readonly zeta: number;
  readonly settleTime: number;
  remaining(t: number): number;
}
export class SpringValue {
  constructor(value: number, spring?: Spring);
  target: number;
  set(target: number, now: number, animated?: boolean): void;
  at(now: number): number;
  readonly active: boolean;
}

export interface ConversationEventMap<Action = unknown> {
  change: CustomEvent<{ step: number; answers: Answer[] }>;
  action: CustomEvent<{ action: Action; question: Question<Action>; choice: Choice<Action> }>;
  fieldcommit: CustomEvent<{ question: Question<Action>; text: string }>;
  finish: CustomEvent<void>;
  opening: CustomEvent<{ action: unknown; button: OpeningButton }>;
  message: CustomEvent<ChatLine>;
}

/** `<gradient-conversation>` */
export class ConversationView<Action = unknown> extends HTMLElement {
  static gentle: Spring;
  static design: { width: number; height: number };
  conversation: Conversation<Action> | null;
  step: number;
  answers: Answer[];
  palette: GradientPalette;
  onAction: ((action: Action, question: Question<Action>, choice: Choice<Action>) => void) | null;
  onFieldCommit: ((question: Question<Action>, text: string) => void) | null;
  onFinish: (() => void) | null;
  opening: Opening | null;
  started: boolean;
  onOpening: ((action: unknown, button: OpeningButton) => void) | null;
  begin(): void;
  onMessage: ((line: ChatLine) => void) | null;
  readonly messages: ChatLine[];
  restart(): void;
  addEventListener<K extends keyof ConversationEventMap<Action>>(
    type: K, listener: (event: ConversationEventMap<Action>[K]) => void, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}

declare global {
  interface HTMLElementTagNameMap {
    "gradient-conversation": ConversationView;
  }
}
