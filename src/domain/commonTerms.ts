import type { Card, KruccoSettings } from './types';

/**
 * Apparatus/topic categories exclusive to a single gymnastics discipline.
 * Terms in these categories are never included when filtering for terms
 * common between MAG and WAG.
 */
const DISCIPLINE_EXCLUSIVE_CATEGORIES = new Set<string>([
  // MAG-only apparatus
  'pommel_horse',
  'rings',
  'parallel_bars',
  'horizontal_bar',
  // WAG-only apparatus & dance
  'uneven_bars',
  'beam_floor_dance',
]);

/**
 * Specific term IDs inside shared categories (general_equipment, positions_directions,
 * floor, beam_floor_acro, execution_artistry_faults, competition_scoring_rules)
 * that belong exclusively to MAG or exclusively to WAG.
 */
const DISCIPLINE_EXCLUSIVE_TERM_IDS = new Set<string>([
  // MAG-specific apparatus names, equipment parts, attire, skills, and rules
  'mag-001', // Men's Artistic Gymnastics
  'mag-002', // gymnast (male)
  'mag-003', // Pommel Horse
  'mag-004', // Still Rings
  'mag-005', // Parallel Bars
  'mag-006', // Horizontal Bar
  'mag-007', // pommel
  'mag-008', // horse / end of the horse
  'mag-009', // leather (pommel horse body)
  'mag-010', // horizontal bar rail
  'mag-011', // parallel bars rail
  'mag-012', // end of rail
  'mag-013', // cable (rings)
  'mag-014', // strap (rings)
  'mag-015', // gymnastics singlet
  'mag-016', // long gymnastics pants
  'mag-017', // short pants / shorts
  'mag-034', // upper arm hang / upper arm position (PB)
  'mag-051', // upper arm stand / shoulder stand (PB)
  'mag-059', // straddle cut backward (PB / HB)
  'mag-077', // circle (pommel horse / floor)
  'mag-129', // double el-grip
  'mag-130', // one-arm el-grip
  'mag-131', // one-hand grip
  'mag-132', // rotated grip (HB/rings)
  'mag-133', // false grip (rings)
  'mag-137', // Manna
  'mag-138', // Japanese handstand
  'mag-146', // Thomas flair
  'mag-147', // spindle
  'mag-148', // Russian wendeswing
  'mag-217', // hand stepping error (pommel horse)
  'mag-257', // Men's Technical Committee
  'mag-259', // Apparatus Supervisor (MAG term)

  // WAG-specific apparatus names, attire, beam/artistry faults, and rules
  'wag-001', // Women's Artistic Gymnastics
  'wag-004', // Uneven Bars
  'wag-005', // Balance Beam
  'wag-007', // High Bar (UB)
  'wag-008', // Low Bar (UB)
  'wag-009', // gymnast (female)
  'wag-021', // leotard
  'wag-022', // unitard
  'wag-223', // artistry / artistic performance
  'wag-224', // expressiveness / expression
  'wag-225', // choreography
  'wag-227', // musicality
  'wag-233', // movement close to beam
  'wag-236', // grasp of beam
  'wag-260', // flairs (Beam)
  'wag-274', // Composition Requirement (WAG CoP)
  'wag-276', // Series Bonus (WAG Beam)
  'wag-281', // Women's Technical Committee
]);

/**
 * Returns true if a MAG or WAG card is shared/common across BOTH Men's and Women's
 * Artistic Gymnastics (excluding apparatus-specific or single-discipline terms).
 *
 * Note: Body, Conditioning & Pain cards (`discipline === 'Both'`) are universal to all
 * gymnasts and handled as the Body & Pain track; this helper specifically identifies
 * shared artistic gymnastics terminology across the MAG and WAG datasets.
 */
export function isCommonMagWagCard(card: Card): boolean {
  if (card.discipline === 'Both') return false;
  if (DISCIPLINE_EXCLUSIVE_CATEGORIES.has(card.category)) return false;
  if (DISCIPLINE_EXCLUSIVE_TERM_IDS.has(card.id)) return false;
  return true;
}

/**
 * Evaluates whether a card matches the user's active Study Scope (tracks, common MAG/WAG
 * mode, levels, and optional category filter).
 */
export function matchesStudyScope(
  card: Card,
  settings: Pick<
    KruccoSettings,
    'activeDisciplines' | 'onlyCommonMagWag' | 'activeLevels' | 'activeCategories'
  >
): boolean {
  if (!settings.activeLevels.includes(card.level)) return false;

  if (settings.onlyCommonMagWag) {
    // Include common MAG & WAG gymnastics terms, plus Body & Pain only if enabled
    const includeBody = settings.activeDisciplines.includes('Both');
    if (card.discipline === 'Both') {
      if (!includeBody) return false;
    } else if (!isCommonMagWagCard(card)) {
      return false;
    }
  } else {
    if (!settings.activeDisciplines.includes(card.discipline)) return false;
  }

  if (
    settings.activeCategories.length > 0 &&
    !settings.activeCategories.includes(card.category)
  ) {
    return false;
  }

  return true;
}
