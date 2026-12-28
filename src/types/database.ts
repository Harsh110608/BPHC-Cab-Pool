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
      bug_reports: {
        Row: {
          created_at: string
          current_screen: string | null
          device_info: string | null
          id: string
          message: string
          reporter_email: string | null
          reporter_name: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_screen?: string | null
          device_info?: string | null
          id?: string
          message: string
          reporter_email?: string | null
          reporter_name?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          current_screen?: string | null
          device_info?: string | null
          id?: string
          message?: string
          reporter_email?: string | null
          reporter_name?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      chat_email_cooldowns: {
        Row: {
          last_sent_at: string
          recipient_id: string
          ride_id: string
        }
        ComputedFields: never
        Insert: {
          last_sent_at?: string
          recipient_id: string
          ride_id: string
        }
        Update: {
          last_sent_at?: string
          recipient_id?: string
          ride_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_email_cooldowns_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_suggestions: {
        Row: {
          created_at: string
          current_screen: string | null
          id: string
          message: string
          reporter_email: string | null
          reporter_name: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_screen?: string | null
          id?: string
          message: string
          reporter_email?: string | null
          reporter_name?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          current_screen?: string | null
          id?: string
          message?: string
          reporter_email?: string | null
          reporter_name?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          is_read: boolean
          request_id: string | null
          ride_id: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_read?: boolean
          request_id?: string | null
          ride_id: string
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_read?: boolean
          request_id?: string | null
          ride_id?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "ride_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
        ]
      }
      private_email_config: {
        Row: {
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          admission_year: number
          created_at: string
          display_name: string
          email: string
          gender: string
          program_code: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admission_year: number
          created_at?: string
          display_name: string
          email: string
          gender: string
          program_code: string
          user_id: string
        }
        Update: {
          admission_year?: number
          created_at?: string
          display_name?: string
          email?: string
          gender?: string
          program_code?: string
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ride_messages: {
        Row: {
          created_at: string
          id: string
          message: string
          request_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          request_id: string
          sender_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          request_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "ride_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_post_audit: {
        Row: {
          created_at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      ride_reports: {
        Row: {
          created_at: string
          id: string
          reason: string | null
          reporter_id: string
          ride_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason?: string | null
          reporter_id: string
          ride_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string | null
          reporter_id?: string
          ride_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_reports_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_request_audit: {
        Row: {
          created_at: string
          id: number
          requester_id: string
          ride_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          requester_id: string
          ride_id: string
        }
        Update: {
          created_at?: string
          id?: never
          requester_id?: string
          ride_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_request_audit_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_requests: {
        Row: {
          created_at: string
          id: string
          intro_note: string | null
          requester_email: string
          requester_id: string
          requester_name: string
          requester_year_label: string
          ride_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          intro_note?: string | null
          requester_email?: string
          requester_id: string
          requester_name?: string
          requester_year_label?: string
          ride_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          intro_note?: string | null
          requester_email?: string
          requester_id?: string
          requester_name?: string
          requester_year_label?: string
          ride_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
        ]
      }
      rides: {
        Row: {
          created_at: string
          departure_time: string
          destination: string
          display_name: string
          flexibility_mins: number
          gender_pref: string
          id: string
          is_hidden: boolean
          notes: string | null
          origin: string
          poster_admission_year: number
          poster_program_code: string
          seats_available: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          departure_time: string
          destination: string
          display_name: string
          flexibility_mins?: number
          gender_pref?: string
          id?: string
          is_hidden?: boolean
          notes?: string | null
          origin: string
          poster_admission_year?: number
          poster_program_code?: string
          seats_available: number
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          departure_time?: string
          destination?: string
          display_name?: string
          flexibility_mins?: number
          gender_pref?: string
          id?: string
          is_hidden?: boolean
          notes?: string | null
          origin?: string
          poster_admission_year?: number
          poster_program_code?: string
          seats_available?: number
          status?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      compute_academic_year_label: {
        Args: { p_admission_year: number; p_program_code: string }
        Returns: string
      }
      compute_academic_year_rank: {
        Args: { p_admission_year: number; p_program_code: string }
        Returns: number
      }
      create_ride: {
        Args: {
          p_departure_time: string
          p_destination: string
          p_display_name: string
          p_flexibility_mins: number
          p_gender_pref: string
          p_notes: string
          p_origin: string
          p_seats_available: number
        }
        Returns: string
      }
      hook_restrict_campus_email: { Args: { event: Json }; Returns: Json }
      is_bug_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_campus_student: { Args: Record<PropertyKey, never>; Returns: boolean }
      purge_expired_notifications: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      purge_expired_rides: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      ride_expires_at: {
        Args: { p_departure_time: string; p_flexibility_mins: number }
        Returns: string
      }
      search_rides: {
        Args: {
          p_destination?: string
          p_gender_pref?: string
          p_limit?: number
          p_max_time?: string
          p_min_time?: string
          p_offset?: number
          p_origin?: string
          p_sort_mode?: string
          p_year_filter?: string
        }
        Returns: {
          created_at: string
          departure_time: string
          destination: string
          display_name: string
          flexibility_mins: number
          gender_pref: string
          id: string
          notes: string
          origin: string
          poster_admission_year: number
          poster_program_code: string
          poster_year_label: string
          poster_year_rank: number
          seats_available: number
          status: string
          total_count: number
          user_id: string
        }[]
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
