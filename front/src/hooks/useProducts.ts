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

/** The stored list of Mes produits (names only). */
export function useOwnedProducts() {
  return useQuery({
    queryKey: queryKeys.ownedProducts,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from("user_products").select("name");
      if (error) throw readError();
      return data.map((row) => row.name);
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
    groups: ready ? groupProducts(owned.data!, sources) : null,
    sources,
    error: owned.error ?? versions.error,
    refetch: () => Promise.all([owned.refetch(), versions.refetch()]),
  };
}

/** What the research found about a product (the shared `products` cache), by its name. */
// ponytail: exact name match, which holds once an analysis renamed the product to the
// name found; match on the normalized key if typed names should find their sheet too.
export function useProductInfo(name: string) {
  return useQuery({
    queryKey: queryKeys.productInfo(name),
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("info").eq("name", name).limit(1);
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
