-- spec/slopbot/composition.md, "A confirmed maintainer reopen from the retained webhook source marks the attempt reopened, records the reopen and reverses the debit"; spec/slopbot/valueInference.md, "Take all source leases or none".
CREATE INDEX slopbot_deliveries_confirmed_reopen
 ON slopbot_deliveries(json_extract(reopen_source, '$.itemNodeId'), json_extract(reopen_source, '$.revision'))
 WHERE reopen_confirmed_at IS NOT NULL;
CREATE INDEX slopbot_value_source_leases_delivery
 ON slopbot_value_source_leases(delivery_id, claim_token);
