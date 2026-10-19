export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      analyses: {
        Row: {
          baseline_version: number | null
          created_at: string
          headline: string
          id: string
          kind: string
          level: string | null
          profile: string
          result: Json
          routine_text: string
          routine_version: number
          score: number
          summary: string
          symptoms: string
          user_id: string
        }
        Insert: {
          baseline_version?: number | null
          created_at?: string
          headline?: string
          id?: string
          kind: string
          level?: string | null
          profile?: string
          result?: Json
          routine_text?: string
          routine_version: number
          score?: number
          summary?: string
          symptoms?: string
          user_id: string
        }
        Update: {
          baseline_version?: number | null
          created_at?: string
          headline?: string
          id?: string
          kind?: string
          level?: string | null
          profile?: string
          result?: Json
          routine_text?: string
          routine_version?: number
          score?: number
          summary?: string
          symptoms?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analyses_user_id_baseline_version_fkey"
            columns: ["user_id", "baseline_version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analyses_user_id_baseline_version_fkey"
            columns: ["user_id", "baseline_version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analyses_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analyses_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
        ]
      }
      analysis_jobs: {
        Row: {
          analysis_id: string | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          kind: string
          pending_products: Json
          products_done: number
          products_total: number
          quota_source: string | null
          refunded_at: string | null
          routine_version: number
          stage: number
          started_at: string
          status: string
          user_id: string
        }
        Insert: {
          analysis_id?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          pending_products?: Json
          products_done?: number
          products_total?: number
          quota_source?: string | null
          refunded_at?: string | null
          routine_version: number
          stage?: number
          started_at?: string
          status?: string
          user_id: string
        }
        Update: {
          analysis_id?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          pending_products?: Json
          products_done?: number
          products_total?: number
          quota_source?: string | null
          refunded_at?: string | null
          routine_version?: number
          stage?: number
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analysis_jobs_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analysis_jobs_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analysis_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analysis_jobs_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analysis_jobs_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
        ]
      }
      chat_messages: {
        Row: {
          content: string
          created_at: string
          id: number
          products: string[]
          role: string
          routine_version: number
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: never
          products?: string[]
          role: string
          routine_version: number
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: never
          products?: string[]
          role?: string
          routine_version?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "chat_messages_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
        ]
      }
      product_aliases: {
        Row: {
          canonical: string
          created_at: string
          normalized: string
        }
        Insert: {
          canonical: string
          created_at?: string
          normalized: string
        }
        Update: {
          canonical?: string
          created_at?: string
          normalized?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          created_at: string
          info: Json
          name: string
          normalized: string
        }
        Insert: {
          created_at?: string
          info: Json
          name: string
          normalized: string
        }
        Update: {
          created_at?: string
          info?: Json
          name?: string
          normalized?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          about: string
          birth_date: string | null
          concerns: string[]
          symptoms: string
          updated_at: string
          user_id: string
        }
        Insert: {
          about?: string
          birth_date?: string | null
          concerns?: string[]
          symptoms?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          about?: string
          birth_date?: string | null
          concerns?: string[]
          symptoms?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      quota_credits: {
        Row: {
          kind: string
          note: string | null
          remaining: number
          updated_at: string
          user_id: string
        }
        Insert: {
          kind: string
          note?: string | null
          remaining?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          kind?: string
          note?: string | null
          remaining?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quota_credits_kind_fkey"
            columns: ["kind"]
            isOneToOne: false
            referencedRelation: "quota_limits"
            referencedColumns: ["kind"]
          },
          {
            foreignKeyName: "quota_credits_kind_fkey"
            columns: ["kind"]
            isOneToOne: false
            referencedRelation: "quotas_today"
            referencedColumns: ["kind"]
          },
        ]
      }
      quota_limits: {
        Row: {
          global: number
          kind: string
          per_user: number
        }
        Insert: {
          global: number
          kind: string
          per_user: number
        }
        Update: {
          global?: number
          kind?: string
          per_user?: number
        }
        Relationships: []
      }
      quota_usage: {
        Row: {
          analyses: number
          chat_messages: number
          day: string
          user_id: string
        }
        Insert: {
          analyses?: number
          chat_messages?: number
          day?: string
          user_id: string
        }
        Update: {
          analyses?: number
          chat_messages?: number
          day?: string
          user_id?: string
        }
        Relationships: []
      }
      quota_usage_global: {
        Row: {
          analyses: number
          chat_messages: number
          day: string
        }
        Insert: {
          analyses?: number
          chat_messages?: number
          day?: string
        }
        Update: {
          analyses?: number
          chat_messages?: number
          day?: string
        }
        Relationships: []
      }
      routine_items: {
        Row: {
          active: boolean
          day: string
          moment: string
          name: string
          position: number
          user_id: string
          version: number
        }
        Insert: {
          active?: boolean
          day: string
          moment: string
          name: string
          position: number
          user_id: string
          version: number
        }
        Update: {
          active?: boolean
          day?: string
          moment?: string
          name?: string
          position?: number
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "routine_items_user_id_version_fkey"
            columns: ["user_id", "version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "routine_items_user_id_version_fkey"
            columns: ["user_id", "version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
        ]
      }
      routine_versions: {
        Row: {
          adopted_at: string | null
          created_at: string
          deleted_at: string | null
          number: number
          user_id: string
        }
        Insert: {
          adopted_at?: string | null
          created_at?: string
          deleted_at?: string | null
          number: number
          user_id: string
        }
        Update: {
          adopted_at?: string | null
          created_at?: string
          deleted_at?: string | null
          number?: number
          user_id?: string
        }
        Relationships: []
      }
      user_products: {
        Row: {
          created_at: string
          name: string
          product_key: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          name: string
          product_key?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          name?: string
          product_key?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_products_product_key_fkey"
            columns: ["product_key"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["normalized"]
          },
        ]
      }
    }
    Views: {
      analysis_results: {
        Row: {
          adjustments: Json | null
          baseline_version: number | null
          before_score: number | null
          cause_reviews: Json | null
          causes: Json | null
          created_at: string | null
          headline: string | null
          id: string | null
          improvements: Json | null
          kind: string | null
          level: string | null
          new_causes: Json | null
          products: Json | null
          profile: string | null
          routine_text: string | null
          routine_version: number | null
          score: number | null
          summary: string | null
          symptoms: string | null
          user_id: string | null
          verdict: string | null
        }
        Insert: {
          adjustments?: never
          baseline_version?: number | null
          before_score?: never
          cause_reviews?: never
          causes?: never
          created_at?: string | null
          headline?: string | null
          id?: string | null
          improvements?: never
          kind?: string | null
          level?: string | null
          new_causes?: never
          products?: never
          profile?: string | null
          routine_text?: string | null
          routine_version?: number | null
          score?: number | null
          summary?: string | null
          symptoms?: string | null
          user_id?: string | null
          verdict?: never
        }
        Update: {
          adjustments?: never
          baseline_version?: number | null
          before_score?: never
          cause_reviews?: never
          causes?: never
          created_at?: string | null
          headline?: string | null
          id?: string | null
          improvements?: never
          kind?: string | null
          level?: string | null
          new_causes?: never
          products?: never
          profile?: string | null
          routine_text?: string | null
          routine_version?: number | null
          score?: number | null
          summary?: string | null
          symptoms?: string | null
          user_id?: string | null
          verdict?: never
        }
        Relationships: [
          {
            foreignKeyName: "analyses_user_id_baseline_version_fkey"
            columns: ["user_id", "baseline_version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analyses_user_id_baseline_version_fkey"
            columns: ["user_id", "baseline_version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analyses_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_versions"
            referencedColumns: ["user_id", "number"]
          },
          {
            foreignKeyName: "analyses_user_id_routine_version_fkey"
            columns: ["user_id", "routine_version"]
            isOneToOne: false
            referencedRelation: "routine_weeks"
            referencedColumns: ["user_id", "number"]
          },
        ]
      }
      quotas_today: {
        Row: {
          credits: number | null
          kind: string | null
          per_day: number | null
          remaining: number | null
        }
        Relationships: []
      }
      routine_weeks: {
        Row: {
          adopted_at: string | null
          created_at: string | null
          days: Json | null
          deleted_at: string | null
          number: number | null
          user_id: string | null
        }
        Insert: {
          adopted_at?: string | null
          created_at?: string | null
          days?: never
          deleted_at?: string | null
          number?: number | null
          user_id?: string | null
        }
        Update: {
          adopted_at?: string | null
          created_at?: string | null
          days?: never
          deleted_at?: string | null
          number?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      consume_quota: { Args: { kind: string }; Returns: string }
      delete_account: { Args: never; Returns: undefined }
      refund_quota: { Args: { p_job_id: string }; Returns: boolean }
      remove_product: {
        Args: { p_name: string; p_user_id: string; p_version: number }
        Returns: undefined
      }
      rename_product: {
        Args: {
          p_new: string
          p_old: string
          p_user_id: string
          p_version: number
        }
        Returns: undefined
      }
      save_routine_version: {
        Args: { p_items: Json; p_trial?: boolean; p_user_id: string }
        Returns: number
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

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
