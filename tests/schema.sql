BEGIN;
\ir ../db/catalog.sql
DO $$
DECLARE
  c uuid; p uuid; v uuid; org uuid; b uuid; e uuid; o uuid; slot uuid;
BEGIN
  INSERT INTO country (iso3) VALUES ('VNM') RETURNING id INTO c;
  INSERT INTO place (country_id, timezone, latitude, longitude)
    VALUES (c,'Asia/Ho_Chi_Minh',10,108) RETURNING id INTO p;
  INSERT INTO place_name VALUES (p,'en','Fixture'), (p,'vi','Mẫu');
  INSERT INTO vertical (code) VALUES ('fixture') RETURNING id INTO v;
  INSERT INTO attribute_schema VALUES (v,1,'{}');
  INSERT INTO organization DEFAULT VALUES RETURNING id INTO org;
  INSERT INTO business (organization_id) VALUES (org) RETURNING id INTO b;
  INSERT INTO business_location VALUES (b,p);
  INSERT INTO experience (business_id,place_id,vertical_id,schema_version)
    VALUES (b,p,v,1) RETURNING id INTO e;
  INSERT INTO offer (experience_id) VALUES (e) RETURNING id INTO o;
  INSERT INTO price (offer_id,currency,amount_minor) VALUES (o,'VND',0),(o,'USD',100);
  INSERT INTO availability (offer_id,starts_at,ends_at)
    VALUES (o,now(),now()+interval '1 hour') RETURNING id INTO slot;
  INSERT INTO inventory VALUES (slot,1,1);

  BEGIN UPDATE experience SET schema_version=2;
    RAISE EXCEPTION 'unknown version accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN UPDATE place SET latitude=91;
    RAISE EXCEPTION 'invalid latitude accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE price SET amount_minor=-1;
    RAISE EXCEPTION 'negative amount accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE price SET currency='usd' WHERE currency='USD';
    RAISE EXCEPTION 'invalid currency format accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE availability SET ends_at=starts_at;
    RAISE EXCEPTION 'empty slot accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE inventory SET remaining=2;
    RAISE EXCEPTION 'excess inventory accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
DO $$ BEGIN
  IF to_regnamespace('catalog') IS NOT NULL THEN RAISE EXCEPTION 'rollback failed'; END IF;
END $$;
