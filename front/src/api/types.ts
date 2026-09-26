// Aliases of the generated schema: regenerate schema.d.ts, never edit these by hand.
import type { components } from "./schema";

type Schemas = components["schemas"];

export type Store = Schemas["Store"];
export type Analysis = Schemas["Analysis"];
/** An analysis read from its table row: the API model plus the row id. */
export type StoredAnalysis = Analysis & { id: string };
export type Adjustment = Schemas["Adjustment"];
export type Cause = Schemas["Cause"];
export type CauseReview = Schemas["CauseReview"];
export type RoutineVersion = Schemas["RoutineVersion"];
export type DayRoutine = Schemas["DayRoutine"];
export type RoutineItem = Schemas["RoutineItem"];
export type ProductInfo = Schemas["ProductInfo"];
export type ChatMessage = Schemas["ChatMessage"];
export type Conversation = Schemas["Conversation"];
// Also the shape of an `analysis_jobs` row read from Supabase, where database.types.ts
// types `kind` and `status` as plain text.
export type AnalysisJob = Schemas["AnalysisJob"];
export type Priority = Adjustment["priority"];
export type Day = NonNullable<Adjustment["days"]>[number];
