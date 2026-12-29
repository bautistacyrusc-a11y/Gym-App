/** Foods that people chose to share. Answers never say who added one. */
import { HttpError } from './env.ts'

const LIMIT = 30
/** This many different people have to report a food before it is hidden from everybody. */
const REPORTS = 3
/** Links and addresses do not belong in the name of a food. */
const CLEAN =
  "f.name not like '%http%' and f.name not like '%www.%' and f.name not like '%@%' and f.portion not like '%http%' and f.portion not like '%www.%' and f.portion not like '%@%'"
/** 4, 4 and 9 calories a gram. More than the calories allow means a typing mistake. The app checks the same. */
const ADDS_UP = 'f.protein_g * 4 + f.carbs_g * 4 + f.fat_g * 9 <= f.kcal * 1.3 + 25'
const VISIBLE = `f.shared = 1 and f.deleted_at is null and f.user_id <> ?1 and ${CLEAN} and ${ADDS_UP}
  and not exists (select 1 from food_reports r where r.food_id = f.id and r.user_id = ?1)
  and (select count(*) from food_reports r where r.food_id = f.id) < ${REPORTS}`

/** Every typed word has to be in the name. Without words it answers with what most people use. */
export async function searchFoods(db: D1Database, userId: string, body: unknown) {
  const q = (body as { q?: unknown } | null)?.q
  if (typeof q !== 'string' || q.length > 80) throw new HttpError(400, 'bad-request')
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6)
  const found = await db
    .prepare(
      `select f.id, f.name, f.portion, f.kcal, f.protein_g, f.carbs_g, f.fat_g,
         (select count(distinct e.user_id) from food_entries e where e.food_key = f.id and e.deleted_at is null) as people
       from foods f where ${VISIBLE} ${words.map((_, i) => `and instr(lower(f.name), ?${i + 2}) > 0`).join(' ')}
       order by people desc, f.updated_at desc, f.id limit ${LIMIT}`,
    )
    .bind(userId, ...words)
    .all()
  return { foods: found.results }
}

export async function reportFood(db: D1Database, userId: string, body: unknown) {
  const id = (body as { id?: unknown } | null)?.id
  if (typeof id !== 'string') throw new HttpError(400, 'bad-request')
  await db
    .prepare(
      'insert into food_reports (food_id, user_id) select id, ?2 from foods where id = ?1 and shared = 1 and user_id <> ?2 on conflict do nothing',
    )
    .bind(id, userId)
    .run()
  return {}
}
