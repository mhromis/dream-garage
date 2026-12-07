// Server-only Supabase CatalogStore. Reads only; never writes from here.
// Credentials come from SUPABASE_URL and SUPABASE_KEY (service_role) in
// the server process. The client never sees a key: this module is
// `server-only`, and the intake route runs on the server.

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  CatalogGeneration,
  CatalogVariant,
} from "./types";
import type {
  CatalogStore, VinPatternRow,
  NewGenerationRow, NewVariantRow, NewVinPatternRow,
  CommonnessSnapshotRow, NewCommonnessSnapshotRow,
} from "./store";

const SNAPSHOT_COLUMNS =
  "id,query_make,query_model,query_trim,year_min,year_max," +
  "generation_id,variant_id,active_count,status,source,as_of";

const VARIANT_COLUMNS =
  "id,generation_id,year,trim,phase,body,doors,drivetrain,fuel_type,engine," +
  "cylinders,displacement_l,horsepower,curb_weight_lb,chassis_code," +
  "transmissions_available,engine_configuration,aspiration,provenance";

const GENERATION_COLUMNS =
  "id,make,model_family,generation_code,generation_name,year_start,year_end,provenance";

let cached: SupabaseClient | null = null;

function client(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_KEY;
  if (!url || !key) {
    throw new Error("supabase_env_missing");
  }
  cached = createClient(url, key, {
    auth: { persistSession: false },
  });
  return cached;
}

