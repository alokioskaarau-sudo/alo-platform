-- ALO_V4512
-- Internal documentation only.
-- No storefront or Shopify integration.

DO $migration$
DECLARE
  product_id_type TEXT;
BEGIN

  IF to_regclass(
    'alo_product_documentation_v4510'
  ) IS NOT NULL THEN
    RAISE EXCEPTION
      'Documentation table already exists. Inspect schema first.';
  END IF;

  SELECT format_type(
    a.atttypid,
    a.atttypmod
  )
  INTO product_id_type
  FROM pg_attribute a
  WHERE a.attrelid = 'products'::regclass
    AND a.attname = 'id'
    AND a.attnum > 0
    AND NOT a.attisdropped;

  IF product_id_type IS NULL THEN
    RAISE EXCEPTION
      'Product primary key not found';
  END IF;

  EXECUTE format($ddl$
CREATE TABLE
  alo_product_documentation_v4510 (

  product_id %s NOT NULL
    REFERENCES products(id)
    ON DELETE RESTRICT,

  photo_type TEXT NOT NULL
    CHECK (
      photo_type IN (
        'FRONT',
        'BACK',
        'DETAIL'
      )
    ),

  image_data BYTEA NOT NULL
    CHECK (
      octet_length(image_data) > 0
      AND
      octet_length(image_data) <= 10485760
    ),

  mime_type TEXT NOT NULL
    DEFAULT 'image/png'
    CHECK (mime_type = 'image/png'),

  image_width INTEGER NOT NULL
    DEFAULT 1024
    CHECK (image_width = 1024),

  image_height INTEGER NOT NULL
    DEFAULT 1024
    CHECK (image_height = 1024),

  created_at TIMESTAMPTZ NOT NULL
    DEFAULT NOW(),

  updated_at TIMESTAMPTZ NOT NULL
    DEFAULT NOW(),

  PRIMARY KEY (
    product_id,
    photo_type
  )
);

  $ddl$, product_id_type);

END;
$migration$;
