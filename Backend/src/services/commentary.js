import { isGrounded, namesIn } from './grounding.js';
import { plural } from './stats.js';

const MAX_RUNNING = 2;
const KEEP_REQUESTS = 10; // left for new phrase book lines and summaries

const LINES = {
  dot: ['No run. {bowler} keeps {striker} quiet.', 'Dot ball from {bowler} to {striker}.', '{striker} can\'t get {bowler} away.'],
  run: ['{striker} takes {runs} off {bowler}.', '{runs} to {striker}, and the score moves on.', '{striker} finds a gap off {bowler} for {runs}.'],
  four: ['FOUR! {striker} finds the rope off {bowler}.', '{striker} beats the field for FOUR!'],
  six: ['SIX! {striker} sends {bowler} into the crowd.', 'Huge hit! {striker} launches {bowler} for SIX!'],
  wicket: ['OUT! {bowler} gets {striker}.', 'WICKET! {bowler} strikes and {striker} has to go.'],
  bowled: ['OUT! {bowler} has bowled {striker}.', 'WICKET! {striker} is bowled by {bowler}.'],
  caught: ['OUT! {striker} is caught off {bowler}.', 'WICKET! {bowler} strikes, and {striker} is caught.'],
  lbw: ['OUT! {striker} is LBW to {bowler}.', 'WICKET! {bowler} traps {striker} LBW.'],
  stumped: ['OUT! {striker} is stumped off {bowler}.'],
  hitwicket: ['OUT! {striker} hits the wicket off {bowler}.'],
  runout: ['OUT! {out} is run out.', 'WICKET! A mix-up, and {out} is run out.'],
  wide: ['Wide from {bowler}. {runs} to {team}.'],
  noball: ['No-ball from {bowler}. {runs} added to the score.'],
  bye: ['Byes: {runs} added to {team}\'s score.'],
  legbye: ['Leg byes: {runs} added to {team}\'s score.'],
};

function kindOf(ball) {
  if (ball.wicket) return ball.wicketKind ?? 'wicket';
  if (ball.outcome.type !== 'run') return ball.outcome.type;
  return { 0: 'dot', 4: 'four', 6: 'six' }[ball.batRuns] ?? 'run';
}

function fill(line, ball) {
  const values = {
    striker: ball.striker, bowler: ball.bowler, team: ball.battingTeam, out: ball.playerOut ?? ball.striker, runs: plural(ball.runs, 'run'),
  };
  return line.replace(/\{(\w+)\}/g, (_, key) => values[key]).replace(/^./, (letter) => letter.toUpperCase());
}

export function templateCommentary(ball) {
  const options = LINES[kindOf(ball)];
  return fill(options[ball.seq % options.length], ball);
}

const SYSTEM = `You are a lively cricket commentator. Write ONE line, at most 20 words, about the ball in the JSON.
Use only facts in the JSON. Say how a batter got out only if howOut is there. Never say where the ball went, or any number that is not there.
Reply with the line only.`;

const HOW_OUT = { bowled: 'bowled', caught: 'caught', lbw: 'LBW', runout: 'run out', stumped: 'stumped', hitwicket: 'hit wicket' };

const ballFacts = (ball) => ({
  striker: ball.striker,
  bowler: ball.bowler,
  battingTeam: ball.battingTeam,
  ballType: ball.outcome.type,
  runsOffBat: ball.batRuns,
  runsTotal: ball.runs,
  wicket: ball.wicket,
  ...(ball.wicketKind && { howOut: HOW_OUT[ball.wicketKind], playerOut: ball.playerOut }),
  score: `${ball.score.runs}/${ball.score.wickets}`,
  overs: ball.score.overs,
});

const DISMISSALS = {
  caught: /\b(caught|catch)\b/i, bowled: /\bbowled\b/i, lbw: /\blbw\b/i, stumped: /\bstump(ed|ing)\b/i, runout: /\brun[ -]out\b/i,
};

/** Rejects AI lines that claim something the ball data does not say. */
export function commentaryIsTrue(text, ball, names) {
  if (text.length > 220 || text.includes('\n')) return false;
  if (Object.entries(DISMISSALS).some(([kind, claim]) => claim.test(text) && ball.wicketKind !== kind)) return false;
  if (/\bstumps\b/i.test(text)) return false;
  if (/\b(six|sixer|maximum)\b/i.test(text) && ball.batRuns !== 6) return false;
  if (/\bfour\b/i.test(text) && ball.batRuns !== 4) return false;
  if (/\bboundary\b/i.test(text) && ball.batRuns !== 4 && ball.batRuns !== 6) return false;
  if (/\b(out|gone|dismissed|departs)\b/i.test(text) && !ball.wicket) return false;
  return isGrounded(text, JSON.stringify(ballFacts(ball)), names);
}

export class Commentator {
  #running = 0;

  constructor({ llm, match, phraseBook = null }) {
    this.llm = llm;
    this.match = match;
    this.phraseBook = phraseBook;
    this.names = namesIn(match);
  }

  /** An AI line from the phrase book with this ball's names and runs filled in, or a built-in one. */
  #readyLine(ball) {
    const line = this.phraseBook?.pick(kindOf(ball), ball.seq);
    const text = line && fill(line, ball);
    return text && commentaryIsTrue(text, ball, this.names) ? text : templateCommentary(ball);
  }

  /** Big moments of the admin's matches get their own AI request. The demo never ends, so it would use up every request. */
  #deservesRequest(ball) {
    return !this.match.loops && (ball.wicket || ball.batRuns === 4 || ball.batRuns === 6);
  }

  /** Always returns a line. */
  async write(ball, { useAi }) {
    const ready = this.#readyLine(ball);
    if (!useAi || !this.#deservesRequest(ball) || this.#running >= MAX_RUNNING) return ready;
    if (!this.llm.available('commentary', { keep: KEEP_REQUESTS })) return ready;
    this.#running += 1;
    try {
      const text = await this.llm.complete({
        use: 'commentary',
        system: SYSTEM,
        user: JSON.stringify(ballFacts(ball)),
        timeoutMs: 4000,
      });
      return commentaryIsTrue(text, ball, this.names) ? text : ready;
    } catch (err) {
      console.warn('AI commentary failed:', err.message);
      return ready;
    } finally {
      this.#running -= 1;
    }
  }
}
