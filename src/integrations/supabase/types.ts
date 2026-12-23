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
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_notifications: {
        Row: {
          body: string | null
          created_at: string
          delivered_at: string | null
          delivery: Json | null
          email: string | null
          id: string
          kind: string
          meta: Json
          title: string
          user_id: string | null
        }
        Insert: {
          body?: string | null
          created_at?: string
          delivered_at?: string | null
          delivery?: Json | null
          email?: string | null
          id?: string
          kind: string
          meta?: Json
          title: string
          user_id?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string
          delivered_at?: string | null
          delivery?: Json | null
          email?: string | null
          id?: string
          kind?: string
          meta?: Json
          title?: string
          user_id?: string | null
        }
        Relationships: []
      }
      admin_totp: {
        Row: {
          created_at: string
          id: string
          is_verified: boolean
          totp_secret: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_verified?: boolean
          totp_secret: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_verified?: boolean
          totp_secret?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_history: {
        Row: {
          amount: number
          created_at: string
          date: string
          description: string | null
          id: string
          invoice_number: string
          payment_method: string | null
          plan: string
          status: string
          user_id: string
        }
        Insert: {
          amount?: number
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          invoice_number: string
          payment_method?: string | null
          plan?: string
          status?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          invoice_number?: string
          payment_method?: string | null
          plan?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          body: string
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          published_at: string | null
          slug: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published_at?: string | null
          slug: string
          status?: string
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published_at?: string | null
          slug?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fdc_cache: {
        Row: {
          cached_at: string
          need: string
          query: string
          result: Json | null
        }
        Insert: {
          cached_at?: string
          need: string
          query: string
          result?: Json | null
        }
        Update: {
          cached_at?: string
          need?: string
          query?: string
          result?: Json | null
        }
        Relationships: []
      }
      feedback: {
        Row: {
          category: string
          created_at: string
          id: string
          message: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          id?: string
          message: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          message?: string
          user_id?: string
        }
        Relationships: []
      }
      grocery_checked_keys: {
        Row: {
          created_at: string
          id: string
          item_key: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          item_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_key?: string
          user_id?: string
        }
        Relationships: []
      }
      grocery_deleted_keys: {
        Row: {
          category: string | null
          deleted_at: string
          display_name: string
          id: string
          item_key: string
          quantity: string | null
          source: string
          unit: string | null
          user_id: string
        }
        Insert: {
          category?: string | null
          deleted_at?: string
          display_name: string
          id?: string
          item_key: string
          quantity?: string | null
          source?: string
          unit?: string | null
          user_id: string
        }
        Update: {
          category?: string | null
          deleted_at?: string
          display_name?: string
          id?: string
          item_key?: string
          quantity?: string | null
          source?: string
          unit?: string | null
          user_id?: string
        }
        Relationships: []
      }
      grocery_lists: {
        Row: {
          id: string
          user_id: string
          created_at: string
          name: string
          position: number
        }
        Insert: {
          id?: string
          user_id: string
          created_at?: string
          name: string
          position?: number
        }
        Update: {
          id?: string
          user_id?: string
          created_at?: string
          name?: string
          position?: number
        }
        Relationships: []
      }
      grocery_list_items: {
        Row: {
          id: string
          user_id: string
          created_at: string
          name: string
          list_id: string
          quantity: string | null
          unit: string | null
          category: string | null
          notes: string | null
          price: number | null
          is_checked: boolean
        }
        Insert: {
          id?: string
          user_id: string
          created_at?: string
          name: string
          list_id: string
          quantity?: string | null
          unit?: string | null
          category?: string | null
          notes?: string | null
          price?: number | null
          is_checked?: boolean
        }
        Update: {
          id?: string
          user_id?: string
          created_at?: string
          name?: string
          list_id?: string
          quantity?: string | null
          unit?: string | null
          category?: string | null
          notes?: string | null
          price?: number | null
          is_checked?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "grocery_list_items_list_id_fkey"
            columns: ["list_id", "user_id"]
            isOneToOne: false
            referencedRelation: "grocery_lists"
            referencedColumns: ["id", "user_id"]
          }
        ]
      }
      ingredient_aisles: {
        Row: {
          item_key: string
          aisle: string
          icon: string | null
        }
        Insert: {
          item_key: string
          aisle: string
          icon?: string | null
        }
        Update: {
          item_key?: string
          aisle?: string
          icon?: string | null
        }
        Relationships: []
      }
      grocery_items: {
        Row: {
          category: string
          created_at: string
          id: string
          is_checked: boolean
          name: string
          quantity: string
          unit: string | null
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          id?: string
          is_checked?: boolean
          name: string
          quantity?: string
          unit?: string | null
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_checked?: boolean
          name?: string
          quantity?: string
          unit?: string | null
          user_id?: string
        }
        Relationships: []
      }
      grocery_overrides: {
        Row: {
          category: string | null
          created_at: string
          id: string
          item_key: string
          quantity: string | null
          unit: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          item_key: string
          quantity?: string | null
          unit?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          item_key?: string
          quantity?: string | null
          unit?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      grocery_price_cache: {
        Row: {
          currency: string
          fetched_at: string
          id: string
          item_key: string
          price: number | null
          product_name: string | null
          product_size: string | null
          store: string
          zip_code: string
        }
        Insert: {
          currency?: string
          fetched_at?: string
          id?: string
          item_key: string
          price?: number | null
          product_name?: string | null
          product_size?: string | null
          store: string
          zip_code: string
        }
        Update: {
          currency?: string
          fetched_at?: string
          id?: string
          item_key?: string
          price?: number | null
          product_name?: string | null
          product_size?: string | null
          store?: string
          zip_code?: string
        }
        Relationships: []
      }
      inventory_deletions: {
        Row: {
          category: string | null
          deleted_at: string
          id: string
          item_name: string
          notes: string | null
          price_per_unit: number | null
          quantity: number
          reason: string
          total_cost: number | null
          unit: string | null
          user_id: string
        }
        Insert: {
          category?: string | null
          deleted_at?: string
          id?: string
          item_name: string
          notes?: string | null
          price_per_unit?: number | null
          quantity?: number
          reason: string
          total_cost?: number | null
          unit?: string | null
          user_id: string
        }
        Update: {
          category?: string | null
          deleted_at?: string
          id?: string
          item_name?: string
          notes?: string | null
          price_per_unit?: number | null
          quantity?: number
          reason?: string
          total_cost?: number | null
          unit?: string | null
          user_id?: string
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          barcode: string | null
          category: string | null
          created_at: string
          expiration_date: string | null
          id: string
          name: string
          notes: string | null
          price_per_unit: number | null
          quantity: number
          storage_location: Database["public"]["Enums"]["storage_location"]
          unit: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          barcode?: string | null
          category?: string | null
          created_at?: string
          expiration_date?: string | null
          id?: string
          name: string
          notes?: string | null
          price_per_unit?: number | null
          quantity?: number
          storage_location?: Database["public"]["Enums"]["storage_location"]
          unit?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          barcode?: string | null
          category?: string | null
          created_at?: string
          expiration_date?: string | null
          id?: string
          name?: string
          notes?: string | null
          price_per_unit?: number | null
          quantity?: number
          storage_location?: Database["public"]["Enums"]["storage_location"]
          unit?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      meal_plans: {
        Row: {
          created_at: string
          date: string
          id: string
          meal_slot: string
          notes: string | null
          recipe_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          date: string
          id?: string
          meal_slot: string
          notes?: string | null
          recipe_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          meal_slot?: string
          notes?: string | null
          recipe_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plans_recipe_id_fkey"
            columns: ["recipe_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      newsletter_clicks: {
        Row: {
          clicked_at: string
          id: number
          link_id: string
          subscriber_id: string | null
        }
        Insert: {
          clicked_at?: string
          id?: never
          link_id: string
          subscriber_id?: string | null
        }
        Update: {
          clicked_at?: string
          id?: never
          link_id?: string
          subscriber_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_clicks_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "newsletter_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_clicks_subscriber_id_fkey"
            columns: ["subscriber_id"]
            isOneToOne: false
            referencedRelation: "newsletter_subscribers"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_digests: {
        Row: {
          period: string
          post_slugs: string[]
          recipient_count: number
          sent_at: string
        }
        Insert: {
          period: string
          post_slugs?: string[]
          recipient_count?: number
          sent_at?: string
        }
        Update: {
          period?: string
          post_slugs?: string[]
          recipient_count?: number
          sent_at?: string
        }
        Relationships: []
      }
      newsletter_links: {
        Row: {
          created_at: string
          id: string
          slug: string
          url: string
        }
        Insert: {
          created_at?: string
          id?: string
          slug: string
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          slug?: string
          url?: string
        }
        Relationships: []
      }
      newsletter_post_sends: {
        Row: {
          recipient_count: number
          sent_at: string
          slug: string
        }
        Insert: {
          recipient_count?: number
          sent_at?: string
          slug: string
        }
        Update: {
          recipient_count?: number
          sent_at?: string
          slug?: string
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          confirm_token: string
          confirmed_at: string | null
          created_at: string
          email: string
          id: string
          source: string | null
          status: string
          unsubscribe_token: string
          unsubscribed_at: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          confirm_token?: string
          confirmed_at?: string | null
          created_at?: string
          email: string
          id?: string
          source?: string | null
          status?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          confirm_token?: string
          confirmed_at?: string | null
          created_at?: string
          email?: string
          id?: string
          source?: string | null
          status?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          breakfast_time: string | null
          calendar_token: string
          created_at: string
          diet_restrictions: string[] | null
          dinner_time: string | null
          display_name: string | null
          email: string | null
          grocery_goal: string | null
          household_size: number | null
          id: string
          lunch_time: string | null
          monthly_grocery_budget: number | null
          preferred_store: string | null
          snack_time: string | null
          timezone: string | null
          updated_at: string
          user_id: string
          zip_code: string | null
        }
        Insert: {
          avatar_url?: string | null
          breakfast_time?: string | null
          calendar_token?: string
          created_at?: string
          diet_restrictions?: string[] | null
          dinner_time?: string | null
          display_name?: string | null
          email?: string | null
          grocery_goal?: string | null
          household_size?: number | null
          id?: string
          lunch_time?: string | null
          monthly_grocery_budget?: number | null
          preferred_store?: string | null
          snack_time?: string | null
          timezone?: string | null
          updated_at?: string
          user_id: string
          zip_code?: string | null
        }
        Update: {
          avatar_url?: string | null
          breakfast_time?: string | null
          calendar_token?: string
          created_at?: string
          diet_restrictions?: string[] | null
          dinner_time?: string | null
          display_name?: string | null
          email?: string | null
          grocery_goal?: string | null
          household_size?: number | null
          id?: string
          lunch_time?: string | null
          monthly_grocery_budget?: number | null
          preferred_store?: string | null
          snack_time?: string | null
          timezone?: string | null
          updated_at?: string
          user_id?: string
          zip_code?: string | null
        }
        Relationships: []
      }
      recipe_blog_reviews: {
        Row: { id:string; recipe_id:string; rating:number; comment:string; approved:boolean }
        Insert: { recipe_id:string; rating:number; comment:string }
        Update: { approved:boolean }
        Relationships: []
      }
      public_recipes: {
        Row: {
          cooking_notes: string | null
          nutrition_text: string | null
          category: string | null
          cook_time: number | null
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          ingredients: Json
          instructions: Json
          prep_time: number | null
          published_at: string | null
          servings: number | null
          slug: string
          status: string
          tags: string[]
          title: string
          updated_at: string
        }
        Insert: {
          cooking_notes?: string | null
          nutrition_text?: string | null
          category?: string | null
          cook_time?: number | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          ingredients?: Json
          instructions?: Json
          prep_time?: number | null
          published_at?: string | null
          servings?: number | null
          slug: string
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          cooking_notes?: string | null
          nutrition_text?: string | null
          category?: string | null
          cook_time?: number | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          ingredients?: Json
          instructions?: Json
          prep_time?: number | null
          published_at?: string | null
          servings?: number | null
          slug?: string
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      receipt_items: {
        Row: {
          added_to_inventory: boolean
          category: string | null
          created_at: string
          id: string
          name: string
          price: number
          quantity: number
          receipt_id: string
          unit: string | null
          user_id: string
        }
        Insert: {
          added_to_inventory?: boolean
          category?: string | null
          created_at?: string
          id?: string
          name: string
          price?: number
          quantity?: number
          receipt_id: string
          unit?: string | null
          user_id: string
        }
        Update: {
          added_to_inventory?: boolean
          category?: string | null
          created_at?: string
          id?: string
          name?: string
          price?: number
          quantity?: number
          receipt_id?: string
          unit?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipt_items_receipt_id_fkey"
            columns: ["receipt_id", "user_id"]
            isOneToOne: false
            referencedRelation: "receipt_scans"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      receipt_scans: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          notes: string | null
          receipt_date: string
          store_name: string | null
          total_amount: number | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          notes?: string | null
          receipt_date?: string
          store_name?: string | null
          total_amount?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          notes?: string | null
          receipt_date?: string
          store_name?: string | null
          total_amount?: number | null
          user_id?: string
        }
        Relationships: []
      }
      recipes: {
        Row: {
          category: string | null
          cook_time: number | null
          created_at: string
          description: string | null
          dish_type: string | null
          id: string
          image_url: string | null
          ingredients: Json
          instructions: Json
          is_ai_generated: boolean | null
          meal_type: string | null
          nutrition: Json | null
          nutrition_updated_at: string | null
          prep_time: number | null
          rating: number | null
          servings: number | null
          source_url: string | null
          tags: string[] | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string | null
          cook_time?: number | null
          created_at?: string
          description?: string | null
          dish_type?: string | null
          id?: string
          image_url?: string | null
          ingredients?: Json
          instructions?: Json
          is_ai_generated?: boolean | null
          meal_type?: string | null
          nutrition?: Json | null
          nutrition_updated_at?: string | null
          prep_time?: number | null
          rating?: number | null
          servings?: number | null
          source_url?: string | null
          tags?: string[] | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          cook_time?: number | null
          created_at?: string
          description?: string | null
          dish_type?: string | null
          id?: string
          image_url?: string | null
          ingredients?: Json
          instructions?: Json
          is_ai_generated?: boolean | null
          meal_type?: string | null
          nutrition?: Json | null
          nutrition_updated_at?: string | null
          prep_time?: number | null
          rating?: number | null
          servings?: number | null
          source_url?: string | null
          tags?: string[] | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      shopping_lists: {
        Row: {
          created_at: string
          id: string
          item_count: number
          items: Json
          range_label: string | null
          result: Json | null
          status: string
          store: string | null
          updated_at: string
          user_id: string
          zip_code: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          item_count?: number
          items?: Json
          range_label?: string | null
          result?: Json | null
          status?: string
          store?: string | null
          updated_at?: string
          user_id: string
          zip_code?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          item_count?: number
          items?: Json
          range_label?: string | null
          result?: Json | null
          status?: string
          store?: string | null
          updated_at?: string
          user_id?: string
          zip_code?: string | null
        }
        Relationships: []
      }
      store_adapters: {
        Row: {
          created_at: string
          created_by: string | null
          fail_count: number
          host: string
          selectors: Json
          source: string
          success_count: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          fail_count?: number
          host: string
          selectors?: Json
          source?: string
          success_count?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          fail_count?: number
          host?: string
          selectors?: Json
          source?: string
          success_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          created_at: string
          iap_event_at_ms: number | null
          id: string
          is_active: boolean
          next_billing_date: string | null
          payment_method: string | null
          plan: Database["public"]["Enums"]["subscription_plan"]
          price_monthly: number
          recipe_limit: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          iap_event_at_ms?: number | null
          id?: string
          is_active?: boolean
          next_billing_date?: string | null
          payment_method?: string | null
          plan?: Database["public"]["Enums"]["subscription_plan"]
          price_monthly?: number
          recipe_limit?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          iap_event_at_ms?: number | null
          id?: string
          is_active?: boolean
          next_billing_date?: string | null
          payment_method?: string | null
          plan?: Database["public"]["Enums"]["subscription_plan"]
          price_monthly?: number
          recipe_limit?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      welcome_emails: {
        Row: {
          created_at: string
          detail: string | null
          email: string
          sent_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          email: string
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          email?: string
          sent_at?: string | null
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
      create_blog_draft: { Args: { source_id: string }; Returns: string }
      household_state: { Args: never; Returns: Json }
      household_preferences_get: { Args: { expected_owner: string }; Returns: Json }
      household_preferences_update: { Args: { expected_owner: string; patch: Json }; Returns: Json }
      household_data_owner: { Args: never; Returns: string }
      household_create_invite: { Args: { invite_email: string }; Returns: string }
      household_accept_invite: { Args: { invite_token: string }; Returns: string }
      household_cancel_invite: { Args: never; Returns: undefined }
      household_leave_or_remove: { Args: never; Returns: undefined }
      enqueue_admin_notification: {
        Args: {
          p_body: string
          p_email: string
          p_kind: string
          p_meta?: Json
          p_title: string
          p_user_id: string
        }
        Returns: undefined
      }
      get_my_blog_emails: { Args: never; Returns: boolean }
      get_shared_recipe: {
        Args: { p_id: string }
        Returns: {
          category: string
          cook_time: number
          description: string
          id: string
          image_url: string
          ingredients: Json
          instructions: Json
          prep_time: number
          rating: number
          servings: number
          source_url: string
          title: string
        }[]
      }
      newsletter_post_stats: { Args: { p_slug: string }; Returns: Json }
      set_my_blog_emails: { Args: { p_subscribed: boolean }; Returns: boolean }
    }
    Enums: {
      storage_location:
        | "fridge"
        | "freezer"
        | "pantry"
        | "cabinet"
        | "counter"
        | "other"
      subscription_plan: "free" | "basic" | "pro" | "unlimited"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      storage_location: [
        "fridge",
        "freezer",
        "pantry",
        "cabinet",
        "counter",
        "other",
      ],
      subscription_plan: ["free", "basic", "pro", "unlimited"],
    },
  },
} as const
