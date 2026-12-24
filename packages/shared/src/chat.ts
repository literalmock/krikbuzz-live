export const MAX_CHAT_LENGTH = 300;

export interface ChatMessage {
  id: string;
  user: { name: string };
  text: string;
  /** The latest ball when it was sent, such as "18.4". Null before the first ball. */
  ball: string | null;
  ts: string;
}
