/** One interface per table in `migrations/`. A unit test compares the column lists. */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export interface Rows {
  muscle_groups: {
    id: string
    anatomical_name: string
    common_name: string
    region: string
    function: string
  }
  muscles: {
    id: string
    group_id: string | null
    anatomical_name: string
    common_name: string
    region: string
    layer: number
    function: string
    tissue: string
    sides: string[]
  }
  profiles: {
    id: string
    user_id: string
    display_name: string
    experience: string
    days_per_week: number
    session_minutes: number
    equipment: string[]
    disciplines: string[]
    onboarded_at: string | null
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
    main_goal: string | null
    height_cm: number | null
    sex: string | null
    birth_year: number | null
    food_goal: string | null
    activity: string | null
    kcal_target: number | null
    protein_target: number | null
    food_set_on: string | null
    max_squat_kg: number | null
    max_bench_kg: number | null
    max_deadlift_kg: number | null
  }
  user_settings: {
    id: string
    user_id: string
    load_unit: string
    distance_unit: string
    default_rest_seconds: number
    week_start: number
    timezone: string
    theme: string
    text_scale: number
    reduce_motion: boolean
    effort_scale: string
    timer_autostart: boolean
    timer_sound: boolean
    timer_vibrate: boolean
    timer_notify: boolean
    reminders_enabled: boolean
    reminder_time: string
    atlas_detail: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
    coach: string | null
    all_out: boolean
    haptics: boolean
    music_url: string | null
    community_notify: boolean
  }
  exercises: {
    id: string
    user_id: string | null
    name: string
    aliases: string[]
    discipline: string
    movement: string
    equipment: string[]
    tracking: string
    load_basis: string
    implement: string
    per_side: boolean
    competition_lift: string | null
    instructions: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  exercise_muscles: {
    id: string
    user_id: string | null
    exercise_id: string
    muscle_id: string | null
    group_id: string | null
    role: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  programs: {
    id: string
    user_id: string | null
    source_program_id: string | null
    name: string
    discipline: string
    split: string
    experience: string
    days_per_week: number
    session_minutes: number
    equipment: string[]
    summary: string
    progression: string
    deload_every_weeks: number | null
    active: boolean
    weekdays: number[]
    scheduled_through: string | null
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  routines: {
    id: string
    user_id: string | null
    program_id: string | null
    position: number
    name: string
    notes: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  routine_exercises: {
    id: string
    user_id: string | null
    routine_id: string
    exercise_id: string
    position: number
    set_method: string
    group_key: string | null
    sets: number
    warmup_sets: number
    reps_min: number | null
    reps_max: number | null
    duration_seconds: number | null
    distance_m: number | null
    interval_seconds: number | null
    rest_seconds: number | null
    target_rir: number | null
    tempo: string
    increment_kg: number | null
    notes: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
    load_kg: number | null
    load_set_at: string | null
  }
  workouts: {
    id: string
    user_id: string
    routine_id: string | null
    program_id: string | null
    name: string
    status: string
    local_date: string
    timezone: string
    started_at: string
    finished_at: string | null
    notes: string
    plan: NonNullable<Json>
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
    paused_at: string | null
    paused_ms: number | null
  }
  scheduled_sessions: {
    id: string
    user_id: string
    program_id: string | null
    routine_id: string | null
    workout_id: string | null
    scheduled_on: string
    original_on: string | null
    status: string
    is_deload: boolean
    notes: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  workout_exercises: {
    id: string
    user_id: string
    workout_id: string
    exercise_id: string | null
    position: number
    exercise_name: string
    discipline: string
    tracking: string
    load_basis: string
    implement: string
    per_side: boolean
    competition_lift: string | null
    muscles: NonNullable<Json>
    target: NonNullable<Json>
    set_method: string
    group_key: string | null
    rest_seconds: number | null
    event_rules: string
    notes: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  sets: {
    id: string
    user_id: string
    workout_exercise_id: string
    position: number
    kind: string
    status: string
    done_at: string | null
    load_value: number | null
    load_unit: string
    load_kg: number | null
    load_basis: string
    reps: number | null
    duration_ms: number | null
    distance_value: number | null
    distance_unit: string
    distance_m: number | null
    height_cm: number | null
    side: string | null
    implement_count: number | null
    rounds: number | null
    work_seconds: number | null
    interval_rest_seconds: number | null
    splits_ms: NonNullable<Json>
    drops: number | null
    success: boolean | null
    sequence: string
    rpe: number | null
    rir: number | null
    tempo: string
    note: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  measurements: {
    id: string
    user_id: string
    kind: string
    value: number
    canonical_unit: string
    input_value: number
    input_unit: string
    measured_at: string
    local_date: string
    note: string
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  goals: {
    id: string
    user_id: string
    kind: string
    metric: string
    title: string
    exercise_id: string | null
    muscle_id: string | null
    group_id: string | null
    measurement_kind: string | null
    min_reps: number | null
    load_kg: number | null
    load_basis: string | null
    distance_m: number | null
    baseline: number | null
    target: number
    tolerance: number | null
    unit: string
    direction: string
    source: string
    starts_on: string
    due_on: string | null
    archived: boolean
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  foods: {
    id: string
    user_id: string
    name: string
    portion: string
    kcal: number
    protein_g: number
    carbs_g: number
    fat_g: number
    shared: boolean
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  food_entries: {
    id: string
    user_id: string
    local_date: string
    meal: string
    food_key: string
    name: string
    picture: string
    amount: number
    portion: string
    grams: number | null
    kcal: number
    protein_g: number
    carbs_g: number
    fat_g: number
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
  saved_meals: {
    id: string
    user_id: string
    name: string
    items: NonNullable<Json>
    version: number
    last_mutation: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
}
