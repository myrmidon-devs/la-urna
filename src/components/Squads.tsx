import { playerName, teamPlayers } from '../engine/engine';
import type { GameState } from '../engine/types';

export const join = (names: string[]): string => new Intl.ListFormat('es').format(names);

/** Compañeros de un jugador, sin contarle a él. */
export const matesOf = (s: GameState, playerId: string): string[] => {
  const team = s.players.find((p) => p.id === playerId)?.team ?? 0;
  return teamPlayers(s, team).filter((p) => p.id !== playerId).map((p) => p.name);
};

/** Quién va con quién. El equipo que juega sale primero. */
export function Squads({ s }: { s: GameState }) {
  const now = s.turn?.team;
  const order = s.teams.map((_, t) => t).sort((x, y) => Number(y === now) - Number(x === now));
  return (
    <ul className="squads" data-many={s.teams.length > 2 || undefined}>
      {order.map((t) => (
        <li key={t} className={`t${t}`}>
          <strong>{s.teams[t]}</strong>
          <span>{join(teamPlayers(s, t).map((p) => p.name))}</span>
        </li>
      ))}
    </ul>
  );
}

/** Cada uno con su móvil: recuerda a su dueño en qué equipo está y con quién. */
export function MyTeam({ s, me }: { s: GameState; me: string }) {
  const team = s.players.find((p) => p.id === me)?.team;
  if (team === undefined) return null;
  return (
    <p className="my-team">
      {playerName(s, me)}, tu equipo es <strong>{s.teams[team]}</strong>
      <span>Vas con {join(matesOf(s, me))}.</span>
    </p>
  );
}
