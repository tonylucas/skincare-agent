import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import { groupProducts, type Source } from "@/lib/products";
import { queryKeys } from "@/lib/queryKeys";
import { toWeek } from "@/lib/routine";
import { supabase } from "@/lib/supabase";
import { currentOf, trialsOf } from "@/lib/versions";

import { readError } from "./readError";
import { useRoutineVersions } from "./useRoutineVersions";

/** The stored list of Mes produits, each with its sheet's key once recognised. */
export function useOwnedProducts() {
  return useQuery({
    queryKey: queryKeys.ownedProducts,
    queryFn: async (): Promise<{ name: string; product_key: string | null }[]> => {
      const { data, error } = await supabase.from("user_products").select("name, product_key");
      if (error) throw readError();
      return data;
    },
  });
}

/**
 * Mes produits, grouped: the stored list plus what the routine and the live trials hold
 * (a trial may still carry a name an analysis replaced in the list).
 */
export function useProducts() {
  const owned = useOwnedProducts();
  const versions = useRoutineVersions();
  const current = currentOf(versions.data ?? []);
  const sources: Source[] = [
    ...(current ? [{ version: current.version, trial: false, week: toWeek(current.days) }] : []),
    ...trialsOf(versions.data ?? []).map((v) => ({ version: v.version, trial: true, week: toWeek(v.days) })),
  ];
  const ready = !!owned.data && !!versions.data;
  return {
    groups: ready ? groupProducts(owned.data!.map((row) => row.name), sources) : null,
    /** A product's sheet key (products.normalized), when the server recognised it. */
    keyOf: (name: string) => owned.data?.find((row) => row.name === name)?.product_key ?? null,
    sources,
    error: owned.error ?? versions.error,
    refetch: () => Promise.all([owned.refetch(), versions.refetch()]),
  };
}

/**
 * What the research found about a product (the shared `products` cache): by the key the
 * server linked (docs/PRODUITS.md), else by its exact name, until a name is recognised.
 */
export function useProductInfo(name: string, key: string | null) {
  return useQuery({
    queryKey: queryKeys.productInfo(key ?? name),
    queryFn: async () => {
      const query = supabase.from("products").select("info");
      const { data, error } = await (key ? query.eq("normalized", key) : query.eq("name", name)).limit(1);
      if (error) throw readError();
      return (data[0]?.info ?? null) as { key_ingredients?: string[]; notes?: string } | null;
    },
    staleTime: Infinity,
  });
}

export function useOwnProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.POST("/products", { body: { name } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.ownedProducts }),
  });
}

export function useDisownProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.DELETE("/products", { params: { query: { name } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.ownedProducts }),
  });
}
