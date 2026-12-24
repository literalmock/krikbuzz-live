import type { Team } from "@krikbuzz/shared";

interface Player {
  name: string;
  /** Skills from 0 to 1. */
  bat: number;
  bowl: number;
}

const p = (name: string, bat: number, bowl = 0): Player => ({ name, bat, bowl });

// Fictional players, in batting order. Each side needs at least five bowlers (bowl > 0).
// Names are unique across both sides, because the scorecard identifies players by name.
const MONSOONS: Player[] = [
  p("Aarav Kulmi", 0.85),
  p("Devrat Solane", 0.8),
  p("Ishan Varekar", 0.95),
  p("Nikhil Barodia", 0.75),
  p("Farhan Qazmi", 0.7, 0.5),
  p("Rohan Teligar", 0.65),
  p("Kabir Santhal", 0.55, 0.65),
  p("Yuvan Dhotre", 0.3, 0.75),
  p("Samar Jhaveri", 0.2, 0.85),
  p("Omkar Phadnavi", 0.15, 0.8),
  p("Zubin Merwani", 0.05, 0.95),
];

const COMETS: Player[] = [
  p("Vikram Alagan", 0.9),
  p("Pranav Seshan", 0.8),
  p("Arjun Moorthi", 0.85),
  p("Tejas Ilango", 0.8),
  p("Karthik Vembu", 0.7),
  p("Imran Sathik", 0.6, 0.6),
  p("Naveen Thalir", 0.5, 0.7),
  p("Surya Pandiyar", 0.3, 0.7),
  p("Harish Elango", 0.2, 0.9),
  p("Madhav Kurien", 0.1, 0.8),
  p("Dinesh Oviyan", 0.05, 0.9),
];

const toTeam = (name: string, players: Player[]): Team => ({
  name,
  players: players.map((player) => player.name),
});

export const HOME = toTeam("Mumbai Monsoons", MONSOONS);
export const AWAY = toTeam("Chennai Comets", COMETS);

/** Only the keeper can stump a batter. */
export const KEEPERS: Record<string, string> = {
  [HOME.name]: "Rohan Teligar",
  [AWAY.name]: "Karthik Vembu",
};

const skills = new Map([...MONSOONS, ...COMETS].map((player) => [player.name, player]));

export function skillOf(name: string): Player {
  const player = skills.get(name);
  if (!player) throw new Error(`Unknown player: ${name}`);
  return player;
}
