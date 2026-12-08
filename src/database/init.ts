import { ensureAloNowGpsSchema } from "./aloNowGpsSchema.js";
import { db } from "./db.js";
import { ensureStaffSchedulingTables } from "./staffScheduling.js";

export async function initializeDatabase() {
  // ==========================================================
  // SHIPPING LABELS
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS shipping_labels (
      id BIGSERIAL PRIMARY KEY,
      shopify_order_id TEXT NOT NULL,
      shopify_order_name TEXT NOT NULL,
      swisspost_ident_code TEXT,
      label_mode TEXT NOT NULL DEFAULT 'SPECIMEN',
      service TEXT NOT NULL DEFAULT 'ECO',
      weight_grams INTEGER,
      address_quality TEXT,
      status TEXT NOT NULL DEFAULT 'RESERVED',
      label_pdf_base64 TEXT,
      error_message TEXT,
      shopify_fulfillment_order_id TEXT,
      shopify_fulfillment_id TEXT,
      tracking_number TEXT,
      shipment_status TEXT NOT NULL DEFAULT 'LABEL_PENDING',
      print_status TEXT NOT NULL DEFAULT 'NOT_PRINTED',
      print_count INTEGER NOT NULL DEFAULT 0,
      printer_name TEXT,
      printed_at TIMESTAMPTZ,
      fulfilled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // ==========================================================
  // MIGRATIONS FÃœR BEREITS EXISTIERENDE DATENBANK
  // ==========================================================

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS label_pdf_base64 TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS error_message TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS label_mode TEXT
    NOT NULL DEFAULT 'SPECIMEN';
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS service TEXT
    NOT NULL DEFAULT 'ECO';
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS weight_grams INTEGER;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS address_quality TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS status TEXT
    NOT NULL DEFAULT 'RESERVED';
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS
    shopify_fulfillment_order_id TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS
    shopify_fulfillment_id TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS tracking_number TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS shipment_status TEXT
    NOT NULL DEFAULT 'LABEL_PENDING';
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS print_status TEXT
    NOT NULL DEFAULT 'NOT_PRINTED';
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS print_count INTEGER
    NOT NULL DEFAULT 0;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS printer_name TEXT;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS printed_at TIMESTAMPTZ;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS fulfilled_at TIMESTAMPTZ;
  `);

  await db.query(`
    ALTER TABLE shipping_labels
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW();
  `);

  // ==========================================================
  // SHIPPING LABEL INDIZES
  // ==========================================================

  await db.query(`
    DROP INDEX IF EXISTS
    shipping_labels_order_mode_unique;
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      shipping_labels_order_mode_unique
    ON shipping_labels (
      shopify_order_id,
      label_mode
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shipping_labels_ident_code_idx
    ON shipping_labels (
      swisspost_ident_code
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shipping_labels_tracking_number_idx
    ON shipping_labels (
      tracking_number
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shipping_labels_shipment_status_idx
    ON shipping_labels (
      shipment_status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shipping_labels_print_status_idx
    ON shipping_labels (
      print_status
    );
  `);

  // ==========================================================
  // PACKING SLIPS / LIEFERSCHEINE
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS packing_slips (

      id BIGSERIAL PRIMARY KEY,

      shopify_order_id TEXT NOT NULL,

      shopify_order_name TEXT NOT NULL,

      pdf_base64 TEXT,

      status TEXT NOT NULL DEFAULT 'PENDING',

      print_status TEXT NOT NULL DEFAULT 'NOT_PRINTED',

      print_count INTEGER NOT NULL DEFAULT 0,

      printer_name TEXT,

      printed_at TIMESTAMPTZ,

      error_message TEXT,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

    );
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      packing_slips_order_unique
    ON packing_slips (
      shopify_order_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      packing_slips_print_status_idx
    ON packing_slips (
      print_status
    );
  `);

  // ==========================================================
  // INVOICES / RECHNUNGSARCHIV
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS invoices (
      id BIGSERIAL PRIMARY KEY,
      invoice_number TEXT NOT NULL,
      shopify_order_id TEXT NOT NULL,
      shopify_order_name TEXT NOT NULL,
      order_created_at TIMESTAMPTZ,
      currency TEXT NOT NULL DEFAULT 'CHF',
      subtotal_amount NUMERIC(14,2),
      discount_amount NUMERIC(14,2),
      shipping_amount NUMERIC(14,2),
      tax_amount NUMERIC(14,2),
      total_amount NUMERIC(14,2),
      pdf_base64 TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      print_status TEXT NOT NULL DEFAULT 'NOT_PRINTED',
      print_count INTEGER NOT NULL DEFAULT 0,
      printer_name TEXT,
      printed_at TIMESTAMPTZ,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      invoices_invoice_number_unique
    ON invoices (
      invoice_number
    );
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      invoices_order_unique
    ON invoices (
      shopify_order_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      invoices_created_at_idx
    ON invoices (
      created_at
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      invoices_print_status_idx
    ON invoices (
      print_status
    );
  `);

  // ==========================================================
  // PRINT JOBS
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS print_jobs (

      id BIGSERIAL PRIMARY KEY,

      shipping_label_id BIGINT
        REFERENCES shipping_labels(id)
        ON DELETE CASCADE,

      packing_slip_id BIGINT
        REFERENCES packing_slips(id)
        ON DELETE CASCADE,

      invoice_id BIGINT
        REFERENCES invoices(id)
        ON DELETE CASCADE,

      printer_name TEXT,

      document_type TEXT
        NOT NULL DEFAULT 'SHIPPING_LABEL',

      status TEXT
        NOT NULL DEFAULT 'PENDING',

      attempts INTEGER
        NOT NULL DEFAULT 0,

      error_message TEXT,

      requested_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

      started_at TIMESTAMPTZ,

      printed_at TIMESTAMPTZ,

      updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW()
    );
  `);

  // ==========================================================
  // MIGRATION FÃœR BESTEHENDE PRINT JOBS
  // ==========================================================

  await db.query(`
    ALTER TABLE print_jobs
    ALTER COLUMN shipping_label_id DROP NOT NULL;
  `);

  await db.query(`
    ALTER TABLE print_jobs
    ADD COLUMN IF NOT EXISTS document_type TEXT
    NOT NULL DEFAULT 'SHIPPING_LABEL';
  `);

  await db.query(`
    ALTER TABLE print_jobs
    ADD COLUMN IF NOT EXISTS packing_slip_id BIGINT
    REFERENCES packing_slips(id)
    ON DELETE CASCADE;
  `);

  await db.query(`
    ALTER TABLE print_jobs
    ADD COLUMN IF NOT EXISTS invoice_id BIGINT
    REFERENCES invoices(id)
    ON DELETE CASCADE;
  `);

  // ==========================================================
  // PRINT JOB INDIZES
  // ==========================================================

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      print_jobs_status_idx
    ON print_jobs (
      status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      print_jobs_shipping_label_idx
    ON print_jobs (
      shipping_label_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      print_jobs_packing_slip_idx
    ON print_jobs (
      packing_slip_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      print_jobs_invoice_idx
    ON print_jobs (
      invoice_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      print_jobs_document_type_idx
    ON print_jobs (
      document_type
    );
  `);

  // ==========================================================
  // PRINTERS
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS printers (
      id BIGSERIAL PRIMARY KEY,

      name TEXT NOT NULL UNIQUE,

      display_name TEXT,

      location TEXT,

      platform TEXT,

      status TEXT
        NOT NULL
        DEFAULT 'OFFLINE',

      is_default BOOLEAN
        NOT NULL
        DEFAULT FALSE,

      agent_version TEXT,

      device_name TEXT,

      driver_name TEXT,

      port_name TEXT,

      paper_size TEXT,

      capabilities JSONB
        NOT NULL
        DEFAULT '{}'::jsonb,

      last_error TEXT,

      last_seen_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW()
    );
  `);

  // ==========================================================
  // PRINTER MIGRATIONS
  // ==========================================================

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS display_name TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS location TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS platform TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS status TEXT
    NOT NULL DEFAULT 'OFFLINE';
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS is_default BOOLEAN
    NOT NULL DEFAULT FALSE;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS agent_version TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS device_name TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS driver_name TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS port_name TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS paper_size TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS capabilities JSONB
    NOT NULL DEFAULT '{}'::jsonb;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS last_error TEXT;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW();
  `);

  await db.query(`
    ALTER TABLE printers
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW();
  `);

  // ==========================================================
  // PRINTER INDIZES
  // ==========================================================

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      printers_status_idx
    ON printers (
      status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      printers_default_idx
    ON printers (
      is_default
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      printers_location_idx
    ON printers (
      location
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      printers_last_seen_idx
    ON printers (
      last_seen_at
    );
  `);

  // ==========================================================
  // ORDER DISCOUNT CODES / LIEFERSCHEIN-RABATTE
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS order_discount_codes (
      id BIGSERIAL PRIMARY KEY,

      shopify_order_id TEXT NOT NULL,
      shopify_order_name TEXT NOT NULL,

      code TEXT NOT NULL,
      shopify_discount_id TEXT,

      percentage NUMERIC(5,4)
        NOT NULL DEFAULT 0.1500,

      status TEXT
        NOT NULL DEFAULT 'PENDING',

      error_message TEXT,

      created_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      order_discount_codes_order_unique
    ON order_discount_codes (
      shopify_order_id
    );
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      order_discount_codes_code_unique
    ON order_discount_codes (
      code
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_discount_codes_status_idx
    ON order_discount_codes (
      status
    );
  `);

  // ==========================================================
  // ORDER DASHBOARD FLAGS / ARCHIV
  //
  // Dashboard-Metadaten werden bewusst getrennt von
  // Rechnungen, Lieferscheinen und Versandlabels gespeichert.
  // Dadurch bleiben ausgestellte Dokumente unverÃ¤ndert.
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS order_dashboard_flags (
      shopify_order_id TEXT PRIMARY KEY,
      is_archived BOOLEAN NOT NULL DEFAULT FALSE,
      is_test BOOLEAN NOT NULL DEFAULT FALSE,
      archived_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_dashboard_flags_archived_idx
    ON order_dashboard_flags (
      is_archived
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_dashboard_flags_test_idx
    ON order_dashboard_flags (
      is_test
    );
  `);

  // ==========================================================
  // ORDER PACK ITEMS
  //
  // Persistenter Packfortschritt pro Shopify Line Item.
  // Die Shopify Line-Item-ID ist die technische IdentitÃ¤t.
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS order_pack_items (
      shopify_order_id TEXT NOT NULL,
      shopify_line_item_id TEXT NOT NULL,

      title TEXT NOT NULL,
      variant_title TEXT,
      sku TEXT,

      expected_quantity INTEGER
        NOT NULL
        CHECK (expected_quantity >= 0),

      packed_quantity INTEGER
        NOT NULL
        DEFAULT 0
        CHECK (packed_quantity >= 0),

      unavailable_quantity INTEGER
        NOT NULL
        DEFAULT 0
        CHECK (unavailable_quantity >= 0),

      unavailable_reason TEXT,

      unavailable_by_staff_user_id TEXT,

      unavailable_at TIMESTAMPTZ,

      shopify_inventory_item_id TEXT,

      inventory_zero_sync_status TEXT
        CHECK (
          inventory_zero_sync_status IS NULL
          OR inventory_zero_sync_status IN (
            'PENDING',
            'SYNCED',
            'FAILED'
          )
        ),

      inventory_zero_synced_at TIMESTAMPTZ,

      inventory_zero_error TEXT,

      last_packed_by_staff_user_id TEXT,
      last_packed_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

      PRIMARY KEY (
        shopify_order_id,
        shopify_line_item_id
      ),

      CHECK (
        packed_quantity <= expected_quantity
      )
    );
  `);

  await db.query(`
    ALTER TABLE order_pack_items
      ADD COLUMN IF NOT EXISTS unavailable_quantity INTEGER
        NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS unavailable_reason TEXT,
      ADD COLUMN IF NOT EXISTS unavailable_by_staff_user_id TEXT,
      ADD COLUMN IF NOT EXISTS unavailable_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS shopify_inventory_item_id TEXT,
      ADD COLUMN IF NOT EXISTS inventory_zero_sync_status TEXT,
      ADD COLUMN IF NOT EXISTS inventory_zero_synced_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS inventory_zero_error TEXT;
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_pack_items_order_idx
    ON order_pack_items (
      shopify_order_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_pack_items_incomplete_idx
    ON order_pack_items (
      shopify_order_id,
      packed_quantity,
      expected_quantity
    );
  `);


  // ==========================================================
  // ORDER FULFILLMENT WORKFLOW
  //
  // Operativer Packstatus fuer ALO STAFF.
  // Bewusst getrennt vom technischen dashboard_status.
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS order_fulfillment_workflow (
      shopify_order_id TEXT PRIMARY KEY,

      pack_status TEXT
        NOT NULL
        DEFAULT 'NEW'
        CHECK (
          pack_status IN (
            'NEW',
            'PACKING',
            'PACKED',
            'READY_TO_SHIP',
            'COMPLETED'
          )
        ),

      claimed_by_staff_user_id TEXT,
      claimed_at TIMESTAMPTZ,

      packing_started_at TIMESTAMPTZ,
      packed_at TIMESTAMPTZ,
      ready_to_ship_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,

      version INTEGER NOT NULL DEFAULT 1,

      created_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_fulfillment_workflow_status_idx
    ON order_fulfillment_workflow (
      pack_status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_fulfillment_workflow_claimed_by_idx
    ON order_fulfillment_workflow (
      claimed_by_staff_user_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_fulfillment_workflow_updated_idx
    ON order_fulfillment_workflow (
      updated_at DESC
    );
  `);

  // ==========================================================
  // SHOPIFY WEBHOOK EVENTS
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS shopify_webhook_events (
      id BIGSERIAL PRIMARY KEY,
      webhook_id TEXT NOT NULL UNIQUE,
      topic TEXT NOT NULL,
      shop_domain TEXT,
      shopify_order_id TEXT,
      shopify_order_name TEXT,
      status TEXT
        NOT NULL
        DEFAULT 'PENDING',
      attempts INTEGER
        NOT NULL
        DEFAULT 0,
      error_message TEXT,
      received_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),
      processing_started_at TIMESTAMPTZ,
      processed_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW()
    );
  `);

  await db.query(`
    ALTER TABLE shopify_webhook_events
    ALTER COLUMN shopify_order_id DROP NOT NULL
  `);

  await db.query(`
    ALTER TABLE shopify_webhook_events
    ADD COLUMN IF NOT EXISTS shopify_resource_id TEXT
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shopify_webhook_events_resource_idx
    ON shopify_webhook_events (
      shopify_resource_id
    )
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shopify_webhook_events_status_idx
    ON shopify_webhook_events (
      status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shopify_webhook_events_order_idx
    ON shopify_webhook_events (
      shopify_order_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      shopify_webhook_events_received_idx
    ON shopify_webhook_events (
      received_at
    );
  `);

  // ==========================================================

  // ORDER ALERTS
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS order_alerts (
      id BIGSERIAL PRIMARY KEY,

      shopify_order_id TEXT NOT NULL UNIQUE,

      shopify_order_name TEXT NOT NULL,

      total_amount NUMERIC(12, 2)
        NOT NULL DEFAULT 0,

      currency_code TEXT
        NOT NULL DEFAULT 'CHF',

      fulfillment_type TEXT
        NOT NULL DEFAULT 'ORDER',

      items JSONB
        NOT NULL DEFAULT '[]'::jsonb,

      status TEXT
        NOT NULL DEFAULT 'PENDING',

      claimed_at TIMESTAMPTZ,

      completed_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      order_alerts_status_idx
    ON order_alerts (
      status
    );
  `);

  // ==========================================================
  // ALO STAFF ACCOUNTS
  // ==========================================================
  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_users (
      id BIGSERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'STAFF',
      password_hash TEXT,
      pin_hash TEXT,
      default_workspace TEXT NOT NULL DEFAULT 'ONLINE',
      allowed_workspaces JSONB NOT NULL DEFAULT '[]'::jsonb,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      token_version INTEGER NOT NULL DEFAULT 1,
      last_login_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      CONSTRAINT staff_users_role_check
        CHECK (
          role IN (
            'ADMIN',
            'MANAGER',
            'STAFF',
            'PRAKTIKANT'
          )
        ),

      CONSTRAINT staff_users_default_workspace_check
        CHECK (
          default_workspace IN (
            'AARAU',
            'OLTEN',
            'ONLINE'
          )
        )
    );
  `);

  // ALO V51: Dienstplan und Abwesenheiten
  await ensureStaffSchedulingTables();


  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      staff_users_username_unique
    ON staff_users (
      LOWER(username)
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_users_active_idx
    ON staff_users (
      active
    );
  `);

  // ==========================================================
  // ALO NOW - DRIVER PROFILES
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS alo_driver_profiles (
      staff_user_id BIGINT PRIMARY KEY
        REFERENCES staff_users(id)
        ON DELETE CASCADE,

      approved BOOLEAN
        NOT NULL
        DEFAULT FALSE,

      availability_status TEXT
        NOT NULL
        DEFAULT 'OFFLINE'
        CHECK (
          availability_status IN (
            'OFFLINE',
            'ONLINE'
          )
        ),

      home_workspace TEXT
        NOT NULL
        DEFAULT 'ONLINE'
        CHECK (
          home_workspace IN (
            'AARAU',
            'OLTEN',
            'ONLINE'
          )
        ),

      transport_type TEXT
        CHECK (
          transport_type IS NULL OR
          transport_type IN (
            'CAR',
            'SCOOTER',
            'BIKE',
            'OTHER'
          )
        ),

      approved_for_age_restricted BOOLEAN
        NOT NULL
        DEFAULT FALSE,

      max_active_deliveries INTEGER
        NOT NULL
        DEFAULT 3
        CHECK (
          max_active_deliveries >= 1
          AND max_active_deliveries <= 10
        ),

      online_since TIMESTAMPTZ,
      last_seen_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      alo_driver_profiles_availability_idx
    ON alo_driver_profiles (
      approved,
      availability_status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      alo_driver_profiles_workspace_idx
    ON alo_driver_profiles (
      home_workspace,
      availability_status
    );
  `);


  // ==========================================================
  // ALO NOW - DELIVERIES
  //
  // Eigener Delivery-Workflow.
  // Bewusst getrennt vom Pack-Workflow.
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS alo_now_deliveries (
      id BIGSERIAL PRIMARY KEY,

      shopify_order_id TEXT
        NOT NULL
        UNIQUE,

      shopify_order_name TEXT
        NOT NULL,

      fulfillment_workspace TEXT
        NOT NULL
        DEFAULT 'ONLINE'
        CHECK (
          fulfillment_workspace IN (
            'AARAU',
            'OLTEN',
            'ONLINE'
          )
        ),

      delivery_status TEXT
        NOT NULL
        DEFAULT 'WAITING_FOR_DRIVER'
        CHECK (
          delivery_status IN (
            'WAITING_FOR_DRIVER',
            'DRIVER_ASSIGNED',
            'READY_FOR_PICKUP',
            'PICKED_UP',
            'ON_THE_WAY',
            'DELIVERED',
            'CANCELLED'
          )
        ),

      assigned_driver_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL,

      requires_age_check BOOLEAN
        NOT NULL
        DEFAULT FALSE,
      age_requirement TEXT
        NOT NULL
        DEFAULT 'NONE'
        CHECK (
          age_requirement IN (
            'NONE',
            'AGE_16',
            'AGE_18'
          )
        ),
      age_verification_status TEXT
        NOT NULL
        DEFAULT 'NOT_REQUIRED'
        CHECK (
          age_verification_status IN (
            'NOT_REQUIRED',
            'PENDING',
            'VERIFIED_ONLINE',
            'VERIFIED_AT_HANDOFF'
          )
        ),
      age_verification_method TEXT
        CHECK (
          age_verification_method IS NULL
          OR age_verification_method IN (
            'ONLINE_IDENTITY',
            'ID_CHECK'
          )
        ),
      age_verified_at TIMESTAMPTZ,
      age_verified_by_driver_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL,

      temperature_class TEXT
        NOT NULL
        DEFAULT 'AMBIENT'
        CHECK (
          temperature_class IN (
            'AMBIENT',
            'CHILLED',
            'FROZEN'
          )
        ),

      service_priority INTEGER
        NOT NULL
        DEFAULT 50
        CHECK (
          service_priority >= 0
          AND service_priority <= 100
        ),

      promised_delivery_at TIMESTAMPTZ,
      estimated_delivery_at TIMESTAMPTZ,

      assigned_at TIMESTAMPTZ,
      ready_for_pickup_at TIMESTAMPTZ,
      picked_up_at TIMESTAMPTZ,
      on_the_way_at TIMESTAMPTZ,
      delivered_at TIMESTAMPTZ,
      cancelled_at TIMESTAMPTZ,

      version INTEGER
        NOT NULL
        DEFAULT 1,

      created_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

      updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW()
    );
  `);

  await db.query(`
    ALTER TABLE alo_now_deliveries
      ADD COLUMN IF NOT EXISTS age_requirement TEXT
        NOT NULL DEFAULT 'NONE',
      ADD COLUMN IF NOT EXISTS age_verification_status TEXT
        NOT NULL DEFAULT 'NOT_REQUIRED',
      ADD COLUMN IF NOT EXISTS age_verification_method TEXT,
      ADD COLUMN IF NOT EXISTS age_verified_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS age_verified_by_driver_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
          'alo_now_deliveries_age_requirement_check'
      ) THEN
        ALTER TABLE alo_now_deliveries
          ADD CONSTRAINT
            alo_now_deliveries_age_requirement_check
          CHECK (
            age_requirement IN (
              'NONE',
              'AGE_16',
              'AGE_18'
            )
          );
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
          'alo_now_deliveries_age_verification_status_check'
      ) THEN
        ALTER TABLE alo_now_deliveries
          ADD CONSTRAINT
            alo_now_deliveries_age_verification_status_check
          CHECK (
            age_verification_status IN (
              'NOT_REQUIRED',
              'PENDING',
              'VERIFIED_ONLINE',
              'VERIFIED_AT_HANDOFF'
            )
          );
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
          'alo_now_deliveries_age_verification_method_check'
      ) THEN
        ALTER TABLE alo_now_deliveries
          ADD CONSTRAINT
            alo_now_deliveries_age_verification_method_check
          CHECK (
            age_verification_method IS NULL
            OR age_verification_method IN (
              'ONLINE_IDENTITY',
              'ID_CHECK'
            )
          );
      END IF;
    END
    $$;
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      alo_now_deliveries_status_idx
    ON alo_now_deliveries (
      delivery_status,
      created_at
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      alo_now_deliveries_driver_idx
    ON alo_now_deliveries (
      assigned_driver_user_id,
      delivery_status
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      alo_now_deliveries_workspace_idx
    ON alo_now_deliveries (
      fulfillment_workspace,
      delivery_status
    );
  `);


  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_sessions (
      id BIGSERIAL PRIMARY KEY,
      staff_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      device_name TEXT,
      device_platform TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_biometric_devices (
      id BIGSERIAL PRIMARY KEY,

      staff_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,

      device_id TEXT NOT NULL,
      device_name TEXT,
      device_platform TEXT,

      secret_hash TEXT NOT NULL,

      active BOOLEAN NOT NULL DEFAULT TRUE,
      last_used_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      UNIQUE (
        staff_user_id,
        device_id
      )
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_biometric_devices_user_idx
    ON staff_biometric_devices (
      staff_user_id,
      active
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_biometric_devices_lookup_idx
    ON staff_biometric_devices (
      device_id,
      active
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_sessions_user_idx
    ON staff_sessions (
      staff_user_id
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_sessions_token_active_idx
    ON staff_sessions (
      token_hash,
      expires_at
    )
    WHERE revoked_at IS NULL;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_enrollment_tokens (
      id BIGSERIAL PRIMARY KEY,
      staff_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      purpose TEXT NOT NULL DEFAULT 'FIRST_PIN',
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_by_staff_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT staff_enrollment_tokens_purpose_check
        CHECK (
          purpose IN (
            'FIRST_PIN'
          )
        )
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_enrollment_tokens_user_idx
    ON staff_enrollment_tokens (
      staff_user_id,
      created_at DESC
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_enrollment_tokens_active_idx
    ON staff_enrollment_tokens (
      token_hash,
      expires_at
    )
    WHERE used_at IS NULL;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_activity (
      id BIGSERIAL PRIMARY KEY,
      staff_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL,
      workspace TEXT,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      CONSTRAINT staff_activity_workspace_check
        CHECK (
          workspace IS NULL OR
          workspace IN (
            'AARAU',
            'OLTEN',
            'ONLINE'
          )
        )
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_activity_user_created_idx
    ON staff_activity (
      staff_user_id,
      created_at DESC
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_push_tokens (
      id BIGSERIAL PRIMARY KEY,
      staff_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      staff_session_id BIGINT
        REFERENCES staff_sessions(id)
        ON DELETE SET NULL,
      expo_push_token TEXT NOT NULL UNIQUE,
      platform TEXT NOT NULL,
      device_name TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      last_registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      disabled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT staff_push_tokens_platform_check
        CHECK (
          platform IN (
            'ios',
            'android'
          )
        )
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_push_tokens_active_idx
    ON staff_push_tokens (
      active
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_push_tokens_user_idx
    ON staff_push_tokens (
      staff_user_id,
      active
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_push_events (
      id BIGSERIAL PRIMARY KEY,
      event_key TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      shopify_order_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      sent_at TIMESTAMPTZ,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT staff_push_events_status_check
        CHECK (
          status IN (
            'PENDING',
            'SENT',
            'FAILED'
          )
        )
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_push_events_order_idx
    ON staff_push_events (
      shopify_order_id,
      created_at DESC
    );
  `);

  // ==========================================================
  // ALO PRODUCT MASTER
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS products (
      id BIGSERIAL PRIMARY KEY,
      barcode TEXT UNIQUE,
      title TEXT NOT NULL,
      age_requirement TEXT NOT NULL DEFAULT 'NONE'
        CHECK (
          age_requirement IN (
            'NONE',
            'AGE_16',
            'AGE_18'
          )
        ),
      age_requirement_reviewed_at TIMESTAMPTZ,
      brand TEXT,
      product_name TEXT,
      flavor TEXT,
      unit_size TEXT,
      net_weight TEXT,
      manufacturer TEXT,
      traces JSONB NOT NULL DEFAULT '[]'::jsonb,
      serving_size TEXT,
      serving_recommendation TEXT,
      caffeine TEXT,
      category TEXT,
      subcategory TEXT,
      country TEXT,
      short_description TEXT,
      description_html TEXT,
      ingredients TEXT,
      allergens TEXT,
      nutrition TEXT,
      nutrition_per_100 JSONB NOT NULL DEFAULT '{}'::jsonb,
      dietary JSONB NOT NULL DEFAULT '{}'::jsonb,
      tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      search_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
      seo_title TEXT,
      seo_description TEXT,
      vendor TEXT,
      product_type TEXT,
      confidence DOUBLE PRECISION,
      field_confidence JSONB NOT NULL DEFAULT '{}'::jsonb,
      warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
      review_status TEXT NOT NULL DEFAULT 'DRAFT',
      reviewed_by TEXT,
      reviewed_at TIMESTAMPTZ,
      shopify_status TEXT NOT NULL DEFAULT 'NOT_SYNCED',
      shopify_product_id TEXT,
      shopify_variant_id TEXT,
      shopify_inventory_item_id TEXT,
      source_type TEXT,
      source_data JSONB NOT NULL DEFAULT '{}'::jsonb,
      ai_draft JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS
        age_requirement TEXT
        NOT NULL
        DEFAULT 'NONE'
  `);

  await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS
        age_requirement_reviewed_at TIMESTAMPTZ
  `);

  await db.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
          'products_age_requirement_check'
      ) THEN
        ALTER TABLE products
          ADD CONSTRAINT
            products_age_requirement_check
          CHECK (
            age_requirement IN (
              'NONE',
              'AGE_16',
              'AGE_18'
            )
          );
      END IF;
    END
    $$;
  `);

  await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS net_weight TEXT,
      ADD COLUMN IF NOT EXISTS manufacturer TEXT,
      ADD COLUMN IF NOT EXISTS traces JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS serving_size TEXT,
      ADD COLUMN IF NOT EXISTS serving_recommendation TEXT,
      ADD COLUMN IF NOT EXISTS caffeine TEXT
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      products_shopify_product_id_unique
    ON products (shopify_product_id)
    WHERE shopify_product_id IS NOT NULL
  `);

  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      products_shopify_variant_id_unique
    ON products (shopify_variant_id)
    WHERE shopify_variant_id IS NOT NULL
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      products_title_idx
    ON products (
      title
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      products_brand_idx
    ON products (
      brand
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      products_shopify_status_idx
    ON products (
      shopify_status
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS product_versions (
      id BIGSERIAL PRIMARY KEY,
      product_id BIGINT NOT NULL
        REFERENCES products(id)
        ON DELETE CASCADE,
      snapshot JSONB NOT NULL,
      changed_by TEXT,
      change_source TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      product_versions_product_idx
    ON product_versions (
      product_id,
      created_at DESC
    );
  `);

  // ==========================================================
  // FERTIG
  // ==========================================================

  
  // ==========================================================
  // ALO_STAFF_V2_ACCESS_MIGRATION
  // Profile / Jobs / Permission Overrides
  // ==========================================================

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS job_key TEXT
      NOT NULL DEFAULT 'sales'
  `);

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS permissions JSONB
      NOT NULL DEFAULT '[]'::jsonb
  `);

  // Multiple operational functions per employee.
  //
  // job_key remains the primary/default function for backwards
  // compatibility. job_keys contains every operational function the
  // employee may perform (for example sales + online_shop + driver).
  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS job_keys JSONB
      NOT NULL DEFAULT '[]'::jsonb
  `);

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS denied_permissions JSONB
      NOT NULL DEFAULT '[]'::jsonb
  `);

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS profile_note TEXT
  `);

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS avatar_url TEXT
  `);

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ
  `);

  await db.query(`
    ALTER TABLE staff_users
      ADD COLUMN IF NOT EXISTS approved_by BIGINT
  `);


  // Existing legacy accounts -> sensible operational jobs

  await db.query(`
    UPDATE staff_users
    SET job_key =
      CASE
        WHEN role = 'ADMIN'
          THEN 'admin'

        WHEN role = 'MANAGER'
          THEN 'management'

        WHEN role = 'PRAKTIKANT'
          THEN 'sales'

        WHEN job_key IS NULL
          OR BTRIM(job_key) = ''
          THEN 'sales'

        ELSE job_key
      END
  `);

  // Backfill the new multi-function model without changing existing
  // behaviour. Every existing primary job becomes the first function.
  await db.query(`
    UPDATE staff_users
    SET job_keys =
      jsonb_build_array(job_key)
    WHERE
      job_keys IS NULL
      OR jsonb_typeof(job_keys) <> 'array'
      OR jsonb_array_length(job_keys) = 0
  `);


  // FK for approving admin.
  // Added separately so repeated startup remains safe.

  await db.query(`
    DO $$
    BEGIN

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
          'staff_users_approved_by_fkey'
      ) THEN

        ALTER TABLE staff_users
          ADD CONSTRAINT
            staff_users_approved_by_fkey
          FOREIGN KEY (approved_by)
          REFERENCES staff_users(id)
          ON DELETE SET NULL;

      END IF;

    END
    $$
  `);


  // Operational job validation

  await db.query(`
    DO $$
    BEGIN

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
          'staff_users_job_key_check'
      ) THEN

        ALTER TABLE staff_users
          ADD CONSTRAINT
            staff_users_job_key_check

          CHECK (
            job_key IN (
              'admin',
              'management',
              'store_manager',
              'sales',
              'warehouse',
              'online_shop',
              'packing',
              'live_team',
              'driver'
            )
          );

      END IF;

    END
    $$
  `);


  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_users_job_key_idx
    ON staff_users (job_key)
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_users_default_workspace_idx
    ON staff_users (default_workspace)
  `);
console.log(
    "PostgreSQL: Shipping + Print Queue + Printers + Webhooks bereit."
  );
  // ==========================================================
  // ALO STAFF - COLLABORATION V2
  // ==========================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_chat_channels (
      id BIGSERIAL PRIMARY KEY,
      channel_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      channel_type TEXT NOT NULL
        CHECK (
          channel_type IN (
            'GLOBAL',
            'WORKSPACE',
            'DRIVERS',
            'DIRECT'
          )
        ),
      workspace TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_chat_members (
      channel_id BIGINT NOT NULL
        REFERENCES staff_chat_channels(id)
        ON DELETE CASCADE,
      staff_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (
        channel_id,
        staff_user_id
      )
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_chat_messages (
      id BIGSERIAL PRIMARY KEY,
      channel_id BIGINT NOT NULL
        REFERENCES staff_chat_channels(id)
        ON DELETE CASCADE,
      sender_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deleted_at TIMESTAMPTZ
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_chat_messages_channel_idx
    ON staff_chat_messages (
      channel_id,
      created_at DESC
    );
  `);

  /*
   * ALO Messenger V6 — STAFF PRESENCE
   *
   * Separate Kommunikations-Presence.
   * Sie verändert NICHT den Liefer-/Fahrerstatus.
   */
  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_chat_presence (
      staff_user_id BIGINT PRIMARY KEY
        REFERENCES staff_users(id)
        ON DELETE CASCADE,

      mode TEXT NOT NULL DEFAULT 'ONLINE'
        CHECK (
          mode IN (
            'ONLINE',
            'DRIVER_MODE',
            'RADIO',
            'IN_CALL'
          )
        ),

      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_chat_presence_last_seen_idx
    ON staff_chat_presence (
      last_seen_at DESC
    );
  `);


  /*
   * ALO Messenger V5 — READ STATE
   *
   * Persistenter Lesestand pro Mitarbeiter und Channel.
   */
  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_chat_channel_reads (
      channel_id BIGINT NOT NULL
        REFERENCES staff_chat_channels(id)
        ON DELETE CASCADE,
      staff_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      last_read_message_id BIGINT
        REFERENCES staff_chat_messages(id)
        ON DELETE SET NULL,
      last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (
        channel_id,
        staff_user_id
      )
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_chat_channel_reads_user_idx
    ON staff_chat_channel_reads (
      staff_user_id,
      channel_id
    );
  `);


  /*
   * ALO Messenger V3
   *
   * additive Migration:
   * - Replies referenzieren eine bestehende Nachricht
   * - Pinning bleibt serverseitig persistent
   *
   * IF NOT EXISTS macht die Migration idempotent.
   */
  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        reply_to_message_id BIGINT
        REFERENCES staff_chat_messages(id)
        ON DELETE SET NULL;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        pinned_at TIMESTAMPTZ;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        pinned_by_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL;
  `);


  /*
   * ALO Messenger V4
   *
   * Chat attachments:
   * - IMAGE ist aktuell der erste produktive Attachment-Typ.
   * - URL zeigt auf die serverseitig gespeicherte Datei.
   * - Metadaten bleiben direkt an der Nachricht.
   *
   * Additiv + idempotent, damit bestehende Chats unverändert bleiben.
   */
  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        attachment_type TEXT;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        attachment_url TEXT;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        attachment_name TEXT;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        attachment_mime_type TEXT;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        attachment_size_bytes BIGINT;
  `);

  await db.query(`
    ALTER TABLE staff_chat_messages
      ADD COLUMN IF NOT EXISTS
        attachment_data BYTEA;
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_chat_messages_reply_idx
    ON staff_chat_messages (
      reply_to_message_id
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_tasks (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      created_by_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      assigned_to_user_id BIGINT
        REFERENCES staff_users(id)
        ON DELETE SET NULL,
      workspace TEXT,
      priority TEXT NOT NULL DEFAULT 'NORMAL'
        CHECK (
          priority IN (
            'LOW',
            'NORMAL',
            'HIGH',
            'URGENT'
          )
        ),
      status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (
          status IN (
            'OPEN',
            'IN_PROGRESS',
            'DONE'
          )
        ),
      due_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      completed_by_user_id BIGINT REFERENCES staff_users(id) ON DELETE SET NULL,
      archived_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.query(`
    ALTER TABLE staff_tasks ADD COLUMN IF NOT EXISTS
      completed_by_user_id BIGINT REFERENCES staff_users(id) ON DELETE SET NULL
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_tasks_assignee_idx
    ON staff_tasks (
      assigned_to_user_id,
      status,
      due_at
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_calendar_events (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      created_by_user_id BIGINT NOT NULL
        REFERENCES staff_users(id)
        ON DELETE CASCADE,
      workspace TEXT,
      event_type TEXT NOT NULL DEFAULT 'GENERAL',
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      cancelled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (ends_at >= starts_at)
    );
  `);


  // ALO_CALENDAR_REMINDERS_V49
  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_calendar_reminders (
      id BIGSERIAL PRIMARY KEY,
      event_id BIGINT NOT NULL REFERENCES staff_calendar_events(id) ON DELETE CASCADE,
      staff_user_id BIGINT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
      minutes_before INTEGER NOT NULL,
      remind_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT $$PENDING$$,
      attempts INTEGER NOT NULL DEFAULT 0,
      sent_at TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (minutes_before IN (10, 60, 1440, 2880, 10080)),
      CHECK (status IN ($$PENDING$$, $$PROCESSING$$, $$SENT$$, $$FAILED$$)),
      UNIQUE (event_id, staff_user_id, minutes_before)
    );
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS staff_calendar_reminders_due_idx
    ON staff_calendar_reminders (status, remind_at);
  `);

  // ALO_V49F_DELIVERIES: pro Geraet separat nachvollziehbare Expo-Annahme
  await db.query(`
    CREATE TABLE IF NOT EXISTS staff_calendar_reminder_deliveries (
      id BIGSERIAL PRIMARY KEY,
      reminder_id BIGINT NOT NULL REFERENCES staff_calendar_reminders(id) ON DELETE CASCADE,
      push_token_id BIGINT NOT NULL REFERENCES staff_push_tokens(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      accepted_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (reminder_id, push_token_id),
      CHECK (status IN ('PENDING', 'SENT', 'FAILED'))
    );
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS staff_calendar_reminder_deliveries_status_idx
    ON staff_calendar_reminder_deliveries (reminder_id, status);
  `);

  await db.query(`
    CREATE INDEX IF NOT EXISTS
      staff_calendar_events_time_idx
    ON staff_calendar_events (
      starts_at,
      ends_at
    );
  `);


  await ensureAloNowGpsSchema();


    // ALO_NOW_V4836_TIP_SCHEMA
    await db.query(`
      CREATE TABLE IF NOT EXISTS
      alo_now_tip_payments_v4836 (

        request_id UUID PRIMARY KEY
          REFERENCES alo_now_order_requests(id),

        delivery_id BIGINT NOT NULL UNIQUE
          REFERENCES alo_now_deliveries(id),

        original_order_id TEXT NOT NULL UNIQUE,

        driver_user_id BIGINT NOT NULL
          REFERENCES staff_users(id),

        workspace TEXT NOT NULL
          CHECK(workspace IN ('AARAU','OLTEN')),

        checkout_reference UUID NOT NULL UNIQUE,

        draft_order_id TEXT UNIQUE,

        tip_shopify_order_id TEXT UNIQUE,

        capture_reference TEXT UNIQUE,

        amount_rappen INTEGER NOT NULL
          CHECK(amount_rappen BETWEEN 100 AND 10000),

        refunded_rappen INTEGER NOT NULL DEFAULT 0
          CHECK(refunded_rappen >= 0),

        currency TEXT NOT NULL DEFAULT 'CHF'
          CHECK(currency='CHF'),

        payment_status TEXT NOT NULL DEFAULT 'RESERVED'
          CHECK(payment_status IN (
            'RESERVED',
            'CREATE_UNCERTAIN',
            'CHECKOUT_READY',
            'PAID',
            'PARTIALLY_REFUNDED',
            'REFUNDED',
            'CANCELLED'
          )),

        paid_at TIMESTAMPTZ,

        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CHECK(refunded_rappen <= amount_rappen),

        CHECK(
          tip_shopify_order_id IS NULL
          OR tip_shopify_order_id <> original_order_id
        ),

        CHECK(
          payment_status NOT IN (
            'PAID','PARTIALLY_REFUNDED','REFUNDED'
          )
          OR (
            paid_at IS NOT NULL
            AND capture_reference IS NOT NULL
            AND tip_shopify_order_id IS NOT NULL
            AND draft_order_id IS NOT NULL
          )
        )
      );

      CREATE INDEX IF NOT EXISTS
      alo_now_tip_driver_v4836_idx
      ON alo_now_tip_payments_v4836(
        driver_user_id,workspace,paid_at
      );
    `);


    // ALO_NOW_V4836E_CHECKOUT_RECOVERY
    await db.query(`
      ALTER TABLE alo_now_tip_payments_v4836
        ADD COLUMN IF NOT EXISTS checkout_url TEXT;
    `);

  // ALO_NOW_V4836L_TIP_AUDIT_SCHEMA
  await db.query(`
    ALTER TABLE alo_now_tip_payments_v4836
      ADD COLUMN IF NOT EXISTS reconciliation_checked_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS reconciliation_review_required BOOLEAN
        NOT NULL DEFAULT FALSE;
  `);

  // ALO_NOW_V4836N_PAYOUT_SCHEMA

  await db.query(`
    CREATE TABLE IF NOT EXISTS
      alo_now_tip_payouts_v4836 (

      id UUID PRIMARY KEY,

      driver_user_id BIGINT NOT NULL
        REFERENCES staff_users(id),

      recorded_by_user_id BIGINT NOT NULL
        REFERENCES staff_users(id),

      amount_rappen INTEGER NOT NULL
        CHECK(amount_rappen > 0),

      currency TEXT NOT NULL DEFAULT 'CHF'
        CHECK(currency='CHF'),

      method TEXT NOT NULL
        CHECK(method IN ('BANK','TWINT','CASH')),

      external_reference TEXT NOT NULL UNIQUE
        CHECK(char_length(external_reference)
          BETWEEN 6 AND 120),

      paid_at TIMESTAMPTZ NOT NULL,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      CHECK(paid_at <= created_at)
    );

    CREATE INDEX IF NOT EXISTS
      alo_now_tip_payout_driver_idx
    ON alo_now_tip_payouts_v4836(
      driver_user_id,paid_at DESC
    );
  `);

  // ALO_NOW_V4231_FEEDBACK_SCHEMA

    await db.query(`
      CREATE TABLE IF NOT EXISTS alo_now_driver_feedback (
        request_id UUID PRIMARY KEY
          REFERENCES alo_now_order_requests(id),
        delivery_id BIGINT NOT NULL UNIQUE
          REFERENCES alo_now_deliveries(id),
        driver_user_id BIGINT NOT NULL,
        shopify_order_id TEXT NOT NULL,
        rating SMALLINT
          CHECK(rating BETWEEN 1 AND 5),
        service_rating SMALLINT
          CHECK(service_rating BETWEEN 1 AND 5),
        comment TEXT
          CHECK(char_length(comment)<=500),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS
        alo_now_driver_feedback_driver_idx
      ON alo_now_driver_feedback(
        driver_user_id,created_at
      );
    `);


}


/*
ALO STAFF COLLABORATION V2
Run by initDatabase().
*/


