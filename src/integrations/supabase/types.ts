export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string;
          admin_user_id: string | null;
          created_at: string;
          details: Json;
          id: string;
          reason: string | null;
          records_affected: number;
          target_user_id: string | null;
          voting_period_id: string | null;
        };
        Insert: {
          action: string;
          admin_user_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          reason?: string | null;
          records_affected?: number;
          target_user_id?: string | null;
          voting_period_id?: string | null;
        };
        Update: {
          action?: string;
          admin_user_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          reason?: string | null;
          records_affected?: number;
          target_user_id?: string | null;
          voting_period_id?: string | null;
        };
        Relationships: [];
      };
      admin_notifications: {
        Row: {
          created_at: string;
          id: string;
          message: string;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          message: string;
          read_at?: string | null;
          title: string;
          type?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message?: string;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      final_rankings: {
        Row: {
          approved_at: string;
          approved_by: string | null;
          calculated_position: number | null;
          created_at: string;
          final_position: number;
          id: string;
          player_id: string;
          voting_period_id: string;
        };
        Insert: {
          approved_at?: string;
          approved_by?: string | null;
          calculated_position?: number | null;
          created_at?: string;
          final_position: number;
          id?: string;
          player_id: string;
          voting_period_id: string;
        };
        Update: {
          approved_at?: string;
          approved_by?: string | null;
          calculated_position?: number | null;
          created_at?: string;
          final_position?: number;
          id?: string;
          player_id?: string;
          voting_period_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "final_rankings_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "final_rankings_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "player_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "final_rankings_voting_period_id_fkey";
            columns: ["voting_period_id"];
            isOneToOne: false;
            referencedRelation: "voting_periods";
            referencedColumns: ["id"];
          },
        ];
      };
      follow_requests: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          followee_id: string;
          follower_id: string;
          id: string;
          status: Database["public"]["Enums"]["follow_request_status"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          followee_id: string;
          follower_id: string;
          id?: string;
          status?: Database["public"]["Enums"]["follow_request_status"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          followee_id?: string;
          follower_id?: string;
          id?: string;
          status?: Database["public"]["Enums"]["follow_request_status"];
          updated_at?: string;
        };
        Relationships: [];
      };
      hall_of_fame: {
        Row: {
          created_at: string;
          id: string;
          notes: string | null;
          total_points: number | null;
          winner_id: string | null;
          winner_image: string | null;
          winner_name: string;
          year: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          total_points?: number | null;
          winner_id?: string | null;
          winner_image?: string | null;
          winner_name: string;
          year: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          total_points?: number | null;
          winner_id?: string | null;
          winner_image?: string | null;
          winner_name?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: "hall_of_fame_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "player_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hall_of_fame_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          age: number | null;
          banner_image: string | null;
          bio: string | null;
          created_at: string;
          email: string | null;
          favourite_club: string | null;
          favourite_league: string | null;
          favourite_moment: string | null;
          favourite_national_team: string | null;
          favourite_player: string | null;
          full_name: string;
          id: string;
          jersey_number: number | null;
          nickname: string | null;
          position: Database["public"]["Enums"]["player_position"] | null;
          profile_image: string | null;
          social_handle: string | null;
          updated_at: string;
          username: string;
        };
        Insert: {
          age?: number | null;
          banner_image?: string | null;
          bio?: string | null;
          created_at?: string;
          email?: string | null;
          favourite_club?: string | null;
          favourite_league?: string | null;
          favourite_moment?: string | null;
          favourite_national_team?: string | null;
          favourite_player?: string | null;
          full_name: string;
          id: string;
          jersey_number?: number | null;
          nickname?: string | null;
          position?: Database["public"]["Enums"]["player_position"] | null;
          profile_image?: string | null;
          social_handle?: string | null;
          updated_at?: string;
          username: string;
        };
        Update: {
          age?: number | null;
          banner_image?: string | null;
          bio?: string | null;
          created_at?: string;
          email?: string | null;
          favourite_club?: string | null;
          favourite_league?: string | null;
          favourite_moment?: string | null;
          favourite_national_team?: string | null;
          favourite_player?: string | null;
          full_name?: string;
          id?: string;
          jersey_number?: number | null;
          nickname?: string | null;
          position?: Database["public"]["Enums"]["player_position"] | null;
          profile_image?: string | null;
          social_handle?: string | null;
          updated_at?: string;
          username?: string;
        };
        Relationships: [];
      };
      special_award_candidates: {
        Row: {
          award_id: string;
          created_at: string;
          id: string;
          player_id: string;
        };
        Insert: {
          award_id: string;
          created_at?: string;
          id?: string;
          player_id: string;
        };
        Update: {
          award_id?: string;
          created_at?: string;
          id?: string;
          player_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "special_award_candidates_award_id_fkey";
            columns: ["award_id"];
            isOneToOne: false;
            referencedRelation: "special_awards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "special_award_candidates_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      special_awards: {
        Row: {
          award_key: string;
          created_at: string;
          description: string | null;
          eligibility_max_age: number | null;
          eligibility_position:
            Database["public"]["Enums"]["player_position"] | null;
          eligibility_position_group: string | null;
          eligibility_type: string;
          id: string;
          results_visible: boolean;
          title: string;
          updated_at: string;
          voting_open: boolean;
          voting_period_id: string;
        };
        Insert: {
          award_key: string;
          created_at?: string;
          description?: string | null;
          eligibility_max_age?: number | null;
          eligibility_position?:
            Database["public"]["Enums"]["player_position"] | null;
          eligibility_position_group?: string | null;
          eligibility_type?: string;
          id?: string;
          results_visible?: boolean;
          title: string;
          updated_at?: string;
          voting_open?: boolean;
          voting_period_id: string;
        };
        Update: {
          award_key?: string;
          created_at?: string;
          description?: string | null;
          eligibility_max_age?: number | null;
          eligibility_position?:
            Database["public"]["Enums"]["player_position"] | null;
          eligibility_position_group?: string | null;
          eligibility_type?: string;
          id?: string;
          results_visible?: boolean;
          title?: string;
          updated_at?: string;
          voting_open?: boolean;
          voting_period_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "special_awards_voting_period_id_fkey";
            columns: ["voting_period_id"];
            isOneToOne: false;
            referencedRelation: "voting_periods";
            referencedColumns: ["id"];
          },
        ];
      };
      special_votes: {
        Row: {
          award_id: string;
          candidate_id: string;
          created_at: string;
          id: string;
          points: number;
          rank_position: number;
          voter_id: string;
        };
        Insert: {
          award_id: string;
          candidate_id: string;
          created_at?: string;
          id?: string;
          points: number;
          rank_position: number;
          voter_id: string;
        };
        Update: {
          award_id?: string;
          candidate_id?: string;
          created_at?: string;
          id?: string;
          points?: number;
          rank_position?: number;
          voter_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "special_votes_award_id_fkey";
            columns: ["award_id"];
            isOneToOne: false;
            referencedRelation: "special_awards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "special_votes_candidate_id_fkey";
            columns: ["candidate_id"];
            isOneToOne: false;
            referencedRelation: "special_award_candidates";
            referencedColumns: ["id"];
          },
        ];
      };
      talk_likes: {
        Row: {
          created_at: string;
          episode_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          episode_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          episode_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "talk_likes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      voter_approvals: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          rejection_reason: string | null;
          status: Database["public"]["Enums"]["voter_approval_status"];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          rejection_reason?: string | null;
          status: Database["public"]["Enums"]["voter_approval_status"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          rejection_reason?: string | null;
          status?: Database["public"]["Enums"]["voter_approval_status"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voter_approvals_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      votes: {
        Row: {
          created_at: string;
          id: string;
          points: number;
          rank_position: number;
          ranked_player_id: string;
          removal_reason: string | null;
          removed_at: string | null;
          removed_by: string | null;
          voter_id: string;
          voting_period_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          points: number;
          rank_position: number;
          ranked_player_id: string;
          removal_reason?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          voter_id: string;
          voting_period_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          points?: number;
          rank_position?: number;
          ranked_player_id?: string;
          removal_reason?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          voter_id?: string;
          voting_period_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "votes_ranked_player_id_fkey";
            columns: ["ranked_player_id"];
            isOneToOne: false;
            referencedRelation: "player_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_ranked_player_id_fkey";
            columns: ["ranked_player_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_voting_period_id_fkey";
            columns: ["voting_period_id"];
            isOneToOne: false;
            referencedRelation: "voting_periods";
            referencedColumns: ["id"];
          },
        ];
      };
      voting_periods: {
        Row: {
          announcement: string | null;
          banner_url: string | null;
          created_at: string;
          ends_at: string | null;
          id: string;
          is_active: boolean;
          results_published: boolean;
          results_visible: boolean;
          starts_at: string | null;
          title: string;
          winner_id: string | null;
          year: number;
        };
        Insert: {
          announcement?: string | null;
          banner_url?: string | null;
          created_at?: string;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          results_published?: boolean;
          results_visible?: boolean;
          starts_at?: string | null;
          title?: string;
          winner_id?: string | null;
          year: number;
        };
        Update: {
          announcement?: string | null;
          banner_url?: string | null;
          created_at?: string;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          results_published?: boolean;
          results_visible?: boolean;
          starts_at?: string | null;
          title?: string;
          winner_id?: string | null;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: "voting_periods_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "player_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "voting_periods_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      player_results: {
        Row: {
          first_place_votes: number | null;
          full_name: string | null;
          id: string | null;
          jersey_number: number | null;
          nickname: string | null;
          position: Database["public"]["Enums"]["player_position"] | null;
          profile_image: string | null;
          total_points: number | null;
          total_rankings: number | null;
        };
        Relationships: [];
      };
      player_results_by_period: {
        Row: {
          first_place_votes: number | null;
          full_name: string | null;
          id: string | null;
          jersey_number: number | null;
          nickname: string | null;
          position: Database["public"]["Enums"]["player_position"] | null;
          profile_image: string | null;
          total_points: number | null;
          total_rankings: number | null;
          voting_period_id: string | null;
          year: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_results_by_period_voting_period_id_fkey";
            columns: ["voting_period_id"];
            isOneToOne: false;
            referencedRelation: "voting_periods";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      admin_create_special_award_edition: {
        Args: { _year: number; _ends_at?: string };
        Returns: {
          award_key: string;
          award_id: string;
          period_id: string;
        }[];
      };
      admin_decide_registration: {
        Args: { _user_id: string; _decision: string; _reason?: string };
        Returns: undefined;
      };
      admin_get_ballot: {
        Args: {
          _period_id: string;
          _voter_id: string;
          _include_removed?: boolean;
        };
        Returns: {
          rank_position: number;
          player_id: string;
          full_name: string | null;
          nickname: string | null;
          player_position:
            Database["public"]["Enums"]["player_position"] | null;
          jersey_number: number | null;
          profile_image: string | null;
          points: number;
          total_points: number;
          removed_at: string | null;
          removal_reason: string | null;
        }[];
      };
      admin_get_ranking_preview: {
        Args: { _period_id: string };
        Returns: {
          player_id: string;
          full_name: string | null;
          nickname: string | null;
          player_position:
            Database["public"]["Enums"]["player_position"] | null;
          jersey_number: number | null;
          profile_image: string | null;
          total_points: number;
          first_place_votes: number;
          total_rankings: number;
          calculated_rank: number;
          calculated_row: number;
          final_position: number | null;
          approved_at: string | null;
        }[];
      };
      admin_list_player_emails: {
        Args: never;
        Returns: {
          email: string;
          id: string;
        }[];
      };
      admin_list_registration_requests: {
        Args: { _status?: string };
        Returns: {
          user_id: string;
          email: string | null;
          display_name: string;
          status: Database["public"]["Enums"]["voter_approval_status"];
          rejection_reason: string | null;
          decided_by: string | null;
          decided_at: string | null;
          created_at: string;
          updated_at: string;
        }[];
      };
      admin_list_voters: {
        Args: { _period_id: string };
        Returns: {
          voter_id: string;
          display_name: string;
          email: string | null;
          submitted_at: string;
          vote_count: number;
          total_points: number;
          ballot_rows: number;
          removed_at: string | null;
          removal_reason: string | null;
        }[];
      };
      admin_nominate_player: {
        Args: { _award_id: string; _player_id: string };
        Returns: string;
      };
      admin_preview_voter_removal: {
        Args: { _period_id: string; _voter_id: string };
        Returns: {
          vote_rows: number;
          total_points: number;
          special_vote_rows: number;
          already_removed: boolean;
        }[];
      };
      admin_remove_nominee: {
        Args: { _award_id: string; _player_id: string };
        Returns: undefined;
      };
      admin_remove_voter_ballot: {
        Args: { _period_id: string; _voter_id: string; _reason: string };
        Returns: number;
      };
      admin_reset_final_ranking: {
        Args: { _period_id: string };
        Returns: number;
      };
      admin_reset_special_votes: {
        Args: { _award_id: string };
        Returns: undefined;
      };
      admin_reset_votes: {
        Args: { _period_id: string; _reason?: string };
        Returns: number;
      };
      admin_restore_voter_ballot: {
        Args: { _period_id: string; _voter_id: string };
        Returns: number;
      };
      admin_save_final_ranking: {
        Args: { _period_id: string; _player_ids: string[] };
        Returns: number;
      };
      admin_set_all_special_award_status: {
        Args: {
          _voting_open: boolean | null;
          _results_visible: boolean | null;
        };
        Returns: number;
      };
      admin_set_special_award_eligibility: {
        Args: {
          _award_id: string;
          _eligibility_type: string;
          _max_age: number | null;
          _position: Database["public"]["Enums"]["player_position"] | null;
        };
        Returns: undefined;
      };
      admin_set_special_award_status: {
        Args: {
          _award_id: string;
          _voting_open: boolean;
          _results_visible: boolean;
        };
        Returns: undefined;
      };
      decide_follow: {
        Args: { _request_id: string; _decision: string };
        Returns: Database["public"]["Enums"]["follow_request_status"];
      };
      get_active_period_analytics: {
        Args: never;
        Returns: {
          id: string;
          full_name: string;
          nickname: string | null;
          position: Database["public"]["Enums"]["player_position"] | null;
          jersey_number: number | null;
          profile_image: string | null;
          total_points: number;
          first_place_votes: number;
          total_rankings: number;
        }[];
      };
      get_follow_counts: {
        Args: { _user_id: string };
        Returns: {
          followers: number;
          following: number;
        }[];
      };
      get_my_approval_status: {
        Args: never;
        Returns: Database["public"]["Enums"]["voter_approval_status"];
      };
      get_period_results: {
        Args: { _period_id: string };
        Returns: {
          voting_period_id: string;
          year: number;
          id: string;
          full_name: string;
          nickname: string | null;
          position: Database["public"]["Enums"]["player_position"] | null;
          jersey_number: number | null;
          profile_image: string | null;
          total_points: number;
          first_place_votes: number;
          total_rankings: number;
        }[];
      };
      get_period_vote_stats: {
        Args: { _period_id?: string };
        Returns: {
          vote_count: number;
          voter_count: number;
        }[];
      };
      get_player_period_rank: {
        Args: { _player_id: string; _period_id: string };
        Returns: {
          rank: number;
          total_points: number;
          first_place_votes: number;
          total_rankings: number;
        }[];
      };
      get_special_award_results: {
        Args: { _award_id: string };
        Returns: {
          award_id: string;
          candidate_id: string;
          id: string;
          full_name: string;
          nickname: string | null;
          player_position:
            Database["public"]["Enums"]["player_position"] | null;
          jersey_number: number | null;
          profile_image: string | null;
          total_points: number;
          first_place_votes: number;
          total_rankings: number;
        }[];
      };
      get_special_award_stats: {
        Args: { _award_id: string };
        Returns: {
          vote_count: number;
          voter_count: number;
        }[];
      };
      get_talk_like_count: {
        Args: { _episode_id: string };
        Returns: number;
      };
      has_voted_in_period: { Args: { _period_id: string }; Returns: boolean };
      is_profile_visible: {
        Args: { _user_id: string };
        Returns: boolean;
      };
      is_period_results_visible: {
        Args: { _period_id: string };
        Returns: boolean;
      };
      is_special_award_results_visible: {
        Args: { _award_id: string };
        Returns: boolean;
      };
      list_visible_profiles: {
        Args: never;
        Returns: {
          id: string;
          username: string;
          full_name: string;
          nickname: string | null;
          position: Database["public"]["Enums"]["player_position"] | null;
          jersey_number: number | null;
          profile_image: string | null;
        }[];
      };
      remove_follow: {
        Args: { _followee: string };
        Returns: undefined;
      };
      request_follow: {
        Args: { _followee: string };
        Returns: Database["public"]["Enums"]["follow_request_status"];
      };
      submit_main_ballot: {
        Args: { _period_id: string; _player_ids: string[] };
        Returns: undefined;
      };
      submit_special_ballot: {
        Args: { _award_id: string; _ranked_candidate_ids: string[] };
        Returns: undefined;
      };
    };
    Enums: {
      app_role: "admin" | "user";
      follow_request_status: "pending" | "approved" | "rejected";
      player_position:
        "Goalkeeper" | "Defender" | "Midfielder" | "Winger" | "Striker";
      voter_approval_status: "pending" | "approved" | "rejected";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      follow_request_status: ["pending", "approved", "rejected"],
      player_position: [
        "Goalkeeper",
        "Defender",
        "Midfielder",
        "Winger",
        "Striker",
      ],
      voter_approval_status: ["pending", "approved", "rejected"],
    },
  },
} as const;
