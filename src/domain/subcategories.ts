import type { Card } from './types';

export interface CategorySectionMeta {
  id: 'foundations' | 'apparatus' | 'scoring' | 'hall' | 'body' | 'custom';
  title: string;
  order: number;
}

export interface SubcategoryMeta {
  id: string;
  name: string;
  categoryId: string;
  order: number;
}

export const CATEGORY_SECTIONS: CategorySectionMeta[] = [
  { id: 'foundations', title: 'Gymnastics Foundations', order: 0 },
  { id: 'apparatus', title: 'Apparatus & Skills', order: 1 },
  { id: 'scoring', title: 'Execution & Competition', order: 2 },
  { id: 'hall', title: 'Gym Hall & Coaching', order: 3 },
  { id: 'body', title: 'Body, Conditioning & Recovery', order: 4 },
  { id: 'custom', title: 'Custom Topics', order: 5 },
];

const CATEGORY_TO_SECTION: Record<string, CategorySectionMeta['id']> = {
  general_equipment: 'foundations',
  positions_directions: 'foundations',

  floor: 'apparatus',
  beam_floor_acro: 'apparatus',
  beam_floor_dance: 'apparatus',
  vault: 'apparatus',
  uneven_bars: 'apparatus',
  pommel_horse: 'apparatus',
  rings: 'apparatus',
  parallel_bars: 'apparatus',
  horizontal_bar: 'apparatus',

  execution_artistry_faults: 'scoring',
  competition_scoring_rules: 'scoring',

  colloquial_skills: 'hall',
  training_equipment_setup: 'hall',
  dynamic_coaching_cues: 'hall',
  hall_sentences: 'hall',

  external_body_joints: 'body',
  internal_anatomy: 'body',
  gym_body_cues: 'body',
  conditioning_exercises: 'body',
  conditioning_drills: 'body',
  pain_symptoms: 'body',
  injuries_recovery: 'body',
  gym_sentences: 'body',
};

const CATEGORY_ORDER: Record<string, number> = {
  general_equipment: 0,
  positions_directions: 1,

  floor: 10,
  beam_floor_acro: 11,
  beam_floor_dance: 12,
  vault: 13,
  uneven_bars: 14,
  pommel_horse: 15,
  rings: 16,
  parallel_bars: 17,
  horizontal_bar: 18,

  execution_artistry_faults: 30,
  competition_scoring_rules: 31,

  colloquial_skills: 35,
  training_equipment_setup: 36,
  dynamic_coaching_cues: 37,
  hall_sentences: 38,

  external_body_joints: 40,
  internal_anatomy: 41,
  gym_body_cues: 42,
  conditioning_exercises: 43,
  conditioning_drills: 44,
  pain_symptoms: 45,
  injuries_recovery: 46,
  gym_sentences: 47,
};

interface SubcategoryRule {
  id: string;
  name: string;
  ids?: ReadonlySet<string>;
  pattern?: RegExp;
}

function idSet(ids: string[]): ReadonlySet<string> {
  return new Set(ids);
}

/**
 * Curated gymnastics-authentic subcategories per bundled category.
 * Evaluated top-to-bottom; the last entry in each category serves as the default bucket
 * so 100% of cards in that category resolve deterministically.
 */
