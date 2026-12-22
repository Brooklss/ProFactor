// Levels and ranks from workout XP. Each rank marks a point in training that studies have measured,
// so a level says roughly where you are, not just how many points you have.
//
// How levels map to training: simulated lifters (men and women, full body and push/pull/legs, 3 to 5 days a week,
// about +40% strength in year one) were run through xpFor() in recap.js. A typical workout is worth 200-400 XP.
// Workouts to reach each rank, lowest to highest across those lifters:
//   L4 3-4 · L7 8-14 · L10 16-38 · L13 31-75 · L16 52-122 · L19 82-181 · L22 118-250 · L25 161-331 · L28 211-360+
// At 4 days a week that is about 6 weeks for L10, 2-3 months for L13, 6 months for L19 and a year for L25.
// It is an average: people who train more often, or with more sets, get there in fewer weeks.
//
// Sources
//   Kaushal & Rhodes 2015, J Behav Med 38:652 (111 new gym members: 4 sessions a week for 6 weeks to start a habit)
//   Moritani & deVries 1979, Am J Phys Med 58:115 (nerves first; muscle growth leads after 3 to 5 weeks)
//   Sperandei 2016, J Sci Med Sport 19:916 (5,240 gym members: 63% stop before month 3, under 4% last past 12 months)
//   Buyalskaya 2023, PNAS 120:e2216115120 (12 million gym visits: the gym habit takes months)
//   ACSM position stand 2009, Med Sci Sports Exerc 41:687 (intermediate = about 6 months, advanced = years)
//   Steele 2022, Res Q Exerc Sport 94:913 (14,690 people: +30-50% strength in year one, levelling off by year 1-2)

export const levelOf = xp => Math.floor(Math.sqrt(Math.max(0, xp) / 120)) + 1;
export const xpAt = lv => 120 * (lv - 1) ** 2;

export const RANKS = [
  { lv: 1, name: 'Day One', means: 'Everyone strong started here.' },
  { lv: 4, name: 'First Week Done', means: 'That’s about a week of training. New gym members who kept up 4 sessions a week for 6 weeks were the ones who started a habit.' },
  { lv: 7, name: 'Fast Gains', means: 'On average, strength jumps quickest around now, mostly because your nerves are learning the lifts.' },
  { lv: 10, name: 'Muscle Builder', means: 'After the first 3 to 5 weeks, muscle growth takes over as the main reason people get stronger. On average, you’re there.' },
  { lv: 13, name: 'Still Standing', means: 'Most people are 2 to 3 months in here. In a study of 5,240 gym members, 63% had quit before month 3.' },
  { lv: 16, name: 'Habit Built', means: 'Data from 12 million gym visits shows the habit takes months to form, not weeks. You’ve put in the work.' },
  { lv: 19, name: 'Intermediate', means: 'On average this is about 6 months of steady lifting, the point where sports scientists stop calling you a beginner.' },
  { lv: 22, name: 'Big Gains', means: 'Most people are closing in on a year here. In a study of 14,690 lifters, strength rose 30 to 50% in year one.' },
  { lv: 25, name: 'The 4%', means: 'On average this is about a year of training. Fewer than 4% of new gym members keep going past 12 months.' },
  { lv: 28, name: 'Hard Earned', means: 'On average, strength gains slow right down between years 1 and 2. Every record from here is hard earned.' },
  { lv: 34, name: 'Advanced', means: 'On average this is 2 years or more of lifting. Sports scientists keep the word “advanced” for people with years behind them.' },
];
export const rankOf = lv => [...RANKS].reverse().find(r => lv >= r.lv) || RANKS[0];
export const nextRank = lv => RANKS.find(r => r.lv > lv) || null;

/** What the level-up box says after "You reached level N": the new rank and what it means, or what's coming next. */
export function levelUpText(from, to) {
  const r = rankOf(to), n = nextRank(to);
  if (r !== rankOf(from)) return ` and the rank of <b>${r.name}</b>. ${r.means}`;
  return n ? `. Next rank: <b>${n.name}</b> at level ${n.lv}.` : '.';
}
