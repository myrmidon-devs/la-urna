import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canPass, checkPlayers, checkTeams, checkWords, fitTeams, initialState, leaders, MAX_PASSES, normalize, reduce, passesLeft, recommendedWords, restore, score, TAP_GUARD_MS, turnMs, wasCutShort, wordsLeft,
} from '../src/engine/engine';
import type { Action, GameState, Player } from '../src/engine/types';

const TURN_MS = turnMs(0);

function rngFrom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const makePlayers = (n: number, teams = 2): Player[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `J${i}`, team: i % teams }));

function setup(n = 4, rng = rngFrom(1), each = 2, teams = 2): GameState {
  let s = initialState();
  const go = (a: Action) => (s = reduce(s, a, rng));
  go({ type: 'NEW_GAME' });
  go({ type: 'SET_TEAMS', names: ['Rojos', 'Azules', 'Verdes', 'Lilas'].slice(0, teams) });
  go({ type: 'SET_PLAYERS', players: makePlayers(n, teams), wordsPerPlayer: each });
  for (let i = 0; i < n; i++) {
    go({ type: 'OPEN_WRITER' });
    go({ type: 'SAVE_WORDS', playerId: `p${i}`, texts: Array.from({ length: each }, (_, k) => `${'abcde'[k]}${i}`) });
  }
  go({ type: 'GO_SUMMARY' });
  go({ type: 'START_GAME' });
  assert.equal(s.phase, 'roundIntro');
  return s;
}

const playing = (n = 4): GameState =>
  reduce(reduce(setup(n), { type: 'ROUND_READY' }), { type: 'START_TURN', now: 0 });

test('500 partidas al azar: reglas, puntos y rondas siempre cuadran', () => {
  let compensations = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const rng = rngFrom(seed);
    const teams = 2 + (seed % 3);
    const n = teams * 2 + (seed % (21 - teams * 2));
    const each = 1 + (seed % 5);
    let s = setup(n, rng, each, teams);
    let now = 1_000;
    let expectedTeam = 0;
    let expectedPlayer: string | null = null;
    let turnStart = 0;
    const tally = Array<number>(teams).fill(0);
    const guessed: Set<string>[] = [new Set(), new Set(), new Set(), new Set()];
    const go = (a: Action) => (s = reduce(s, a, rng));
    let guard = 0;

    while (s.phase !== 'final') {
      assert.ok(++guard < 5_000, 'la partida no termina');
      if (s.phase === 'roundIntro') {
        assert.deepEqual([...s.urn].sort(), s.words.map((w) => w.id).sort());
        go({ type: 'ROUND_READY' });
      } else if (s.phase === 'ready') {
        assert.equal(s.turn!.team, expectedTeam);
        assert.equal(s.players.find((p) => p.id === s.turn!.playerId)!.team, expectedTeam);
        if (expectedPlayer) assert.equal(s.turn!.playerId, expectedPlayer);
        turnStart = now;
        go({ type: 'START_TURN', now });
        assert.equal(s.deadline! - now, s.round === 3 ? 20_000 : 30_000);
      } else if (s.phase === 'playing') {
        now += 400 + Math.floor(rng() * 14_000);
        const id = s.current!;
        assert.ok(!guessed[s.round]!.has(id), 'palabra acertada que reaparece');
        const late = now >= s.deadline!;
        if (rng() < 0.65) {
          if (!late) {
            guessed[s.round]!.add(id);
            tally[s.turn!.team]!++;
          }
          go({ type: 'HIT', wordId: id, now });
        } else go({ type: 'PASS', wordId: id, now });
        if (late) assert.equal(s.phase, 'turnEnd');
        assert.ok(s.turn!.passes <= MAX_PASSES);
      } else if (s.phase === 'turnEnd') {
        if (s.turn!.hits.length && rng() < 0.1) {
          const id = s.turn!.hits[0]!;
          go({ type: 'TOGGLE_ANNUL', wordId: id });
          guessed[s.round]!.delete(id);
          tally[s.turn!.team]!--;
        }
        // Regla escrita aparte, para no comprobar el motor consigo mismo.
        const t = s.turn!;
        const used = now - turnStart;
        const repeats = s.urn.length + t.annulled.length === 0 && t.number > 1 && (t.hits.length <= 3 || used <= (s.round === 3 ? 20_000 : 30_000) / 3);
        expectedPlayer = repeats ? t.playerId : null;
        if (repeats) compensations++;
        else expectedTeam = (expectedTeam + 1) % teams;
        go({ type: 'NEXT' });
      } else if (s.phase === 'roundEnd') {
        assert.equal(guessed[s.round]!.size, n * each);
        assert.equal(tally.reduce((sum, _, t) => sum + score(s, t, s.round), 0), n * each);
        go({ type: 'NEXT' });
      }
      assert.deepEqual(s.teams.map((_, t) => score(s, t)), tally);
      const live = [...s.urn, ...s.aside, ...(s.current ? [s.current] : [])];
      assert.equal(new Set(live).size, live.length, 'palabra duplicada en la urna');
    }
    assert.equal(tally.reduce((x, y) => x + y), n * each * 4);
    const best = Math.max(...tally);
    assert.deepEqual(leaders(s), tally.flatMap((p, t) => (p === best ? [t] : [])));
  }
  assert.ok(compensations > 100, 'casi no se ha probado la compensación');
});

