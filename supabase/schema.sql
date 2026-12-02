-- MyStudent Supabase Complete Consolidated SQL (Migraciones 0001 -> 0004)
-- Puedes ejecutar este archivo directamente en Supabase -> SQL Editor, o usar: npm run db:migrate

-- ============================================================================
-- MIGRATION: 202601010001_initial_schema.sql
-- ============================================================================
-- MyStudent Supabase Migration 0001: Esquema Relacional Completo (31 tablas)
-- Compatible con Supabase PostgreSQL (Plan Gratuito)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS "public"."achievements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"icon" text NOT NULL,
	"condition_type" text NOT NULL,
	"condition_target" integer DEFAULT 1 NOT NULL,
	"xp_reward" integer DEFAULT 50 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "achievements_slug_unique" UNIQUE("slug")
);

CREATE TABLE IF NOT EXISTS "public"."admin_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"event_type" text DEFAULT 'PERSONAL' NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone,
	"all_day" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."class_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_id" uuid NOT NULL,
	"code" text NOT NULL,
	"created_by" uuid NOT NULL,
	"is_revoked" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"max_uses" integer,
	"use_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_invitations_code_unique" UNIQUE("code")
);

CREATE TABLE IF NOT EXISTS "public"."class_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'MEMBER' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."classes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"education_level" text DEFAULT 'ESO' NOT NULL,
	"course" text DEFAULT '' NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."conversation_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text DEFAULT 'DIRECT' NOT NULL,
	"group_id" uuid,
	"direct_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_direct_key_unique" UNIQUE("direct_key")
);

CREATE TABLE IF NOT EXISTS "public"."exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid,
	"title" text NOT NULL,
	"exam_date" timestamp with time zone NOT NULL,
	"exam_time" text,
	"description" text DEFAULT '' NOT NULL,
	"syllabus" text DEFAULT '' NOT NULL,
	"prep_status" text DEFAULT 'NOT_STARTED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."friendships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_id" uuid NOT NULL,
	"addressee_id" uuid NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."grades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"assessment_name" text NOT NULL,
	"score" double precision NOT NULL,
	"max_score" double precision DEFAULT 10 NOT NULL,
	"graded_at" timestamp with time zone NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."group_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"code" text NOT NULL,
	"created_by" uuid NOT NULL,
	"invited_user_id" uuid,
	"is_revoked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_invitations_code_unique" UNIQUE("code")
);

CREATE TABLE IF NOT EXISTS "public"."group_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'MEMBER' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."missions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"frequency" text NOT NULL,
	"action_type" text NOT NULL,
	"target_count" integer DEFAULT 1 NOT NULL,
	"xp_reward" integer DEFAULT 30 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "missions_slug_unique" UNIQUE("slug")
);

CREATE TABLE IF NOT EXISTS "public"."moderation_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"moderator_id" uuid NOT NULL,
	"target_user_id" uuid,
	"report_id" uuid,
	"action_type" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"category" text DEFAULT 'General' NOT NULL,
	"attachment_url" text,
	"attachment_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link_path" text,
	"is_read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."platform_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_settings_key_unique" UNIQUE("key")
);

CREATE TABLE IF NOT EXISTS "public"."profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"username" text,
	"first_name" text DEFAULT '' NOT NULL,
	"last_name" text DEFAULT '' NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"avatar_url" text,
	"education_level" text DEFAULT 'ESO' NOT NULL,
	"course" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'STUDENT' NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"rank_title" text DEFAULT 'Aprendiz' NOT NULL,
	"streak_days" integer DEFAULT 0 NOT NULL,
	"featured_achievement_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"preferred_locale" text DEFAULT 'es' NOT NULL,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_uid_unique" UNIQUE("uid"),
	CONSTRAINT "profiles_username_unique" UNIQUE("username")
);

