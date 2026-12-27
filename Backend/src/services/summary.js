import { isGrounded, namesIn } from './grounding.js';
import { batText, bowlText, plural, topBowlers, topScorers } from './stats.js';

/** A headline and 3 highlights, written by code from the scorecard. */
export function factSummary(inn) {
  const { score } = inn;
  const [bat] = topScorers(inn.batting);
  const [bowl] = topBowlers(inn.bowling);
  const over = [...inn.overs].sort((a, b) => b.runs - a.runs)[0];
  return {
    headline: `${inn.team} finished on ${score.runs}/${score.wickets} in ${score.overs} overs.${score.result ? ` ${score.result}.` : ''}`,
    highlights: [
      bat ? `Top scorer: ${batText(bat)}.` : 'No batter scored a run.',
      bowl ? `Best bowler: ${bowlText(bowl)}.` : `${inn.bowlingTeam} did not take a wicket.`,
      `Biggest over: over ${over.over + 1} went for ${plural(over.runs, 'run')}.`,
    ],
  };
}

const SYSTEM = `You write short cricket innings summaries. You get JSON with 3 highlights.
Rewrite each one as a lively sentence of at most 25 words. Keep the same facts in the same order, keep names and
numbers exactly as given, and add no new facts. Reply with JSON only: {"highlights":["...","...","..."]}`;

/** Uses the commentary model, so the main one keeps its daily requests for chat checks and Ask. */
export async function writeSummary({ innings, llm, match, useAi = true }) {
  const facts = factSummary(innings);
  if (!useAi || !llm.available('commentary', { keep: match.loops ? 60 : 5 })) return facts;
  try {
    const ai = await llm.completeJson({
      use: 'commentary',
      system: SYSTEM,
      user: JSON.stringify({ highlights: facts.highlights }),
      timeoutMs: 10_000,
    });
    const names = namesIn(match);
    // Each line is checked against its own facts, so a number can't move to another player.
    const checked = (text, source) =>
      typeof text === 'string' && text.length <= 250 && isGrounded(text, source, names) ? text : source;
    return {
      headline: facts.headline, // the result is too important to reword
      highlights: facts.highlights.map((source, i) => checked(ai.highlights?.[i], source)),
    };
  } catch (err) {
    console.warn('AI summary failed:', err.message);
    return facts;
  }
}