/** Ronda 1 con 8 palabras: el primer equipo deja `left` y el segundo las acierta cada `gap` ms. */
function closeRound(left: number, gap: number, n = 4): GameState {
  let s = playing(n);
  let now = 0;
  while (wordsLeft(s) > left) s = reduce(s, { type: 'HIT', wordId: s.current!, now: (now += 500) });
  s = reduce(reduce(s, { type: 'TICK', now: TURN_MS }), { type: 'NEXT' });
  s = reduce(s, { type: 'START_TURN', now: (now = 100_000) });
  while (s.phase === 'playing') s = reduce(s, { type: 'HIT', wordId: s.current!, now: (now += gap) });
  return s;
}
const nextRound = (s: GameState): GameState =>
  reduce(reduce(reduce(s, { type: 'NEXT' }), { type: 'NEXT' }), { type: 'ROUND_READY' });

test('quien cierra la ronda con 3 palabras o menos empieza la siguiente', () => {
  for (const left of [1, 2, 3]) {
    const s = closeRound(left, 6_000);
    const again = nextRound(s);
    assert.equal(again.round, 1);
    assert.equal(again.turn!.team, 1);
    assert.equal(again.turn!.playerId, s.turn!.playerId);
    assert.equal(again.remaining, turnMs(1));
    // Después sigue el otro equipo, y en el suyo le toca al compañero.
    let after = reduce(reduce(again, { type: 'START_TURN', now: 0 }), { type: 'TICK', now: TURN_MS });
    after = reduce(after, { type: 'NEXT' });
    assert.equal(after.turn!.team, 0);
    after = reduce(reduce(reduce(after, { type: 'START_TURN', now: 0 }), { type: 'TICK', now: TURN_MS }), { type: 'NEXT' });
    assert.equal(after.turn!.team, 1);
    assert.notEqual(after.turn!.playerId, s.turn!.playerId);
  }
});

test('con más palabras solo repite si el turno duró un tercio o menos', () => {
  assert.equal(nextRound(closeRound(4, 2_500)).turn!.team, 1); // 10 s
  assert.equal(nextRound(closeRound(4, 2_600)).turn!.team, 0); // 10,4 s
});

test('no repite quien vacía la urna en el primer turno ni si se retira un acierto', () => {
  let s = playing();
  let now = 0;
  while (s.phase === 'playing') s = reduce(s, { type: 'HIT', wordId: s.current!, now: (now += 500) });
  assert.equal(wasCutShort(s.turn!), false);
  assert.equal(nextRound(s).turn!.team, 1);
  const short = closeRound(2, 1_000);
  const annulled = reduce(short, { type: 'TOGGLE_ANNUL', wordId: short.turn!.hits[0]! });
  const go = reduce(annulled, { type: 'NEXT' });
  assert.equal(go.phase, 'ready');
  assert.equal(go.turn!.team, 0);
});