CREATE TABLE IF NOT EXISTS "public"."reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"resolved_by" uuid,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."study_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"image_url" text,
	"owner_id" uuid NOT NULL,
	"conversation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"class_id" uuid,
	"name" text NOT NULL,
	"color" text DEFAULT '#2563EB' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."support_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"body" text NOT NULL,
	"is_internal_note" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"category" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"assigned_to" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject_id" uuid,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"due_date" timestamp with time zone,
	"priority" text DEFAULT 'MEDIUM' NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"completed_at" timestamp with time zone,
	"xp_awarded" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."uploaded_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"bucket" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data_base64" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."user_achievements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"achievement_id" uuid NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."user_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blocker_id" uuid NOT NULL,
	"blocked_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."user_missions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"mission_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone,
	"claimed_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "public"."xp_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN ALTER TABLE "public"."admin_logs" ADD CONSTRAINT "admin_logs_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."calendar_events" ADD CONSTRAINT "calendar_events_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."calendar_events" ADD CONSTRAINT "calendar_events_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."class_invitations" ADD CONSTRAINT "class_invitations_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."class_invitations" ADD CONSTRAINT "class_invitations_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."class_members" ADD CONSTRAINT "class_members_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."class_members" ADD CONSTRAINT "class_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."classes" ADD CONSTRAINT "classes_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."conversation_members" ADD CONSTRAINT "conversation_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."conversations" ADD CONSTRAINT "conversations_group_id_study_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."study_groups"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."exams" ADD CONSTRAINT "exams_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."exams" ADD CONSTRAINT "exams_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."friendships" ADD CONSTRAINT "friendships_requester_id_profiles_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."friendships" ADD CONSTRAINT "friendships_addressee_id_profiles_id_fk" FOREIGN KEY ("addressee_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."grades" ADD CONSTRAINT "grades_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."grades" ADD CONSTRAINT "grades_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."group_invitations" ADD CONSTRAINT "group_invitations_group_id_study_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."study_groups"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."group_invitations" ADD CONSTRAINT "group_invitations_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."group_invitations" ADD CONSTRAINT "group_invitations_invited_user_id_profiles_id_fk" FOREIGN KEY ("invited_user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."group_members" ADD CONSTRAINT "group_members_group_id_study_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."study_groups"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."group_members" ADD CONSTRAINT "group_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."messages" ADD CONSTRAINT "messages_sender_id_profiles_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."moderation_actions" ADD CONSTRAINT "moderation_actions_moderator_id_profiles_id_fk" FOREIGN KEY ("moderator_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."moderation_actions" ADD CONSTRAINT "moderation_actions_target_user_id_profiles_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."moderation_actions" ADD CONSTRAINT "moderation_actions_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."platform_settings" ADD CONSTRAINT "platform_settings_updated_by_profiles_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."reports" ADD CONSTRAINT "reports_reporter_id_profiles_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."reports" ADD CONSTRAINT "reports_resolved_by_profiles_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."study_groups" ADD CONSTRAINT "study_groups_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."subjects" ADD CONSTRAINT "subjects_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."support_messages" ADD CONSTRAINT "support_messages_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."support_messages" ADD CONSTRAINT "support_messages_sender_id_profiles_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."support_tickets" ADD CONSTRAINT "support_tickets_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."support_tickets" ADD CONSTRAINT "support_tickets_assigned_to_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."tasks" ADD CONSTRAINT "tasks_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."tasks" ADD CONSTRAINT "tasks_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."uploaded_files" ADD CONSTRAINT "uploaded_files_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."user_achievements" ADD CONSTRAINT "user_achievements_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."user_achievements" ADD CONSTRAINT "user_achievements_achievement_id_achievements_id_fk" FOREIGN KEY ("achievement_id") REFERENCES "public"."achievements"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_profiles_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."user_blocks" ADD CONSTRAINT "user_blocks_blocked_id_profiles_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."user_missions" ADD CONSTRAINT "user_missions_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."user_missions" ADD CONSTRAINT "user_missions_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "public"."xp_transactions" ADD CONSTRAINT "xp_transactions_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "admin_logs_created_idx" ON "public"."admin_logs" USING btree ("created_at");
CREATE INDEX IF NOT EXISTS "calendar_events_user_start_idx" ON "public"."calendar_events" USING btree ("user_id","start_at");
CREATE INDEX IF NOT EXISTS "class_invitations_class_idx" ON "public"."class_invitations" USING btree ("class_id");
CREATE UNIQUE INDEX IF NOT EXISTS "class_members_unique_idx" ON "public"."class_members" USING btree ("class_id","user_id");
CREATE INDEX IF NOT EXISTS "class_members_user_idx" ON "public"."class_members" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "classes_owner_idx" ON "public"."classes" USING btree ("owner_id");
CREATE UNIQUE INDEX IF NOT EXISTS "conversation_members_unique_idx" ON "public"."conversation_members" USING btree ("conversation_id","user_id");
CREATE INDEX IF NOT EXISTS "conversation_members_user_idx" ON "public"."conversation_members" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "conversations_group_idx" ON "public"."conversations" USING btree ("group_id");
CREATE INDEX IF NOT EXISTS "exams_user_date_idx" ON "public"."exams" USING btree ("user_id","exam_date");
CREATE UNIQUE INDEX IF NOT EXISTS "friendships_pair_unique_idx" ON "public"."friendships" USING btree ("requester_id","addressee_id");
CREATE INDEX IF NOT EXISTS "friendships_addressee_idx" ON "public"."friendships" USING btree ("addressee_id","status");
CREATE INDEX IF NOT EXISTS "grades_user_subject_idx" ON "public"."grades" USING btree ("user_id","subject_id");
CREATE INDEX IF NOT EXISTS "group_invitations_group_idx" ON "public"."group_invitations" USING btree ("group_id");
CREATE UNIQUE INDEX IF NOT EXISTS "group_members_unique_idx" ON "public"."group_members" USING btree ("group_id","user_id");
CREATE INDEX IF NOT EXISTS "group_members_user_idx" ON "public"."group_members" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "messages_conv_created_idx" ON "public"."messages" USING btree ("conversation_id","created_at");
CREATE INDEX IF NOT EXISTS "moderation_actions_created_idx" ON "public"."moderation_actions" USING btree ("created_at");
CREATE INDEX IF NOT EXISTS "notes_user_cat_idx" ON "public"."notes" USING btree ("user_id","category");
CREATE INDEX IF NOT EXISTS "notifications_user_read_idx" ON "public"."notifications" USING btree ("user_id","is_read","created_at");
CREATE INDEX IF NOT EXISTS "profiles_username_idx" ON "public"."profiles" USING btree ("username");
CREATE INDEX IF NOT EXISTS "profiles_xp_idx" ON "public"."profiles" USING btree ("xp");
CREATE INDEX IF NOT EXISTS "profiles_role_idx" ON "public"."profiles" USING btree ("role");
CREATE INDEX IF NOT EXISTS "reports_status_idx" ON "public"."reports" USING btree ("status","created_at");
CREATE INDEX IF NOT EXISTS "study_groups_owner_idx" ON "public"."study_groups" USING btree ("owner_id");
CREATE INDEX IF NOT EXISTS "subjects_user_idx" ON "public"."subjects" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "support_messages_ticket_idx" ON "public"."support_messages" USING btree ("ticket_id","created_at");
CREATE INDEX IF NOT EXISTS "support_tickets_user_idx" ON "public"."support_tickets" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "support_tickets_status_idx" ON "public"."support_tickets" USING btree ("status");
CREATE INDEX IF NOT EXISTS "tasks_user_status_idx" ON "public"."tasks" USING btree ("user_id","status");
CREATE INDEX IF NOT EXISTS "tasks_due_date_idx" ON "public"."tasks" USING btree ("due_date");
CREATE INDEX IF NOT EXISTS "uploaded_files_owner_bucket_idx" ON "public"."uploaded_files" USING btree ("owner_id","bucket");
CREATE UNIQUE INDEX IF NOT EXISTS "user_achievements_unique_idx" ON "public"."user_achievements" USING btree ("user_id","achievement_id");
CREATE UNIQUE INDEX IF NOT EXISTS "user_blocks_pair_unique_idx" ON "public"."user_blocks" USING btree ("blocker_id","blocked_id");
CREATE UNIQUE INDEX IF NOT EXISTS "user_missions_unique_idx" ON "public"."user_missions" USING btree ("user_id","mission_id","period_key");
CREATE UNIQUE INDEX IF NOT EXISTS "xp_transactions_idempotent_idx" ON "public"."xp_transactions" USING btree ("user_id","source_type","source_id");
CREATE INDEX IF NOT EXISTS "xp_transactions_user_created_idx" ON "public"."xp_transactions" USING btree ("user_id","created_at");

-- ============================================================================
-- MIGRATION: 202601010002_rls_policies.sql
-- ============================================================================
-- MyStudent Supabase Migration 0002: Funciones de seguridad y Políticas RLS completas (31 tablas)
-- Garantiza aislamiento estricto de datos privados por usuario autenticado y control de roles en servidor.

-- 1. Funciones auxiliares de autorización (SECURITY DEFINER con search_path fijo)
CREATE OR REPLACE FUNCTION public.my_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.profiles
  WHERE uid = auth.uid()::text
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE uid = auth.uid()::text
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() IN ('ADMIN', 'MODERATOR'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.my_role() = 'ADMIN', false);
$$;

CREATE OR REPLACE FUNCTION public.is_class_member(p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_members
    WHERE class_id = p_class_id AND user_id = public.my_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_class_admin(p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_members
    WHERE class_id = p_class_id
      AND user_id = public.my_profile_id()
      AND role IN ('OWNER', 'ADMIN')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = public.my_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_admin(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id
      AND user_id = public.my_profile_id()
      AND role IN ('OWNER', 'ADMIN')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conv_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conv_id AND user_id = public.my_profile_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.are_blocked(p_user_a uuid, p_user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = p_user_a AND blocked_id = p_user_b)
       OR (blocker_id = p_user_b AND blocked_id = p_user_a)
  );
$$;

-- 2. Protección anti-escalación de rol, estado y XP en profiles
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Permitir cambios cuando actúa el servidor / service_role / postgres o un ADMIN verificado
  IF current_user IN ('postgres', 'service_role') OR auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'STUDENT';
    NEW.status := 'ACTIVE';
    NEW.xp := 0;
    NEW.level := 1;
    NEW.rank_title := 'Aprendiz';
    NEW.streak_days := 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.xp IS DISTINCT FROM OLD.xp
       OR NEW.level IS DISTINCT FROM OLD.level
       OR NEW.rank_title IS DISTINCT FROM OLD.rank_title THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- 3. Activar RLS en todas las tablas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_files ENABLE ROW LEVEL SECURITY;

-- ==================== PROFILES ====================
DROP POLICY IF EXISTS "profiles_select_own_or_active" ON public.profiles;
CREATE POLICY "profiles_select_own_or_active" ON public.profiles
FOR SELECT TO authenticated
USING (
  uid = auth.uid()::text
  OR (onboarding_completed = true AND status = 'ACTIVE')
  OR public.is_staff()
);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (uid = auth.uid()::text);

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
FOR UPDATE TO authenticated
USING (uid = auth.uid()::text OR public.is_admin())
WITH CHECK (uid = auth.uid()::text OR public.is_admin());

-- ==================== MÓDULO ACADÉMICO PRIVADO ====================
-- Subjects
DROP POLICY IF EXISTS "subjects_own_all" ON public.subjects;
CREATE POLICY "subjects_own_all" ON public.subjects
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Tasks
DROP POLICY IF EXISTS "tasks_own_all" ON public.tasks;
CREATE POLICY "tasks_own_all" ON public.tasks
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Exams
DROP POLICY IF EXISTS "exams_own_all" ON public.exams;
CREATE POLICY "exams_own_all" ON public.exams
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Calendar Events
DROP POLICY IF EXISTS "calendar_events_own_all" ON public.calendar_events;
CREATE POLICY "calendar_events_own_all" ON public.calendar_events
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Notes
DROP POLICY IF EXISTS "notes_own_all" ON public.notes;
CREATE POLICY "notes_own_all" ON public.notes
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Grades
DROP POLICY IF EXISTS "grades_own_all" ON public.grades;
CREATE POLICY "grades_own_all" ON public.grades
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- ==================== CLASES Y GRUPOS ====================
-- Classes
DROP POLICY IF EXISTS "classes_select_member_or_admin" ON public.classes;
CREATE POLICY "classes_select_member_or_admin" ON public.classes
FOR SELECT TO authenticated
USING (public.is_class_member(id) OR owner_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "classes_insert_authenticated" ON public.classes;
CREATE POLICY "classes_insert_authenticated" ON public.classes
FOR INSERT TO authenticated
WITH CHECK (owner_id = public.my_profile_id());

DROP POLICY IF EXISTS "classes_update_owner_or_admin" ON public.classes;
CREATE POLICY "classes_update_owner_or_admin" ON public.classes
FOR UPDATE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_class_admin(id) OR public.is_admin())
WITH CHECK (owner_id = public.my_profile_id() OR public.is_class_admin(id) OR public.is_admin());

DROP POLICY IF EXISTS "classes_delete_owner_or_admin" ON public.classes;
CREATE POLICY "classes_delete_owner_or_admin" ON public.classes
FOR DELETE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_admin());

-- Class Members
DROP POLICY IF EXISTS "class_members_select_member" ON public.class_members;
CREATE POLICY "class_members_select_member" ON public.class_members
FOR SELECT TO authenticated
USING (public.is_class_member(class_id) OR public.is_admin());

DROP POLICY IF EXISTS "class_members_delete_self_or_admin" ON public.class_members;
CREATE POLICY "class_members_delete_self_or_admin" ON public.class_members
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id() OR public.is_class_admin(class_id) OR public.is_admin());

-- Class Invitations
DROP POLICY IF EXISTS "class_invitations_manage_admin" ON public.class_invitations;
CREATE POLICY "class_invitations_manage_admin" ON public.class_invitations
FOR ALL TO authenticated
USING (public.is_class_admin(class_id) OR public.is_admin())
WITH CHECK (public.is_class_admin(class_id) OR public.is_admin());

-- Study Groups
DROP POLICY IF EXISTS "study_groups_select_member_or_admin" ON public.study_groups;
CREATE POLICY "study_groups_select_member_or_admin" ON public.study_groups
FOR SELECT TO authenticated
USING (public.is_group_member(id) OR owner_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "study_groups_insert_owner" ON public.study_groups;
CREATE POLICY "study_groups_insert_owner" ON public.study_groups
FOR INSERT TO authenticated
WITH CHECK (owner_id = public.my_profile_id());

DROP POLICY IF EXISTS "study_groups_update_admin" ON public.study_groups;
CREATE POLICY "study_groups_update_admin" ON public.study_groups
FOR UPDATE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_group_admin(id) OR public.is_admin())
WITH CHECK (owner_id = public.my_profile_id() OR public.is_group_admin(id) OR public.is_admin());

DROP POLICY IF EXISTS "study_groups_delete_owner_or_admin" ON public.study_groups;
CREATE POLICY "study_groups_delete_owner_or_admin" ON public.study_groups
FOR DELETE TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_admin());

-- Group Members
DROP POLICY IF EXISTS "group_members_select_member" ON public.group_members;
CREATE POLICY "group_members_select_member" ON public.group_members
FOR SELECT TO authenticated
USING (public.is_group_member(group_id) OR public.is_admin());

DROP POLICY IF EXISTS "group_members_delete_self_or_admin" ON public.group_members;
CREATE POLICY "group_members_delete_self_or_admin" ON public.group_members
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id() OR public.is_group_admin(group_id) OR public.is_admin());

