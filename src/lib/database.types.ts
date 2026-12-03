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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      deliveries: {
        Row: {
          day: string
          member: string
        }
        ComputedFields: never
        Insert: {
          day: string
          member: string
        }
        Update: {
          day?: string
          member?: string
        }
        Relationships: [
          {
            foreignKeyName: "deliveries_member_fkey"
            columns: ["member"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          action: string
          actor: string | null
          at: string
          details: NonNullable<Json>
          home: string | null
          id: number
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          details: NonNullable<Json>
          home?: string | null
          id?: never
          subject?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          details?: NonNullable<Json>
          home?: string | null
          id?: never
          subject?: string | null
        }
        Relationships: []
      }
      homes: {
        Row: {
          address: string
          first_month: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          address: string
          first_month: string
          id?: string
          name: string
        }
        Update: {
          address?: string
          first_month?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      invitations: {
        Row: {
          home: string
          token: string
        }
        ComputedFields: never
        Insert: {
          home: string
          token?: string
        }
        Update: {
          home?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_home_fkey"
            columns: ["home"]
            isOneToOne: true
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          active: boolean
          display_name: string | null
          email: string
          home: string | null
          id: string
          reminders: boolean
          role: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          display_name?: string | null
          email: string
          home?: string | null
          id: string
          reminders?: boolean
          role?: string
        }
        Update: {
          active?: boolean
          display_name?: string | null
          email?: string
          home?: string | null
          id?: string
          reminders?: boolean
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_home_fkey"
            columns: ["home"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
      meter_sets: {
        Row: {
          home: string
          meters: Database["public"]["Enums"]["meter"][]
          since: string
        }
        ComputedFields: never
        Insert: {
          home: string
          meters: Database["public"]["Enums"]["meter"][]
          since: string
        }
        Update: {
          home?: string
          meters?: Database["public"]["Enums"]["meter"][]
          since?: string
        }
        Relationships: [
          {
            foreignKeyName: "meter_sets_home_fkey"
            columns: ["home"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
      readings: {
        Row: {
          home: string
          meter: Database["public"]["Enums"]["meter"]
          month: string
          photo: string
          value: number
        }
        ComputedFields: never
        Insert: {
          home: string
          meter: Database["public"]["Enums"]["meter"]
          month: string
          photo: string
          value: number
        }
        Update: {
          home?: string
          meter?: Database["public"]["Enums"]["meter"]
          month?: string
          photo?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "readings_home_fkey"
            columns: ["home"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_report_confirmations: {
        Args: { p_home?: string; p_month?: string }
        Returns: {
          home_address: string
          home_id: string
          member_id: string
          recipient_email: string
          report_month: string
        }[]
      }
      configure_home: {
        Args: {
          first: string
          h: string
          selected: Database["public"]["Enums"]["meter"][]
          street: string
          title: string
        }
        Returns: string
      }
      finish_photo_removal: { Args: { p_key: string }; Returns: undefined }
      join_home: { Args: { invite: string }; Returns: undefined }
      manage_member: {
        Args: {
          enabled: boolean
          location: string
          new_role: string
          person: string
        }
        Returns: undefined
      }
      mark_report_confirmation_sent: {
        Args: { p_home: string; p_member: string; p_month: string }
        Returns: undefined
      }
      pending_replaced_photos: { Args: { p_key?: string }; Returns: string[] }
      report_authors: {
        Args: Record<PropertyKey, never>
        Returns: {
          home: string
          label: string
          member_id: string
          meter: Database["public"]["Enums"]["meter"]
          month: string
        }[]
      }
      reserve_meter_request: {
        Args: { p_home: string; p_kind: string; p_person: string }
        Returns: number
      }
      rotate_invite: { Args: { h: string }; Returns: undefined }
      save_reading: {
        Args: {
          amount: number
          h: string
          kind: Database["public"]["Enums"]["meter"]
          object_key: string
          period: string
          person: string
          previous_photo: string
        }
        Returns: undefined
      }
      set_display_name: { Args: { p_name: string }; Returns: undefined }
      set_reminders: { Args: { enabled: boolean }; Returns: undefined }
    }
    Enums: {
      meter:
        | "cold_bath"
        | "hot_bath"
        | "cold_kitchen"
        | "hot_kitchen"
        | "gas"
        | "electric"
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
    Enums: {
      meter: [
        "cold_bath",
        "hot_bath",
        "cold_kitchen",
        "hot_kitchen",
        "gas",
        "electric",
      ],
    },
  },
} as const
