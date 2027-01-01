/**
 * Starter programs. Line format:
 *   exercise | method | sets | reps, time or distance | rest seconds | extras
 * Extras: w=warm-up sets, rir=reps in reserve, inc=kg to add, tempo=, g=superset or circuit letter,
 * every=interval seconds, note=
 */
export interface ProgramSource {
  name: string
  discipline: string
  split: 'full_body' | 'upper_lower' | 'push_pull_legs' | 'body_part' | 'custom'
  experience: 'beginner' | 'intermediate' | 'advanced'
  days: number
  minutes: number
  equipment: string[]
  summary: string
  progression: string
  deloadEvery?: number
  sessions: { name: string; notes?: string; lines: string[] }[]
}

export const programs: ProgramSource[] = [
  {
    name: 'Full-body base',
    discipline: 'strength',
    split: 'full_body',
    experience: 'beginner',
    days: 3,
    minutes: 60,
    equipment: ['barbell', 'rack', 'bench', 'cable machine', 'dumbbells'],
    summary: 'Two alternating full-body sessions built on five basic lifts.',
    progression:
      'When every working set reaches the top of its rep range, add the listed increment next time. If you miss the bottom of the range twice in a row, take 10% off and build back up.',
    deloadEvery: 8,
    sessions: [
      {
        name: 'Full body A',
        lines: [
          'Back squat | straight | 3 | 5-8 | 180 | w=2 rir=2 inc=2.5',
          'Bench press | straight | 3 | 5-8 | 180 | w=2 rir=2 inc=2.5',
          'Barbell row | straight | 3 | 6-10 | 120 | w=1 rir=2 inc=2.5',
          'Plank | hold | 3 | 30s | 60 |',
        ],
      },
      {
        name: 'Full body B',
        lines: [
          'Romanian deadlift | straight | 3 | 6-10 | 180 | w=2 rir=2 inc=5',
          'Overhead press | straight | 3 | 5-8 | 150 | w=2 rir=2 inc=1.25',
          'Lat pulldown | straight | 3 | 8-12 | 120 | rir=2 inc=2.5',
          'Walking lunge | straight | 2 | 8-12 | 90 | rir=2 inc=2',
        ],
      },
    ],
  },
  {
    name: 'Dumbbell full body',
    discipline: 'strength',
    split: 'full_body',
    experience: 'beginner',
    days: 3,
    minutes: 45,
    equipment: ['dumbbells', 'bench'],
    summary: 'Three short home sessions with dumbbells and a bench.',
    progression:
      'Work up from the bottom to the top of the rep range. When all sets reach the top, move to the next dumbbell and start again at the bottom.',
    sessions: [
      {
        name: 'Home day A',
        lines: [
          'Bulgarian split squat | straight | 3 | 8-12 | 90 | rir=2 inc=2',
          'Dumbbell bench press | superset | 3 | 8-12 | 90 | g=A rir=2 inc=2',
          'Dumbbell row | superset | 3 | 8-12 | 90 | g=A rir=2 inc=2',
          'Lateral raise | straight | 2 | 12-20 | 60 | rir=1 inc=1',
        ],
      },
      {
        name: 'Home day B',
        lines: [
          'Dumbbell Romanian deadlift | straight | 3 | 8-12 | 120 | rir=2 inc=2',
          'Dumbbell shoulder press | superset | 3 | 8-12 | 90 | g=A rir=2 inc=2',
          'Dumbbell curl | superset | 3 | 10-15 | 90 | g=A rir=1 inc=1',
          'Side plank | hold | 2 | 30s | 45 |',
        ],
      },
    ],
  },
  {
    name: 'Five-day muscle builder',
    discipline: 'bodybuilding',
    split: 'custom',
    experience: 'beginner',
    days: 5,
    minutes: 60,
    equipment: ['bench', 'cable machine', 'dumbbells', 'machines'],
    summary: 'Every muscle about twice a week, mostly with machines and dumbbells. Train five days, or six: the days simply take turns.',
    progression:
      'When every set reaches the top of its reps, take the next weight up. If you miss the lowest number of reps twice in a row, go 10% lighter and build back up.',
    deloadEvery: 8,
    sessions: [
      {
        name: 'Upper body',
        lines: [
          'Machine chest press | straight | 3 | 8-12 | 120 | w=1 rir=2 inc=2.5',
          'Seated cable row | straight | 3 | 8-12 | 120 | w=1 rir=2 inc=2.5',
          'Dumbbell shoulder press | straight | 2 | 8-12 | 120 | rir=2 inc=2',
          'Lat pulldown | straight | 2 | 8-12 | 105 | rir=2 inc=2.5',
          'Lateral raise | straight | 2 | 12-20 | 75 | rir=2 inc=1',
        ],
      },
      {
        name: 'Lower body',
        lines: [
          'Leg press | straight | 3 | 8-12 | 150 | w=2 rir=2 inc=5',
          'Dumbbell Romanian deadlift | straight | 3 | 8-12 | 120 | w=1 rir=3 inc=2',
          'Leg extension | straight | 2 | 10-15 | 75 | rir=2 inc=2.5',
          'Seated calf raise | straight | 3 | 10-15 | 60 | rir=2 inc=2.5',
          'Plank | hold | 3 | 30s | 60 |',
        ],
      },
      {
        name: 'Chest, shoulders and triceps',
        lines: [
          'Dumbbell bench press | straight | 3 | 8-12 | 120 | w=1 rir=2 inc=2',
          'Incline dumbbell press | straight | 2 | 8-12 | 120 | rir=2 inc=2',
          'Cable fly | straight | 2 | 12-15 | 75 | rir=2 inc=2.5',
          'Lateral raise | straight | 3 | 12-20 | 75 | rir=2 inc=1',
          'Triceps pushdown | straight | 3 | 10-15 | 75 | rir=2 inc=2.5',
        ],
      },
      {
        name: 'Back and biceps',
        lines: [
          'Lat pulldown | straight | 3 | 8-12 | 120 | w=1 rir=2 inc=2.5',
          'Dumbbell row | straight | 3 | 8-12 | 105 | rir=2 inc=2',
          'Face pull | straight | 3 | 12-20 | 75 | rir=2 inc=2.5',
          'Dumbbell curl | straight | 3 | 8-12 | 75 | rir=2 inc=1',
          'Hammer curl | straight | 2 | 10-15 | 75 | rir=2 inc=1',
        ],
      },
      {
        name: 'Legs and belly',
        lines: [
          'Hack squat | straight | 3 | 8-12 | 120 | w=1 rir=2 inc=5',
          'Lying leg curl | straight | 3 | 8-12 | 90 | rir=2 inc=2.5',
          'Glute bridge | straight | 3 | 12-20 | 90 | rir=2',
          'Standing calf raise | straight | 3 | 10-15 | 60 | rir=2 inc=2.5',
          'Cable crunch | straight | 3 | 10-15 | 60 | rir=2 inc=2.5',
        ],
      },
    ],
  },
  {
    name: 'Power and muscle',
    discipline: 'powerlifting',
    split: 'body_part',
    experience: 'intermediate',
    days: 6,
    minutes: 75,
    equipment: ['barbell', 'rack', 'bench', 'cable machine', 'dumbbells', 'machines', 'pull-up bar'],
    summary:
      'Squat, bench and deadlift heavy, then basic bodybuilding for every muscle. Five days a week works as well: the days simply take turns.',
    progression:
      'Heavy lifts: when the first set reaches the top of its reps, add the listed weight next time. The sets after it use about 90%. Other lifts: when every set reaches the top, take the next weight up. If you miss the lowest number of reps twice in a row, go 10% lighter and build back up.',
    deloadEvery: 6,
    sessions: [
      {
        name: 'Squat and legs',
        lines: [
          'Back squat | top_backoff | 4 | 3-5 | 240 | w=3 rir=1 inc=2.5',
          'Leg press | straight | 3 | 8-12 | 150 | w=1 rir=2 inc=5',
          'Leg extension | straight | 3 | 10-15 | 75 | rir=1 inc=2.5',
          'Seated calf raise | straight | 3 | 10-15 | 60 | rir=1 inc=2.5',
          'Cable crunch | straight | 3 | 10-15 | 60 | rir=1 inc=2.5',
        ],
      },
      {
        name: 'Bench and chest',
        lines: [
          'Bench press | top_backoff | 5 | 3-5 | 210 | w=3 rir=1 inc=2.5',
          'Incline dumbbell press | straight | 3 | 8-12 | 120 | w=1 rir=2 inc=2',
          'Cable fly | straight | 3 | 12-15 | 75 | rir=1 inc=2.5',
          'Lateral raise | superset | 3 | 12-20 | 75 | g=A rir=1 inc=2',
          'Triceps pushdown | superset | 3 | 10-15 | 75 | g=A rir=1 inc=2.5',
        ],
      },
      {
        name: 'Back and biceps',
        lines: [
          'Barbell row | straight | 4 | 6-8 | 150 | w=2 rir=2 inc=2.5',
          'Lat pulldown | straight | 3 | 8-12 | 105 | rir=1 inc=2.5',
          'Seated cable row | straight | 3 | 10-12 | 105 | rir=1 inc=2.5',
          'Face pull | superset | 3 | 12-20 | 75 | g=A rir=1 inc=2.5',
          'Barbell curl | superset | 3 | 8-12 | 75 | g=A rir=1 inc=2.5',
        ],
      },
      {
        name: 'Deadlift and back of legs',
        lines: [
          'Conventional deadlift | top_backoff | 3 | 2-4 | 270 | w=3 rir=1 inc=5',
          'Romanian deadlift | straight | 3 | 8-10 | 150 | rir=2 inc=5',
          'Lying leg curl | straight | 3 | 8-12 | 90 | rir=1 inc=2.5',
          'Standing calf raise | straight | 3 | 8-12 | 60 | rir=1 inc=2.5',
          'Hanging leg raise | straight | 3 | 8-15 | 60 | rir=1',
        ],
      },
      {
        name: 'Shoulders and light bench',
        lines: [
          'Overhead press | straight | 4 | 5-8 | 150 | w=2 rir=2 inc=2.5',
          'Paused bench press | straight | 3 | 5-6 | 150 | w=2 rir=3 inc=2.5',
          'Lateral raise | superset | 4 | 12-20 | 75 | g=A rir=1 inc=2',
          'Rear delt fly | superset | 4 | 12-20 | 75 | g=A rir=1 inc=2',
          'Overhead triceps extension | straight | 3 | 10-15 | 75 | rir=1 inc=2',
        ],
      },
      {
        name: 'Light squat and arms',
        lines: [
          'Paused squat | straight | 3 | 4-6 | 180 | w=2 rir=3 inc=2.5',
          'Bulgarian split squat | straight | 2 | 8-12 | 120 | rir=2 inc=2',
          'Pull-up | straight | 3 | 5-10 | 120 | rir=1 inc=2.5',
          'Dumbbell curl | superset | 3 | 8-12 | 75 | g=A rir=1 inc=2',
          'Lying triceps extension | superset | 3 | 8-12 | 75 | g=A rir=1 inc=2.5',
        ],
      },
    ],
  },
  {
    name: 'Upper/lower powerbuilding',
    discipline: 'strength',
    split: 'upper_lower',
    experience: 'intermediate',
    days: 4,
    minutes: 75,
    equipment: ['barbell', 'rack', 'bench', 'cable machine', 'dumbbells', 'machines', 'pull-up bar'],
    summary: 'A heavy top set with back-off sets on the main lifts, then accessories for size.',
    progression:
      'Take the top set to the listed reps in reserve. When it hits the top of the range, add the increment next week. Back-off sets use about 90% of the top set.',
    deloadEvery: 6,
    sessions: [
      {
        name: 'Upper strength',
        lines: [
          'Bench press | top_backoff | 4 | 4-6 | 210 | w=3 rir=1 inc=2.5',
          'Barbell row | straight | 4 | 6-8 | 150 | w=1 rir=2 inc=2.5',
          'Overhead press | straight | 3 | 6-8 | 150 | w=1 rir=2 inc=1.25',
          'Lat pulldown | superset | 3 | 8-12 | 90 | g=A rir=1 inc=2.5',
          'Lateral raise | superset | 3 | 12-20 | 90 | g=A rir=1 inc=1',
        ],
      },
      {
        name: 'Lower strength',
        lines: [
          'Back squat | top_backoff | 4 | 4-6 | 240 | w=3 rir=1 inc=2.5',
          'Romanian deadlift | straight | 3 | 6-10 | 180 | w=1 rir=2 inc=5',
          'Leg press | straight | 3 | 10-15 | 120 | rir=2 inc=5',
          'Standing calf raise | straight | 4 | 8-12 | 75 | rir=1 inc=2.5',
        ],
      },
      {
        name: 'Upper size',
        lines: [
          'Incline dumbbell press | straight | 4 | 8-12 | 120 | w=1 rir=1 inc=2',
          'Pull-up | straight | 4 | 5-10 | 150 | rir=1 inc=2.5',
          'Cable fly | drop | 3 | 12-15 | 75 | rir=0 inc=1.25 note=On the last set cut the load by a third and continue.',
          'Barbell curl | superset | 3 | 8-12 | 75 | g=A rir=1 inc=1.25',
          'Triceps pushdown | superset | 3 | 10-15 | 75 | g=A rir=1 inc=2.5',
        ],
      },
      {
        name: 'Lower size',
        lines: [
          'Conventional deadlift | top_backoff | 3 | 3-5 | 240 | w=3 rir=2 inc=5',
          'Bulgarian split squat | straight | 3 | 8-12 | 120 | rir=1 inc=2',
          'Lying leg curl | straight | 4 | 8-12 | 90 | rir=1 inc=2.5',
          'Hanging leg raise | straight | 3 | 8-15 | 60 | rir=1',
        ],
      },
    ],
  },
  {
    name: 'Push, pull, legs',
    discipline: 'bodybuilding',
    split: 'push_pull_legs',
    experience: 'intermediate',
    days: 6,
    minutes: 70,
    equipment: ['barbell', 'rack', 'bench', 'cable machine', 'dumbbells', 'machines'],
    summary: 'Three sessions run twice a week, with moderate loads and controlled tempo.',
    progression:
      'Add reps first. When every set reaches the top of the range at the listed reps in reserve, add the increment and return to the bottom.',
    deloadEvery: 6,
    sessions: [
      {
        name: 'Push',
        lines: [
          'Incline bench press | pyramid | 4 | 6-12 | 150 | w=2 rir=1 inc=2.5 note=Add load and drop reps each set.',
          'Machine chest press | straight | 3 | 8-12 | 120 | rir=1 inc=2.5',
          'Lateral raise | straight | 4 | 12-20 | 60 | rir=0 inc=1 tempo=2-0-1-1',
          'Triceps pushdown | drop | 3 | 10-15 | 75 | rir=0 inc=2.5',
        ],
      },
      {
        name: 'Pull',
        lines: [
          'Lat pulldown | straight | 4 | 8-12 | 120 | w=1 rir=1 inc=2.5 tempo=3-0-1-1',
          'Chest-supported row | straight | 4 | 8-12 | 120 | rir=1 inc=2.5',
          'Face pull | straight | 3 | 12-20 | 60 | rir=1 inc=1.25',
          'Dumbbell curl | superset | 3 | 8-12 | 75 | g=A rir=1 inc=1',
          'Hammer curl | superset | 3 | 10-15 | 75 | g=A rir=1 inc=1',
        ],
      },
      {
        name: 'Legs',
        lines: [
          'Hack squat | straight | 4 | 8-12 | 150 | w=2 rir=1 inc=5',
          'Lying leg curl | straight | 4 | 8-12 | 90 | w=1 rir=1 inc=2.5',
          'Leg extension | straight | 3 | 12-15 | 75 | rir=0 inc=2.5',
          'Hip thrust | straight | 3 | 8-12 | 120 | w=1 rir=1 inc=5',
          'Seated calf raise | straight | 4 | 10-15 | 60 | rir=0 inc=2.5',
        ],
      },
    ],
  },
  {
    name: 'Body-part split',
    discipline: 'bodybuilding',
    split: 'body_part',
    experience: 'advanced',
    days: 5,
    minutes: 70,
    equipment: ['barbell', 'rack', 'bench', 'cable machine', 'dumbbells', 'machines', 'pull-up bar', 'dip bars'],
    summary: 'One main area per session with more sets for each.',
    progression: 'Add a rep to at least one set each week. Raise the load when all sets reach the top of the range.',
    deloadEvery: 5,
    sessions: [
      {
        name: 'Chest',
        lines: [
          'Bench press | pyramid | 4 | 6-12 | 150 | w=2 rir=1 inc=2.5',
          'Incline dumbbell press | straight | 4 | 8-12 | 120 | rir=1 inc=2',
          'Dip | straight | 3 | 8-12 | 120 | rir=1 inc=2.5',
          'Cable fly | drop | 3 | 12-15 | 60 | rir=0 inc=1.25',
        ],
      },
      {
        name: 'Back',
        lines: [
          'Pull-up | straight | 4 | 6-10 | 150 | w=1 rir=1 inc=2.5',
          'Barbell row | straight | 4 | 6-10 | 150 | w=1 rir=1 inc=2.5',
          'Seated cable row | straight | 3 | 10-12 | 90 | rir=1 inc=2.5',
          'Straight-arm pulldown | straight | 3 | 12-15 | 60 | rir=0 inc=1.25',
        ],
      },
      {
        name: 'Shoulders',
        lines: [
          'Dumbbell shoulder press | straight | 4 | 6-10 | 120 | w=2 rir=1 inc=2',
          'Lateral raise | drop | 4 | 12-20 | 60 | rir=0 inc=1',
          'Rear delt fly | straight | 4 | 12-20 | 60 | rir=0 inc=1',
          'Shrug | straight | 3 | 8-12 | 90 | rir=1 inc=5',
        ],
      },
      {
        name: 'Legs',
        lines: [
          'Back squat | straight | 4 | 6-10 | 180 | w=3 rir=1 inc=2.5',
          'Leg press | straight | 3 | 10-15 | 120 | rir=1 inc=5',
          'Romanian deadlift | straight | 3 | 8-10 | 150 | w=1 rir=1 inc=5',
          'Seated leg curl | straight | 3 | 10-15 | 75 | rir=0 inc=2.5',
          'Standing calf raise | straight | 4 | 8-12 | 60 | rir=0 inc=2.5',
        ],
      },
      {
        name: 'Arms',
        lines: [
          'Barbell curl | superset | 4 | 8-12 | 90 | g=A w=1 rir=1 inc=1.25',
          'Lying triceps extension | superset | 4 | 8-12 | 90 | g=A rir=1 inc=1.25',
          'Hammer curl | superset | 3 | 10-15 | 75 | g=B rir=0 inc=1',
          'Overhead triceps extension | superset | 3 | 10-15 | 75 | g=B rir=0 inc=1',
        ],
      },
    ],
  },
  {
    name: 'Strongman event base',
    discipline: 'strongman',
    split: 'custom',
    experience: 'intermediate',
    days: 3,
    minutes: 80,
    equipment: ['barbell', 'rack', 'log', 'farmer handles', 'yoke', 'sandbag', 'atlas stone', 'sled'],
    summary: 'Overhead and pulling strength in the week, moving events on the third day.',
    progression:
      'On carries, keep the load until you finish the distance inside the target time with no drops, then add 2.5 to 5 kg per hand or 10 kg total. On presses and loads, add weight when every rep is clean.',
    deloadEvery: 4,
    sessions: [
      {
        name: 'Overhead day',
        lines: [
          'Log press | top_backoff | 4 | 3-5 | 180 | w=3 rir=2 inc=2.5',
          'Front squat | straight | 4 | 4-6 | 180 | w=2 rir=2 inc=2.5',
          'Close-grip bench press | straight | 3 | 6-8 | 150 | w=1 rir=2 inc=2.5',
          'Sandbag carry | straight | 3 | 20m | 150 |',
        ],
      },
      {
        name: 'Pull day',
        lines: [
          'Conventional deadlift | top_backoff | 4 | 3-5 | 240 | w=3 rir=2 inc=5',
          'Barbell row | straight | 4 | 6-8 | 120 | w=1 rir=2 inc=2.5',
          'Atlas stone load | straight | 5 | 1-2 | 120 | w=2 note=Record the platform height.',
          'Sled drag | straight | 4 | 30m | 90 |',
        ],
      },
      {
        name: 'Event day',
        notes: 'Time every run from the start signal to the finish line. Record drops.',
        lines: [
          "Farmer's walk | straight | 4 | 20m | 180 | w=1 note=The load is per hand.",
          'Yoke walk | straight | 4 | 20m | 240 | w=1 note=The load is the total.',
          'Medley | straight | 2 | 40m | 300 | note=Enter a split for each implement.',
        ],
      },
    ],
  },
  {
    name: 'Powerlifting base',
    discipline: 'powerlifting',
    split: 'upper_lower',
    experience: 'intermediate',
    days: 4,
    minutes: 80,
    equipment: ['barbell', 'rack', 'bench', 'cable machine'],
    summary: 'Squat, bench press and deadlift practice with variations and a mock-meet session.',
    progression:
      'Add the increment to the main lift each week while you keep the listed reps in reserve. After the deload, restart about 5% above the previous first week.',
    deloadEvery: 4,
    sessions: [
      {
        name: 'Squat day',
        lines: [
          'Back squat | top_backoff | 5 | 3-5 | 240 | w=3 rir=2 inc=2.5',
          'Paused squat | straight | 3 | 3-4 | 180 | rir=3 inc=2.5',
          'Romanian deadlift | straight | 3 | 6-8 | 150 | w=1 rir=2 inc=5',
        ],
      },
      {
        name: 'Bench day',
        lines: [
          'Bench press | top_backoff | 5 | 3-5 | 210 | w=3 rir=2 inc=2.5',
          'Close-grip bench press | straight | 3 | 6-8 | 150 | rir=2 inc=2.5',
          'Barbell row | straight | 4 | 8-10 | 120 | w=1 rir=2 inc=2.5',
        ],
      },
      {
        name: 'Deadlift day',
        lines: [
          'Conventional deadlift | top_backoff | 4 | 2-4 | 240 | w=3 rir=2 inc=5',
          'Front squat | straight | 3 | 5-6 | 180 | w=1 rir=2 inc=2.5',
          'Lat pulldown | straight | 4 | 8-12 | 90 | rir=2 inc=2.5',
        ],
      },
      {
        name: 'Mock meet or paused bench',
        notes:
          'Run the three lifts as attempts once per block. Only successful attempts from one session count toward a total. In other weeks remove the squat and deadlift and use the paused bench press.',
        lines: [
          'Back squat | attempts | 3 | 1 | 300 | w=4',
          'Bench press | attempts | 3 | 1 | 300 | w=3',
          'Conventional deadlift | attempts | 3 | 1 | 300 | w=3',
          'Paused bench press | straight | 4 | 3-4 | 180 | w=1 rir=2 inc=2.5',
        ],
      },
    ],
  },
  {
    name: 'Olympic lifting base',
    discipline: 'weightlifting',
    split: 'custom',
    experience: 'intermediate',
    days: 3,
    minutes: 75,
    equipment: ['barbell', 'platform', 'rack'],
    summary: 'Snatch and clean and jerk practice first, then pulls and squats.',
    progression:
      'Add 1 to 2.5 kg when you make every planned lift at a load. After two misses at the same load, go back 5% and finish with clean lifts.',
    deloadEvery: 4,
    sessions: [
      {
        name: 'Snatch focus',
        lines: [
          'Snatch | attempts | 6 | 1-2 | 150 | w=3 inc=1',
          'Snatch pull | straight | 4 | 3 | 150 | inc=2.5',
          'Back squat | straight | 4 | 3-5 | 180 | w=2 rir=2 inc=2.5',
        ],
      },
      {
        name: 'Clean and jerk focus',
        lines: [
          'Clean and jerk | attempts | 6 | 1 | 180 | w=3 inc=1',
          'Clean pull | straight | 4 | 3 | 150 | inc=2.5',
          'Push press | straight | 4 | 3-5 | 150 | w=1 rir=2 inc=1.25',
        ],
      },
      {
        name: 'Complexes and strength',
        lines: [
          'Clean complex | attempts | 5 | 1 | 180 | w=2 note=One clean, one front squat, one jerk.',
          'Overhead squat | straight | 3 | 3 | 150 | w=1 inc=1.25',
          'Front squat | straight | 4 | 3-5 | 180 | w=1 rir=2 inc=2.5',
        ],
      },
    ],
  },
  {
    name: 'Calisthenics skills and strength',
    discipline: 'calisthenics',
    split: 'full_body',
    experience: 'intermediate',
    days: 3,
    minutes: 60,
    equipment: ['pull-up bar', 'dip bars'],
    summary: 'A skill hold while fresh, then pulling, pushing and legs.',
    progression:
      'Holds: add 2 to 5 seconds per set, then move to a harder position once you reach three sets of 20 seconds. Reps: at the top of the range, add 1.25 to 2.5 kg or use a harder variation.',
    deloadEvery: 6,
    sessions: [
      {
        name: 'Pull focus',
        lines: [
          'Front lever | hold | 4 | 10s | 120 | note=Write the progression in the set note: tuck, advanced tuck, one leg or full.',
          'Pull-up | straight | 4 | 5-8 | 150 | w=1 rir=2 inc=1.25',
          'Pistol squat | straight | 3 | 5-8 | 120 | rir=2',
          'Hanging leg raise | straight | 3 | 8-12 | 75 | rir=2',
        ],
      },
      {
        name: 'Push focus',
        lines: [
          'Handstand | hold | 4 | 20s | 90 |',
          'Dip | straight | 4 | 6-10 | 150 | w=1 rir=2 inc=1.25',
          'Pike push-up | straight | 3 | 6-10 | 120 | rir=2',
          'Nordic curl | straight | 3 | 4-6 | 120 | rir=1',
        ],
      },
      {
        name: 'Mixed volume',
        lines: [
          'Chin-up | superset | 4 | 6-10 | 120 | g=A rir=2',
          'Push-up | superset | 4 | 12-20 | 120 | g=A rir=2',
          'L-sit | hold | 4 | 15s | 60 |',
          'Bodyweight squat | amrap | 1 | 300s | 0 | note=As many good reps as possible in five minutes.',
        ],
      },
    ],
  },
  {
    name: 'Kettlebell circuits',
    discipline: 'functional',
    split: 'full_body',
    experience: 'beginner',
    days: 3,
    minutes: 40,
    equipment: ['kettlebell'],
    summary: 'Short sessions with one or two kettlebells, on the minute or as circuits.',
    progression:
      'Add one round or one minute per week for three weeks. When you finish all rounds with steady form, move to the next bell and start again.',
    sessions: [
      {
        name: 'Swings and get-ups',
        lines: [
          'Kettlebell swing | emom | 10 | 10-15 | 0 | every=60 note=Start a set at the top of every minute.',
          'Turkish get-up | straight | 5 | 1 | 60 |',
          'Plank | hold | 3 | 40s | 45 |',
        ],
      },
      {
        name: 'Three-move circuit',
        lines: [
          'Goblet squat | circuit | 4 | 8-12 | 90 | g=A',
          'Kettlebell clean and press | circuit | 4 | 6-8 | 90 | g=A',
          'Kettlebell swing | circuit | 4 | 15-20 | 90 | g=A',
        ],
      },
      {
        name: 'Rounds for time',
        lines: [
          'Circuit rounds | amrap | 1 | 900s | 0 | note=5 goblet squats, 10 swings, 5 push-ups. Log the rounds completed.',
          'Dead bug | straight | 3 | 8-10 | 45 |',
        ],
      },
    ],
  },
  {
    name: 'Aerobic base',
    discipline: 'endurance',
    split: 'custom',
    experience: 'beginner',
    days: 3,
    minutes: 45,
    equipment: [],
    summary: 'One easy run, one interval session and one longer run each week.',
    progression:
      'Keep easy runs at a pace where you can talk. Add about 10% to the weekly distance for three weeks, then cut back for one.',
    deloadEvery: 4,
    sessions: [
      { name: 'Easy run', lines: ['Run | straight | 1 | 5km | 0 | note=Easy, conversational pace.'] },
      {
        name: 'Intervals',
        lines: [
          'Walk | straight | 1 | 1km | 0 | note=Warm up.',
          'Run intervals | interval | 6 | 400m | 90 | note=Same pace on every repeat.',
        ],
      },
      { name: 'Longer run', lines: ['Run | straight | 1 | 8km | 0 | note=Slower than the easy run.'] },
    ],
  },
  {
    name: 'Daily mobility',
    discipline: 'mobility',
    split: 'custom',
    experience: 'beginner',
    days: 5,
    minutes: 15,
    equipment: [],
    summary: 'Two short routines for ankles, hips, spine and shoulders.',
    progression:
      'First add range you can control, then add 5 seconds per hold. Stay at a stretch you can breathe through. Stop if you feel sharp pain.',
    sessions: [
      {
        name: 'Ankles and hips',
        lines: [
          'Ankle rocks | straight | 2 | 10-15 | 15 |',
          'Hip 90/90 rotation | straight | 2 | 8-10 | 15 |',
          'Half-kneeling hip flexor stretch | hold | 2 | 40s | 15 |',
          'Hamstring stretch | hold | 2 | 40s | 15 |',
        ],
      },
      {
        name: 'Spine and shoulders',
        lines: [
          'Cat-cow | straight | 2 | 8-10 | 15 |',
          'Thoracic rotation | straight | 2 | 8-10 | 15 |',
          'Doorway pec stretch | hold | 2 | 40s | 15 |',
          'Adductor rock-back | straight | 2 | 10-12 | 15 |',
        ],
      },
    ],
  },
]