const SUBCATEGORY_RULES: Record<string, SubcategoryRule[]> = {
  general_equipment: [
    {
      id: 'general_people_routine',
      name: 'People, Spotting & Routines',
      ids: idSet([
        'mag-001',
        'mag-002',
        'mag-019',
        'wag-001',
        'wag-009',
        'wag-010',
        'wag-011',
        'wag-012',
        'wag-013',
        'wag-014',
        'wag-065',
        'wag-066',
      ]),
      pattern: /\b(gymnast|coach|judge|spotter|spotting|routine|exercise|mount|dismount|artistic gymnastics)\b/i,
    },
    {
      id: 'general_mats_gear',
      name: 'Mats, Chalk & Attire',
      ids: idSet([
        'mag-015',
        'mag-016',
        'mag-017',
        'mag-018',
        'mag-020',
        'mag-021',
        'mag-045',
        'mag-046',
        'mag-047',
        'mag-048',
        'wag-015',
        'wag-016',
        'wag-020',
        'wag-021',
        'wag-022',
        'wag-023',
        'wag-024',
        'wag-025',
        'wag-026',
        'wag-062',
        'wag-063',
        'wag-064',
        'wag-148',
        'wag-149',
      ]),
      pattern: /\b(mat|chalk|magnesium|singlet|leotard|unitard|pants|shorts|slipper|footwear|socks|handguard|wrist wrap|collar|runway|boundary|border|corridor|zone|field of play|block)\b/i,
    },
    {
      id: 'general_apparatus_parts',
      name: 'Apparatus & Parts',
    },
  ],

  positions_directions: [
    {
      id: 'pos_directions_axes',
      name: 'Directions & Axes',
      ids: idSet([
        'mag-037',
        'mag-038',
        'mag-134',
        'mag-135',
        'mag-136',
        'wag-027',
        'wag-028',
        'wag-029',
        'wag-067',
        'wag-068',
        'wag-069',
        'wag-070',
        'wag-071',
        'wag-151',
        'wag-152',
        'wag-153',
        'wag-154',
      ]),
      pattern: /\b(forward|backward|sideward|frontways|rearways|sideways|clockwise|axis|plane of movement|center of gravity|bottom vertical|cross position|side position)\b/i,
    },
    {
      id: 'pos_grips_mechanics',
      name: 'Grips & Swing Mechanics',
      ids: idSet([
        'mag-053',
        'mag-054',
        'mag-055',
        'mag-056',
        'mag-057',
        'mag-058',
        'mag-059',
        'mag-060',
        'mag-061',
        'mag-062',
        'mag-063',
        'mag-064',
        'mag-065',
        'mag-124',
        'mag-125',
        'mag-126',
        'mag-127',
        'mag-128',
        'mag-129',
        'mag-130',
        'mag-131',
        'mag-132',
        'mag-133',
        'wag-049',
        'wag-050',
        'wag-051',
        'wag-052',
        'wag-053',
        'wag-072',
        'wag-073',
      ]),
      pattern: /\b(grip|regrasp|swing|layaway|reversal|dislocation|inlocation|straddle cut|flank|roll-out|roll over|stoop|fall over|press|lowering|take-off|landing|flight phase|repulsion|run approach|turn|jump)\b/i,
    },
    {
      id: 'pos_shapes_angles',
      name: 'Body Shapes & Angles',
      ids: idSet([
        'mag-066',
        'mag-067',
        'mag-068',
        'wag-030',
        'wag-031',
        'wag-032',
        'wag-033',
        'wag-034',
        'wag-047',
        'wag-048',
        'wag-074',
        'wag-075',
        'wag-076',
        'wag-077',
        'wag-078',
        'wag-079',
        'wag-080',
        'wag-081',
        'wag-157',
        'wag-158',
        'wag-159',
      ]),
      pattern: /\b(tucked|piked|stretched|straddled|angle|arch|hollow|alignment|posture|body position|extension|piking|support leg|free leg|supporting arm|shoulder line)\b/i,
    },
    {
      id: 'pos_stands_supports_hangs',
      name: 'Stands, Supports & Hangs',
    },
  ],

  floor: [
    {
      id: 'floor_tumbling_saltos',
      name: 'Tumbling, Saltos & Lines',
      ids: idSet([
        'mag-039',
        'mag-040',
        'mag-041',
        'mag-075',
        'mag-076',
        'mag-142',
        'mag-143',
        'mag-144',
        'mag-145',
      ]),
      pattern: /\b(salto|diagonal|side-line|walkover|flyspring|corner connection|tumbling)\b/i,
    },
    {
      id: 'floor_strength_circles',
      name: 'Strength, Handstands & Circles',
    },
  ],

  beam_floor_acro: [
    {
      id: 'acro_saltos_series',
      name: 'Saltos, Twists & Series',
      ids: idSet([
        'wag-115',
        'wag-123',
        'wag-124',
        'wag-125',
        'wag-126',
        'wag-209',
        'wag-210',
        'wag-211',
        'wag-213',
        'wag-214',
        'wag-215',
        'wag-218',
        'wag-219',
        'wag-220',
        'wag-221',
        'wag-222',
      ]),
      pattern: /\b(salto|arabian|twist|acro line|acro series|connection|rebounding)\b/i,
    },
    {
      id: 'acro_rolls_walkovers',
      name: 'Rolls, Walkovers & Handsprings',
    },
  ],

  beam_floor_dance: [
    {
      id: 'dance_turns_choreo',
      name: 'Turns, Scales & Footwork',
      ids: idSet([
        'wag-112',
        'wag-113',
        'wag-114',
        'wag-196',
        'wag-197',
        'wag-198',
        'wag-199',
        'wag-200',
        'wag-201',
        'wag-202',
        'wag-203',
        'wag-204',
        'wag-259',
      ]),
      pattern: /\b(turn|pirouette|scale|wave|planche|passage|relev|footwork|traveling|kip position|spin)\b/i,
    },
    {
      id: 'dance_jumps_leaps',
      name: 'Jumps & Leaps',
    },
  ],

  vault: [
    {
      id: 'vault_phases_rules',
      name: 'Phases, Landing & Rules',
      ids: idSet([
        'mag-098',
        'mag-099',
        'mag-100',
        'mag-101',
        'wag-083',
        'wag-084',
        'wag-085',
        'wag-164',
        'wag-165',
        'wag-261',
        'wag-262',
        'wag-263',
      ]),
      pattern: /\b(phase|landing|warm-up|flashboard|hand placement|under-rotation|vault group|run approach|invalid vault)\b/i,
    },
    {
      id: 'vault_families',
      name: 'Vault Families & Named Vaults',
    },
  ],

  uneven_bars: [
    {
      id: 'ub_releases_named',
      name: 'Releases, Flight & Named Skills',
      ids: idSet([
        'wag-186',
        'wag-187',
        'wag-190',
        'wag-249',
        'wag-252',
        'wag-253',
        'wag-254',
        'wag-255',
        'wag-256',
        'wag-257',
        'wag-258',
      ]),
      pattern: /\b(hecht|flight|release|counter|leg tap|adler|jaeger|deltchev|comaneci|tkatchev|shaposhnikova|uncharacteristic)\b/i,
    },
    {
      id: 'ub_circles_transitions',
      name: 'Circles, Giants & Transitions',
      ids: idSet([
        'wag-094',
        'wag-095',
        'wag-096',
        'wag-097',
        'wag-098',
        'wag-099',
        'wag-100',
        'wag-174',
        'wag-175',
        'wag-176',
        'wag-177',
        'wag-178',
        'wag-179',
        'wag-184',
        'wag-185',
        'wag-250',
        'wag-251',
      ]),
      pattern: /\b(circle|underswing|squat|stoop|straddle|giant|stalder|dislocate)\b/i,
    },
    {
      id: 'ub_grips_kips_casts',
      name: 'Grips, Kips & Casts',
    },
  ],

  pommel_horse: [
    {
      id: 'ph_named_elements',
      name: 'Named Elements',
      ids: idSet([
        'mag-159',
        'mag-160',
        'mag-161',
        'mag-162',
        'mag-163',
        'mag-164',
        'mag-219',
        'mag-220',
        'mag-221',
        'mag-222',
        'mag-223',
        'mag-224',
        'mag-225',
        'mag-226',
        'mag-227',
        'mag-228',
        'mag-229',
        'mag-230',
      ]),
      pattern: /\b(stöckli|tramlot|magyar|sivado|busnari|sohn|bezugo|tong fei|wu guonian|roth|bertoncelj|davtyan|mikulak|moguilny|belenki|kolyvanov)\b/i,
    },
    {
      id: 'ph_travels_pommels',
      name: 'Travels, Flops & Single-Pommel',
      ids: idSet([
        'mag-084',
        'mag-149',
        'mag-150',
        'mag-151',
        'mag-152',
        'mag-156',
        'mag-157',
        'mag-158',
      ]),
      pattern: /\b(travel|single-pommel|one pommel|flop)\b/i,
    },
    {
      id: 'ph_swings_scissors',
      name: 'Swings, Scissors & Circles',
    },
  ],

  rings: [
    {
      id: 'sr_strength_holds',
      name: 'Strength Holds & Crosses',
      ids: idSet([
        'mag-089',
        'mag-090',
        'mag-091',
        'mag-092',
        'mag-093',
        'mag-165',
        'mag-166',
        'mag-167',
        'mag-168',
        'mag-169',
        'mag-172',
        'mag-173',
        'mag-232',
      ]),
      pattern: /\b(cross|lever|scale|planche|swallow|maltese|pull-up|azarian|nakayama|balandin)\b/i,
    },
    {
      id: 'sr_swings_saltos',
      name: 'Swings, Uprises & Saltos',
    },
  ],

  parallel_bars: [
    {
      id: 'pb_underswings_saltos',
      name: 'Underswings, Moys & Saltos',
      ids: idSet([
        'mag-182',
        'mag-183',
        'mag-184',
        'mag-187',
        'mag-188',
        'mag-189',
        'mag-237',
        'mag-238',
        'mag-242',
      ]),
      pattern: /\b(moy|tippelt|bhavsar|shoot up|salto|belle|morisue|dimitrenko)\b/i,
    },
    {
      id: 'pb_swings_turns',
      name: 'Swings, Turns & Handstand',
    },
  ],

  horizontal_bar: [
    {
      id: 'hb_releases_flight',
      name: 'Releases & Flight Elements',
      ids: idSet([
        'mag-195',
        'mag-196',
        'mag-197',
        'mag-198',
        'mag-248',
        'mag-249',
        'mag-250',
        'mag-251',
        'mag-252',
        'mag-253',
        'mag-254',
        'mag-255',
        'mag-256',
      ]),
      pattern: /\b(gienger|markelov|voronin|back toss|piatti|gaylord|pegan|kovacs|kolman|cassina|bretschneider|miyachi|walstrom|release|over the bar)\b/i,
    },
    {
      id: 'hb_giants_inbar',
      name: 'Giants, Circles & In-Bar',
    },
  ],

  execution_artistry_faults: [
    {
      id: 'faults_artistry_flow',
      name: 'Artistry, Flow & Composition',
      ids: idSet([
        'mag-121',
        'mag-202',
        'mag-203',
        'wag-129',
        'wag-130',
        'wag-131',
        'wag-223',
        'wag-224',
        'wag-225',
        'wag-226',
        'wag-227',
        'wag-228',
        'wag-229',
        'wag-230',
        'wag-231',
        'wag-232',
        'wag-233',
        'wag-234',
        'wag-235',
      ]),
      pattern: /\b(artistry|expressive|choreography|composition|musicality|rhythm|fluency|amplitude|precision|dynamic|aesthetic|simple steps|excessive preparation|execution|deduction)\b/i,
    },
    {
      id: 'faults_landings_interruptions',
      name: 'Landings, Falls & Interruptions',
      ids: idSet([
        'mag-111',
        'mag-112',
        'mag-119',
        'mag-120',
        'mag-122',
        'mag-205',
        'mag-206',
        'mag-207',
        'mag-208',
        'mag-209',
        'mag-210',
        'mag-211',
        'mag-213',
        'mag-215',
        'mag-216',
        'mag-217',
        'mag-218',
        'wag-057',
        'wag-132',
        'wag-133',
        'wag-134',
        'wag-135',
        'wag-136',
        'wag-137',
        'wag-138',
        'wag-139',
        'wag-141',
        'wag-142',
        'wag-236',
        'wag-239',
      ]),
      pattern: /\b(fall|landing|squat|hop|step|balance|interruption|hesitation|grasp|hit on|brushing|touching|walking in handstand|hold duration|height|deviation from straight|support on mat|intermediate support)\b/i,
    },
    {
      id: 'faults_body_form',
      name: 'Body Form & Alignment',
    },
  ],

  competition_scoring_rules: [
    {
      id: 'rules_judges_panels',
      name: 'Judges, Juries & Officials',
      ids: idSet([
        'mag-257',
        'mag-258',
        'mag-259',
        'mag-272',
        'mag-273',
        'mag-274',
        'mag-275',
        'mag-276',
        'mag-283',
        'wag-146',
        'wag-278',
        'wag-279',
        'wag-280',
        'wag-281',
        'wag-282',
        'wag-283',
        'wag-284',
        'wag-285',
        'wag-288',
        'wag-289',
        'wag-300',
      ]),
      pattern: /\b(jury|judge|committee|supervisor|commission|representative|entourage|brevet|inquiry|video review|salute|acknowledging|score slip|recording sheet|scoring personnel)\b/i,
    },
    {
      id: 'rules_competition_penalties',
      name: 'Competition Flow & Penalties',
      ids: idSet([
        'mag-279',
        'mag-280',
        'mag-281',
        'mag-282',
        'wag-143',
        'wag-144',
        'wag-145',
        'wag-147',
        'wag-240',
        'wag-241',
        'wag-242',
        'wag-243',
        'wag-244',
        'wag-245',
        'wag-246',
        'wag-247',
        'wag-248',
        'wag-293',
        'wag-294',
        'wag-295',
        'wag-296',
        'wag-297',
        'wag-298',
        'wag-299',
        'wag-301',
        'wag-302',
        'wag-303',
        'wag-304',
        'wag-305',
        'wag-306',
      ]),
      pattern: /\b(competition|warm-up|qualification|final|rotation|podium|ceremony|bib|tracksuit|attire|national id|penalty|deduction|overtime|violation|unsportsmanlike|card system|short exercise|fall time|stepping outside|work plan|team gymnast|individual gymnast)\b/i,
    },
    {
      id: 'rules_scoring_difficulty',
      name: 'Scores, D/E & Bonuses',
    },
  ],

  external_body_joints: [
    {
      id: 'body_arms_hands',
      name: 'Shoulders, Arms & Hands',
      ids: idSet([
        'body-004',
        'body-005',
        'body-006',
        'body-007',
        'body-008',
        'body-009',
        'body-010',
        'body-073',
        'body-074',
        'body-075',
        'body-076',
        'body-157',
        'body-158',
      ]),
      pattern: /\b(shoulder|arm|elbow|wrist|hand|palm|finger|thumb)\b/i,
    },
    {
      id: 'body_legs_feet',
      name: 'Legs, Knees & Feet',
      ids: idSet([
        'body-016',
        'body-017',
        'body-018',
        'body-019',
        'body-020',
        'body-055',
        'body-056',
        'body-057',
        'body-058',
        'body-059',
        'body-060',
        'body-061',
        'body-062',
        'body-063',
        'body-064',
        'body-065',
        'body-159',
        'body-160',
      ]),
      pattern: /\b(leg|thigh|knee|shin|tibia|calf|ankle|foot|heel|toe|instep|sole|arch of the foot)\b/i,
    },
    {
      id: 'body_head_torso',
      name: 'Head, Torso & Hips',
    },
  ],

  internal_anatomy: [
    {
      id: 'anat_bones_spine',
      name: 'Bones & Spine',
      ids: idSet([
        'body-023',
        'body-244',
        'body-245',
        'body-246',
        'body-247',
        'body-248',
        'body-249',
        'body-256',
        'body-257',
        'body-260',
      ]),
      pattern: /\b(bone|spine|vertebra|disc|sacroiliac|periosteum|growth plate|carpal|scaphoid)\b/i,
    },
    {
      id: 'anat_tendons_ligaments',
      name: 'Tendons, Ligaments & Tissue',
      ids: idSet([
        'body-024',
        'body-025',
        'body-083',
        'body-176',
        'body-177',
        'body-178',
        'body-179',
        'body-251',
        'body-252',
        'body-253',
        'body-254',
        'body-255',
        'body-258',
        'body-259',
      ]),
      pattern: /\b(tendon|ligament|fascia|cartilage|capsule|meniscus|bursa|labrum)\b/i,
    },
    {
      id: 'anat_muscles',
      name: 'Muscles',
    },
  ],

  gym_body_cues: [
    {
      id: 'cues_posture_tension',
      name: 'Posture & Body Tension',
      ids: idSet([
        'body-028',
        'body-029',
        'body-030',
        'body-084',
        'body-087',
        'body-088',
        'body-089',
        'body-181',
        'body-185',
        'body-187',
        'body-188',
      ]),
      pattern: /\b(tension|tightness|tense|relax|hold|alignment|hollow|squeeze|pelvis|hyperextension|hip extension)\b/i,
    },
    {
      id: 'cues_movement_action',
      name: 'Movement, Angles & Landings',
    },
  ],

  conditioning_exercises: [
    {
      id: 'cond_flexibility_mobility',
      name: 'Flexibility & Mobility',
      ids: idSet([
        'body-032',
        'body-037',
        'body-113',
        'body-116',
        'body-117',
        'body-118',
        'body-119',
        'body-120',
        'body-192',
        'body-201',
        'body-202',
        'body-203',
      ]),
      pattern: /\b(stretch|split|bridge|flexibility|mobility|mobilization|dislocates|resistance band)\b/i,
    },
    {
      id: 'cond_warmup_plyo',
      name: 'Warm-Up & Plyometrics',
      ids: idSet([
        'body-031',
        'body-036',
        'body-107',
        'body-108',
        'body-109',
        'body-110',
        'body-114',
        'body-115',
        'body-193',
        'body-194',
        'body-195',
      ]),
      pattern: /\b(warm-up|jumping|jump|plyometric|high knees|butt kicks|skipping|shuffles)\b/i,
    },
    {
      id: 'cond_core_strength',
      name: 'Core, Holds & Strength',
    },
  ],

  pain_symptoms: [
    {
      id: 'pain_types',
      name: 'Pain Types & Quality',
      ids: idSet([
        'body-040',
        'body-041',
        'body-123',
        'body-124',
        'body-125',
        'body-205',
        'body-206',
        'body-207',
        'body-208',
        'body-209',
        'body-210',
        'body-211',
        'body-212',
      ]),
      pattern: /\b(pain|hurt|ache|stab|burn|throbbing|tenderness|nagging|pulling)\b/i,
    },
    {
      id: 'pain_physical_state',
      name: 'Fatigue, Stiffness & Joint Signals',
    },
  ],

  injuries_recovery: [
    {
      id: 'inj_care_rehab',
      name: 'First Aid, Gear & Rehab',
      ids: idSet([
        'body-046',
        'body-047',
        'body-048',
        'body-137',
        'body-138',
        'body-139',
        'body-140',
        'body-228',
        'body-229',
        'body-230',
        'body-231',
        'body-232',
        'body-233',
        'body-268',
        'body-269',
        'body-270',
        'body-271',
        'body-272',
      ]),
      pattern: /\b(band-aid|ice|break|tape|rest|elevate|foam roller|recovery|load management|physio|doctor|ointment|wrist support|rehab|immobiliz|splint|brace|x-ray|mri|clearance)\b/i,
    },
    {
      id: 'inj_overuse_chronic',
      name: 'Overuse & Chronic Conditions',
      ids: idSet([
        'body-218',
        'body-219',
        'body-220',
        'body-221',
        'body-261',
        'body-262',
        'body-263',
        'body-264',
        'body-265',
        'body-266',
      ]),
      pattern: /\b(overuse|irritation|inflam|tendinit|shin splints|stress fracture|impingement|jumper's knee|acl|bursitis)\b/i,
    },
    {
      id: 'inj_acute_skin',
      name: 'Acute Injuries, Sprains & Rips',
    },
  ],

  gym_sentences: [
    {
      id: 'sent_training_care',
      name: 'Requests, Taping & Adjustments',
      ids: idSet([
        'body-051',
        'body-052',
        'body-053',
        'body-054',
        'body-145',
        'body-147',
        'body-148',
        'body-149',
        'body-150',
        'body-240',
        'body-241',
        'body-275',
        'body-277',
        'body-278',
      ]),
      pattern: /\b(can we|can you|can i|should i|need a|break|tape|softer mat|easy on|conditioning|doctor|checked|mri|keep training)\b/i,
    },
    {
      id: 'sent_coaching_cues',
      name: 'Coaching & Mobility Cues',
      ids: idSet(['body-242', 'body-243', 'body-279']),
      pattern: /\b(push tall|body tension|thoracic spine|mobility)\b/i,
    },
    {
      id: 'sent_reporting_pain',
      name: 'Reporting Pain & Symptoms',
    },
  ],

  colloquial_skills: [
    {
      id: 'hall_skills_routines_systems',
      name: 'Routines, Meets & Systems',
      pattern: /\b(compulsory|optional|program|judge|squad|rotation|start value|dry run|run-through|cold routine|lead-up|wobble|fall off|stuck|hit a clean|dismount landed)\b/i,
    },
    {
      id: 'hall_skills_bars_beam',
      name: 'Bars, Beam & Regional Slang',
      pattern: /\b(pullover|hip circle|knee|mill circle|mount|glide kip|giant|beam|swiss|austrian|swinging rings|menichelli)\b/i,
    },
    {
      id: 'hall_skills_floor_vault',
      name: 'Floor, Tumbling & Vault Slang',
    },
  ],

  training_equipment_setup: [
    {
      id: 'hall_equip_setup_care',
      name: 'Setup, Grips & Chalk Care',
      pattern: /\b(set up|tear down|put away|lay out|reconfigure|adjust|measuring tape|runway marker|wristband|chalk|grip|spray bottle|tension|sand the bar|honey|storage|trolley)\b/i,
    },
    {
      id: 'hall_equip_bars_rigs',
      name: 'Bars, Mushroom & Spotting Rigs',
      pattern: /\b(mushroom|bucket|parallettes|floor bar|strap|rig|belt|harness|roller|half-moon|beam|bench|box|buck|blocks)\b/i,
    },
    {
      id: 'hall_equip_mats_pits',
      name: 'Mats, Pits & Tumbling Aids',
    },
  ],

  dynamic_coaching_cues: [
    {
      id: 'hall_cues_spotting_learning',
      name: 'Spotting, Vision & Pedagogy',
      pattern: /\b(spot|eyes on|focal point|tracking|progression|rough form|functional|spotting assist)\b/i,
    },
    {
      id: 'hall_cues_timing_swing',
      name: 'Timing, Swing & Biomechanics',
      pattern: /\b(momentum|timing|swing|dead point|tap|angular|impulse|pendulum|vertical|corbet|snap-down|kip thrust|too early|let go|release|pull through)\b/i,
    },
    {
      id: 'hall_cues_body_takeoff',
      name: 'Take-Off, Shapes & Action Cues',
    },
  ],

  conditioning_drills: [
    {
      id: 'hall_cond_handstand_press',
      name: 'Handstands, Presses & Levers',
      pattern: /\b(handstand|press|lever|planche|mushroom circles|wall walk)\b/i,
    },
    {
      id: 'hall_cond_warmup_jumps',
      name: 'Warm-Up, Jumps & Flexibility',
      pattern: /\b(pony|frog|bunny|wheelbarrow|bear|crab|inchworm|log roll|split|pogo|broad jump|leg kicks|bridge|double-unders|rebound|leg lift|shoulder-flexion)\b/i,
    },
    {
      id: 'hall_cond_core_bars',
      name: 'Core, Hanging & Bar Drills',
    },
  ],

  hall_sentences: [
    {
      id: 'hall_sent_setup_gear',
      name: 'Equipment & Setup Requests',
      pattern: /\b(mat|box|benches|cart|wristband|chalk|bar spacing|runway|throw mat|locking pins|harness|honey|grips|pit)\b/i,
    },
    {
      id: 'hall_sent_conditioning_meet',
      name: 'Conditioning & Rotations',
      pattern: /\b(warm up|toes-to-bar|pogo|rope climb|rotation|squad|start value|athletic test|cold routine)\b/i,
    },
    {
      id: 'hall_sent_coaching_feedback',
      name: 'Coaching & Technique Feedback',
    },
  ],
};

export function getCategorySection(categoryId: string): CategorySectionMeta {
  const secId = CATEGORY_TO_SECTION[categoryId] ?? 'custom';
  return CATEGORY_SECTIONS.find((s) => s.id === secId) ?? CATEGORY_SECTIONS[CATEGORY_SECTIONS.length - 1];
}

export function getCategorySortOrder(categoryId: string): number {
  return CATEGORY_ORDER[categoryId] ?? 100;
}

interface CachedSubcategoryEntry {
  id: string;
  category: string;
  english: string;
  result: SubcategoryMeta | null;
}

const cardSubcategoryCache = new WeakMap<Card, CachedSubcategoryEntry>();

/**
 * Deterministically assigns any card to a subcategory inside its parent category.
 * Returns null only for custom categories that do not have curated subtopics.
 */
export function getCardSubcategory(card: Card): SubcategoryMeta | null {
  const cached = cardSubcategoryCache.get(card);
  if (
    cached &&
    cached.id === card.id &&
    cached.category === card.category &&
    cached.english === card.english
  ) {
    return cached.result;
  }

  const rules = SUBCATEGORY_RULES[card.category];
  if (!rules || rules.length === 0) {
    cardSubcategoryCache.set(card, {
      id: card.id,
      category: card.category,
      english: card.english,
      result: null,
    });
    return null;
  }

  let resolved: SubcategoryMeta | null = null;

  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (rule.ids && rule.ids.has(card.id)) {
      resolved = {
        id: rule.id,
        name: rule.name,
        categoryId: card.category,
        order: i,
      };
      break;
    }
  }

  if (!resolved) {
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (rule.pattern && rule.pattern.test(card.english)) {
        resolved = {
          id: rule.id,
          name: rule.name,
          categoryId: card.category,
          order: i,
        };
        break;
      }
    }
  }

  if (!resolved) {
    // Last rule is the guaranteed default bucket for that category
    const fallback = rules[rules.length - 1];
    resolved = {
      id: fallback.id,
      name: fallback.name,
      categoryId: card.category,
      order: rules.length - 1,
    };
  }

  cardSubcategoryCache.set(card, {
    id: card.id,
    category: card.category,
    english: card.english,
    result: resolved,
  });
  return resolved;
}

export function getSubcategoryName(subcategoryId: string): string | null {
  for (const rules of Object.values(SUBCATEGORY_RULES)) {
    const match = rules.find((r) => r.id === subcategoryId);
    if (match) return match.name;
  }
  return null;
}

export function getSubcategoriesForCategory(categoryId: string): SubcategoryMeta[] {
  const rules = SUBCATEGORY_RULES[categoryId];
  if (!rules) return [];
  return rules.map((r, idx) => ({
    id: r.id,
    name: r.name,
    categoryId,
    order: idx,
  }));
}
