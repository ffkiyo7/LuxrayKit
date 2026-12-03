import { describe, expect, it } from 'vitest';
import {
  regulationSchedule,
  seasonSchedule,
  currentRegulation,
  currentRegulationLabel,
  currentSeasonLabel,
  liveTeamLibraryRegulations,
  isRegulationRolloverDue,
  productContextLabel,
  seasonToRegulation,
} from './schedule';
import { currentRuleSet } from './seed/regMA/metadata';

const inMB = new Date('2026-07-09T00:00:00.000Z'); // M-B regulation, M-4 season
const inMA = new Date('2026-05-01T00:00:00.000Z'); // M-A regulation, M-2 season
const inMC = new Date('2026-09-10T00:00:00.000Z'); // M-C regulation, M-6 season
const inMD = new Date('2026-12-20T00:00:00.000Z'); // M-D regulation, M-9 season
const afterMD = new Date('2027-04-01T00:00:00.000Z'); // past M-D end, no next regulation yet

describe('schedule', () => {
  // The historical time axis must not move when `currentRuleSet` is repointed at the next
  // regulation, so every past boundary is asserted as a literal here.
  it('pins regulation and season boundaries to literal dates', () => {
    const byId = Object.fromEntries(regulationSchedule.map((entry) => [entry.id, entry]));
    expect(byId['M-A'].endAt).toBe('2026-06-17T02:00:00.000Z');
    expect(byId['M-B'].startAt).toBe('2026-06-17T02:00:00.000Z');
    expect(byId['M-B'].endAt).toBe('2026-09-09T01:59:00.000Z');
    expect(byId['M-B'].sourceUrl).toBe('https://champions-news.pokemon-home.com/en/page/776.html');
    // M-C ended at the M-D rollover; its window stays literal.
    expect(byId['M-C'].startAt).toBe('2026-09-09T02:00:00.000Z');
    expect(byId['M-C'].endAt).toBe('2026-12-02T01:59:00.000Z');
    expect(byId['M-C'].sourceUrl).toBe('https://news.pokemon-home.com/en/page/816.html');
    // M-D is the current regulation (currentRuleSet points at it), from the official M-D announcement.
    expect(byId['M-D'].startAt).toBe('2026-12-02T02:00:00.000Z');
    expect(byId['M-D'].endAt).toBe('2027-03-03T01:59:00.000Z');
    expect(byId['M-D'].sourceUrl).toBe('https://news.pokemon-home.com/en/page/878.html');

    const bySeason = Object.fromEntries(seasonSchedule.map((entry) => [entry.label, entry]));
    expect(bySeason['M-3'].startAt).toBe('2026-06-17T02:00:00.000Z');
    // Official Season M-5 value; coincides with the regulation boundary but is not derived from it.
    expect(bySeason['M-5'].endAt).toBe('2026-09-09T01:59:00.000Z');
    expect(bySeason['M-5'].sourceUrl).toBe('https://champions-news.pokemon-home.com/en/page/803.html');
    // Season M-6 (first M-C season), from the official Ranked Battles Season M-6 announcement.
    expect(bySeason['M-6'].startAt).toBe('2026-09-09T02:00:00.000Z');
    expect(bySeason['M-6'].endAt).toBe('2026-10-07T01:59:00.000Z');
    expect(bySeason['M-6'].sourceUrl).toBe('https://news.pokemon-home.com/en/page/822.html');
    // Seasons M-7 and M-8, from the official Ranked Battles Season announcements (both M-C).
    expect(bySeason['M-7'].startAt).toBe('2026-10-07T02:00:00.000Z');
    expect(bySeason['M-7'].endAt).toBe('2026-11-04T01:59:00.000Z');
    expect(bySeason['M-7'].sourceUrl).toBe('https://news.pokemon-home.com/en/page/841.html');
    expect(bySeason['M-8'].startAt).toBe('2026-11-04T02:00:00.000Z');
    expect(bySeason['M-8'].endAt).toBe('2026-12-02T01:59:00.000Z');
    expect(bySeason['M-8'].sourceUrl).toBe('https://news.pokemon-home.com/en/page/867.html');
  });

  // The catalog (`currentRuleSet`) and the schedule must agree on the live regulation: a rollover
  // that updates only one of the two is exactly the failure mode this file guards.
  it('keeps currentRuleSet aligned with the schedule-resolved current regulation', () => {
    expect(currentRuleSet.id).toBe('reg-md');
    expect(currentRegulation(new Date(currentRuleSet.startAt)).id).toBe('M-D');
    expect(currentRuleSet.startAt).toBe(regulationSchedule.find((entry) => entry.id === 'M-D')!.startAt);
    expect(currentRuleSet.endAt).toBe(regulationSchedule.find((entry) => entry.id === 'M-D')!.endAt);
  });

  it('maps PokeDB ladder seasons to their regulation', () => {
    expect(seasonToRegulation('M-1')).toBe('M-A');
    expect(seasonToRegulation('M-2')).toBe('M-A');
    expect(seasonToRegulation('M-3')).toBe('M-B');
    expect(seasonToRegulation('M-4')).toBe('M-B');
    // M-5 stays on M-B after the rollover: the season axis is historical, not "current".
    expect(seasonToRegulation('M-5')).toBe('M-B');
    expect(seasonToRegulation('M-6')).toBe('M-C');
    expect(seasonToRegulation('M-7')).toBe('M-C');
    expect(seasonToRegulation('M-8')).toBe('M-C');
    expect(seasonToRegulation('M-9')).toBe('M-D');
    expect(seasonToRegulation('M-10')).toBeUndefined();
  });

  it('resolves the current regulation by date and clamps past the last window', () => {
    expect(currentRegulation(inMB).id).toBe('M-B');
    expect(currentRegulation(new Date('2026-07-20T12:00:00.000Z')).id).toBe('M-B'); // visual-test clock
    expect(currentRegulation(inMA).id).toBe('M-A');
    expect(currentRegulation(new Date('2026-07-20T12:00:00.000Z')).id).toBe('M-B'); // still M-B pre-rollover
    // M-C opens 2026-09-09 02:00 UTC; 01:30 is still inside the extended M-B window.
    expect(currentRegulation(new Date('2026-09-09T01:30:00.000Z')).id).toBe('M-B');
    expect(currentRegulation(inMC).id).toBe('M-C');
    // M-D opens 2026-12-02 02:00 UTC; 01:30 is still inside M-C.
    expect(currentRegulation(new Date('2026-12-02T01:30:00.000Z')).id).toBe('M-C');
    expect(currentRegulation(inMD).id).toBe('M-D');
    expect(currentRegulation(afterMD).id).toBe('M-D'); // clamps to latest until M-E is announced
    expect(currentRegulationLabel(inMB)).toBe('Regulation M-B');
    expect(currentRegulationLabel(inMC)).toBe('Regulation M-C');
  });

  it('derives the current season label from the schedule as an offline fallback', () => {
    expect(currentSeasonLabel(inMB)).toBe('M-4');
    expect(currentSeasonLabel(new Date('2026-06-20T00:00:00.000Z'))).toBe('M-3');
    // Seasons transition at 02:00 UTC (announced 10:00 in UTC+8). Guard the M-3 -> M-4 boundary.
    expect(currentSeasonLabel(new Date('2026-07-08T01:30:00.000Z'))).toBe('M-3');
    expect(currentSeasonLabel(new Date('2026-07-08T02:30:00.000Z'))).toBe('M-4');
    // M-4 -> M-5 boundary. M-5 is the last M-B season and ends on the regulation boundary.
    expect(currentSeasonLabel(new Date('2026-08-05T01:30:00.000Z'))).toBe('M-4');
    expect(currentSeasonLabel(new Date('2026-08-05T02:30:00.000Z'))).toBe('M-5');
    expect(currentSeasonLabel(new Date('2026-09-01T00:00:00.000Z'))).toBe('M-5');
    // M-5 -> M-6 boundary, which coincides with the M-B -> M-C regulation boundary.
    expect(currentSeasonLabel(new Date('2026-09-09T01:30:00.000Z'))).toBe('M-5');
    expect(currentSeasonLabel(new Date('2026-09-09T02:30:00.000Z'))).toBe('M-6');
    expect(currentSeasonLabel(inMC)).toBe('M-6');
    // M-6 -> M-7 -> M-8 boundaries inside M-C.
    expect(currentSeasonLabel(new Date('2026-10-07T01:30:00.000Z'))).toBe('M-6');
    expect(currentSeasonLabel(new Date('2026-10-07T02:30:00.000Z'))).toBe('M-7');
    expect(currentSeasonLabel(new Date('2026-11-04T02:30:00.000Z'))).toBe('M-8');
    // M-8 -> M-9 boundary, which coincides with the M-C -> M-D regulation boundary.
    expect(currentSeasonLabel(new Date('2026-12-02T01:30:00.000Z'))).toBe('M-8');
    expect(currentSeasonLabel(new Date('2026-12-02T02:30:00.000Z'))).toBe('M-9');
    expect(currentSeasonLabel(inMD)).toBe('M-9');
  });

  it('builds the header context label, preferring the live season', () => {
    expect(productContextLabel('M-4', inMB)).toBe('Season M-4 · Regulation M-B');
    expect(productContextLabel(undefined, inMB)).toBe('Season M-4 · Regulation M-B');
    // Non-"M-n" live labels (seed/dev fallbacks) are shown verbatim, without a "Season" prefix.
    expect(productContextLabel('开发样例', inMB)).toBe('开发样例 · Regulation M-B');
    expect(productContextLabel(undefined, inMC)).toBe('Season M-6 · Regulation M-C');
    expect(productContextLabel(undefined, inMD)).toBe('Season M-9 · Regulation M-D');
  });

  it('flags a regulation rollover only once past the last defined window', () => {
    expect(isRegulationRolloverDue(inMB)).toBe(false);
    // M-B was officially extended to 2026-09-09 01:59 UTC.
    expect(isRegulationRolloverDue(new Date('2026-09-08T00:00:00.000Z'))).toBe(false);
    // The catalog is now on M-C, so the M-B -> M-C boundary no longer reads as "overdue".
    expect(isRegulationRolloverDue(new Date('2026-09-09T02:00:00.000Z'))).toBe(false);
    expect(isRegulationRolloverDue(inMC)).toBe(false);
    // The catalog is now on M-D, so the M-C -> M-D boundary is not overdue either.
    expect(isRegulationRolloverDue(inMD)).toBe(false);
    // Past the M-D window with no M-E announced, the reminder fires again.
    expect(isRegulationRolloverDue(afterMD)).toBe(true);
  });

  it('retires an ended regulation library only once a newer one has started', () => {
    const files = ['M-B', 'M-C'] as const;
    expect(liveTeamLibraryRegulations(files, inMB)).toEqual(['M-B', 'M-C']); // M-C not started yet
    expect(liveTeamLibraryRegulations(files, inMC)).toEqual(['M-C']);
    // Past M-C's end with no newer library: M-C stays instead of leaving the library empty.
    expect(liveTeamLibraryRegulations(files, inMD)).toEqual(['M-C']);
    expect(liveTeamLibraryRegulations(['M-C'], inMD)).toEqual(['M-C']);
    // Once the M-D library exists and M-D has started, M-C retires.
    expect(liveTeamLibraryRegulations(['M-C', 'M-D'], inMD)).toEqual(['M-D']);
    // An ended regulation with no successor file keeps its library too.
    expect(liveTeamLibraryRegulations(['M-B'], inMC)).toEqual(['M-B']);
  });
});