export const supabaseCatalogStore: CatalogStore = {
  async getVinPattern(vinPattern: string): Promise<VinPatternRow | null> {
    const { data, error } = await client()
      .from("vin_patterns")
      .select("vin_pattern,variant_id,candidate_variant_ids")
      .eq("vin_pattern", vinPattern)
      .maybeSingle();
    if (error) throw new Error(`supabase_vin_pattern: ${error.message}`);
    return (data as VinPatternRow | null) ?? null;
  },

  async getVariants(ids: number[]): Promise<CatalogVariant[]> {
    if (ids.length === 0) return [];
    const { data, error } = await client()
      .from("variants")
      .select(VARIANT_COLUMNS)
      .in("id", ids);
    if (error) throw new Error(`supabase_variants: ${error.message}`);
    return (data as unknown as CatalogVariant[] | null) ?? [];
  },

  async getGeneration(id: number): Promise<CatalogGeneration | null> {
    const { data, error } = await client()
      .from("generations")
      .select(GENERATION_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`supabase_generation: ${error.message}`);
    return (data as CatalogGeneration | null) ?? null;
  },

  async listGenerationsByMake(make: string): Promise<CatalogGeneration[]> {
    const { data, error } = await client()
      .from("generations")
      .select(GENERATION_COLUMNS)
      .eq("make", make);
    if (error) throw new Error(`supabase_gen_list: ${error.message}`);
    return (data as unknown as CatalogGeneration[] | null) ?? [];
  },

  async listVariantsByGeneration(generationId: number): Promise<CatalogVariant[]> {
    const { data, error } = await client()
      .from("variants")
      .select(VARIANT_COLUMNS)
      .eq("generation_id", generationId);
    if (error) throw new Error(`supabase_variant_list: ${error.message}`);
    return (data as unknown as CatalogVariant[] | null) ?? [];
  },

  async insertGenerationIgnore(row: NewGenerationRow): Promise<CatalogGeneration> {
    const { error } = await client()
      .from("generations")
      .upsert(row as unknown as Record<string, unknown>, {
        onConflict: "make,model_family,generation_code",
        ignoreDuplicates: true,
      });
    if (error) throw new Error(`supabase_gen_insert: ${error.message}`);
    // Re-read by the natural key to get the stored row (ours or an
    // existing curated one).
    const { data: got, error: rErr } = await client()
      .from("generations")
      .select(GENERATION_COLUMNS)
      .eq("make", row.make)
      .eq("model_family", row.model_family)
      .eq("generation_code", row.generation_code)
      .maybeSingle();
    if (rErr) throw new Error(`supabase_gen_reread: ${rErr.message}`);
    if (!got) throw new Error("supabase_gen_insert_vanished");
    return got as unknown as CatalogGeneration;
  },

  async insertVariantIgnore(row: NewVariantRow): Promise<CatalogVariant> {
    const { error } = await client()
      .from("variants")
      .upsert(row as unknown as Record<string, unknown>, {
        onConflict: "generation_id,year,trim,body,drivetrain,displacement_l",
        ignoreDuplicates: true,
      });
    if (error) throw new Error(`supabase_variant_insert: ${error.message}`);
    // Re-read. The 6-col key includes nullables; .is("col", null) for each.
    let q = client()
      .from("variants")
      .select(VARIANT_COLUMNS)
      .eq("generation_id", row.generation_id)
      .eq("year", row.year);
    q = row.trim == null ? q.is("trim", null) : q.eq("trim", row.trim);
    q = row.body == null ? q.is("body", null) : q.eq("body", row.body);
    q = row.drivetrain == null ? q.is("drivetrain", null) : q.eq("drivetrain", row.drivetrain);
    q = row.displacement_l == null
      ? q.is("displacement_l", null)
      : q.eq("displacement_l", row.displacement_l);
    const { data: got, error: rErr } = await q.maybeSingle();
    if (rErr) throw new Error(`supabase_variant_reread: ${rErr.message}`);
    if (!got) throw new Error("supabase_variant_insert_vanished");
    return got as unknown as CatalogVariant;
  },

  async insertVinPatternIgnore(row: NewVinPatternRow): Promise<VinPatternRow> {
    const { error } = await client()
      .from("vin_patterns")
      .upsert(row as unknown as Record<string, unknown>, {
        onConflict: "vin_pattern",
        ignoreDuplicates: true,
      });
    if (error) throw new Error(`supabase_vp_insert: ${error.message}`);
    const { data: got, error: rErr } = await client()
      .from("vin_patterns")
      .select("vin_pattern,variant_id,candidate_variant_ids")
      .eq("vin_pattern", row.vin_pattern)
      .maybeSingle();
    if (rErr) throw new Error(`supabase_vp_reread: ${rErr.message}`);
    if (!got) throw new Error("supabase_vp_insert_vanished");
    return got as VinPatternRow;
  },

  async findLatestCommonnessByGeneration(generationId: number): Promise<CommonnessSnapshotRow | null> {
    const { data, error } = await client()
      .from("commonness_snapshots")
      .select(SNAPSHOT_COLUMNS)
      .eq("generation_id", generationId)
      .is("query_trim", null)
      .in("status", ["ok", "suspect_zero"])
      .order("as_of", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`supabase_common_by_gen: ${error.message}`);
    return (data as CommonnessSnapshotRow | null) ?? null;
  },

  async findLatestCommonnessByQuery(
    queryMake: string, queryModel: string,
    yearMin: number | null, yearMax: number | null,
  ): Promise<CommonnessSnapshotRow | null> {
    let q = client()
      .from("commonness_snapshots")
      .select(SNAPSHOT_COLUMNS)
      .is("generation_id", null)
      .eq("query_make", queryMake)
      .eq("query_model", queryModel)
      .is("query_trim", null)
      .in("status", ["ok", "suspect_zero"]);
    q = yearMin == null ? q.is("year_min", null) : q.eq("year_min", yearMin);
    q = yearMax == null ? q.is("year_max", null) : q.eq("year_max", yearMax);
    const { data, error } = await q
      .order("as_of", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`supabase_common_by_query: ${error.message}`);
    return (data as CommonnessSnapshotRow | null) ?? null;
  },

  async findCommonnessByQueryAndDate(
    queryMake: string, queryModel: string,
    yearMin: number | null, yearMax: number | null, asOf: string,
  ): Promise<CommonnessSnapshotRow | null> {
    let q = client()
      .from("commonness_snapshots")
      .select(SNAPSHOT_COLUMNS)
      .eq("query_make", queryMake)
      .eq("query_model", queryModel)
      .is("query_trim", null)
      .eq("as_of", asOf);
    q = yearMin == null ? q.is("year_min", null) : q.eq("year_min", yearMin);
    q = yearMax == null ? q.is("year_max", null) : q.eq("year_max", yearMax);
    const { data, error } = await q.maybeSingle();
    if (error) throw new Error(`supabase_common_by_query_date: ${error.message}`);
    return (data as CommonnessSnapshotRow | null) ?? null;
  },

  async listCommonnessSnapshotsByGeneration(generationId: number): Promise<CommonnessSnapshotRow[]> {
    const { data, error } = await client()
      .from("commonness_snapshots")
      .select(SNAPSHOT_COLUMNS)
      .eq("generation_id", generationId)
      .is("query_trim", null)
      .in("status", ["ok", "suspect_zero"])
      .order("as_of", { ascending: false });
    if (error) throw new Error(`supabase_common_list_by_gen: ${error.message}`);
    return (data as unknown as CommonnessSnapshotRow[] | null) ?? [];
  },

  async insertCommonnessIgnore(row: NewCommonnessSnapshotRow): Promise<CommonnessSnapshotRow> {
    const { error } = await client()
      .from("commonness_snapshots")
      .upsert(row as unknown as Record<string, unknown>, {
        onConflict: "query_make,query_model,query_trim,year_min,year_max,as_of",
        ignoreDuplicates: true,
      });
    if (error) throw new Error(`supabase_common_insert: ${error.message}`);
    // Re-read by the unique key to recover id (works for both the row
    // we just inserted and an existing one on conflict).
    let q = client()
      .from("commonness_snapshots")
      .select(SNAPSHOT_COLUMNS)
      .eq("query_make", row.query_make)
      .eq("query_model", row.query_model)
      .eq("as_of", row.as_of);
    q = row.query_trim == null ? q.is("query_trim", null) : q.eq("query_trim", row.query_trim);
    q = row.year_min == null ? q.is("year_min", null) : q.eq("year_min", row.year_min);
    q = row.year_max == null ? q.is("year_max", null) : q.eq("year_max", row.year_max);
    const { data: got, error: rErr } = await q.maybeSingle();
    if (rErr) throw new Error(`supabase_common_reread: ${rErr.message}`);
    if (!got) throw new Error("supabase_common_insert_vanished");
    return got as unknown as CommonnessSnapshotRow;
  },
};
