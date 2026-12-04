-- spec/backend/projects.md, "A project is one row of immutable revisions and separate application records".
INSERT INTO project_revision_kinds (project_id, revision, kind)
WITH reviewed (project_id, revision, previous_sha256, manifest_sha256, kind) AS (VALUES
  ('asi', 2, 'bfd3125a19ae1bab99636de59863884c4bcc523ae5382fc098f40108ae6bdbf1', '2f96ac17cd1496104690bdc0d89e6c5fd24fd9b0d5e86924c6e7aaf6af33891d', 'AdminException'),
  ('asi', 3, '2f96ac17cd1496104690bdc0d89e6c5fd24fd9b0d5e86924c6e7aaf6af33891d', 'c5275dd1e30181bbccbe87fb69fdc7015c7b3a721e768d8a45b2a0a39e164537', 'AdminException'),
  ('asi', 4, 'c5275dd1e30181bbccbe87fb69fdc7015c7b3a721e768d8a45b2a0a39e164537', '2445b8ebfa6b6b394cd58e954b4f87603b349dd4395874835df48d73df8b5028', 'Activated'),
  ('asi', 5, '2445b8ebfa6b6b394cd58e954b4f87603b349dd4395874835df48d73df8b5028', '8dc4a0c55ea342d20ed810dbec0c4570d52bf0540235d162ccc73f3c71ec3153', 'OwnerUpdate'),
  ('canonry', 2, 'a6aeee9b515af0a50903496b9d7b0b77d05fc6297f1f2190e6cb015935ab39c8', '2d58605cea2bdbe4c4cec571edfee55aa0e2fc2ba19c3531ba1259f30f2a21a2', 'AdminException'),
  ('darling-arm64', 2, '95b2cdaeef62fa476a1951415cc3ba2ab0d15184dd1675adcaad1b258c193dde', '95b2cdaeef62fa476a1951415cc3ba2ab0d15184dd1675adcaad1b258c193dde', 'AdminException'),
  ('delta-star', 2, '17f927035da28efa21ada5b7164160eca969a8ab3a84dd15df97346724034dfe', '7f032c16c2df7e8c2972d7f932586d9805afca223fe21bdd1f75f879af06dfa3', 'AdminException'),
  ('delta-star', 3, '7f032c16c2df7e8c2972d7f932586d9805afca223fe21bdd1f75f879af06dfa3', '2a4aa9eb6e6e8a5a6dbdd76c47cc4dc39daa86cd209f5bf540aecb7ec9cf6a18', 'Activated'),
  ('delta-star', 4, '2a4aa9eb6e6e8a5a6dbdd76c47cc4dc39daa86cd209f5bf540aecb7ec9cf6a18', 'fedf851e58f8468ca47000a807a36b4fa13a446ffc3f5e8971d7db22215daebe', 'OwnerUpdate'),
  ('eliza', 2, '876f9148b017b31f4930b73214e17de2541066ed6e406c6410a7a4c62bea3965', '2e556de5c27e955020832059240a8bfc0669dbfb23e7bf15aa4cd8e583143f7a', 'AdminException'),
  ('eliza', 3, '2e556de5c27e955020832059240a8bfc0669dbfb23e7bf15aa4cd8e583143f7a', '5317c48ac6c61210007b7d4397a4079c29a0f0d30ccb42b84a253f809d60321a', 'Activated'),
  ('eliza', 4, '5317c48ac6c61210007b7d4397a4079c29a0f0d30ccb42b84a253f809d60321a', 'a41a44ce2ae64e35c3764c3be6963cfeb4474ca4ade5a13777261c1594e720f3', 'OwnerUpdate'),
  ('feed', 2, '7d4161f9a3f269822e813edbdbe5aedb5f4a921f2b9005ca8f66e677ee23ceef', 'd56a9516699c66e73e7ac3f9af7702151c724b65d641dc08e9518b0e23cd0fea', 'AdminException'),
  ('heir-elements-sdk', 2, '67bc0688ebda16ee280aadd8fd50e36080025ac43f765660975cc0fafeb0b6ea', 'ff7571a75569ca8ae0bc5aa4819b2563c44d6168008d241a0c31e106e6b8a37b', 'AdminDelist'),
  ('nurosos', 2, '2f516fcc02654c63c840571ebe56b998f6b467998f37ed7a5012f75ab2621c20', '2f516fcc02654c63c840571ebe56b998f6b467998f37ed7a5012f75ab2621c20', 'AdminException'),
  ('payzcode-ai', 2, 'ad5ef3cdb97c9e02ad6f2ef23af1da6088264897a5f8c63d330d3a7fe57b81bd', 'ad5ef3cdb97c9e02ad6f2ef23af1da6088264897a5f8c63d330d3a7fe57b81bd', 'AdminException'),
  ('slopdotcash', 2, 'a462c093e9b8d5612697e536b0195f1a496d8aff7fecf24cbf53e52f3bfd4080', 'f5bfac732480205c13df0748f6efa07238029a3209a625035ee6f44112ed7269', 'AdminException'),
  ('slopdotcash', 3, 'f5bfac732480205c13df0748f6efa07238029a3209a625035ee6f44112ed7269', '78f58b41b6bb3d5e7323e8b2997f8de325cf8af9b5557f317dbb7c30e77b4c89', 'AdminException'),
  ('slopdotcash', 4, '78f58b41b6bb3d5e7323e8b2997f8de325cf8af9b5557f317dbb7c30e77b4c89', '108ac134d68e0ba8d9bfa572b222b4f2104366da04c0dd76b898114ee91348cd', 'Activated'),
  ('slopdotcash', 5, '108ac134d68e0ba8d9bfa572b222b4f2104366da04c0dd76b898114ee91348cd', 'de69a8a9e9811b49a770de162a34dbeb7715c2dcb17c7b269e01dd1c9b7458d5', 'OwnerUpdate'),
  ('thenetwork', 2, 'ab0148be1ed8f2f93832b27a7990c14e86e3b150fe893c9a432a0fdcba8d9cb7', '6ab4a4d940b1c36c13977145e767f18ebe62d344d5035cc259c48c516d3e56f0', 'Placement'),
  ('thenetwork', 3, '6ab4a4d940b1c36c13977145e767f18ebe62d344d5035cc259c48c516d3e56f0', '8f31be5ba250f991035eff890f3c632c11df96c88338902363fa4807b72cbad6', 'Activated'),
  ('thenetwork', 4, '8f31be5ba250f991035eff890f3c632c11df96c88338902363fa4807b72cbad6', '9c8a89e984cc866d9332777f806f533437eb2a22505856502e259547d4551fad', 'OwnerUpdate')
)
SELECT r.project_id, r.revision, reviewed.kind
FROM reviewed
JOIN project_revisions r ON r.project_id = reviewed.project_id AND r.revision = reviewed.revision
 AND r.manifest_sha256 = reviewed.manifest_sha256
JOIN project_revisions previous ON previous.project_id = r.project_id AND previous.revision = r.revision - 1
 AND previous.manifest_sha256 = reviewed.previous_sha256
LEFT JOIN project_revision_kinds known ON known.project_id = r.project_id AND known.revision = r.revision
WHERE known.kind IS NULL;