test('no se puntúa cuando se acaba el tiempo', () => {
  const s = playing();
  assert.equal(score(reduce(s, { type: 'HIT', wordId: s.current!, now: TURN_MS - 1 }), 0), 1);
  const late = reduce(s, { type: 'HIT', wordId: s.current!, now: TURN_MS });
  assert.equal(late.phase, 'turnEnd');
  assert.equal(score(late, 0), 0);
  assert.equal(late.urn.length, 8);
});

test('un doble toque cuenta una sola vez', () => {
  const s = playing();
  const one = reduce(s, { type: 'HIT', wordId: s.current!, now: 1_000 });
  assert.equal(reduce(one, { type: 'HIT', wordId: s.current!, now: 5_000 }), one);
  assert.equal(reduce(one, { type: 'HIT', wordId: one.current!, now: 1_000 + TAP_GUARD_MS - 1 }), one);
});

test('no se puede saltar un turno en marcha', () => {
  const s = playing();
  assert.equal(reduce(s, { type: 'NEXT' }), s);
  assert.equal(reduce(s, { type: 'START_TURN', now: 10 }), s);
  assert.equal(reduce(s, { type: 'ROUND_READY' }), s);
});

test('dos pases por turno como máximo, y se renuevan en el siguiente', () => {
  let s = playing();
  s = reduce(s, { type: 'PASS', wordId: s.current!, now: 1_000 });
  s = reduce(s, { type: 'PASS', wordId: s.current!, now: 2_000 });
  assert.equal(s.turn!.passes, MAX_PASSES);
  assert.equal(canPass(s), false);
  assert.equal(reduce(s, { type: 'PASS', wordId: s.current!, now: 3_000 }), s);
  assert.equal(wordsLeft(s), 8);
  s = reduce(s, { type: 'TICK', now: TURN_MS });
  s = reduce(reduce(s, { type: 'NEXT' }), { type: 'START_TURN', now: 100_000 });
  assert.equal(passesLeft(s), 2);
  assert.equal(canPass(s), true);
});

test('con pocas palabras las pasadas vuelven a circular y la última no se puede pasar', () => {
  let s = playing();
  let now = 0;
  const passed = s.current!;
  s = reduce(s, { type: 'PASS', wordId: passed, now: (now += 500) });
  for (let i = 0; i < 7; i++) s = reduce(s, { type: 'HIT', wordId: s.current!, now: (now += 500) });
  assert.equal(s.current, passed);
  assert.equal(passesLeft(s), 1);
  assert.equal(reduce(s, { type: 'PASS', wordId: passed, now: now + 500 }), s);
  s = reduce(s, { type: 'HIT', wordId: passed, now: now + 500 });
  assert.equal(s.turn!.endedBy, 'empty');
  assert.equal(reduce(s, { type: 'NEXT' }).phase, 'roundEnd');
});

test('pausa y recarga conservan el tiempo restante', () => {
  const s = playing();
  const paused = reduce(s, { type: 'PAUSE', now: 20_000 });
  assert.equal(paused.remaining, TURN_MS - 20_000);
  assert.equal(reduce(paused, { type: 'RESUME', now: 900_000 }).deadline, 900_000 + TURN_MS - 20_000);
  const back = restore(JSON.parse(JSON.stringify(s)), 25_000);
  assert.equal(back.phase, 'paused');
  assert.equal(back.remaining, TURN_MS - 25_000);
  assert.equal(restore({ ...paused, remaining: 55_000 }, 0).remaining, TURN_MS);
  assert.equal(back.current, s.current);
});

