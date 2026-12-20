import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("shellWrites cryptographic tools", () => {
  it("counts the file a gpg, openssl, age, minisign, signify, sops, mkcert, ssh-keygen, keytool, jarsigner, codesign, cosign, sq, step, certbot, lego, acme.sh or htpasswd command writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["echo x >> gen/f", ["/repo/gen/f"]],
    ["gpg -r alice -e gen/secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["gpg --recipient alice --encrypt gen/secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["gpg -a -r alice -e gen/secret.txt", ["/repo/gen/secret.txt.asc"]],
    ["gpg --armor --encrypt gen/secret.txt", ["/repo/gen/secret.txt.asc"]],
    ["gpg -c gen/secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["gpg --symmetric --cipher-algo AES256 gen/secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["gpg -s gen/doc.txt", ["/repo/gen/doc.txt.gpg"]],
    ["gpg --clearsign gen/doc.txt", ["/repo/gen/doc.txt.asc"]],
    ["gpg -b gen/doc.txt", ["/repo/gen/doc.txt.sig"]],
    ["gpg --detach-sign --armor gen/doc.txt", ["/repo/gen/doc.txt.asc"]],
    ["gpg -u alice -b -o gen/doc.sig gen/doc.txt", ["/repo/gen/doc.sig"]],
    ["gpg -e -o gen/out.gpg gen/secret.txt", ["/repo/gen/out.gpg"]],
    ["gpg --encrypt --output=gen/out.gpg gen/secret.txt", ["/repo/gen/out.gpg"]],
    ["gpg -d gen/secret.txt.gpg", []],
    ["gpg --decrypt -o gen/secret.txt gen/secret.txt.gpg", ["/repo/gen/secret.txt"]],
    ["gpg gen/secret.txt.gpg", ["/repo/gen/secret.txt"]],
    ["gpg gen/message.asc", ["/repo/gen/message"]],
    ["gpg --encrypt-files gen/a.txt gen/b.txt", ["/repo/gen/a.txt.gpg", "/repo/gen/b.txt.gpg"]],
    ["gpg --multifile --decrypt gen/a.txt.gpg gen/b.txt.gpg", ["/repo/gen/a.txt", "/repo/gen/b.txt"]],
    ["gpg --store gen/secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["gpg --enarmor gen/blob.bin", ["/repo/gen/blob.bin.asc"]],
    ["gpg --dearmor gen/blob.bin.asc", ["/repo/gen/blob.bin"]],
    ["gpg --export alice", []],
    ["gpg --export -o gen/alice.asc alice", ["/repo/gen/alice.asc"]],
    ["gpg --export-secret-keys --output gen/secret.asc alice", ["/repo/gen/secret.asc"]],
    ["gpg --verify gen/doc.txt.sig gen/doc.txt", []],
    ["gpg --list-keys", []],
    ["gpg --fingerprint alice", []],
    ["gpg --import gen/alice.asc", []],
    ["gpg --gen-key", []],
    ["gpg --recv-keys ABC123", []],
    ["gpg --version", []],
    ["gpg -e $DEST", []],
    ["cd gen && gpg -e secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["openssl genrsa -out gen/key.pem 2048", ["/repo/gen/key.pem"]],
    ["openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out gen/key.pem", ["/repo/gen/key.pem"]],
    ["openssl ecparam -name prime256v1 -genkey -noout -out gen/ec.pem", ["/repo/gen/ec.pem"]],
    ["openssl req -new -newkey rsa:2048 -nodes -keyout gen/key.pem -out gen/csr.pem -subj /CN=example", ["/repo/gen/csr.pem", "/repo/gen/key.pem"]],
    ["openssl req -x509 -newkey rsa:2048 -keyout gen/key.pem -out gen/cert.pem -days 365 -nodes", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["openssl x509 -req -in gen/csr.pem -CA gen/ca.pem -CAkey gen/ca-key.pem -CAcreateserial -out gen/cert.pem -days 365", ["/repo/gen/cert.pem", "/repo/gen/ca.srl"]],
    ["openssl x509 -in gen/cert.pem -out gen/cert.der -outform DER", ["/repo/gen/cert.der"]],
    ["openssl ca -in gen/csr.pem -out gen/cert.pem -batch -config gen/ca.cnf", ["/repo/gen/cert.pem"]],
    ["openssl ca -gencrl -out gen/crl.pem -config gen/ca.cnf", ["/repo/gen/crl.pem"]],
    ["openssl crl -in gen/crl.pem -out gen/crl.der -outform DER", ["/repo/gen/crl.der"]],
    ["openssl pkcs12 -export -out gen/bundle.p12 -inkey gen/key.pem -in gen/cert.pem", ["/repo/gen/bundle.p12"]],
    ["openssl pkcs12 -in gen/bundle.p12 -out gen/bundle.pem -nodes", ["/repo/gen/bundle.pem"]],
    ["openssl pkcs8 -topk8 -in gen/key.pem -out gen/key8.pem", ["/repo/gen/key8.pem"]],
    ["openssl cms -sign -in gen/doc.txt -signer gen/cert.pem -inkey gen/key.pem -out gen/doc.p7", ["/repo/gen/doc.p7"]],
    ["openssl smime -encrypt -in gen/doc.txt -out gen/doc.p7 gen/cert.pem", ["/repo/gen/doc.p7"]],
    ["openssl enc -aes-256-cbc -salt -in gen/secret.txt -out gen/secret.enc", ["/repo/gen/secret.enc"]],
    ["openssl enc -d -aes-256-cbc -in gen/secret.enc -out gen/secret.txt", ["/repo/gen/secret.txt"]],
    ["openssl base64 -in gen/blob.bin -out gen/blob.b64", ["/repo/gen/blob.b64"]],
    ["openssl dgst -sha256 -sign gen/key.pem -out gen/doc.sig gen/doc.txt", ["/repo/gen/doc.sig"]],
    ["openssl dgst -sha256 -verify gen/pub.pem -signature gen/doc.sig gen/doc.txt", []],
    ["openssl pkeyutl -sign -inkey gen/key.pem -in gen/doc.txt -out gen/doc.sig", ["/repo/gen/doc.sig"]],
    ["openssl rand -out gen/rand.bin 32", ["/repo/gen/rand.bin"]],
    ["openssl rand -writerand gen/rand.bin 32", ["/repo/gen/rand.bin"]],
    ["openssl ts -query -data gen/doc.txt -out gen/doc.tsq", ["/repo/gen/doc.tsq"]],
    ["openssl ts -reply -queryfile gen/doc.tsq -out gen/doc.tsr -signer gen/cert.pem -inkey gen/key.pem", ["/repo/gen/doc.tsr"]],
    ["openssl ocsp -issuer gen/ca.pem -cert gen/cert.pem -req_out gen/req.der", ["/repo/gen/req.der"]],
    ["openssl ocsp -index gen/index.txt -CA gen/ca.pem -rsigner gen/cert.pem -rkey gen/key.pem -resp_out gen/resp.der -reqin gen/req.der", ["/repo/gen/resp.der"]],
    ["openssl s_client -connect example.com:443 -sess_out gen/session.pem -keylogfile gen/keys.log", ["/repo/gen/session.pem", "/repo/gen/keys.log"]],
    ["openssl pkey -in gen/key.pem -pubout -out gen/pub.pem", ["/repo/gen/pub.pem"]],
    ["openssl rsa -in gen/key.pem -out gen/key2.pem", ["/repo/gen/key2.pem"]],
    ["openssl dhparam -out gen/dh.pem 2048", ["/repo/gen/dh.pem"]],
    ["openssl verify -CAfile gen/ca.pem gen/cert.pem", []],
    ["openssl x509 -in gen/cert.pem -text -noout", []],
    ["openssl version", []],
    ["openssl passwd -6 secret", []],
    ["openssl genrsa 2048", []],
    ["age -r age1ql3z7hjy54pw3hyww5bx3a0crpcr8y -o gen/secret.age gen/secret.txt", ["/repo/gen/secret.age"]],
    ["age --recipient age1ql3z7hjy54pw3hyww5bx3a0crpcr8y --output gen/secret.age gen/secret.txt", ["/repo/gen/secret.age"]],
    ["age -R gen/recipients.txt -o gen/secret.age gen/secret.txt", ["/repo/gen/secret.age"]],
    ["age -p -o gen/secret.age gen/secret.txt", ["/repo/gen/secret.age"]],
    ["age -d -i gen/key.txt -o gen/secret.txt gen/secret.age", ["/repo/gen/secret.txt"]],
    ["age -r age1ql3z7hjy54pw3hyww5bx3a0crpcr8y gen/secret.txt", []],
    ["rage -o gen/secret.age gen/secret.txt", ["/repo/gen/secret.age"]],
    ["age-keygen -o gen/key.txt", ["/repo/gen/key.txt"]],
    ["age-keygen", []],
    ["age-keygen -y gen/key.txt", []],
    ["rage-keygen --output gen/key.txt", ["/repo/gen/key.txt"]],
    ["minisign -S -s gen/minisign.key -m gen/doc.txt", ["/repo/gen/doc.txt.minisig"]],
    ["minisign -S -s gen/minisign.key -x gen/doc.sig -m gen/doc.txt", ["/repo/gen/doc.sig"]],
    ["minisign -G -s gen/minisign.key -p gen/minisign.pub", ["/repo/gen/minisign.key", "/repo/gen/minisign.pub"]],
    ["minisign -G -s gen/minisign.key", ["/repo/gen/minisign.key", "/repo/minisign.pub"]],
    ["minisign -R -s gen/minisign.key -p gen/minisign.pub", ["/repo/gen/minisign.pub"]],
    ["minisign -C -s gen/minisign.key", ["/repo/gen/minisign.key"]],
    ["minisign -V -p gen/minisign.pub -m gen/doc.txt -x gen/doc.txt.minisig", []],
    ["signify -G -p gen/key.pub -s gen/key.sec", ["/repo/gen/key.pub", "/repo/gen/key.sec"]],
    ["signify -S -s gen/key.sec -m gen/doc.txt", ["/repo/gen/doc.txt.sig"]],
    ["signify -S -s gen/key.sec -m gen/doc.txt -x gen/doc.sig", ["/repo/gen/doc.sig"]],
    ["signify -V -p gen/key.pub -m gen/doc.txt -x gen/doc.txt.sig", []],
    ["sops -i gen/secrets.yaml", ["/repo/gen/secrets.yaml"]],
    ["sops --in-place gen/secrets.yaml", ["/repo/gen/secrets.yaml"]],
    ["sops -e --output gen/secrets.enc.yaml gen/secrets.yaml", ["/repo/gen/secrets.enc.yaml"]],
    ["sops -d gen/secrets.enc.yaml", []],
    ["sops set gen/secrets.yaml 'data.password' 'hunter2'", ["/repo/gen/secrets.yaml"]],
    ["sops unset gen/secrets.yaml 'data.password'", ["/repo/gen/secrets.yaml"]],
    ["sops updatekeys -y gen/secrets.yaml", ["/repo/gen/secrets.yaml"]],
    ["sops filestatus gen/secrets.yaml", []],
    ["mkcert example.com", ["/repo/example.com.pem", "/repo/example.com-key.pem"]],
    ["mkcert -cert-file gen/cert.pem -key-file gen/key.pem example.com", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["mkcert example.com www.example.com", ["/repo/example.com+1.pem", "/repo/example.com+1-key.pem"]],
    ["mkcert '*.example.com'", ["/repo/_wildcard.example.com.pem", "/repo/_wildcard.example.com-key.pem"]],
    ["mkcert -pkcs12 example.com", ["/repo/example.com.p12"]],
    ["mkcert -pkcs12 -p12-file gen/bundle.p12 example.com", ["/repo/gen/bundle.p12"]],
    ["mkcert -install", []],
    ["mkcert -CAROOT", []],
    ["ssh-keygen -t ed25519 -f gen/id_ed25519 -N ''", ["/repo/gen/id_ed25519", "/repo/gen/id_ed25519.pub"]],
    ["ssh-keygen -t rsa -b 4096 -f gen/id_rsa -C alice@example.com", ["/repo/gen/id_rsa", "/repo/gen/id_rsa.pub"]],
    ["ssh-keygen -p -f gen/id_ed25519", ["/repo/gen/id_ed25519"]],
    ["ssh-keygen -s gen/ca -I alice -n alice -V +52w gen/id_ed25519.pub", ["/repo/gen/id_ed25519-cert.pub"]],
    ["ssh-keygen -R example.com -f gen/known_hosts", ["/repo/gen/known_hosts", "/repo/gen/known_hosts.old"]],
    ["ssh-keygen -H -f gen/known_hosts", ["/repo/gen/known_hosts", "/repo/gen/known_hosts.old"]],
    ["ssh-keygen -M generate -O bits=2048 -f gen/moduli", ["/repo/gen/moduli"]],
    ["ssh-keygen -y -f gen/id_ed25519", []],
    ["ssh-keygen -l -f gen/id_ed25519.pub", []],
    ["ssh-keygen -q -t ed25519 -f gen/id", ["/repo/gen/id", "/repo/gen/id.pub"]],
    ["ssh-keygen -F example.com -f gen/known_hosts", []],
    ["ssh-keygen -t ed25519", []],
    ["keytool -genkeypair -keystore gen/keystore.jks -alias app -keyalg RSA -keysize 2048 -validity 365 -storepass secret", ["/repo/gen/keystore.jks"]],
    ["keytool -importcert -keystore gen/keystore.jks -alias ca -file gen/ca.pem -storepass secret", ["/repo/gen/keystore.jks"]],
    ["keytool -exportcert -keystore gen/keystore.jks -alias app -file gen/app.pem -storepass secret", ["/repo/gen/app.pem"]],
    ["keytool -certreq -keystore gen/keystore.jks -alias app -file gen/app.csr -storepass secret", ["/repo/gen/app.csr"]],
    ["keytool -importkeystore -srckeystore gen/old.jks -destkeystore gen/new.jks -srcstorepass secret -deststorepass secret", ["/repo/gen/new.jks"]],
    ["keytool -delete -keystore gen/keystore.jks -alias app -storepass secret", ["/repo/gen/keystore.jks"]],
    ["keytool -list -keystore gen/keystore.jks -storepass secret", []],
    ["keytool -printcert -file gen/app.pem", []],
    ["jarsigner -keystore gen/keystore.jks -storepass secret gen/app.jar app", ["/repo/gen/app.jar"]],
    ["jarsigner -keystore gen/keystore.jks -signedjar gen/app-signed.jar gen/app.jar app", ["/repo/gen/app-signed.jar"]],
    ["jarsigner -verify gen/app.jar", []],
    ["codesign -s 'Developer ID' gen/App.app", ["/repo/gen/App.app"]],
    ["codesign --force --sign - gen/tool", ["/repo/gen/tool"]],
    ["codesign --remove-signature gen/tool", ["/repo/gen/tool"]],
    ["codesign --detach gen/tool.sig -s 'Developer ID' gen/tool", ["/repo/gen/tool.sig"]],
    ["codesign -d -v gen/App.app", []],
    ["codesign --verify --deep gen/App.app", []],
    ["codesign -v -s - gen/tool", ["/repo/gen/tool"]],
    ["codesign -v --remove-signature gen/tool", ["/repo/gen/tool"]],
    ["codesign -v --detach gen/tool.sig -s 'Developer ID' gen/tool", ["/repo/gen/tool.sig"]],
    ["cosign sign-blob --key gen/cosign.key --output-signature gen/doc.sig gen/doc.txt", ["/repo/gen/doc.sig"]],
    ["cosign sign-blob --output-certificate gen/cert.pem --bundle gen/doc.bundle gen/doc.txt", ["/repo/gen/cert.pem", "/repo/gen/doc.bundle"]],
    ["cosign generate-key-pair --output-key-prefix gen/cosign", ["/repo/gen/cosign.key", "/repo/gen/cosign.pub"]],
    ["cosign verify-blob --key gen/cosign.pub --signature gen/doc.sig gen/doc.txt", []],
    ["cosign sign-blob --key gen/cosign.key gen/doc.txt", []],
    ["sq encrypt --recipient alice@example.com --output gen/secret.pgp gen/secret.txt", ["/repo/gen/secret.pgp"]],
    ["sq decrypt -o gen/secret.txt gen/secret.pgp", ["/repo/gen/secret.txt"]],
    ["sq sign --detached --signature-file gen/doc.sig gen/doc.txt", ["/repo/gen/doc.sig"]],
    ["sq verify --signature-file gen/doc.sig gen/doc.txt", []],
    ["step ca certificate example.com gen/cert.pem gen/key.pem", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["step certificate create example.com gen/cert.pem gen/key.pem --profile leaf", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["step crypto keypair gen/pub.pem gen/priv.pem", ["/repo/gen/pub.pem", "/repo/gen/priv.pem"]],
    ["step certificate inspect gen/cert.pem", []],
    ["cfssljson -bare gen/cert -f gen/cert.json", ["/repo/gen/cert.pem", "/repo/gen/cert-key.pem", "/repo/gen/cert.csr"]],
    ["cfssljson -f gen/cert.json", []],
    ["certbot certonly --manual --cert-path gen/cert.pem --key-path gen/key.pem -d example.com", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["certbot certonly --standalone -d example.com --fullchain-path gen/fullchain.pem --chain-path gen/chain.pem", ["/repo/gen/fullchain.pem", "/repo/gen/chain.pem"]],
    ["certbot renew", []],
    ["lego --domains example.com --email alice@example.com --path gen/.lego run", ["/repo/gen/.lego/certificates/example.com.crt", "/repo/gen/.lego/certificates/example.com.key"]],
    ["lego -d example.com --email alice@example.com run", ["/repo/.lego/certificates/example.com.crt", "/repo/.lego/certificates/example.com.key"]],
    ["lego --domains example.com list", []],
    ["acme.sh --install-cert -d example.com --key-file gen/key.pem --fullchain-file gen/fullchain.pem", ["/repo/gen/key.pem", "/repo/gen/fullchain.pem"]],
    ["acme.sh --issue -d example.com --webroot gen/www", []],
    ["htpasswd -B gen/.htpasswd alice", ["/repo/gen/.htpasswd"]],
    ["htpasswd -b gen/.htpasswd alice secret", ["/repo/gen/.htpasswd"]],
    ["htpasswd -D gen/.htpasswd alice", ["/repo/gen/.htpasswd"]],
    ["htpasswd -nB alice", []],
    ["htpasswd -v gen/.htpasswd alice", []],
    ["pnpm exec cosign sign-blob --output-signature gen/doc.sig gen/doc.txt", ["/repo/gen/doc.sig"]],
    ["uv run sops -i gen/secrets.yaml", ["/repo/gen/secrets.yaml"]],
    ["npx mkcert -cert-file gen/cert.pem -key-file gen/key.pem example.com", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["sudo gpg -e gen/secret.txt", ["/repo/gen/secret.txt.gpg"]],
    ["pnpm run sign", []],
    ["echo gpg -e gen/secret.txt", []],
    ["gpg -e gen/secret.txt > gen/log.txt", ["/repo/gen/log.txt", "/repo/gen/secret.txt.gpg"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
