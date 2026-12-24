function computeScoreboard(balls, innings) {
  let runs = 0, wickets = 0, legalBalls = 0;
  for (const b of balls) {
    if (b.innings !== innings) continue;
    runs += b.runs;
    if (b.wicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;
  }
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0;
  return { innings, runs, wickets, legalBalls, overs, runRate };
}

module.exports = { computeScoreboard };