test('empezar de nuevo con los mismos jugadores deja la urna y el marcador a cero', () => {
  let s = playing();
  s = reduce(s, { type: 'HIT', wordId: s.current!, now: 1_000 });
  const again = reduce(s, { type: 'REMATCH' });
  assert.equal(again.phase, 'words');
  assert.equal(again.players.length, 4);
  assert.equal(again.words.length + again.history.length + score(again, 0), 0);
  assert.equal(again.deadline, null);
});

test('las palabras metidas en la urna no se pueden reabrir ni cambiar', () => {
  let s = initialState();
  const go = (a: Action) => (s = reduce(s, a));
  go({ type: 'NEW_GAME' });
  go({ type: 'SET_TEAMS', names: ['Rojos', 'Azules'] });
  go({ type: 'SET_PLAYERS', players: makePlayers(4), wordsPerPlayer: 2 });
  go({ type: 'OPEN_WRITER' });
  go({ type: 'SAVE_WORDS', playerId: 'p0', texts: ['sol', 'luna'] });
  const before = s;
  assert.equal(go({ type: 'SELECT_WRITER', playerId: 'p0' }), before);
  assert.equal(reduce({ ...s, writerId: 'p0' }, { type: 'OPEN_WRITER' }).writerOpen, false);
  const forced = { ...s, writerId: 'p0', writerOpen: true };
  assert.equal(reduce(forced, { type: 'SAVE_WORDS', playerId: 'p0', texts: ['x', 'y'] }), forced);
});

test('palabras por persona: recomendación y cambio a mitad de preparación', () => {
  assert.equal(recommendedWords(4), 3);
  assert.equal(recommendedWords(16), 1);
  for (let n = 4; n <= 20; n++) {
    const total = n * recommendedWords(n);
    assert.ok(total >= 12 && total <= 22, `${n} jugadores: ${total}`);
  }
  const s: GameState = { ...setup(), phase: 'players' };
  const same = reduce(s, { type: 'SET_PLAYERS', players: s.players, wordsPerPlayer: 2 });
  assert.equal(same.words.length, 8);
  const more = reduce(s, { type: 'SET_PLAYERS', players: s.players, wordsPerPlayer: 3 });
  assert.equal(more.words.length, 0);
  const open = reduce(more, { type: 'OPEN_WRITER' });
  assert.equal(reduce(open, { type: 'SAVE_WORDS', playerId: 'p0', texts: ['uno', 'dos'] }), open);
  assert.equal(reduce(open, { type: 'SAVE_WORDS', playerId: 'p0', texts: ['uno', 'dos', 'tres'] }).words.length, 3);
});

test('número de equipos: nombres, mínimos y reparto al cambiarlo', () => {
  assert.equal(checkTeams(['A', 'B', 'C', 'D']), null);
  assert.ok(checkTeams(['A']));
  assert.ok(checkTeams(['A', 'B', 'C', 'D', 'E']));
  assert.ok(checkTeams(['A', 'B', ' a ']));
  assert.ok(checkPlayers(makePlayers(5, 3), 3));
  assert.equal(checkPlayers(makePlayers(6, 3), 3), null);
  assert.deepEqual(fitTeams(makePlayers(6, 2), 3).map((p) => p.team), [0, 1, 2, 0, 1, 2]);
  assert.deepEqual(fitTeams(makePlayers(6, 3), 2).map((p) => p.team), [0, 1, 0, 1, 0, 1]);
});

test('palabras repetidas y jugadores no válidos', () => {
  assert.equal(normalize('  CAFÉ '), normalize('cafe'));
  assert.notEqual(normalize('caña'), normalize('cana'));
  const s = setup();
  assert.deepEqual(checkWords(s, 'p0', ['B1', 'nueva']), ['taken', null]);
  assert.deepEqual(checkWords(s, 'p0', ['sol', 'Sol']), [null, 'repeated']);
  assert.ok(checkPlayers(makePlayers(3), 2));
  assert.ok(checkPlayers(makePlayers(4).map((p, i) => ({ ...p, team: i ? 1 : 0 })), 2));
  assert.equal(checkPlayers(makePlayers(4), 2), null);
});
