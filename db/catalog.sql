-- Reference schema only. No deployment hook. Caller owns the transaction.
CREATE SCHEMA catalog;
SET LOCAL search_path = catalog, pg_catalog;

CREATE TABLE country (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iso3 text UNIQUE NOT NULL CHECK (iso3 ~ '^[A-Z]{3}$')
);
CREATE TABLE place (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id uuid NOT NULL REFERENCES country,
  timezone text NOT NULL CHECK (btrim(timezone) <> ''),
  latitude numeric NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric NOT NULL CHECK (longitude BETWEEN -180 AND 180)
);
CREATE TABLE place_name (
  place_id uuid REFERENCES place,
  locale text CHECK (btrim(locale) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  PRIMARY KEY (place_id, locale)
);
CREATE TABLE vertical (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (btrim(code) <> '')
);
CREATE TABLE attribute_schema (
  vertical_id uuid REFERENCES vertical,
  version integer CHECK (version > 0),
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  PRIMARY KEY (vertical_id, version)
);
CREATE TABLE organization (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE business (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organization
);
CREATE TABLE business_location (
  business_id uuid REFERENCES business,
  place_id uuid REFERENCES place,
  PRIMARY KEY (business_id, place_id)
);
CREATE TABLE experience (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  place_id uuid NOT NULL,
  vertical_id uuid NOT NULL,
  schema_version integer NOT NULL,
  attributes jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  FOREIGN KEY (business_id, place_id) REFERENCES business_location,
  FOREIGN KEY (vertical_id, schema_version) REFERENCES attribute_schema
);
CREATE INDEX experience_discovery ON experience(vertical_id, place_id);
CREATE TABLE experience_text (
  experience_id uuid REFERENCES experience,
  locale text CHECK (btrim(locale) <> ''),
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text NOT NULL,
  PRIMARY KEY (experience_id, locale)
);
CREATE TABLE offer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  experience_id uuid NOT NULL REFERENCES experience
);
CREATE TABLE price (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id uuid NOT NULL REFERENCES offer,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  UNIQUE (offer_id, currency)
);
CREATE TABLE availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id uuid NOT NULL REFERENCES offer,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  UNIQUE (offer_id, starts_at)
);
CREATE TABLE inventory (
  availability_id uuid PRIMARY KEY REFERENCES availability,
  capacity integer NOT NULL CHECK (capacity >= 0),
  remaining integer NOT NULL CHECK (remaining BETWEEN 0 AND capacity)
);
