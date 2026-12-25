CREATE TABLE "app"."legal_documents" (
	"document_id" text NOT NULL,
	"locale" text NOT NULL,
	"content" jsonb NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_documents_pk" PRIMARY KEY("document_id","locale"),
	CONSTRAINT "legal_documents_document_id_chk" CHECK ("app"."legal_documents"."document_id" IN ('privacy', 'terms')),
	CONSTRAINT "legal_documents_locale_chk" CHECK ("app"."legal_documents"."locale" IN ('en', 'id')),
	CONSTRAINT "legal_documents_content_object_chk" CHECK (jsonb_typeof("app"."legal_documents"."content") = 'object')
);
--> statement-breakpoint
ALTER TABLE "app"."legal_documents" ADD CONSTRAINT "legal_documents_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;