-- Group Invitations
DROP POLICY IF EXISTS "group_invitations_manage_admin" ON public.group_invitations;
CREATE POLICY "group_invitations_manage_admin" ON public.group_invitations
FOR ALL TO authenticated
USING (public.is_group_admin(group_id) OR invited_user_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (public.is_group_admin(group_id) OR public.is_admin());

-- ==================== SOCIAL Y MENSAJERÍA ====================
-- Friendships
DROP POLICY IF EXISTS "friendships_own_parties" ON public.friendships;
CREATE POLICY "friendships_own_parties" ON public.friendships
FOR ALL TO authenticated
USING (requester_id = public.my_profile_id() OR addressee_id = public.my_profile_id())
WITH CHECK (
  (requester_id = public.my_profile_id() OR addressee_id = public.my_profile_id())
  AND NOT public.are_blocked(requester_id, addressee_id)
);

-- User Blocks
DROP POLICY IF EXISTS "user_blocks_own" ON public.user_blocks;
CREATE POLICY "user_blocks_own" ON public.user_blocks
FOR ALL TO authenticated
USING (blocker_id = public.my_profile_id())
WITH CHECK (blocker_id = public.my_profile_id());

-- Conversations
DROP POLICY IF EXISTS "conversations_select_member" ON public.conversations;
CREATE POLICY "conversations_select_member" ON public.conversations
FOR SELECT TO authenticated
USING (public.is_conversation_member(id));

-- Conversation Members
DROP POLICY IF EXISTS "conversation_members_select_member" ON public.conversation_members;
CREATE POLICY "conversation_members_select_member" ON public.conversation_members
FOR SELECT TO authenticated
USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "conversation_members_update_own_read" ON public.conversation_members;
CREATE POLICY "conversation_members_update_own_read" ON public.conversation_members
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

-- Messages
DROP POLICY IF EXISTS "messages_select_member" ON public.messages;
CREATE POLICY "messages_select_member" ON public.messages
FOR SELECT TO authenticated
USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "messages_insert_member" ON public.messages;
CREATE POLICY "messages_insert_member" ON public.messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = public.my_profile_id()
  AND public.is_conversation_member(conversation_id)
);

-- ==================== GAMIFICACIÓN (SOLO LECTURA PARA USUARIOS) ====================
DROP POLICY IF EXISTS "achievements_public_read" ON public.achievements;
CREATE POLICY "achievements_public_read" ON public.achievements
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "user_achievements_read_own_or_public" ON public.user_achievements;
CREATE POLICY "user_achievements_read_own_or_public" ON public.user_achievements
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "missions_public_read" ON public.missions;
CREATE POLICY "missions_public_read" ON public.missions
FOR SELECT TO authenticated
USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "user_missions_own_read" ON public.user_missions;
CREATE POLICY "user_missions_own_read" ON public.user_missions
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "xp_transactions_own_read" ON public.xp_transactions;
CREATE POLICY "xp_transactions_own_read" ON public.xp_transactions
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

-- ==================== NOTIFICACIONES, MODERACIÓN Y SOPORTE ====================
-- Notifications
DROP POLICY IF EXISTS "notifications_own_manage" ON public.notifications;
CREATE POLICY "notifications_own_manage" ON public.notifications
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notifications_own_update" ON public.notifications;
CREATE POLICY "notifications_own_update" ON public.notifications
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notifications_own_delete" ON public.notifications;
CREATE POLICY "notifications_own_delete" ON public.notifications
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id());

-- Reports
DROP POLICY IF EXISTS "reports_insert_own" ON public.reports;
CREATE POLICY "reports_insert_own" ON public.reports
FOR INSERT TO authenticated
WITH CHECK (reporter_id = public.my_profile_id());

DROP POLICY IF EXISTS "reports_select_own_or_staff" ON public.reports;
CREATE POLICY "reports_select_own_or_staff" ON public.reports
FOR SELECT TO authenticated
USING (reporter_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "reports_update_staff" ON public.reports;
CREATE POLICY "reports_update_staff" ON public.reports
FOR UPDATE TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Moderation Actions
DROP POLICY IF EXISTS "moderation_actions_staff_only" ON public.moderation_actions;
CREATE POLICY "moderation_actions_staff_only" ON public.moderation_actions
FOR ALL TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Support Tickets
DROP POLICY IF EXISTS "support_tickets_own_or_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_own_or_staff" ON public.support_tickets
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "support_tickets_insert_own" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_own" ON public.support_tickets
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "support_tickets_update_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_update_staff" ON public.support_tickets
FOR UPDATE TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

-- Support Messages (oculta notas internas a estudiantes)
DROP POLICY IF EXISTS "support_messages_select_own_non_internal_or_staff" ON public.support_messages;
CREATE POLICY "support_messages_select_own_non_internal_or_staff" ON public.support_messages
FOR SELECT TO authenticated
USING (
  public.is_staff()
  OR (
    is_internal_note = false
    AND EXISTS (
      SELECT 1 FROM public.support_tickets st
      WHERE st.id = ticket_id AND st.user_id = public.my_profile_id()
    )
  )
);

DROP POLICY IF EXISTS "support_messages_insert_own_or_staff" ON public.support_messages;
CREATE POLICY "support_messages_insert_own_or_staff" ON public.support_messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = public.my_profile_id()
  AND (
    public.is_staff()
    OR (
      is_internal_note = false
      AND EXISTS (
        SELECT 1 FROM public.support_tickets st
        WHERE st.id = ticket_id AND st.user_id = public.my_profile_id()
      )
    )
  )
);

