CREATE TABLE IF NOT EXISTS rizora_audio_tracks (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT 'RIZORA Creator',
  kind TEXT NOT NULL CHECK (kind IN ('beat','song','voiceover','recording','mixdown')),
  bucket TEXT NOT NULL,
  object_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  duration_seconds NUMERIC(10,2),
  bpm INTEGER,
  musical_key TEXT,
  swing NUMERIC(5,3) NOT NULL DEFAULT 0,
  tags TEXT[] NOT NULL DEFAULT '{}',
  license TEXT NOT NULL DEFAULT 'all-rights-reserved',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  waveform_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  search_vector TSVECTOR NOT NULL DEFAULT ''::tsvector,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE rizora_audio_tracks ADD COLUMN IF NOT EXISTS cover_bucket TEXT;
ALTER TABLE rizora_audio_tracks ADD COLUMN IF NOT EXISTS cover_path TEXT;
ALTER TABLE rizora_audio_tracks ADD COLUMN IF NOT EXISTS waveform_bucket TEXT;
ALTER TABLE rizora_audio_tracks ADD COLUMN IF NOT EXISTS waveform_path TEXT;

CREATE INDEX IF NOT EXISTS rizora_audio_tracks_user_created_idx ON rizora_audio_tracks(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rizora_audio_tracks_public_created_idx ON rizora_audio_tracks(is_public, created_at DESC);
CREATE INDEX IF NOT EXISTS rizora_audio_tracks_kind_idx ON rizora_audio_tracks(kind, created_at DESC);
CREATE INDEX IF NOT EXISTS rizora_audio_tracks_tags_idx ON rizora_audio_tracks USING GIN(tags);
CREATE INDEX IF NOT EXISTS rizora_audio_tracks_search_idx ON rizora_audio_tracks USING GIN(search_vector);

CREATE OR REPLACE FUNCTION rizora_audio_tracks_search_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple',
    coalesce(NEW.title,'') || ' ' || coalesce(NEW.artist,'') || ' ' ||
    coalesce(NEW.kind,'') || ' ' || array_to_string(coalesce(NEW.tags,'{}'::text[]),' ') || ' ' ||
    coalesce(NEW.musical_key,'') || ' ' || coalesce(NEW.license,'')
  );
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rizora_audio_tracks_search_trigger ON rizora_audio_tracks;
CREATE TRIGGER rizora_audio_tracks_search_trigger
BEFORE INSERT OR UPDATE ON rizora_audio_tracks
FOR EACH ROW EXECUTE FUNCTION rizora_audio_tracks_search_update();

CREATE TABLE IF NOT EXISTS rizora_audio_stems (
  id UUID PRIMARY KEY,
  track_id UUID NOT NULL REFERENCES rizora_audio_tracks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  stem_type TEXT NOT NULL,
  bucket TEXT NOT NULL,
  object_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'audio/wav',
  size_bytes BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(track_id, stem_type)
);
CREATE INDEX IF NOT EXISTS rizora_audio_stems_track_idx ON rizora_audio_stems(track_id);

CREATE TABLE IF NOT EXISTS rizora_audio_jobs (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('beat','music','voiceover','mixdown','analyze')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','ready','failed','cancelled')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status_message TEXT NOT NULL DEFAULT 'Waiting for an audio worker',
  track_id UUID REFERENCES rizora_audio_tracks(id) ON DELETE SET NULL,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS rizora_audio_jobs_claim_idx ON rizora_audio_jobs(status, available_at, created_at);
CREATE INDEX IF NOT EXISTS rizora_audio_jobs_user_idx ON rizora_audio_jobs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rizora_audio_playlists (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rizora_audio_playlists_user_idx ON rizora_audio_playlists(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS rizora_audio_playlist_items (
  playlist_id UUID NOT NULL REFERENCES rizora_audio_playlists(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES rizora_audio_tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(playlist_id, track_id)
);

CREATE TABLE IF NOT EXISTS rizora_audio_likes (
  user_id TEXT NOT NULL,
  track_id UUID NOT NULL REFERENCES rizora_audio_tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id, track_id)
);
CREATE INDEX IF NOT EXISTS rizora_audio_likes_track_idx ON rizora_audio_likes(track_id);

CREATE TABLE IF NOT EXISTS rizora_audio_history (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  track_id UUID NOT NULL REFERENCES rizora_audio_tracks(id) ON DELETE CASCADE,
  listened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  position_seconds NUMERIC(10,2) NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS rizora_audio_history_user_idx ON rizora_audio_history(user_id, listened_at DESC);

CREATE TABLE IF NOT EXISTS rizora_audio_queue_items (
  user_id TEXT NOT NULL,
  track_id UUID NOT NULL REFERENCES rizora_audio_tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id, track_id)
);
CREATE INDEX IF NOT EXISTS rizora_audio_queue_user_idx ON rizora_audio_queue_items(user_id, position);

CREATE TABLE IF NOT EXISTS rizora_audio_storage_objects (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  bucket TEXT NOT NULL,
  object_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  purpose TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(bucket, object_path)
);


CREATE TABLE IF NOT EXISTS rizora_audio_brand_kits (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  primary_color CHAR(7) NOT NULL DEFAULT '#251D30',
  secondary_color CHAR(7) NOT NULL DEFAULT '#756487',
  accent_color CHAR(7) NOT NULL DEFAULT '#C6B4DE',
  font_family TEXT NOT NULL DEFAULT 'Inter',
  caption_style TEXT NOT NULL DEFAULT 'clean',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rizora_audio_brand_kits_user_updated_idx
  ON rizora_audio_brand_kits(user_id, updated_at DESC);
