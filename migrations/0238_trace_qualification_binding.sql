-- spec/contributor/traceServer.md, "A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check"
ALTER TABLE trace_qualifications ADD COLUMN end_commit TEXT;
ALTER TABLE trace_qualifications ADD COLUMN session_started_at TEXT;
ALTER TABLE trace_qualifications ADD COLUMN session_ended_at TEXT;