-- Admin Logs & Platform Settings
DROP POLICY IF EXISTS "admin_logs_admin_only" ON public.admin_logs;
CREATE POLICY "admin_logs_admin_only" ON public.admin_logs
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "platform_settings_read_all_write_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_read_all_write_admin" ON public.platform_settings
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "platform_settings_admin_write" ON public.platform_settings;
CREATE POLICY "platform_settings_admin_write" ON public.platform_settings
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Uploaded Files
DROP POLICY IF EXISTS "uploaded_files_own_or_admin" ON public.uploaded_files;
CREATE POLICY "uploaded_files_own_or_admin" ON public.uploaded_files
FOR ALL TO authenticated
USING (owner_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (owner_id = public.my_profile_id() OR public.is_admin());

-- ============================================================================
-- MIGRATION: 202601010003_realtime_triggers_storage.sql
-- ============================================================================
-- MyStudent Supabase Migration 0003: Triggers updated_at, Supabase Realtime y Buckets de Storage

-- 1. Función y triggers para mantener updated_at actualizado automáticamente
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'subjects',
    'tasks',
    'exams',
    'calendar_events',
    'notes',
    'grades',
    'classes',
    'study_groups',
    'friendships',
    'conversations',
    'reports',
    'support_tickets',
    'platform_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- 2. Habilitar Supabase Realtime para mensajería en tiempo real y notificaciones (Plan Gratuito)
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 3. Buckets opcionales de Supabase Storage (avatars, groups, notes) con límite de 2 MB
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      ('avatars', 'avatars', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']),
      ('groups', 'groups', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']),
      ('notes', 'notes', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "mystudent_public_avatars_groups_read" ON storage.objects;
    CREATE POLICY "mystudent_public_avatars_groups_read" ON storage.objects
    FOR SELECT TO public
    USING (bucket_id IN ('avatars', 'groups'));

    DROP POLICY IF EXISTS "mystudent_auth_upload_own_folder" ON storage.objects;
    CREATE POLICY "mystudent_auth_upload_own_folder" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
      bucket_id IN ('avatars', 'groups', 'notes')
      AND (storage.foldername(name))[1] = auth.uid()::text
    );

    DROP POLICY IF EXISTS "mystudent_auth_read_own_notes" ON storage.objects;
    CREATE POLICY "mystudent_auth_read_own_notes" ON storage.objects
    FOR SELECT TO authenticated
    USING (
      bucket_id = 'notes'
      AND (storage.foldername(name))[1] = auth.uid()::text
    );

    DROP POLICY IF EXISTS "mystudent_auth_delete_own_files" ON storage.objects;
    CREATE POLICY "mystudent_auth_delete_own_files" ON storage.objects
    FOR DELETE TO authenticated
    USING (
      bucket_id IN ('avatars', 'groups', 'notes')
      AND (storage.foldername(name))[1] = auth.uid()::text
    );
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END $$;

-- ============================================================================
-- MIGRATION: 202601010004_seed_catalogs.sql
-- ============================================================================
-- MyStudent Supabase Migration 0004: Catálogos estructurales del sistema (Logros, Misiones, Configuración)
-- No inserta ningún usuario, clase, mensaje ni dato académico ficticio.

INSERT INTO public.achievements (slug, name, description, icon, condition_type, condition_target, xp_reward)
VALUES
  ('first-task', 'Primer paso académico', 'Completa tu primera tarea registrada en MyStudent.', 'CheckCircle2', 'TASKS_COMPLETED', 1, 40),
  ('task-master-10', 'Constancia en marcha', 'Completa 10 tareas académicas.', 'Flame', 'TASKS_COMPLETED', 10, 120),
  ('first-note', 'Cronista de clase', 'Guarda tu primer apunte personal.', 'BookOpen', 'NOTES_CREATED', 1, 35),
  ('note-archivist-5', 'Biblioteca personal', 'Crea 5 apuntes organizados por asignatura.', 'Library', 'NOTES_CREATED', 5, 100),
  ('planner-pro', 'Agenda ordenada', 'Planifica 3 eventos en tu calendario académico.', 'CalendarCheck', 'EVENTS_CREATED', 3, 60),
  ('class-collaborator', 'Compañero de aula', 'Únete o crea tu primera clase en MyStudent.', 'GraduationCap', 'CLASSES_JOINED', 1, 50)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.missions (slug, title, description, frequency, action_type, target_count, xp_reward, is_active)
VALUES
  ('daily-complete-task', 'Productividad diaria', 'Completa 1 tarea pendiente hoy.', 'DAILY', 'COMPLETE_TASK', 1, 30, true),
  ('daily-create-note', 'Resumen del día', 'Redacta o guarda 1 apunte hoy.', 'DAILY', 'CREATE_NOTE', 1, 25, true),
  ('weekly-five-tasks', 'Ritmo semanal', 'Completa 5 tareas a lo largo de esta semana.', 'WEEKLY', 'COMPLETE_TASK', 5, 110, true),
  ('weekly-calendar-plan', 'Semana planificada', 'Registra 2 eventos de estudio en tu calendario.', 'WEEKLY', 'ORGANIZE_CALENDAR', 2, 65, true),
  ('special-first-grade', 'Seguimiento de notas', 'Registra tu primera calificación académica.', 'SPECIAL', 'RECORD_GRADE', 1, 50, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.platform_settings (key, value)
VALUES (
  'general',
  '{"allowRegistration": true, "maintenanceMode": false, "maxUploadSizeMb": 2, "defaultLocale": "es"}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

-- Procedimiento seguro para promover al primer administrador después de registrarse:
-- UPDATE public.profiles SET role = 'ADMIN' WHERE email = 'tu-correo@ejemplo.com';

-- ============================================================================
-- MIGRATION: 202601010005_phase_a_productivity.sql
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS schedule_show_weekends boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.class_schedule_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name text NOT NULL,
  day_of_week integer NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time text NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text NOT NULL CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND end_time > start_time),
  classroom text NOT NULL DEFAULT '',
  teacher text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#2563EB',
  notes text NOT NULL DEFAULT '',
  external_provider text,
  external_calendar_id text,
  external_event_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS class_schedule_user_day_idx
  ON public.class_schedule_entries (user_id, day_of_week, start_time);

CREATE TABLE IF NOT EXISTS public.study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED')),
  started_at timestamptz NOT NULL DEFAULT now(),
  last_resumed_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  accumulated_seconds integer NOT NULL DEFAULT 0 CHECK (accumulated_seconds >= 0),
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  xp_awarded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_sessions_user_started_idx
  ON public.study_sessions (user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS study_sessions_user_status_idx
  ON public.study_sessions (user_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS study_sessions_one_open_per_user_idx
  ON public.study_sessions (user_id)
  WHERE status IN ('ACTIVE', 'PAUSED');

CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('TASK', 'EXAM', 'EVENT', 'STUDY', 'GOAL')),
  target_id uuid,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL,
  message text NOT NULL DEFAULT '',
  target_at timestamptz,
  offset_minutes integer NOT NULL DEFAULT 0 CHECK (offset_minutes >= 0),
  frequency text NOT NULL DEFAULT 'ONCE' CHECK (frequency IN ('ONCE', 'DAILY', 'WEEKLY')),
  next_trigger_at timestamptz,
  last_triggered_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  push_prepared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reminders_user_active_idx
  ON public.reminders (user_id, is_active, next_trigger_at);

CREATE INDEX IF NOT EXISTS reminders_target_idx
  ON public.reminders (user_id, reminder_type, target_id);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL DEFAULT '',
  auth_secret text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_user_endpoint_idx
  ON public.push_subscriptions (user_id, endpoint);

ALTER TABLE public.class_schedule_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "class_schedule_entries_own_all" ON public.class_schedule_entries;
CREATE POLICY "class_schedule_entries_own_all" ON public.class_schedule_entries
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "study_sessions_own_all" ON public.study_sessions;
CREATE POLICY "study_sessions_own_all" ON public.study_sessions
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "reminders_own_all" ON public.reminders;
CREATE POLICY "reminders_own_all" ON public.reminders
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "push_subscriptions_own_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_all" ON public.push_subscriptions
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'class_schedule_entries',
    'study_sessions',
    'reminders',
    'push_subscriptions'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;

INSERT INTO public.achievements (slug, name, description, icon, condition_type, condition_target, xp_reward)
VALUES
  ('first-study-session', 'Primera sesión enfocada', 'Completa tu primera sesión de estudio cronometrada.', 'Clock', 'STUDY_MINUTES', 1, 35),
  ('study-dedicated-120', 'Constancia de estudio', 'Acumula 2 horas reales de estudio registradas.', 'Flame', 'STUDY_MINUTES', 120, 100)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.missions (slug, title, description, frequency, action_type, target_count, xp_reward, is_active)
VALUES
  ('daily-study-session', 'Sesión de enfoque diaria', 'Completa al menos 1 sesión de estudio registrada hoy.', 'DAILY', 'STUDY_SESSION', 1, 35, true)
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- MIGRATION: 202601010006_phase_b_community.sql
-- ============================================================================
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'PRIVATE'
  CHECK (visibility IN ('PRIVATE', 'SHARED'));

CREATE TABLE IF NOT EXISTS public.note_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  share_target_type text NOT NULL CHECK (share_target_type IN ('USER', 'GROUP', 'CLASS')),
  target_id uuid NOT NULL,
  permission text NOT NULL DEFAULT 'READ_ONLY' CHECK (permission IN ('READ_ONLY', 'DOWNLOAD')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS note_shares_unique_target_idx
  ON public.note_shares (note_id, share_target_type, target_id);
CREATE INDEX IF NOT EXISTS note_shares_target_idx
  ON public.note_shares (share_target_type, target_id);

CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('GLOBAL', 'FRIENDS', 'PRIVATE', 'GROUP', 'CLASS')),
  group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  content text NOT NULL,
  image_url text,
  attachment_url text,
  attachment_name text,
  is_pinned boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posts_scope_integrity_chk CHECK (
    (scope_type = 'GROUP' AND group_id IS NOT NULL AND class_id IS NULL)
    OR (scope_type = 'CLASS' AND class_id IS NOT NULL AND group_id IS NULL)
    OR (scope_type IN ('GLOBAL', 'FRIENDS', 'PRIVATE') AND group_id IS NULL AND class_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS posts_scope_created_idx
  ON public.posts (scope_type, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_author_created_idx
  ON public.posts (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_group_created_idx
  ON public.posts (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS posts_class_created_idx
  ON public.posts (class_id, created_at DESC) WHERE class_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.post_comments(id) ON DELETE CASCADE,
  content text NOT NULL,
  is_edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_comments_post_created_idx
  ON public.post_comments (post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.post_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('LIKE', 'LOVE', 'INTERESTING', 'USEFUL')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS post_reactions_user_post_unique_idx
  ON public.post_reactions (post_id, user_id);

CREATE TABLE IF NOT EXISTS public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('GROUP', 'CLASS')),
  group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  question text NOT NULL,
  is_anonymous boolean NOT NULL DEFAULT false,
  allow_multiple boolean NOT NULL DEFAULT false,
  closes_at timestamptz,
  is_closed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT polls_scope_integrity_chk CHECK (
    (scope_type = 'GROUP' AND group_id IS NOT NULL AND class_id IS NULL)
    OR (scope_type = 'CLASS' AND class_id IS NOT NULL AND group_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS polls_group_created_idx ON public.polls (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS polls_class_created_idx ON public.polls (class_id, created_at DESC) WHERE class_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  label text NOT NULL,
  position integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS poll_options_poll_pos_idx ON public.poll_options (poll_id, position);

CREATE TABLE IF NOT EXISTS public.poll_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS poll_votes_unique_option_idx
  ON public.poll_votes (poll_id, user_id, option_id);
CREATE INDEX IF NOT EXISTS poll_votes_poll_idx ON public.poll_votes (poll_id);

CREATE OR REPLACE FUNCTION public.enforce_poll_vote_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poll RECORD;
  v_option_poll uuid;
BEGIN
  SELECT id, is_closed, closes_at, allow_multiple INTO v_poll
  FROM public.polls WHERE id = NEW.poll_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Encuesta no encontrada.';
  END IF;

  IF v_poll.is_closed OR (v_poll.closes_at IS NOT NULL AND v_poll.closes_at <= now()) THEN
    RAISE EXCEPTION 'Esta encuesta ya está cerrada.';
  END IF;

  SELECT poll_id INTO v_option_poll FROM public.poll_options WHERE id = NEW.option_id;
  IF v_option_poll IS DISTINCT FROM NEW.poll_id THEN
    RAISE EXCEPTION 'La opción seleccionada no pertenece a la encuesta.';
  END IF;

  IF v_poll.allow_multiple = false AND EXISTS (
    SELECT 1 FROM public.poll_votes
    WHERE poll_id = NEW.poll_id AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Esta encuesta solo permite un voto por usuario.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_poll_vote_rules ON public.poll_votes;
CREATE TRIGGER trg_enforce_poll_vote_rules
BEFORE INSERT ON public.poll_votes
FOR EACH ROW EXECUTE FUNCTION public.enforce_poll_vote_rules();

CREATE TABLE IF NOT EXISTS public.community_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('FRIENDS', 'GROUP', 'CLASS')),
  group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  location text NOT NULL DEFAULT '',
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_events_scope_chk CHECK (
    (scope_type = 'GROUP' AND group_id IS NOT NULL AND class_id IS NULL)
    OR (scope_type = 'CLASS' AND class_id IS NOT NULL AND group_id IS NULL)
    OR (scope_type = 'FRIENDS' AND group_id IS NULL AND class_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS community_events_starts_idx ON public.community_events (starts_at ASC);

CREATE TABLE IF NOT EXISTS public.community_event_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.community_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'GOING' CHECK (status IN ('GOING', 'MAYBE', 'NOT_GOING')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS community_event_participants_unique_idx
  ON public.community_event_participants (event_id, user_id);

CREATE OR REPLACE FUNCTION public.is_accepted_friend(p_user_a uuid, p_user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships
    WHERE status = 'ACCEPTED'
      AND (
        (requester_id = p_user_a AND addressee_id = p_user_b)
        OR (requester_id = p_user_b AND addressee_id = p_user_a)
      )
  ) AND NOT public.are_blocked(p_user_a, p_user_b);
$$;

CREATE OR REPLACE FUNCTION public.can_view_post(p_post_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = p_post_id
      AND p.is_deleted = false
      AND (
        p.author_id = public.my_profile_id()
        OR (
          NOT public.are_blocked(p.author_id, public.my_profile_id())
          AND (
            p.scope_type = 'GLOBAL'
            OR (p.scope_type = 'FRIENDS' AND public.is_accepted_friend(p.author_id, public.my_profile_id()))
            OR (p.scope_type = 'GROUP' AND public.is_group_member(p.group_id))
            OR (p.scope_type = 'CLASS' AND public.is_class_member(p.class_id))
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notes n
    WHERE n.id = p_note_id
      AND (
        n.user_id = public.my_profile_id()
        OR (
          n.visibility = 'SHARED'
          AND NOT public.are_blocked(n.user_id, public.my_profile_id())
          AND EXISTS (
            SELECT 1 FROM public.note_shares ns
            WHERE ns.note_id = n.id
              AND (
                (ns.share_target_type = 'USER' AND ns.target_id = public.my_profile_id())
                OR (ns.share_target_type = 'GROUP' AND public.is_group_member(ns.target_id))
                OR (ns.share_target_type = 'CLASS' AND public.is_class_member(ns.target_id))
              )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_poll(p_poll_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.polls p
    WHERE p.id = p_poll_id
      AND (
        (p.scope_type = 'GROUP' AND public.is_group_member(p.group_id))
        OR (p.scope_type = 'CLASS' AND public.is_class_member(p.class_id))
        OR public.is_admin()
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_event(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_events ev
    WHERE ev.id = p_event_id
      AND (
        ev.creator_id = public.my_profile_id()
        OR (
          NOT public.are_blocked(ev.creator_id, public.my_profile_id())
          AND (
            (ev.scope_type = 'FRIENDS' AND public.is_accepted_friend(ev.creator_id, public.my_profile_id()))
            OR (ev.scope_type = 'GROUP' AND public.is_group_member(ev.group_id))
            OR (ev.scope_type = 'CLASS' AND public.is_class_member(ev.class_id))
          )
        )
      )
  );
$$;

ALTER TABLE public.note_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_event_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notes_own_all" ON public.notes;
DROP POLICY IF EXISTS "notes_select_own_or_shared" ON public.notes;
CREATE POLICY "notes_select_own_or_shared" ON public.notes
FOR SELECT TO authenticated
USING (public.can_view_note(id));

DROP POLICY IF EXISTS "notes_insert_own" ON public.notes;
CREATE POLICY "notes_insert_own" ON public.notes
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notes_update_own" ON public.notes;
CREATE POLICY "notes_update_own" ON public.notes
FOR UPDATE TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "notes_delete_own" ON public.notes;
CREATE POLICY "notes_delete_own" ON public.notes
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "note_shares_owner_manage" ON public.note_shares;
CREATE POLICY "note_shares_owner_manage" ON public.note_shares
FOR ALL TO authenticated
USING (
  owner_id = public.my_profile_id()
  OR (share_target_type = 'USER' AND target_id = public.my_profile_id())
  OR (share_target_type = 'GROUP' AND public.is_group_member(target_id))
  OR (share_target_type = 'CLASS' AND public.is_class_member(target_id))
)
WITH CHECK (
  owner_id = public.my_profile_id()
  AND EXISTS (
    SELECT 1 FROM public.notes n WHERE n.id = note_id AND n.user_id = public.my_profile_id()
  )
);

DROP POLICY IF EXISTS "posts_select_visible" ON public.posts;
CREATE POLICY "posts_select_visible" ON public.posts
FOR SELECT TO authenticated
USING (public.can_view_post(id) OR public.is_staff());

DROP POLICY IF EXISTS "posts_insert_own" ON public.posts;
CREATE POLICY "posts_insert_own" ON public.posts
FOR INSERT TO authenticated
WITH CHECK (
  author_id = public.my_profile_id()
  AND (
    scope_type IN ('GLOBAL', 'FRIENDS', 'PRIVATE')
    OR (scope_type = 'GROUP' AND public.is_group_member(group_id))
    OR (scope_type = 'CLASS' AND public.is_class_member(class_id))
  )
);

DROP POLICY IF EXISTS "posts_update_own_or_staff" ON public.posts;
CREATE POLICY "posts_update_own_or_staff" ON public.posts
FOR UPDATE TO authenticated
USING (author_id = public.my_profile_id() OR public.is_staff())
WITH CHECK (author_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "posts_delete_own_or_staff" ON public.posts;
CREATE POLICY "posts_delete_own_or_staff" ON public.posts
FOR DELETE TO authenticated
USING (author_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "post_comments_select_visible" ON public.post_comments;
CREATE POLICY "post_comments_select_visible" ON public.post_comments
FOR SELECT TO authenticated
USING (public.can_view_post(post_id) OR public.is_staff());

DROP POLICY IF EXISTS "post_comments_insert_visible" ON public.post_comments;
CREATE POLICY "post_comments_insert_visible" ON public.post_comments
FOR INSERT TO authenticated
WITH CHECK (author_id = public.my_profile_id() AND public.can_view_post(post_id));

DROP POLICY IF EXISTS "post_comments_update_own" ON public.post_comments;
CREATE POLICY "post_comments_update_own" ON public.post_comments
FOR UPDATE TO authenticated
USING (author_id = public.my_profile_id())
WITH CHECK (author_id = public.my_profile_id());

DROP POLICY IF EXISTS "post_comments_delete_own_or_staff" ON public.post_comments;
CREATE POLICY "post_comments_delete_own_or_staff" ON public.post_comments
FOR DELETE TO authenticated
USING (author_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "post_reactions_select_visible" ON public.post_reactions;
CREATE POLICY "post_reactions_select_visible" ON public.post_reactions
FOR SELECT TO authenticated
USING (public.can_view_post(post_id));

DROP POLICY IF EXISTS "post_reactions_manage_own" ON public.post_reactions;
CREATE POLICY "post_reactions_manage_own" ON public.post_reactions
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id() AND public.can_view_post(post_id));

DROP POLICY IF EXISTS "polls_select_member" ON public.polls;
CREATE POLICY "polls_select_member" ON public.polls
FOR SELECT TO authenticated
USING (public.can_access_poll(id));

DROP POLICY IF EXISTS "polls_insert_member" ON public.polls;
CREATE POLICY "polls_insert_member" ON public.polls
FOR INSERT TO authenticated
WITH CHECK (
  author_id = public.my_profile_id()
  AND (
    (scope_type = 'GROUP' AND public.is_group_member(group_id))
    OR (scope_type = 'CLASS' AND public.is_class_member(class_id))
  )
);

DROP POLICY IF EXISTS "polls_update_author_or_admin" ON public.polls;
CREATE POLICY "polls_update_author_or_admin" ON public.polls
FOR UPDATE TO authenticated
USING (
  author_id = public.my_profile_id()
  OR (scope_type = 'GROUP' AND public.is_group_admin(group_id))
  OR (scope_type = 'CLASS' AND public.is_class_admin(class_id))
  OR public.is_admin()
)
WITH CHECK (
  author_id = public.my_profile_id()
  OR (scope_type = 'GROUP' AND public.is_group_admin(group_id))
  OR (scope_type = 'CLASS' AND public.is_class_admin(class_id))
  OR public.is_admin()
);

DROP POLICY IF EXISTS "polls_delete_author_or_admin" ON public.polls;
CREATE POLICY "polls_delete_author_or_admin" ON public.polls
FOR DELETE TO authenticated
USING (
  author_id = public.my_profile_id()
  OR (scope_type = 'GROUP' AND public.is_group_admin(group_id))
  OR (scope_type = 'CLASS' AND public.is_class_admin(class_id))
  OR public.is_admin()
);

DROP POLICY IF EXISTS "poll_options_select_member" ON public.poll_options;
CREATE POLICY "poll_options_select_member" ON public.poll_options
FOR SELECT TO authenticated
USING (public.can_access_poll(poll_id));

DROP POLICY IF EXISTS "poll_options_insert_author" ON public.poll_options;
CREATE POLICY "poll_options_insert_author" ON public.poll_options
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.author_id = public.my_profile_id())
);

DROP POLICY IF EXISTS "poll_votes_select_privacy_safe" ON public.poll_votes;
CREATE POLICY "poll_votes_select_privacy_safe" ON public.poll_votes
FOR SELECT TO authenticated
USING (
  user_id = public.my_profile_id()
  OR (
    public.can_access_poll(poll_id)
    AND EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.is_anonymous = false)
  )
);

DROP POLICY IF EXISTS "poll_votes_insert_own" ON public.poll_votes;
CREATE POLICY "poll_votes_insert_own" ON public.poll_votes
FOR INSERT TO authenticated
WITH CHECK (user_id = public.my_profile_id() AND public.can_access_poll(poll_id));

DROP POLICY IF EXISTS "poll_votes_delete_own" ON public.poll_votes;
CREATE POLICY "poll_votes_delete_own" ON public.poll_votes
FOR DELETE TO authenticated
USING (user_id = public.my_profile_id());

DROP POLICY IF EXISTS "community_events_select_visible" ON public.community_events;
CREATE POLICY "community_events_select_visible" ON public.community_events
FOR SELECT TO authenticated
USING (public.can_access_event(id) OR public.is_staff());

DROP POLICY IF EXISTS "community_events_insert_member" ON public.community_events;
CREATE POLICY "community_events_insert_member" ON public.community_events
FOR INSERT TO authenticated
WITH CHECK (
  creator_id = public.my_profile_id()
  AND (
    scope_type = 'FRIENDS'
    OR (scope_type = 'GROUP' AND public.is_group_member(group_id))
    OR (scope_type = 'CLASS' AND public.is_class_member(class_id))
  )
);

DROP POLICY IF EXISTS "community_events_update_creator" ON public.community_events;
CREATE POLICY "community_events_update_creator" ON public.community_events
FOR UPDATE TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "community_events_delete_creator" ON public.community_events;
CREATE POLICY "community_events_delete_creator" ON public.community_events
FOR DELETE TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_staff());

DROP POLICY IF EXISTS "community_event_participants_select" ON public.community_event_participants;
CREATE POLICY "community_event_participants_select" ON public.community_event_participants
FOR SELECT TO authenticated
USING (public.can_access_event(event_id));

DROP POLICY IF EXISTS "community_event_participants_manage_own" ON public.community_event_participants;
CREATE POLICY "community_event_participants_manage_own" ON public.community_event_participants
FOR ALL TO authenticated
USING (user_id = public.my_profile_id())
WITH CHECK (user_id = public.my_profile_id() AND public.can_access_event(event_id));

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'posts',
    'post_comments',
    'post_reactions',
    'polls',
    'community_events',
    'community_event_participants'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;



-- ============================================================
-- MIGRATION 0007: FASE C - GAMIFICACIÓN AVANZADA
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS best_streak_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_activity_date text,
  ADD COLUMN IF NOT EXISTS study_coins integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS equipped_frame_id text,
  ADD COLUMN IF NOT EXISTS equipped_badge_id text,
  ADD COLUMN IF NOT EXISTS equipped_theme_id text,
  ADD COLUMN IF NOT EXISTS equipped_decoration_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_study_coins_nonneg_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_study_coins_nonneg_chk CHECK (study_coins >= 0);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') OR auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'STUDENT';
    NEW.status := 'ACTIVE';
    NEW.xp := 0;
    NEW.level := 1;
    NEW.rank_title := 'Aprendiz';
    NEW.streak_days := 0;
    NEW.best_streak_days := 0;
    NEW.last_activity_date := NULL;
    NEW.study_coins := 0;
    NEW.equipped_frame_id := NULL;
    NEW.equipped_badge_id := NULL;
    NEW.equipped_theme_id := NULL;
    NEW.equipped_decoration_id := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.xp IS DISTINCT FROM OLD.xp
       OR NEW.level IS DISTINCT FROM OLD.level
       OR NEW.rank_title IS DISTINCT FROM OLD.rank_title
       OR NEW.streak_days IS DISTINCT FROM OLD.streak_days
       OR NEW.best_streak_days IS DISTINCT FROM OLD.best_streak_days
       OR NEW.last_activity_date IS DISTINCT FROM OLD.last_activity_date
       OR NEW.study_coins IS DISTINCT FROM OLD.study_coins
       OR NEW.equipped_frame_id IS DISTINCT FROM OLD.equipped_frame_id
       OR NEW.equipped_badge_id IS DISTINCT FROM OLD.equipped_badge_id
       OR NEW.equipped_theme_id IS DISTINCT FROM OLD.equipped_theme_id
       OR NEW.equipped_decoration_id IS DISTINCT FROM OLD.equipped_decoration_id THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.user_activity_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_date text NOT NULL,
  tasks_completed integer NOT NULL DEFAULT 0,
  study_minutes integer NOT NULL DEFAULT 0,
  notes_created integer NOT NULL DEFAULT 0,
  events_created integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_activity_days_user_date_idx
  ON public.user_activity_days (user_id, activity_date);

CREATE TABLE IF NOT EXISTS public.coin_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  tx_type text NOT NULL CHECK (tx_type IN ('EARN', 'SPEND', 'ADMIN_ADJUST', 'SEASON_REWARD')),
  source_type text NOT NULL,
  source_id text NOT NULL,
  description text NOT NULL,
  balance_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS coin_transactions_idempotent_idx
  ON public.coin_transactions (user_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS coin_transactions_user_created_idx
  ON public.coin_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  category text NOT NULL CHECK (category IN ('FRAME', 'BADGE', 'THEME', 'DECORATION')),
  price_coins integer NOT NULL CHECK (price_coins > 0),
  preview_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.store_items (slug, name, description, category, price_coins, preview_data)
VALUES
  ('frame-cobalt', 'Marco Cobalto', 'Borde azul eléctrico brillante alrededor de tu avatar.', 'FRAME', 40, '{"ringClass":"ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900","accent":"#2563EB"}'::jsonb),
  ('frame-emerald', 'Marco Esmeralda', 'Aura verde enfocada para estudiantes constantes.', 'FRAME', 65, '{"ringClass":"ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900","accent":"#10B981"}'::jsonb),
  ('frame-gold', 'Marco Dorado', 'Distintivo dorado de excelencia académica.', 'FRAME', 120, '{"ringClass":"ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-900","accent":"#F59E0B"}'::jsonb),
  ('frame-aurora', 'Marco Aurora', 'Marco violeta luminoso de alto prestigio.', 'FRAME', 180, '{"ringClass":"ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-slate-900","accent":"#8B5CF6"}'::jsonb),
  ('badge-scholar', 'Insignia Erudito', 'Emblema clásico junto a tu perfil en rankings y comunidad.', 'BADGE', 50, '{"icon":"GraduationCap","color":"#2563EB","label":"Erudito"}'::jsonb),
  ('badge-flame', 'Insignia Imparable', 'Distintivo para quienes mantienen rachas activas.', 'BADGE', 80, '{"icon":"Flame","color":"#F59E0B","label":"Imparable"}'::jsonb),
  ('badge-focus', 'Insignia Enfoque Total', 'Medalla de estudio profundo y disciplina.', 'BADGE', 110, '{"icon":"Sparkles","color":"#10B981","label":"Enfoque"}'::jsonb),
  ('theme-ocean', 'Tema Océano Sereno', 'Paleta de tarjeta de perfil con acentos azul profundo.', 'THEME', 90, '{"gradient":"from-blue-600/15 to-cyan-500/10","border":"#3B82F6"}'::jsonb),
  ('theme-forest', 'Tema Bosque Calma', 'Paleta verde natural para tu tarjeta académica.', 'THEME', 90, '{"gradient":"from-emerald-600/15 to-teal-500/10","border":"#10B981"}'::jsonb),
  ('theme-sunset', 'Tema Atardecer', 'Paleta cálida ámbar y coral para tu perfil.', 'THEME', 130, '{"gradient":"from-amber-500/15 to-rose-500/10","border":"#F59E0B"}'::jsonb),
  ('deco-bonsai', 'Bonsái Zen 3D', 'Decoración serena para tu santuario de estudio 3D.', 'DECORATION', 100, '{"objectType":"bonsai","color":"#10B981"}'::jsonb),
  ('deco-crystal', 'Cristal de Enfoque 3D', 'Prisma luminoso decorativo en tu espacio 3D.', 'DECORATION', 150, '{"objectType":"crystal","color":"#6366F1"}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.store_items(id) ON DELETE CASCADE,
  purchased_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_inventory_unique_idx
  ON public.user_inventory (user_id, item_id);

CREATE OR REPLACE FUNCTION public.purchase_store_item(p_user_id uuid, p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coins integer;
  v_price integer;
  v_slug text;
  v_name text;
  v_active boolean;
  v_new_balance integer;
BEGIN
  SELECT study_coins INTO v_coins
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil no encontrado';
  END IF;

  SELECT price_coins, slug, name, is_active
  INTO v_price, v_slug, v_name, v_active
  FROM public.store_items
  WHERE id = p_item_id;

  IF NOT FOUND OR v_active = false THEN
    RAISE EXCEPTION 'Artículo no disponible en la tienda';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_inventory WHERE user_id = p_user_id AND item_id = p_item_id
  ) THEN
    RAISE EXCEPTION 'Ya posees este artículo en tu inventario';
  END IF;

  IF v_coins < v_price THEN
    RAISE EXCEPTION 'No tienes suficientes Study Coins';
  END IF;

  v_new_balance := v_coins - v_price;

  UPDATE public.profiles
  SET study_coins = v_new_balance, updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.user_inventory (user_id, item_id)
  VALUES (p_user_id, p_item_id);

  INSERT INTO public.coin_transactions (
    user_id, amount, tx_type, source_type, source_id, description, balance_after
  )
  VALUES (
    p_user_id, -v_price, 'SPEND', 'STORE_PURCHASE', p_item_id::text,
    'Compra cosmética: ' || v_name, v_new_balance
  );

  RETURN jsonb_build_object(
    'ok', true,
    'newBalance', v_new_balance,
    'itemSlug', v_slug,
    'itemName', v_name
  );
END;
$$;

CREATE TABLE IF NOT EXISTS public.challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  metric_type text NOT NULL CHECK (metric_type IN ('STUDY_MINUTES', 'TASKS_COMPLETED', 'ACTIVE_DAYS')),
  target_value integer NOT NULL CHECK (target_value > 0),
  reward_xp integer NOT NULL DEFAULT 60 CHECK (reward_xp >= 0),
  reward_coins integer NOT NULL DEFAULT 25 CHECK (reward_coins >= 0),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.challenge_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_status text NOT NULL DEFAULT 'ACCEPTED' CHECK (invite_status IN ('ACCEPTED', 'INVITED', 'DECLINED')),
  progress_value integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  reward_claimed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS challenge_participants_unique_idx
  ON public.challenge_participants (challenge_id, user_id);
CREATE INDEX IF NOT EXISTS challenge_participants_user_idx
  ON public.challenge_participants (user_id, invite_status);

CREATE TABLE IF NOT EXISTS public.seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'ACTIVE', 'ENDED')),
  rewards_config jsonb NOT NULL DEFAULT '{"top1":{"xp":400,"coins":200},"top2":{"xp":250,"coins":120},"top3":{"xp":150,"coins":75},"participant":{"xp":40,"coins":20}}'::jsonb,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.season_standings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  xp_earned integer NOT NULL DEFAULT 0,
  study_minutes integer NOT NULL DEFAULT 0,
  tasks_completed integer NOT NULL DEFAULT 0,
  challenges_completed integer NOT NULL DEFAULT 0,
  rank_position integer,
  reward_coins integer NOT NULL DEFAULT 0,
  reward_xp integer NOT NULL DEFAULT 0,
  rewarded_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS season_standings_unique_idx
  ON public.season_standings (season_id, user_id);
CREATE INDEX IF NOT EXISTS season_standings_season_xp_idx
  ON public.season_standings (season_id, xp_earned DESC);

ALTER TABLE public.user_activity_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_standings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_activity_days_own_read" ON public.user_activity_days;
CREATE POLICY "user_activity_days_own_read" ON public.user_activity_days
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "coin_transactions_own_read" ON public.coin_transactions;
CREATE POLICY "coin_transactions_own_read" ON public.coin_transactions
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "store_items_read_all" ON public.store_items;
CREATE POLICY "store_items_read_all" ON public.store_items
FOR SELECT TO authenticated
USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "user_inventory_own_read" ON public.user_inventory;
CREATE POLICY "user_inventory_own_read" ON public.user_inventory
FOR SELECT TO authenticated
USING (user_id = public.my_profile_id() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.is_challenge_participant(p_challenge_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.challenge_participants
    WHERE challenge_id = p_challenge_id AND user_id = public.my_profile_id()
  );
$$;

DROP POLICY IF EXISTS "challenges_select_participant" ON public.challenges;
CREATE POLICY "challenges_select_participant" ON public.challenges
FOR SELECT TO authenticated
USING (
  creator_id = public.my_profile_id()
  OR public.is_challenge_participant(id)
  OR public.is_admin()
);

DROP POLICY IF EXISTS "challenge_participants_select_member" ON public.challenge_participants;
CREATE POLICY "challenge_participants_select_member" ON public.challenge_participants
FOR SELECT TO authenticated
USING (
  user_id = public.my_profile_id()
  OR public.is_challenge_participant(challenge_id)
  OR public.is_admin()
);

DROP POLICY IF EXISTS "seasons_read_all" ON public.seasons;
CREATE POLICY "seasons_read_all" ON public.seasons
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "seasons_admin_write" ON public.seasons;
CREATE POLICY "seasons_admin_write" ON public.seasons
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "season_standings_read_all" ON public.season_standings;
CREATE POLICY "season_standings_read_all" ON public.season_standings
FOR SELECT TO authenticated
USING (true);

DROP TRIGGER IF EXISTS trg_user_activity_days_updated_at ON public.user_activity_days;
CREATE TRIGGER trg_user_activity_days_updated_at
BEFORE UPDATE ON public.user_activity_days
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_challenge_participants_updated_at ON public.challenge_participants;
CREATE TRIGGER trg_challenge_participants_updated_at
BEFORE UPDATE ON public.challenge_participants
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_season_standings_updated_at ON public.season_standings;
CREATE TRIGGER trg_season_standings_updated_at
BEFORE UPDATE ON public.season_standings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- MIGRATION 0008: GROWTH SYSTEM, ONBOARDING, INVITACIONES,
--                 REFERIDOS, COMPARTICIÓN SEGURA Y MÉTRICAS
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_step integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS referred_by_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.profiles
SET onboarding_step = 6
WHERE onboarding_completed = true AND onboarding_step < 6;

ALTER TABLE public.group_invitations
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS max_uses integer,
  ADD COLUMN IF NOT EXISTS use_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') OR auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'STUDENT';
    NEW.status := 'ACTIVE';
    NEW.xp := 0;
    NEW.level := 1;
    NEW.rank_title := 'Aprendiz';
    NEW.streak_days := 0;
    NEW.best_streak_days := 0;
    NEW.last_activity_date := NULL;
    NEW.study_coins := 0;
    NEW.equipped_frame_id := NULL;
    NEW.equipped_badge_id := NULL;
    NEW.equipped_theme_id := NULL;
    NEW.equipped_decoration_id := NULL;
    NEW.referred_by_id := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.xp IS DISTINCT FROM OLD.xp
       OR NEW.level IS DISTINCT FROM OLD.level
       OR NEW.rank_title IS DISTINCT FROM OLD.rank_title
       OR NEW.streak_days IS DISTINCT FROM OLD.streak_days
       OR NEW.best_streak_days IS DISTINCT FROM OLD.best_streak_days
       OR NEW.last_activity_date IS DISTINCT FROM OLD.last_activity_date
       OR NEW.study_coins IS DISTINCT FROM OLD.study_coins
       OR NEW.equipped_frame_id IS DISTINCT FROM OLD.equipped_frame_id
       OR NEW.equipped_badge_id IS DISTINCT FROM OLD.equipped_badge_id
       OR NEW.equipped_theme_id IS DISTINCT FROM OLD.equipped_theme_id
       OR NEW.equipped_decoration_id IS DISTINCT FROM OLD.equipped_decoration_id
       OR NEW.referred_by_id IS DISTINCT FROM OLD.referred_by_id THEN
      RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos del perfil.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_type text NOT NULL CHECK (invite_type IN ('REFERRAL', 'FRIEND', 'CLASS', 'GROUP')),
  target_id uuid,
  code text NOT NULL UNIQUE,
  token text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED', 'EXHAUSTED')),
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  expires_at timestamptz,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invitations_creator_idx ON public.invitations (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS invitations_type_target_idx ON public.invitations (invite_type, target_id);

CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitation_id uuid REFERENCES public.invitations(id) ON DELETE SET NULL,
  source_type text NOT NULL DEFAULT 'REFERRAL' CHECK (source_type IN ('REFERRAL', 'FRIEND', 'CLASS', 'GROUP')),
  onboarding_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referrals_no_self_chk CHECK (referrer_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON public.referrals (referrer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.shared_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_type text NOT NULL CHECK (resource_type IN ('NOTE', 'CLASS', 'GROUP', 'EVENT', 'INVITATION')),
  resource_id uuid NOT NULL,
  token text NOT NULL UNIQUE,
  access_mode text NOT NULL DEFAULT 'AUTHORIZED_ONLY' CHECK (access_mode IN ('AUTHORIZED_ONLY', 'INVITE_JOIN')),
  permission text NOT NULL DEFAULT 'READ_ONLY' CHECK (permission IN ('READ_ONLY', 'DOWNLOAD')),
  is_revoked boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shared_links_creator_idx ON public.shared_links (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shared_links_resource_idx ON public.shared_links (resource_type, resource_id);

CREATE TABLE IF NOT EXISTS public.public_contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  topic text NOT NULL DEFAULT 'GENERAL',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'IN_REVIEW', 'RESOLVED')),
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_contact_messages_status_idx
  ON public.public_contact_messages (status, created_at DESC);

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invitations_creator_manage" ON public.invitations;
CREATE POLICY "invitations_creator_manage" ON public.invitations
FOR ALL TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "referrals_admin_only_read" ON public.referrals;
CREATE POLICY "referrals_admin_only_read" ON public.referrals
FOR SELECT TO authenticated
USING (public.is_admin());

DROP POLICY IF EXISTS "shared_links_creator_manage" ON public.shared_links;
CREATE POLICY "shared_links_creator_manage" ON public.shared_links
FOR ALL TO authenticated
USING (creator_id = public.my_profile_id() OR public.is_admin())
WITH CHECK (creator_id = public.my_profile_id() OR public.is_admin());

DROP POLICY IF EXISTS "public_contact_staff_manage" ON public.public_contact_messages;
CREATE POLICY "public_contact_staff_manage" ON public.public_contact_messages
FOR ALL TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

DROP TRIGGER IF EXISTS trg_invitations_updated_at ON public.invitations;
CREATE TRIGGER trg_invitations_updated_at
BEFORE UPDATE ON public.invitations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

