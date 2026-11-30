-- spec/backend/projects.md, "A project is one row of immutable revisions and separate application records".
-- Record the kinds of reviewed legacy revisions missed by 0200 and 0202. Each
-- kind binds both public manifest receipts. Existing kinds remain immutable.
INSERT INTO project_revision_kinds (project_id, revision, kind)
WITH reviewed (project_id, revision, previous_sha256, manifest_sha256, kind) AS (VALUES
  ('asi', 9, 'fc31cd2019bcff2c7b1971f1c04ae5689fade4e45b3f577f0ee715d2296398e4', 'a3eff392b868cebcefbfc4a2993e7a80cd9e4dce048748bd302bdfc9a0fe806e', 'AdminException'),
  ('beam', 4, 'fdf26d8eccec0d83d0c5020eab600fffa460738d82973e3600f7bc1ebb99f22a', '91e1d71e7de9776591216f0324537ca1ae57c320550519a731b8fcd7a9dbe772', 'AdminDelist'),
  ('eliza', 6, 'ce6605165f1cac6ad0e2842ea35f287e4e4b28c82b70c2479dd0b9ecf3377a4d', '05b53fd9a08371ea33babcab885f8b247706d0a23fa07f1e73ebeefdbfe4c742', 'OwnerUpdate'),
  ('eliza-valhallaos', 2, '8bc8cbdae32c852a29ccc745e4565ea69596e1fa6b4880e64af8759dfcc56636', 'a3a0526b890c554d3857bb2f2a2888a6e991391598268e50963d47f64e784d8e', 'AdminException'),
  ('feed', 8, 'd600433ac17e054357e350e7718e64f67041b27153b71d26f10c9fab059ee390', 'a43120120ee0b66992d8990a6ed4f07b9b6c552f5e3b4d3715d018a6be231be5', 'AdminException'),
  ('fortune-launchpad', 2, '039d1e8310ecf56e4a1090e27edaf5101beee3e5e08969eca2745fcdaad4d403', '036771bf59f438ebf0ddecce843f756866bb1316e66dda9c3eb2788f2c950480', 'AdminException'),
  ('gocode', 2, '1c1d3a3b77e8df94a105dd7b680f408140e628c7406670fc05bb6444f8f33290', '4c9553ab0d5a27f4a981717dfa0d3f65a08bbfc98d441a5f5efae8a074906a8e', 'AdminException'),
  ('orbio-contracts', 3, 'dc01d74fe6c93de77eb7a96cc9ad1dd99283847d3fc4ea8c36546a5edfe4a5ba', 'e1582eaa859fbf8c140543568a9bcb140192f1672a2f5c5aa6217addeb4ff8e0', 'Placement'),
  ('slop-cash-reverse-engineering', 3, 'b5009b52d67e17da6904298ee76899208be840b930a0fa36f4c1f0b4556da8a6', '7b49549a08ae87836b87b5a378c7e20a596bda06c31b57709eb8e010e6ce91be', 'AdminDelist'),
  ('slopdotcash', 10, '6a3d3531ee52806128c9dd1e644992b8660a01ff0cf9da99191225cafde693fc', '7c6f2b38780882501e7c779973a4e842210ec6dff3cef8094f20c1bab11ac2f8', 'AdminException'),
  ('slopdotcash', 11, '7c6f2b38780882501e7c779973a4e842210ec6dff3cef8094f20c1bab11ac2f8', '5c8416ba8ca9c172512bc24dcacfbda4d7d4c3cf96948d7ad1192eb9259faa33', 'AdminException'),
  ('slopdotcash1', 2, '41064185c342e94fe598f5ad945d952edc4ed0c8bdaacde26996ee086ae302f8', '7a2b3226dd56ed903e1087bf8b59cb06d5eb3c86a596663e10a87fa87f538d27', 'AdminException'),
  ('slopdotcash1', 4, 'ce9fbb0e1f0a99ff82e94e7ff2d9d906449dd6243f5d593fb9f3267a183f1232', '7a2b3226dd56ed903e1087bf8b59cb06d5eb3c86a596663e10a87fa87f538d27', 'AdminHold'),
  ('spawn-backrooms', 3, '424f1052b0d50daa37f13f29fbf2cdd68ae2ada515c7dd332d2f1bddbc6903e3', 'f0a0a2ed6eeeb4da036927fef53ec282a3da860c6f8716d55817e7b32b94271c', 'OwnerUpdate'),
  ('teeny-s-brain', 4, 'dd81dbde822aa7560306aa1b5f31fd940f024265f7031895dc020e86fbda6539', 'dc3b6d3f1fc6b9e43c274fa209d0b1c4d7896bd588a91102b473019668486f6d', 'AdminException'),
  ('teeny-s-brain', 6, '025b549be12ffd1115a97ae5d0491ed602ff2d693ce1288b63ed8c819036345c', '403fce8a99c7b7f4705c932d96278eaab8ad94de9eeef0b16e3a90c9820f4628', 'AdminException'),
  ('thenetwork', 7, 'cef984a350d2895cdb67d56079a51a171d0a312870bf8fde7b8d94b7616f8c72', 'fe29a09d36c7c639ad8597c7d54d1d11a7e9e46a281c518d18805f8a57d488c7', 'Placement'),
  ('thenetwork', 8, 'fe29a09d36c7c639ad8597c7d54d1d11a7e9e46a281c518d18805f8a57d488c7', '6d1d685a2fbaac0d8159877786c3829a61d8a6b16fe5094dd8198aeca0b46571', 'AdminException'),
  ('thenetwork', 10, '8d135d1428f04631eec07325070b6ec3156f2b86a242129973db32903ec6b624', '042623e16f4d9adb7f9f4162b4c3782c3073d08efe0833d8a32dca909facf401', 'OwnerUpdate'),
  ('thenetwork', 12, '5baf95dd68596344382e9152bcfc0d8b91cb1cca7aa5daff7e23d1d07f1ec448', 'a055f5e6edd742287899094c125e6ab1d8d28480f918e0b3b40a7500f0fab97c', 'OwnerUpdate'),
  ('toon-plugins', 4, '4517bf57fb661b203a883265dbbd49d8cdaeceae2d7c26d1314b13af383fa33c', '3c6ab854d42e76156c3e20b19360c7ce2eed114df34fe6eaf04d9d719e2d4695', 'RepositoryAppended'),
  ('toon-plugins', 12, '66d35f2e741d9ea638cc5c139540a4276dd4390b42b516d45f143ace8da6de9d', '17d8a79598cde619fadee3d7f2148f3cc532e6793e1c1924d9096bfe64ffcf07', 'AdminException'),
  ('umia-protocol', 5, '9df8140707c52ef7bdd71256dba8c2e7634ae06e070ef3d902869c08036dc726', '9091162ba3a5c9870889378d550ceaa82c259089a43ce7d17768dbda4b7eae30', 'Placement'),
  ('unbrowse', 2, '62ff348952d7e579266e7d8145590f08e4ed51a55bf167af8d3ad0f753269f52', '625199a31b4298b69cabe93b756ff94bf3bcc5ef51a35a9d55e0cefc3a444d42', 'AdminException'),
  ('unbrowse', 4, '53504da5f99d142513dc6701179355c07927c5e3f6b7e19faf66fdec6ba706e5', '625199a31b4298b69cabe93b756ff94bf3bcc5ef51a35a9d55e0cefc3a444d42', 'AdminHold')
)
SELECT r.project_id, r.revision, reviewed.kind
FROM reviewed
JOIN project_revisions r ON r.project_id = reviewed.project_id AND r.revision = reviewed.revision
 AND r.manifest_sha256 = reviewed.manifest_sha256
JOIN project_revisions previous ON previous.project_id = r.project_id AND previous.revision = r.revision - 1
 AND previous.manifest_sha256 = reviewed.previous_sha256
LEFT JOIN project_revision_kinds known ON known.project_id = r.project_id AND known.revision = r.revision
WHERE known.kind IS NULL;
