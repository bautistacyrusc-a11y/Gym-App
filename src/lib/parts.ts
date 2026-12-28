/** The body in twelve parts, in the words people use at the gym. The first group gives the picture. */
export const PARTS = [
  { id: 'chest', name: 'Chest', groups: ['pectoralis-major', 'pectoralis-minor'] },
  { id: 'back', name: 'Back', groups: ['latissimus-dorsi', 'trapezius', 'rhomboids'] },
  { id: 'shoulders', name: 'Shoulders', groups: ['deltoid', 'rotator-cuff'] },
  { id: 'biceps', name: 'Biceps', groups: ['biceps-brachii', 'brachialis'] },
  { id: 'triceps', name: 'Triceps', groups: ['triceps-brachii'] },
  { id: 'forearms', name: 'Forearms', groups: ['forearm-flexors', 'forearm-extensors', 'brachioradialis'] },
  { id: 'abs', name: 'Abs', groups: ['rectus-abdominis', 'obliques', 'transversus-abdominis'] },
  { id: 'lower-back', name: 'Lower back', groups: ['erector-spinae', 'quadratus-lumborum', 'deep-spinal'] },
  { id: 'glutes', name: 'Glutes', groups: ['gluteals', 'hip-rotators'] },
  { id: 'front-thighs', name: 'Front thighs', groups: ['quadriceps', 'iliopsoas'] },
  { id: 'back-thighs', name: 'Back thighs', groups: ['hamstrings', 'hip-adductors'] },
  { id: 'calves', name: 'Calves', groups: ['triceps-surae', 'tibialis-anterior', 'fibulares'] },
] as const
export type Part = (typeof PARTS)[number]

const byGroup = new Map<string, Part>(PARTS.flatMap((p) => p.groups.map((g) => [g, p] as const)))
export const partOf = (groupId: string | null | undefined) => byGroup.get(groupId ?? '')
