-- spec/backend/mergeActivity.md, "A bounded daily run reads due repositories of active projects"
ALTER TABLE repository_merge_activity
  ADD COLUMN merged_capped INTEGER CHECK (merged_capped IS NULL OR merged_capped IN (0, 1));
