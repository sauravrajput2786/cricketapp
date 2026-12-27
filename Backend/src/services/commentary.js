import { isGrounded, namesIn } from './grounding.js';

const MAX_RUNNING = 2;

const LINES = {
  dot: ['No run. {bowler} keeps {striker} quiet.', 'Dot ball from {bowler} to {striker}.', '{striker} can\'t get {bowler} away.'],
  run: ['{striker} takes {runs} off {bowler}.', '{runs} to {striker}, and the score moves on.', '{striker} finds a gap off {bowler} for {runs}.'],
  four: ['FOUR! {striker} finds the rope off {bowler}.', '{striker} beats the field for FOUR!'],
  six: ['SIX! {striker} sends {bowler} into the crowd.', 'Huge hit! {striker} launches {bowler} for SIX!'],
  wicket: ['OUT! {bowler} gets {striker}.', 'WICKET! {bowler} strikes and {striker} has to go.'],
  wide: ['Wide from {bowler}. A free run for {team}.'],
  noball: ['No-ball from {bowler}. {runs} added to the score.'],
  bye: ['Byes: {runs} added to {team}\'s score.'],
  legbye: ['Leg byes: {runs} added to {team}\'s score.'],
};

export function templateCommentary(ball) {
  let kind = ball.outcome.type;
  if (kind === 'run') kind = { 0: 'dot', 4: 'four', 6: 'six' }[ball.batRuns] ?? 'run';
  const options = LINES[kind];
  const values = { striker: ball.striker, bowler: ball.bowler, team: ball.battingTeam, runs: ball.runs };
  return options[ball.seq % options.length].replace(/\{(\w+)\}/g, (_, key) => values[key]);
}

const SYSTEM = `You are a lively cricket commentator. Write ONE line, at most 20 words, about the ball in the JSON.
Use only facts in the JSON. Never say how a batter got out, where the ball went, or any number that is not there.
Reply with the line only.`;

const ballFacts = (ball) => ({
  striker: ball.striker,
  bowler: ball.bowler,
  battingTeam: ball.battingTeam,
  ballType: ball.outcome.type,
  runsOffBat: ball.batRuns,
  runsTotal: ball.runs,
  wicket: ball.wicket,
  score: `${ball.score.runs}/${ball.score.wickets}`,
  overs: ball.score.overs,
});

/** Rejects AI lines that claim something the ball data does not say. */
export function commentaryIsTrue(text, ball, names) {
  if (text.length > 220 || text.includes('\n')) return false;
  if (/\b(caught|catch|bowled|lbw|stumped|stumps|run[ -]out)\b/i.test(text)) return false;
  if (/\b(six|sixer|maximum)\b/i.test(text) && ball.batRuns !== 6) return false;
  if (/\bfour\b/i.test(text) && ball.batRuns !== 4) return false;
  if (/\bboundary\b/i.test(text) && ball.batRuns !== 4 && ball.batRuns !== 6) return false;
  if (/\b(out|gone|dismissed|departs)\b/i.test(text) && !ball.wicket) return false;
  return isGrounded(text, JSON.stringify(ballFacts(ball)), names);
}

export class Commentator {
  #running = 0;

  constructor({ llm, match }) {
    this.llm = llm;
    this.names = namesIn(match);
  }

  /** Always returns a line. Uses the AI when it can, or a ready-made line. */
  async write(ball, { useAi }) {
    if (!useAi || !this.llm.available('commentary') || this.#running >= MAX_RUNNING) return templateCommentary(ball);
    this.#running += 1;
    try {
      const text = await this.llm.complete({
        use: 'commentary',
        system: SYSTEM,
        user: JSON.stringify(ballFacts(ball)),
        timeoutMs: 4000,
      });
      return commentaryIsTrue(text, ball, this.names) ? text : templateCommentary(ball);
    } catch (err) {
      console.warn('AI commentary failed:', err.message);
      return templateCommentary(ball);
    } finally {
      this.#running -= 1;
    }
  }
}
