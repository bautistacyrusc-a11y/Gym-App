
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "exercise_muscles": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"exercise_id": string,"group_id": string | null,"id": string,"last_mutation": string | null,"muscle_id": string | null,"role": string,"updated_at": string,"user_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id": string,"group_id"?: string | null,"id"?: string,"last_mutation"?: string | null,"muscle_id"?: string | null,"role": string,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id"?: string,"group_id"?: string | null,"id"?: string,"last_mutation"?: string | null,"muscle_id"?: string | null,"role"?: string,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "exercise_muscles_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exercise_muscles_exercise_id_user_id_fkey"
      columns: ["exercise_id","user_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "exercise_muscles_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "muscle_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exercise_muscles_muscle_id_fkey"
      columns: ["muscle_id"]
isOneToOne: false
      referencedRelation: "muscles"
      referencedColumns: ["id"]
    }
                  ]
                },"exercises": {
                  Row: {
                    "aliases": (string)[],"competition_lift": string | null,"created_at": string,"deleted_at": string | null,"discipline": string,"equipment": (string)[],"id": string,"implement": string,"instructions": string,"last_mutation": string | null,"load_basis": string,"movement": string,"name": string,"per_side": boolean,"tracking": string,"updated_at": string,"user_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aliases"?: (string)[],"competition_lift"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"discipline": string,"equipment"?: (string)[],"id"?: string,"implement"?: string,"instructions"?: string,"last_mutation"?: string | null,"load_basis"?: string,"movement": string,"name": string,"per_side"?: boolean,"tracking": string,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "aliases"?: (string)[],"competition_lift"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"discipline"?: string,"equipment"?: (string)[],"id"?: string,"implement"?: string,"instructions"?: string,"last_mutation"?: string | null,"load_basis"?: string,"movement"?: string,"name"?: string,"per_side"?: boolean,"tracking"?: string,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"goals": {
                  Row: {
                    "archived": boolean,"baseline": number | null,"created_at": string,"deleted_at": string | null,"direction": string,"distance_m": number | null,"due_on": string | null,"exercise_id": string | null,"group_id": string | null,"id": string,"kind": string,"last_mutation": string | null,"load_basis": string | null,"load_kg": number | null,"measurement_kind": string | null,"metric": string,"min_reps": number | null,"muscle_id": string | null,"source": string,"starts_on": string,"target": number,"title": string,"tolerance": number | null,"unit": string,"updated_at": string,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "archived"?: boolean,"baseline"?: number | null,"created_at"?: string,"deleted_at"?: string | null,"direction": string,"distance_m"?: number | null,"due_on"?: string | null,"exercise_id"?: string | null,"group_id"?: string | null,"id": string,"kind": string,"last_mutation"?: string | null,"load_basis"?: string | null,"load_kg"?: number | null,"measurement_kind"?: string | null,"metric": string,"min_reps"?: number | null,"muscle_id"?: string | null,"source": string,"starts_on": string,"target": number,"title": string,"tolerance"?: number | null,"unit": string,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Update: {
                    "archived"?: boolean,"baseline"?: number | null,"created_at"?: string,"deleted_at"?: string | null,"direction"?: string,"distance_m"?: number | null,"due_on"?: string | null,"exercise_id"?: string | null,"group_id"?: string | null,"id"?: string,"kind"?: string,"last_mutation"?: string | null,"load_basis"?: string | null,"load_kg"?: number | null,"measurement_kind"?: string | null,"metric"?: string,"min_reps"?: number | null,"muscle_id"?: string | null,"source"?: string,"starts_on"?: string,"target"?: number,"title"?: string,"tolerance"?: number | null,"unit"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "goals_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "goals_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "muscle_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "goals_muscle_id_fkey"
      columns: ["muscle_id"]
isOneToOne: false
      referencedRelation: "muscles"
      referencedColumns: ["id"]
    }
                  ]
                },"measurements": {
                  Row: {
                    "canonical_unit": string,"created_at": string,"deleted_at": string | null,"id": string,"input_unit": string,"input_value": number,"kind": string,"last_mutation": string | null,"local_date": string,"measured_at": string,"note": string,"updated_at": string,"user_id": string,"value": number,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "canonical_unit": string,"created_at"?: string,"deleted_at"?: string | null,"id": string,"input_unit": string,"input_value": number,"kind": string,"last_mutation"?: string | null,"local_date": string,"measured_at": string,"note"?: string,"updated_at"?: string,"user_id"?: string,"value": number,"version"?: number
                  }
                  Update: {
                    "canonical_unit"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"input_unit"?: string,"input_value"?: number,"kind"?: string,"last_mutation"?: string | null,"local_date"?: string,"measured_at"?: string,"note"?: string,"updated_at"?: string,"user_id"?: string,"value"?: number,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"muscle_groups": {
                  Row: {
                    "anatomical_name": string,"common_name": string,"function": string,"id": string,"region": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anatomical_name": string,"common_name": string,"function": string,"id": string,"region": string
                  }
                  Update: {
                    "anatomical_name"?: string,"common_name"?: string,"function"?: string,"id"?: string,"region"?: string
                  }
                  Relationships: [
                    
                  ]
                },"muscles": {
                  Row: {
                    "anatomical_name": string,"common_name": string,"function": string,"group_id": string | null,"id": string,"layer": number,"region": string,"sides": (string)[],"tissue": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anatomical_name": string,"common_name": string,"function": string,"group_id"?: string | null,"id": string,"layer": number,"region": string,"sides": (string)[],"tissue"?: string
                  }
                  Update: {
                    "anatomical_name"?: string,"common_name"?: string,"function"?: string,"group_id"?: string | null,"id"?: string,"layer"?: number,"region"?: string,"sides"?: (string)[],"tissue"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "muscles_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "muscle_groups"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"days_per_week": number,"deleted_at": string | null,"disciplines": (string)[],"display_name": string,"equipment": (string)[],"experience": string,"id": string,"last_mutation": string | null,"onboarded_at": string | null,"session_minutes": number,"updated_at": string,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"days_per_week"?: number,"deleted_at"?: string | null,"disciplines"?: (string)[],"display_name"?: string,"equipment"?: (string)[],"experience"?: string,"id": string,"last_mutation"?: string | null,"onboarded_at"?: string | null,"session_minutes"?: number,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"days_per_week"?: number,"deleted_at"?: string | null,"disciplines"?: (string)[],"display_name"?: string,"equipment"?: (string)[],"experience"?: string,"id"?: string,"last_mutation"?: string | null,"onboarded_at"?: string | null,"session_minutes"?: number,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"programs": {
                  Row: {
                    "active": boolean,"created_at": string,"days_per_week": number,"deleted_at": string | null,"deload_every_weeks": number | null,"discipline": string,"equipment": (string)[],"experience": string,"id": string,"last_mutation": string | null,"name": string,"progression": string,"scheduled_through": string | null,"session_minutes": number,"source_program_id": string | null,"split": string,"summary": string,"updated_at": string,"user_id": string | null,"version": number,"weekdays": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"days_per_week"?: number,"deleted_at"?: string | null,"deload_every_weeks"?: number | null,"discipline": string,"equipment"?: (string)[],"experience"?: string,"id"?: string,"last_mutation"?: string | null,"name": string,"progression"?: string,"scheduled_through"?: string | null,"session_minutes"?: number,"source_program_id"?: string | null,"split"?: string,"summary"?: string,"updated_at"?: string,"user_id"?: string | null,"version"?: number,"weekdays"?: (number)[]
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"days_per_week"?: number,"deleted_at"?: string | null,"deload_every_weeks"?: number | null,"discipline"?: string,"equipment"?: (string)[],"experience"?: string,"id"?: string,"last_mutation"?: string | null,"name"?: string,"progression"?: string,"scheduled_through"?: string | null,"session_minutes"?: number,"source_program_id"?: string | null,"split"?: string,"summary"?: string,"updated_at"?: string,"user_id"?: string | null,"version"?: number,"weekdays"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "programs_source_program_id_fkey"
      columns: ["source_program_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id"]
    }
                  ]
                },"routine_exercises": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"distance_m": number | null,"duration_seconds": number | null,"exercise_id": string,"group_key": string | null,"id": string,"increment_kg": number | null,"interval_seconds": number | null,"last_mutation": string | null,"notes": string,"position": number,"reps_max": number | null,"reps_min": number | null,"rest_seconds": number | null,"routine_id": string,"set_method": string,"sets": number,"target_rir": number | null,"tempo": string,"updated_at": string,"user_id": string | null,"version": number,"warmup_sets": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"distance_m"?: number | null,"duration_seconds"?: number | null,"exercise_id": string,"group_key"?: string | null,"id"?: string,"increment_kg"?: number | null,"interval_seconds"?: number | null,"last_mutation"?: string | null,"notes"?: string,"position"?: number,"reps_max"?: number | null,"reps_min"?: number | null,"rest_seconds"?: number | null,"routine_id": string,"set_method"?: string,"sets"?: number,"target_rir"?: number | null,"tempo"?: string,"updated_at"?: string,"user_id"?: string | null,"version"?: number,"warmup_sets"?: number
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"distance_m"?: number | null,"duration_seconds"?: number | null,"exercise_id"?: string,"group_key"?: string | null,"id"?: string,"increment_kg"?: number | null,"interval_seconds"?: number | null,"last_mutation"?: string | null,"notes"?: string,"position"?: number,"reps_max"?: number | null,"reps_min"?: number | null,"rest_seconds"?: number | null,"routine_id"?: string,"set_method"?: string,"sets"?: number,"target_rir"?: number | null,"tempo"?: string,"updated_at"?: string,"user_id"?: string | null,"version"?: number,"warmup_sets"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "routine_exercises_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_exercises_routine_id_fkey"
      columns: ["routine_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_exercises_routine_id_user_id_fkey"
      columns: ["routine_id","user_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"routines": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"last_mutation": string | null,"name": string,"notes": string,"position": number,"program_id": string | null,"updated_at": string,"user_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"last_mutation"?: string | null,"name": string,"notes"?: string,"position"?: number,"program_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"last_mutation"?: string | null,"name"?: string,"notes"?: string,"position"?: number,"program_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "routines_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routines_program_id_user_id_fkey"
      columns: ["program_id","user_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"scheduled_sessions": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"id": string,"is_deload": boolean,"last_mutation": string | null,"notes": string,"original_on": string | null,"program_id": string | null,"routine_id": string | null,"scheduled_on": string,"status": string,"updated_at": string,"user_id": string,"version": number,"workout_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"id": string,"is_deload"?: boolean,"last_mutation"?: string | null,"notes"?: string,"original_on"?: string | null,"program_id"?: string | null,"routine_id"?: string | null,"scheduled_on": string,"status"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"workout_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"id"?: string,"is_deload"?: boolean,"last_mutation"?: string | null,"notes"?: string,"original_on"?: string | null,"program_id"?: string | null,"routine_id"?: string | null,"scheduled_on"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"workout_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "scheduled_sessions_program_id_user_id_fkey"
      columns: ["program_id","user_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "scheduled_sessions_routine_id_user_id_fkey"
      columns: ["routine_id","user_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "scheduled_sessions_workout_id_user_id_fkey"
      columns: ["workout_id","user_id"]
isOneToOne: false
      referencedRelation: "workouts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"sets": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"distance_m": number | null,"distance_unit": string,"distance_value": number | null,"done_at": string | null,"drops": number | null,"duration_ms": number | null,"height_cm": number | null,"id": string,"implement_count": number | null,"interval_rest_seconds": number | null,"kind": string,"last_mutation": string | null,"load_basis": string,"load_kg": number | null,"load_unit": string,"load_value": number | null,"note": string,"position": number,"reps": number | null,"rir": number | null,"rounds": number | null,"rpe": number | null,"sequence": string,"side": string | null,"splits_ms": NonNullable<Json>,"status": string,"success": boolean | null,"tempo": string,"updated_at": string,"user_id": string,"version": number,"work_seconds": number | null,"workout_exercise_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"distance_m"?: number | null,"distance_unit"?: string,"distance_value"?: number | null,"done_at"?: string | null,"drops"?: number | null,"duration_ms"?: number | null,"height_cm"?: number | null,"id": string,"implement_count"?: number | null,"interval_rest_seconds"?: number | null,"kind"?: string,"last_mutation"?: string | null,"load_basis"?: string,"load_kg"?: number | null,"load_unit"?: string,"load_value"?: number | null,"note"?: string,"position"?: number,"reps"?: number | null,"rir"?: number | null,"rounds"?: number | null,"rpe"?: number | null,"sequence"?: string,"side"?: string | null,"splits_ms"?: NonNullable<Json>,"status"?: string,"success"?: boolean | null,"tempo"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"work_seconds"?: number | null,"workout_exercise_id": string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"distance_m"?: number | null,"distance_unit"?: string,"distance_value"?: number | null,"done_at"?: string | null,"drops"?: number | null,"duration_ms"?: number | null,"height_cm"?: number | null,"id"?: string,"implement_count"?: number | null,"interval_rest_seconds"?: number | null,"kind"?: string,"last_mutation"?: string | null,"load_basis"?: string,"load_kg"?: number | null,"load_unit"?: string,"load_value"?: number | null,"note"?: string,"position"?: number,"reps"?: number | null,"rir"?: number | null,"rounds"?: number | null,"rpe"?: number | null,"sequence"?: string,"side"?: string | null,"splits_ms"?: NonNullable<Json>,"status"?: string,"success"?: boolean | null,"tempo"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"work_seconds"?: number | null,"workout_exercise_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sets_workout_exercise_id_user_id_fkey"
      columns: ["workout_exercise_id","user_id"]
isOneToOne: false
      referencedRelation: "workout_exercises"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"user_settings": {
                  Row: {
                    "atlas_detail": string,"created_at": string,"default_rest_seconds": number,"deleted_at": string | null,"distance_unit": string,"effort_scale": string,"id": string,"last_mutation": string | null,"load_unit": string,"reduce_motion": boolean,"reminder_time": string,"reminders_enabled": boolean,"text_scale": number,"theme": string,"timer_autostart": boolean,"timer_notify": boolean,"timer_sound": boolean,"timer_vibrate": boolean,"timezone": string,"updated_at": string,"user_id": string,"version": number,"week_start": number
                  }
                  ComputedFields: never
                  Insert: {
                    "atlas_detail"?: string,"created_at"?: string,"default_rest_seconds"?: number,"deleted_at"?: string | null,"distance_unit"?: string,"effort_scale"?: string,"id": string,"last_mutation"?: string | null,"load_unit"?: string,"reduce_motion"?: boolean,"reminder_time"?: string,"reminders_enabled"?: boolean,"text_scale"?: number,"theme"?: string,"timer_autostart"?: boolean,"timer_notify"?: boolean,"timer_sound"?: boolean,"timer_vibrate"?: boolean,"timezone"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"week_start"?: number
                  }
                  Update: {
                    "atlas_detail"?: string,"created_at"?: string,"default_rest_seconds"?: number,"deleted_at"?: string | null,"distance_unit"?: string,"effort_scale"?: string,"id"?: string,"last_mutation"?: string | null,"load_unit"?: string,"reduce_motion"?: boolean,"reminder_time"?: string,"reminders_enabled"?: boolean,"text_scale"?: number,"theme"?: string,"timer_autostart"?: boolean,"timer_notify"?: boolean,"timer_sound"?: boolean,"timer_vibrate"?: boolean,"timezone"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"week_start"?: number
                  }
                  Relationships: [
                    
                  ]
                },"workout_exercises": {
                  Row: {
                    "competition_lift": string | null,"created_at": string,"deleted_at": string | null,"discipline": string,"event_rules": string,"exercise_id": string | null,"exercise_name": string,"group_key": string | null,"id": string,"implement": string,"last_mutation": string | null,"load_basis": string,"muscles": NonNullable<Json>,"notes": string,"per_side": boolean,"position": number,"rest_seconds": number | null,"set_method": string,"target": NonNullable<Json>,"tracking": string,"updated_at": string,"user_id": string,"version": number,"workout_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_lift"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"discipline": string,"event_rules"?: string,"exercise_id"?: string | null,"exercise_name": string,"group_key"?: string | null,"id": string,"implement"?: string,"last_mutation"?: string | null,"load_basis": string,"muscles"?: NonNullable<Json>,"notes"?: string,"per_side"?: boolean,"position"?: number,"rest_seconds"?: number | null,"set_method"?: string,"target"?: NonNullable<Json>,"tracking": string,"updated_at"?: string,"user_id"?: string,"version"?: number,"workout_id": string
                  }
                  Update: {
                    "competition_lift"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"discipline"?: string,"event_rules"?: string,"exercise_id"?: string | null,"exercise_name"?: string,"group_key"?: string | null,"id"?: string,"implement"?: string,"last_mutation"?: string | null,"load_basis"?: string,"muscles"?: NonNullable<Json>,"notes"?: string,"per_side"?: boolean,"position"?: number,"rest_seconds"?: number | null,"set_method"?: string,"target"?: NonNullable<Json>,"tracking"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"workout_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workout_exercises_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workout_exercises_workout_id_user_id_fkey"
      columns: ["workout_id","user_id"]
isOneToOne: false
      referencedRelation: "workouts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"workouts": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"finished_at": string | null,"id": string,"last_mutation": string | null,"local_date": string,"name": string,"notes": string,"plan": NonNullable<Json>,"program_id": string | null,"routine_id": string | null,"started_at": string,"status": string,"timezone": string,"updated_at": string,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"finished_at"?: string | null,"id": string,"last_mutation"?: string | null,"local_date": string,"name": string,"notes"?: string,"plan"?: NonNullable<Json>,"program_id"?: string | null,"routine_id"?: string | null,"started_at": string,"status"?: string,"timezone"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"finished_at"?: string | null,"id"?: string,"last_mutation"?: string | null,"local_date"?: string,"name"?: string,"notes"?: string,"plan"?: NonNullable<Json>,"program_id"?: string | null,"routine_id"?: string | null,"started_at"?: string,"status"?: string,"timezone"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "workouts_program_id_user_id_fkey"
      columns: ["program_id","user_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "workouts_routine_id_user_id_fkey"
      columns: ["routine_id","user_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id","user_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "can_read_program":
{ Args: { "program": string }; Returns: boolean
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
